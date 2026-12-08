//! `synth-db [OUT_DIR]`: write the synthetic fixtures (default `fixtures/`).

use std::path::PathBuf;
use std::time::Instant;

fn main() {
    let dir = std::env::args_os()
        .nth(1)
        .map_or_else(|| PathBuf::from("fixtures"), PathBuf::from);
    let started = Instant::now();
    match synth_db::generate(&dir) {
        Ok(e) => println!(
            "wrote {} ({} sent, {} received, {} people) in {} ms",
            dir.display(),
            e.sent,
            e.received,
            e.people_count,
            started.elapsed().as_millis()
        ),
        Err(err) => {
            eprintln!("synth-db failed: {err}");
            std::process::exit(1);
        }
    }
}
