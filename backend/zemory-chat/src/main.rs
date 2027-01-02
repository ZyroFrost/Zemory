//! zemory-chat (plan 45 §6b): the program around `chat-core`. The daemon starts it and hands it one line on standard input: the key, the port
//! and where things are. That line stays open as long as the daemon lives. When it closes, the hidden sessions still have their keeper here:
//! the program stays until the last of them is asleep, or a new daemon starts a new one in its place. With no page open, no hidden session
//! and no line waiting for ten minutes it ends too.
// no console of its own: a hidden one would cost 8 MB for nothing
#![windows_subsystem = "windows"]
mod server;
use chat_core::{eye::{self, Eye}, hub::Hub, keep::{Keep, now_ms}, screen::hash_of, talk::Talk, watch, win};
use serde_json::{Value, json};
use std::{net::TcpListener, path::{Path, PathBuf}, process::exit, sync::{Arc, OnceLock, atomic::{AtomicU64, Ordering::SeqCst}}, thread, time::Duration};

static TALK: OnceLock<Arc<Talk>> = OnceLock::new();
/// A new program is here: this one lets go of the port with its process, once its hands are done.
fn leave() -> ! {
    if let Some(t) = TALK.get() { t.finish_hands(Duration::from_secs(6)); }
    exit(0)
}

fn open(q: &Value) -> Result<(TcpListener, Arc<Talk>), String> {
    let word = |k: &str| q[k].as_str().map(str::to_string).ok_or(format!("no {k}"));
    let db = word("db")?;
    win::take_over(&format!("zemory-chat-{:x}", hash_of(db.to_lowercase())), || leave()); // one per store
    let port = q["port"].as_u64().unwrap_or(0) as u16;
    let mut door = TcpListener::bind(("127.0.0.1", port));
    for _ in 0..75 { // the one before finishes what its hands began, then lets go of the port
        if door.is_ok() { break; }
        thread::sleep(Duration::from_millis(100));
        door = TcpListener::bind(("127.0.0.1", port));
    }
    let keep = Keep::open(Path::new(&db))?;
    let boot = format!("{:x}-{:x}", now_ms(), std::process::id());
    Ok((door.map_err(|e| format!("port {port}: {e}"))?, Arc::new(Talk { home: PathBuf::from(word("home")?), claude: word("claude")?, eye: Eye::default(), hub: Hub::new(boot), keep, typing: Default::default(), tuning: Default::default(), theirs: Default::default() })))
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("eye") { return eye::serve(); }
    let mut line = String::new();
    let _ = std::io::stdin().read_line(&mut line);
    let q: Value = serde_json::from_str(&line).unwrap_or(Value::Null);
    let (door, t) = match open(&q) { Ok(x) => x, Err(e) => { println!("{}", json!({ "ok": false, "error": e })); exit(1) } };
    let _ = TALK.set(t.clone());
    println!("{}", json!({ "ok": true, "port": door.local_addr().map_or(0, |a| a.port()), "pid": std::process::id(), "boot": t.hub.boot }));
    let idle = Duration::from_millis(q["idleMs"].as_u64().unwrap_or(15 * 60_000));
    let (a, b, c) = (t.clone(), t.clone(), t.clone());
    thread::spawn(move || server::serve(door, q["key"].as_str().filter(|k| k.len() >= 16).map_or_else(|| exit(1), str::to_string), a));
    let gone = Arc::new(AtomicU64::new(0)); // since when the daemon is away
    let (told, alone) = (gone.clone(), gone.clone());
    thread::spawn(move || watch::run(b, idle, alone));
    thread::spawn(move || for l in c.keep.half_way() { c.finish(&l); });
    thread::spawn(move || { let mut l = String::new(); while std::io::stdin().read_line(&mut l).unwrap_or(0) > 0 { l.clear(); } told.store(now_ms(), SeqCst); });
    loop {
        thread::sleep(Duration::from_secs(5));
        let work = !t.keep.own().is_empty() || !t.keep.waiting().is_empty();
        if !work && (gone.load(SeqCst) > 0 || t.hub.alone() > Duration::from_secs(600)) { exit(0); } // the daemon starts it again when a page asks
    }
}
