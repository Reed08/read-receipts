// Generated from crates/receipts-core/src/stats.rs by ts-rs. Do not edit.
// Regenerate with `pnpm gen:types`.

export type WrappedStats = { meta: Meta, people: Array<Person>, groups: Array<GroupChat>, totals: Totals, typing: Typing | null, busiestDay: BusiestDay | null, topPeople: TopPeople | null, monthlyRace: MonthlyRace | null, glowUp: GlowUp | null, carrying: Carrying | null, groupMvp: GroupMvp | null, lateNight: LateNight | null, replySpeed: ReplySpeed | null, laughs: Laughs | null, emoji: EmojiStats | null, reactions: Reactions | null, personality: Personality, streak: Streak | null, 
/**
 * `include_text` only.
 */
signaturePhrase: SignaturePhrase | null, 
/**
 * `include_text` only.
 */
smashes: Array<Smash> | null, 
/**
 * `include_text` only.
 */
whoSaidIt: Array<WhoSaidIt> | null, };

export type Meta = { year: number, 
/**
 * IANA time zone used for every local-time bucket.
 */
tz: string, 
/**
 * RFC 3339 UTC timestamp.
 */
generatedAt: string, isPartialYear: boolean, 
/**
 * `YYYY-MM-DD`, local.
 */
rangeStart: string, 
/**
 * `YYYY-MM-DD`, local, inclusive.
 */
rangeEnd: string, includeText: boolean, demo: boolean, engineVersion: string, };

export type Person = { id: number, key: string, displayName: string, firstName: string | null, initials: string, matchedContact: boolean, colorIndex: number, };

export type GroupChat = { id: number, 
/**
 * The chat's own display name; `None` for unnamed groups.
 */
name: string | null, memberIds: Array<number>, };

export type Totals = { sent: number, received: number, 
/**
 * Words in messages I sent.
 */
words: number, 
/**
 * Characters (grapheme clusters) in messages I sent.
 */
chars: number, 
/**
 * (sent + received) / days in range.
 */
perDay: number, 
/**
 * Days with at least one message.
 */
activeDays: number, 
/**
 * Distinct people I texted with: anyone in a 1:1 chat with a message
 * either way, plus anyone who spoke in a group where I spoke too.
 */
people: number, };

export type Typing = { wordsSent: number, 
/**
 * `words_sent / novel_ref.words`, one decimal place.
 */
novels: number, novelRef: NovelRef, 
/**
 * Estimate at 36 words per minute.
 */
typingMinutes: number, };

export type NovelRef = { title: string, author: string, words: number, };

export type BusiestDay = { 
/**
 * `YYYY-MM-DD`, local.
 */
date: string, count: number, topPersonId: number | null, 
/**
 * Messages per day for the whole calendar year (365 or 366 entries).
 */
daily: Array<number>, medianDay: number, };

export type TopPeople = { 
/**
 * Up to 5, best first. 1:1 chats only.
 */
ranked: Array<RankedPerson>, 
/**
 * Wrong answers for the "Guess #1?" beat.
 */
decoys: Array<number>, };

export type RankedPerson = { personId: number, sent: number, received: number, total: number, };

export type MonthlyRace = { 
/**
 * One entry per month in range; each lists the racers' cumulative totals.
 */
months: Array<Array<RaceEntry>>, };

export type RaceEntry = { personId: number, cumulative: number, };

export type GlowUp = { personId: number, 
/**
 * Messages per month in the first half of the range.
 */
before: number, 
/**
 * Messages per month in the last three months of the range.
 */
after: number, factor: number, 
/**
 * Messages per month across the range, for the before/after line.
 */
monthly: Array<number>, };

export type Carrying = { conversations: number, 
/**
 * Share of 1:1 conversations I started, 0–100.
 */
startedPct: number, 
/**
 * Starts the largest share of conversations with me.
 */
chaseYou: number | null, 
/**
 * I start the largest share of conversations with them.
 */
youChase: number | null, 
/**
 * Times I texted again ≥ 20 min after my own last message, with no reply between.
 */
doubleTexts: number, };

export type GroupMvp = { groupId: number, total: number, mvp: MemberCount, 
/**
 * The member with the fewest messages (may be 0: the "silent legend").
 */
quietest: MemberCount, 
/**
 * My rank among all members by messages sent, 1 = most.
 */
meRank: number, meCount: number, members: number, };

export type MemberCount = { personId: number, count: number, };

export type LateNight = { 
/**
 * Messages sent or received 00:00–04:59 local.
 */
count: number, pct: number, topPersonId: number | null, 
/**
 * `HH:MM`: the latest a message of mine went out before 05:00.
 */
latestLocalTime: string | null, };

