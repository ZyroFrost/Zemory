//! What a page is told: the newest view of each session and the messages of the talks it reads, each with a number that only grows. A page asks
//! for what is newer than the last number it has, so a broken line loses nothing and repeats nothing. A session keeps its newest view alone:
//! a page that was away gets the state of now, not the history of a clock.
use serde_json::{Value, json};
use std::{collections::{BTreeMap, HashMap, VecDeque}, sync::{Condvar, Mutex, MutexGuard}, time::{Duration, Instant}};

const KEEP: usize = 2000;
const FIRST: usize = 200;
/// A page that asked within this long is still open.
const OPEN: Duration = Duration::from_secs(40);

#[derive(Default)]
struct State { n: u64, rounds: u64, stirred: bool, waits_at: u64, views: BTreeMap<String, (u64, Value)>, gone: BTreeMap<String, u64>, msgs: HashMap<String, VecDeque<(u64, Value)>>, read: HashMap<String, Instant>, asked: Option<Instant>, waits: Value, landed: VecDeque<(u64, Value)> }
pub struct Hub { s: Mutex<State>, news: Condvar, stir: Condvar, since: Instant, pub boot: String }

impl Hub {
    pub fn new(boot: String) -> Hub { Hub { s: Mutex::default(), news: Condvar::new(), stir: Condvar::new(), since: Instant::now(), boot } }
    fn lock(&self) -> MutexGuard<'_, State> { self.s.lock().unwrap_or_else(|e| e.into_inner()) }
    pub fn view(&self, session: &str, v: Value) {
        let mut s = self.lock();
        if s.views.get(session).is_some_and(|(_, old)| *old == v) { return; }
        s.n += 1;
        let n = s.n;
        s.views.insert(session.into(), (n, v));
        s.gone.remove(session);
        self.news.notify_all();
    }
    pub fn view_of(&self, session: &str) -> Option<Value> { self.lock().views.get(session).map(|(_, v)| v.clone()) }
    /// Every view as it stands, for a look that is no page.
    pub fn all(&self) -> Value { json!({ "ok": true, "views": self.lock().views.values().map(|(_, v)| v).collect::<Vec<_>>() }) }
    pub fn messages(&self, session: &str, list: Vec<Value>) {
        if list.is_empty() { return; }
        let mut s = self.lock();
        for m in list {
            s.n += 1;
            let n = s.n;
            let q = s.msgs.entry(session.into()).or_default();
            q.push_back((n, m));
            if q.len() > KEEP { q.pop_front(); }
        }
        self.news.notify_all();
    }
    /// The lines that wait for room to open their session.
    pub fn waits(&self, v: Value) {
        let mut s = self.lock();
        if s.waits != v { s.waits = v; s.waits_at = s.n + 1; s.n += 1; self.news.notify_all(); }
    }
    /// A line of a page was found in the record of its session (land.rs).
    pub fn landed(&self, v: Value) {
        let mut s = self.lock();
        s.n += 1;
        let n = s.n;
        s.landed.push_back((n, v));
        if s.landed.len() > KEEP { s.landed.pop_front(); }
        self.news.notify_all();
    }
    /// A session that ended: its view goes, its messages stay readable.
    pub fn end(&self, session: &str) {
        let mut s = self.lock();
        if s.views.remove(session).is_none() { return; }
        s.n += 1;
        let n = s.n;
        s.gone.insert(session.into(), n);
        self.news.notify_all();
    }
    /// How long no page has asked.
    pub fn alone(&self) -> Duration { self.lock().asked.map_or(self.since.elapsed(), |t| t.elapsed()) }
    pub fn open_page(&self) -> bool { self.lock().asked.is_some_and(|t| t.elapsed() < OPEN) }
    /// Is this talk on somebody's screen now?
    pub fn is_read(&self, session: &str) -> bool { self.lock().read.get(session).is_some_and(|t| t.elapsed() < OPEN) }
    /// The watch sleeps here: a page that opens a talk ends the sleep at once, also when it asked while the watch was still on its round.
    /// Tells whether something stirred it.
    pub fn rest(&self, t: Duration) -> bool {
        let mut s = self.lock();
        if !s.stirred { s = self.stir.wait_timeout(s, t).unwrap_or_else(|e| e.into_inner()).0; }
        std::mem::take(&mut s.stirred)
    }
    pub fn wake(&self) { self.lock().stirred = true; self.stir.notify_all(); }
    /// Every session was looked at once more.
    pub fn round(&self) { self.lock().rounds += 1; self.news.notify_all(); }

    /// Everything newer than `after`, and for each talk in `reads` what is newer than its own number; waits up to `wait` when there is nothing.
    /// Nobody looked while no page was open: the first question of a page waits for one whole round, so it never gets the state of an hour ago.
    pub fn since(&self, after: u64, reads: &[(String, u64)], wait: Duration) -> Value {
        let end = Instant::now() + wait;
        let mut s = self.lock();
        let fresh = !s.asked.is_some_and(|t| t.elapsed() < OPEN);
        let mut new = fresh;
        for (r, _) in reads { new |= s.read.insert(r.clone(), Instant::now()).is_none_or(|t| t.elapsed() >= OPEN); }
        if new { s.stirred = true; self.stir.notify_all(); }
        let due = s.rounds + fresh as u64;
        loop {
            s.asked = Some(Instant::now());
            for (r, _) in reads { s.read.insert(r.clone(), Instant::now()); }
            let views: Vec<&Value> = s.views.values().filter(|(n, _)| *n > after).map(|(_, v)| v).collect();
            let gone: Vec<&String> = s.gone.iter().filter(|(_, n)| **n > after).map(|(k, _)| k).collect();
            let msgs: serde_json::Map<String, Value> = reads.iter().filter_map(|(r, from)| {
                let q = s.msgs.get(r)?;
                let list: Vec<&Value> = q.iter().skip(if *from == 0 { q.len().saturating_sub(FIRST) } else { 0 }).filter(|(n, _)| n > from).map(|(_, m)| m).collect();
                (!list.is_empty()).then(|| (r.clone(), json!(list)))
            }).collect();
            let landed: Vec<&Value> = s.landed.iter().filter(|(n, _)| *n > after).map(|(_, v)| v).collect();
            let left = end.saturating_duration_since(Instant::now());
            if left.is_zero() || (s.rounds >= due && (fresh || s.waits_at > after || !(views.is_empty() && gone.is_empty() && msgs.is_empty() && landed.is_empty()))) {
                return json!({ "ok": true, "boot": self.boot, "n": s.n, "views": views, "gone": gone, "msgs": msgs, "waits": s.waits, "landed": landed });
            }
            s = self.news.wait_timeout(s, left).unwrap_or_else(|e| e.into_inner()).0;
        }
    }
}
