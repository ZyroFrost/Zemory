//! The round that keeps the page current: every open session is looked at on a beat - often while its talk is on somebody's screen, seldom
//! when only its name is listed, not at all when no page is open. A hidden session stays open until the person closes it: one that slept after
//! 15 minutes read as "the app closed my repos" (29/12). It is put to sleep when the app has been gone for that long, or when a line of the
//! person waits for memory.
use crate::{keep::now_ms, land::Land, live::{Live, Register}, record::{self, Tail}, talk::{ROOM_MB, Talk, left_over}, tune::left, win};
use serde_json::{Value, json};
use std::{collections::{HashMap, HashSet}, sync::{Arc, atomic::{AtomicBool, AtomicU64, Ordering::SeqCst}}, thread, time::{Duration, Instant}};

const STAND: Duration = Duration::from_millis(700);
const BLIND: Duration = Duration::from_secs(30); // a console that cannot be reached (another user, a window of VS Code) is tried again this often
/// The register, the hidden sessions and the lines on their way are asked for this often, and at once when something stirs. Asked on every round
/// of a talk on screen they were most of what this program cost.
const LISTS: Duration = Duration::from_millis(500);
/// `hand`: our own hand was in the box when `screen` was seen, so what stood there says nothing of the box now.
struct Seat { live: Live, next: Instant, screen: Value, odd: Option<Instant>, asleep: bool, hand: bool }

/// What the page gets of one session: the register's words and the screen's, in one piece. `tuning` = our own hand has a table open there, over a session
/// that works (true) or rests: the page is told what it did before, for the table says nothing of it.
fn view(l: &Live, s: &Value, own: bool, typing: bool, tuning: Option<bool>) -> Value {
    let asks = !s["ask"].is_null() || !s["raw"].is_null();
    let works = tuning.unwrap_or(s["busy"] == true || (s["box"].is_null() && l.status == "busy"));
    let draft = s["draft"].as_str().filter(|d| !left_over(d)); // that sign is no word of anybody
    let (state, tuning) = (if asks && tuning.is_none() { "waiting" } else if works { "working" } else { "idle" }, tuning.is_some());
    json!({
        "session": l.session, "pid": l.pid, "repo": l.repo(), "cwd": l.cwd, "name": l.name, "state": state, "can": !s["box"].is_null(), "own": own, "shown": s["shown"], "since": l.since,
        "work": s["work"], "mode": s["mode"],
        "ask": if tuning { &Value::Null } else { &s["ask"] }, "raw": if tuning { &Value::Null } else { &s["raw"] }, // a table our own hand opened
        "draft": if typing || s["more"].as_u64() > Some(0) || left(s) { None } else { draft.or(s["draft"].is_string().then_some("")) }, // our own hand is or was in the box, or it shows a part of a long text alone
    })
}

/// The table of ours that stands open in a hidden session: nobody but a program of ours can have opened it there. In a terminal it is the person's.
fn left_open(s: &Value, own: bool) -> bool { own && s["shown"] == false && s["table"].is_string() }

/// Since when a hidden session rests, when that is long enough for it to sleep. With the daemon away (`gone`: since when, 0 = it is there) the
/// time counts from there: a start again is away for seconds, and it took a session along that had been idle for 50 minutes (30/12).
fn rested(used: u64, since: u64, gone: u64, now: u64, idle: Duration) -> Option<u64> {
    let from = used.max(since).max(gone);
    (now.saturating_sub(from) > idle.as_millis() as u64).then_some(from)
}