export type ReplySpeed = { 
/**
 * Replies to me fastest (median).
 */
fastest: PersonReply, 
/**
 * Replies to me slowest (median): "playing it cool".
 */
slowest: PersonReply, myMedianSec: number | null, };

export type PersonReply = { personId: number, medianSec: number, };

export type Laughs = { lol: number, lmao: number, haha: number, 
/**
 * 😂 and 🤣.
 */
crying: number, 
/**
 * 💀.
 */
skull: number, 
/**
 * "Haha" tapbacks I gave.
 */
hahaTapbacks: number, winner: LaughKind, };

export type LaughKind = "lol" | "lmao" | "haha" | "crying" | "skull" | "hahaTapbacks";

export type EmojiStats = { 
/**
 * Top 3 emoji in messages I sent (skin tones folded together).
 */
top: Array<EmojiCount>, distinct: number, total: number, };

export type EmojiCount = { emoji: string, count: number, };

export type Reactions = { 
/**
 * Highest share of my messages they reacted to.
 */
mostReactive: PersonRate, 
/**
 * Lowest share: "hardest to impress".
 */
toughCrowd: PersonRate, 
/**
 * Tapbacks others left on my messages.
 */
received: number, 
/**
 * Tapbacks I left.
 */
given: number, };

export type PersonRate = { personId: number, 
/**
 * Reactions per message of mine, 0–1.
 */
rate: number, };

export type ArchetypeId = "nightOwl" | "earlyBird" | "instantReplier" | "paragraphWriter" | "rapidFire" | "emojiArtist" | "conversationStarter" | "groupChatHero" | "hypeReactor" | "steadyTexter";

export type Personality = { primary: ArchetypeId, 
/**
 * Up to 2 runner-up archetypes that also qualified.
 */
traits: Array<ArchetypeId>, evidence: PersonalityEvidence, };

export type PersonalityEvidence = { 
/**
 * Share of my messages sent 00:00–04:59, 0–100.
 */
lateNightPct: number, 
/**
 * Share of my messages 05:00–08:59, 0–100.
 */
earlyBirdPct: number, myMedianReplySec: number | null, avgWordsPerMessage: number, 
/**
 * Average number of my messages in a row (sent < 60 s apart).
 */
avgBurstLength: number, emojiPerMessage: number, startedPct: number | null, 
/**
 * Share of my messages that went to group chats, 0–100.
 */
groupSharePct: number, 
/**
 * Tapbacks I gave per 100 messages I sent.
 */
reactionsPer100: number, };

export type Streak = { personId: number, 
/**
 * Consecutive local days with messages both ways.
 */
days: number, start: string, end: string, };

export type SignaturePhrase = { phrase: string, count: number, 
/**
 * How many times more often I use it than everyone else (per word written).
 */
vsOthers: number, };

export type Smash = { text: string, length: number, };

export type WhoSaidIt = { phrase: string, answerId: number, 
/**
 * Includes the answer, in display order.
 */
choices: Array<number>, };

export type StatsOptions = { year: number, 
/**
 * IANA name; `None` = the system zone.
 */
tz: string | null, includeText: boolean, 
/**
 * `Person::key` values to leave out.
 */
excludedPeople: Array<string>, };

export type Progress = { "stage": "opening" } | { "stage": "reading", done: number, total: number, } | { "stage": "crunching" } | { "stage": "done", millis: number, };

export type AccessStatus = { fullDiskAccess: boolean, 
/**
 * `false` when there is no Messages database on this Mac at all (so
 * Full Disk Access can't be the problem).
 */
messagesFound: boolean, contacts: ContactsStatus, 
/**
 * `true` in debug builds reading the synthetic fixture.
 */
usingFixture: boolean, };

export type ContactsStatus = "granted" | "denied" | "notDetermined";

export type BackupEntry = { 
/**
 * How the front end refers to it; only meaningful while the app runs.
 * The front end never sees or sends the folder's path.
 */
id: string, deviceName: string | null, iosVersion: string | null, 
/**
 * RFC 3339.
 */
lastBackup: string | null, encrypted: boolean, };

export type BackupList = { 
/**
 * Full Disk Access is needed before the backup folder can be read.
 */
needsAccess: boolean, 
/**
 * Newest first.
 */
backups: Array<BackupEntry>, 
/**
 * `true` in debug builds listing the synthetic fixtures.
 */
usingFixture: boolean, };

export type OpenedBackup = { 
/**
 * Years with messages, newest first.
 */
years: Array<number>, encrypted: boolean, };
