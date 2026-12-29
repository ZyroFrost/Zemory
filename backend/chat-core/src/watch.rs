//! The round that keeps the page current: every open session is looked at on a beat - often while its talk is on somebody's screen, seldom
//! when only its name is listed, not at all when no page is open. A hidden session stays open until the person closes it: one that slept after
//! 15 minutes read as "the app closed my repos" (29/12). It is put to sleep when the app is gone, or when a line of the person waits for memory.
use crate::{keep::now_ms, land::Land, live::{Live, Register}, record::{self, Tail}, talk::{ROOM_MB, Talk}, win};
use serde_json::{Value, json};
use std::{collections::{HashMap, HashSet}, sync::{Arc, atomic::{AtomicBool, Ordering::SeqCst}}, thread, time::{Duration, Instant}};

const STAND: Duration = Duration::from_millis(700);
const BLIND: Duration = Duration::from_secs(30); // a console that cannot be reached (another user, a window of VS Code) is tried again this often
/// The register, the hidden sessions and the lines on their way are asked for this often, and at once when something stirs. Asked on every round
/// of a talk on screen they were most of what this program cost.
const LISTS: Duration = Duration::from_millis(500);
struct Seat { live: Live, next: Instant, screen: Value, odd: Option<Instant>, asleep: bool }

/// What the page gets of one session: the register's words and the screen's, in one piece.
fn view(l: &Live, s: &Value, own: bool, typing: bool, tuning: bool) -> Value {
    let state = if tuning { "idle" } else if !s["ask"].is_null() || !s["raw"].is_null() { "waiting" } else if s["busy"] == true || (s["box"].is_null() && l.status == "busy") { "working" } else { "idle" };
    json!({
        "session": l.session, "pid": l.pid, "repo": l.repo(), "cwd": l.cwd, "name": l.name, "state": state, "can": !s["box"].is_null(), "own": own, "shown": s["shown"], "since": l.since,
        "work": s["work"], "mode": s["mode"],
        "ask": if tuning { &Value::Null } else { &s["ask"] }, "raw": if tuning { &Value::Null } else { &s["raw"] }, // a table our own hand opened
        "draft": if typing { &Value::Null } else { &s["draft"] }, // our own hand is in the box
    })
}

/// `alone` = the daemon is gone and no other came: nobody can reach a hidden session any more.
pub fn run(t: Arc<Talk>, idle: Duration, alone: Arc<AtomicBool>) {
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
            let seat = seats.entry(l.session.clone()).or_insert_with(|| Seat { live: l.clone(), next: now, screen: Value::Null, odd: None, asleep: false });
            if read {
                if !tails.contains_key(&l.session) && let Some(f) = record::file_of(&t.home, &l.cwd, &l.session) { tails.insert(l.session.clone(), Tail::new(f)); }
                if let Some(x) = tails.get_mut(&l.session) { t.hub.messages(&l.session, x.read()); }
            }
            // a talk that comes on screen is looked at now, whatever its beat was
            let pace = Duration::from_millis(match (read, seat.screen["busy"] == true) { (true, true) => 80, (true, false) => 200, _ if page => 1000, _ => 5000 });
            if seat.next <= now || (read && seat.next > now + pace) {
                match t.eye.ask(json!({ "op": "look", "pid": l.pid, "again": stale.remove(&l.pid) })) {
                    Ok(v) if v["same"] == true && !seat.screen.is_null() => seat.next = now + pace,
                    Ok(v) if v["same"] == true => seat.next = now, // seen before this seat was taken: asked whole below
                    // a screen nobody knows is often one half drawn: it is told once it has stood for a moment
                    Ok(v) if !v["raw"].is_null() && seat.odd.get_or_insert(now).elapsed() < STAND && !seat.screen.is_null() => { stale.insert(l.pid); seat.next = now; }
                    Ok(v) => { if v["raw"].is_null() { seat.odd = None; } seat.screen = v; seat.next = now + pace; }
                    Err(_) => { seat.screen = Value::Null; seat.next = now + BLIND; }
                }
                if seat.screen.is_null() && seat.next == now { seat.screen = t.eye.look(l.pid).unwrap_or(Value::Null); seat.next = now + pace; }
            }
            seat.live = l.clone();
            let typing = t.typing.lock().unwrap_or_else(|e| e.into_inner()).contains(&l.pid);
            let tuning = t.tuning.lock().unwrap_or_else(|e| e.into_inner()).contains(&l.pid);
            t.hub.view(&l.session, view(l, &seat.screen, ours, typing, tuning));
            next = next.min(seat.next).min(now + if read { pace } else { Duration::from_secs(1) });
        }
        if page { t.hub.round(); }
        if sleepers.elapsed() > Duration::from_secs(5) {
            sleepers = Instant::now();
            if !retry.swap(true, SeqCst) { let (t, retry) = (t.clone(), retry.clone()); thread::spawn(move || { t.retry(); retry.store(false, SeqCst); }); }
            let gone = alone.load(SeqCst);
            let mut rest: Vec<(u64, &mut Seat)> = vec![];
            if gone || (win::free_mb() < ROOM_MB && !t.keep.waiting().is_empty()) {
                for s in seats.values_mut().filter(|s| !s.asleep) {
                    let Some((_, used)) = own.iter().find(|(p, _)| *p == s.live.pid) else { continue };
                    let still = s.screen["box"] == true && s.screen["busy"] == false && s.screen["draft"] == "" && s.screen["shown"] == false && s.live.status == "idle";
                    let since = (*used).max(s.live.since);
                    if still && now_ms().saturating_sub(since) > idle.as_millis() as u64 { rest.push((since, s)); }
                }
            }
            rest.sort_by_key(|(since, _)| *since);
            for (_, s) in rest.into_iter().take(if gone { usize::MAX } else { 1 }) { // short of memory: the one unused longest, then look again
                s.asleep = true;
                let (t, l) = (t.clone(), s.live.clone());
                thread::spawn(move || t.leave(&l));
            }
        }
        stirred = t.hub.rest(next.saturating_duration_since(Instant::now()).max(Duration::from_millis(20)));
    }
}