/// `alone` = since when the daemon is gone and no other came, 0 while there is one: nobody can reach a hidden session then.
pub fn run(t: Arc<Talk>, idle: Duration, alone: Arc<AtomicU64>) {
    let (mut register, mut seats, mut sleepers) = (Register::new(&t.home), HashMap::<String, Seat>::new(), Instant::now());
    let retry = Arc::new(AtomicBool::new(false)); // one hand at the waiting lines at a time
    let mut stale = HashSet::<u32>::new(); // seen and not told yet: the next look answers whole even when nothing moved
    t.hub.waits(t.keep.waits());
    let mut land = Land::start(&t.keep, &t.hub);
    let mut tails = HashMap::<String, Tail>::new(); // kept when a session ends: one that wakes goes on in the same record
    let (mut lives, mut own, mut listed, mut stirred) = (vec![], vec![], Instant::now(), true);
    loop {
        let (page, due) = (t.hub.open_page(), stirred || listed.elapsed() >= LISTS);
        if due {
            listed = Instant::now();
            own = t.keep.own();
            lives = if page || !own.is_empty() { register.list() } else { vec![] };
        }
        let gone: Vec<String> = seats.iter().filter(|(k, s)| !lives.iter().any(|l| l.session == **k && l.pid == s.live.pid)).map(|(k, _)| k.clone()).collect();
        for k in gone { seats.remove(&k); t.hub.end(&k); }
        if due || land.waits() { land.round(&t.home, &t.keep, &t.hub); } // before the messages go out: a page that gets one knows where it was typed
        let now = Instant::now();
        let mut next = now + Duration::from_secs(if page { 1 } else { 5 });
        for l in lives.iter().filter(|l| l.cli) {
            let (ours, read) = (own.iter().any(|(p, _)| *p == l.pid), t.hub.is_read(&l.session));
            if !page && !ours { continue; }
            let seat = seats.entry(l.session.clone()).or_insert_with(|| Seat { live: l.clone(), next: now, screen: Value::Null, odd: None, asleep: false, hand: false });
            if read {
                if !tails.contains_key(&l.session) && let Some(f) = record::file_of(&t.home, &l.cwd, &l.session) { tails.insert(l.session.clone(), Tail::new(f)); }
                if let Some(x) = tails.get_mut(&l.session) { t.hub.messages(&l.session, x.read()); }
            }
            // a talk that comes on screen is looked at now, whatever its beat was
            let pace = Duration::from_millis(match (read, seat.screen["busy"] == true) { (true, true) => 80, (true, false) => 200, _ if page => 1000, _ => 5000 });
            let hand = || t.typing.lock().unwrap_or_else(|e| e.into_inner()).contains(&l.pid);
            let typing = hand();
            // a line just sent was told as words left in the box in 4 of 24 (30/12), and the page took it for given back
            if (seat.hand && !typing) || seat.next <= now || (read && seat.next > now + pace) {
                match t.eye.ask(json!({ "op": "look", "pid": l.pid, "again": stale.remove(&l.pid) })) {
                    Ok(v) if v["same"] == true && !seat.screen.is_null() => seat.next = now + pace,
                    Ok(v) if v["same"] == true => seat.next = now, // seen before this seat was taken: asked whole below
                    // a screen nobody knows is often one half drawn: it is told once it has stood for a moment
                    Ok(v) if !v["raw"].is_null() && seat.odd.get_or_insert(now).elapsed() < STAND && !seat.screen.is_null() => { stale.insert(l.pid); seat.next = now; }
                    Ok(v) => { if v["raw"].is_null() { seat.odd = None; } seat.screen = v; seat.next = now + pace; }
                    Err(_) => { seat.screen = Value::Null; seat.next = now + BLIND; }
                }
                if seat.screen.is_null() && seat.next == now { seat.screen = t.eye.look(l.pid).unwrap_or(Value::Null); seat.next = now + pace; }
                seat.hand = typing || hand();
            }
            seat.live = l.clone();
            let mut tuning = t.tuning.lock().unwrap_or_else(|e| e.into_inner()).get(&l.pid).copied();
            let typing = seat.hand || hand();
            if tuning.is_none() && left_open(&seat.screen, ours && !t.theirs(l.pid)) { // closed before anybody writes there, and not told as a question of the session
                if !typing { let (t, pid) = (t.clone(), l.pid); thread::spawn(move || t.close_left(pid)); }
                tuning = Some(seat.screen["busy"] == true || l.status == "busy" || t.hub.view_of(&l.session).is_some_and(|v| v["state"] == "working"));
            }
            t.hub.view(&l.session, view(l, &seat.screen, ours, typing, tuning));
            next = next.min(seat.next).min(now + if read { pace } else { Duration::from_secs(1) });
        }
        if page { t.hub.round(); }
        if sleepers.elapsed() > Duration::from_secs(5) {
            sleepers = Instant::now();
            if !retry.swap(true, SeqCst) { let (t, retry) = (t.clone(), retry.clone()); thread::spawn(move || { t.retry(); retry.store(false, SeqCst); }); }
            let gone = alone.load(SeqCst);
            let mut rest: Vec<(u64, &mut Seat)> = vec![];
            if gone > 0 || (win::free_mb() < ROOM_MB && !t.keep.waiting().is_empty()) {
                for s in seats.values_mut().filter(|s| !s.asleep) {
                    let Some((_, used)) = own.iter().find(|(p, _)| *p == s.live.pid) else { continue };
                    let still = s.screen["box"] == true && s.screen["busy"] == false && s.screen["draft"] == "" && s.screen["shown"] == false && s.live.status == "idle";
                    if still && let Some(since) = rested(*used, s.live.since, gone, now_ms(), idle) { rest.push((since, s)); }
                }
            }
            rest.sort_by_key(|(since, _)| *since);
            for (_, s) in rest.into_iter().take(if gone > 0 { usize::MAX } else { 1 }) { // short of memory: the one unused longest, then look again
                s.asleep = true;
                let (t, l) = (t.clone(), s.live.clone());
                thread::spawn(move || t.leave(&l));
            }
        }
        stirred = t.hub.rest(next.saturating_duration_since(Instant::now()).max(Duration::from_millis(20)));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// 02/01: a model is set while the session works. Shown as at rest for that second, its turn read as over on the page.
    #[test]
    fn a_table_our_own_hand_opened_is_not_shown_and_the_session_goes_on_as_it_was() {
        let l = Live { pid: 1, made: 0, session: "s".into(), cwd: "D:\\x".into(), name: String::new(), status: "busy".into(), since: 0, born: 0, cli: true, version: String::new() };
        let told = |s: &Value, tuning: Option<bool>| { let v = view(&l, s, true, false, tuning); (v["state"].as_str().unwrap_or("").to_string(), v["ask"].is_null() && v["raw"].is_null()) };
        let table = json!({ "box": false, "busy": false, "ask": { "id": "1" } });
        assert_eq!([told(&table, Some(true)), told(&table, Some(false)), told(&table, None)], [("working".into(), true), ("idle".into(), true), ("waiting".into(), false)]);
        assert_eq!([told(&json!({ "box": true, "busy": true }), None).0, told(&json!({ "box": true, "busy": false }), None).0], ["working", "idle"]);
        let draft = |d: &str| view(&l, &json!({ "box": true, "busy": true, "draft": d }), true, false, None)["draft"].clone();
        assert_eq!([draft("/effort"), draft("look at it"), draft("❯"), draft("")], [Value::Null, json!("look at it"), json!(""), json!("")], "a word our hand left is not the person's, nor is the sign of an empty box");
        assert_eq!(view(&l, &json!({ "box": null }), true, false, None)["draft"], Value::Null, "a screen that cannot be read has no words");
    }
    /// A program that ended in the middle of a pick leaves its table: it is ours to close in a session we opened hidden, and nowhere else.
    #[test]
    fn a_table_left_open_is_closed_where_nobody_but_us_can_have_opened_it() {
        let s = |table: Value, shown: bool| json!({ "table": table, "shown": shown, "box": false });
        assert_eq!([left_open(&s(json!("model"), false), true), left_open(&s(json!("effort"), false), true)], [true; 2]);
        assert_eq!([left_open(&s(json!("model"), true), true), left_open(&s(json!("model"), false), false), left_open(&s(Value::Null, false), true), left_open(&Value::Null, true)], [false; 4]);
    }
    #[test]
    fn a_start_again_of_the_app_puts_no_session_to_sleep() {
        const MIN: u64 = 60_000;
        let (now, idle) = (100 * MIN, Duration::from_secs(15 * 60));
        assert_eq!(rested(10 * MIN, 50 * MIN, now - 5_000, now, idle), None, "idle for 50 minutes, the app away for 5 seconds");
        assert_eq!(rested(10 * MIN, 50 * MIN, now - 16 * MIN, now, idle), Some(now - 16 * MIN), "the app away for good");
        assert_eq!((rested(10 * MIN, 50 * MIN, 0, now, idle), rested(95 * MIN, 50 * MIN, 0, now, idle)), (Some(50 * MIN), None), "the app is there, memory is short");
    }
}
