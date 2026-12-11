//! Read Receipts core: a Messages database (read-only) → normalized messages
//! → `WrappedStats`.
//!
//! No Tauri here. The app calls [`compute_stats`] for the Mac's `chat.db`, or
//! [`backup::open_backup`] and then [`compute_stats_from`] for an iPhone backup.

pub mod backup;
pub mod contacts;
pub mod engine;
pub mod guard;
pub mod norm;
pub mod people;
pub mod source;
pub mod stats;

use std::path::Path;
use std::time::Instant;

use chrono::{DateTime, Utc};
use chrono_tz::Tz;

use contacts::ContactsProvider;
use stats::{Progress, StatsOptions, WrappedStats};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error(transparent)]
    Source(#[from] source::SourceError),
    #[error("unknown time zone: {0}")]
    TimeZone(String),
}

/// The system's IANA zone, or UTC if it can't be determined.
pub fn system_tz() -> String {
    iana_time_zone::get_timezone().unwrap_or_else(|_| "UTC".to_owned())
}

pub fn parse_tz(name: Option<&str>) -> Result<Tz, Error> {
    let name = name.map_or_else(system_tz, str::to_owned);
    name.parse().map_err(|_| Error::TimeZone(name))
}

/// Extra inputs that aren't user options.
pub struct RunContext<'a> {
    /// ISO 3166 region used to read phone numbers without a country code.
    pub region: Option<&'a str>,
    pub now: DateTime<Utc>,
    pub demo: bool,
}

/// Open the database read-only, load one year, and compute every stat.
pub fn compute_stats(
    db_path: &Path,
    opts: &StatsOptions,
    contacts: &dyn ContactsProvider,
    run: &RunContext<'_>,
    progress: &mut dyn FnMut(Progress),
) -> Result<WrappedStats, Error> {
    progress(Progress::Opening);
    let db = source::open(db_path)?;
    compute_stats_from(&db, opts, contacts, run, progress)
}

/// Load one year from an open database and compute every stat.
pub fn compute_stats_from(
    db: &source::Db,
    opts: &StatsOptions,
    contacts: &dyn ContactsProvider,
    run: &RunContext<'_>,
    progress: &mut dyn FnMut(Progress),
) -> Result<WrappedStats, Error> {
    let started = Instant::now();
    let tz = parse_tz(opts.tz.as_deref())?;
    // A contacts failure isn't fatal: fall back to phone numbers and emails.
    let cards = contacts.load().unwrap_or_default();
    let load = source::LoadOptions {
        year: opts.year,
        tz,
        region: run.region.and_then(people::parse_region),
        excluded_people: &opts.excluded_people,
    };
    let ds = source::load(db, &load, &cards, progress)?;
    progress(Progress::Crunching);
    let ctx = engine::EngineContext::new(opts.year, tz, run.now, opts.include_text, run.demo);
    let stats = engine::compute(&ds, &ctx);
    let millis = started.elapsed().as_millis() as u32;
    tracing::info!(millis, messages = ds.msgs.len(), "stats computed");
    progress(Progress::Done { millis });
    Ok(stats)
}

/// Years with messages, newest first.
pub fn available_years(db_path: &Path, tz: Option<&str>) -> Result<Vec<i32>, Error> {
    available_years_in(&source::open(db_path)?, tz)
}

/// [`available_years`] for a database that's already open.
pub fn available_years_in(db: &source::Db, tz: Option<&str>) -> Result<Vec<i32>, Error> {
    Ok(source::available_years(db, &parse_tz(tz)?)?)
}
