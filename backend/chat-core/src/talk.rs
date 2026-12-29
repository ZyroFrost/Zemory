//! What the person does to a session from the page, done to its console the way they would do it at the terminal: write a line, stop the
//! turn, answer a question, show the window. Every one looks at the screen first, and reads the register right before the keys go in, so
//! nothing is typed into another session, into a question, or on top of words left in the box.
use crate::{eye::Eye, hub::Hub, keep::{Keep, Line, now_ms}, land::{is_line, letters}, live::{Live, Register}, record, start::Start, win};
use serde_json::{Value, json};
use std::{collections::HashSet, path::{Path, PathBuf}, sync::Mutex, thread::sleep, time::{Duration, Instant}};

pub(crate) const ENTER: (u16, u16) = (13, 13);
pub(crate) const ESC: (u16, u16) = (27, 27);
const SPACE: (u16, u16) = (32, 32);
const RUB_OUT: (u16, u16) = (85, 21); // ctrl+u: the line before the cursor; ctrl+y gives it back
pub(crate) const ROOM_MB: u64 = 1024; // what a session may take: with less free, its line waits
pub struct Talk { pub home: PathBuf, pub claude: String, pub eye: Eye, pub hub: Hub, pub keep: Keep, pub typing: Mutex<HashSet<u32>>, pub tuning: Mutex<HashSet<u32>> }

pub(crate) fn no(why: &str) -> Value { json!({ "ok": false, "why": why }) }
/// Does the box hold this text? A long one scrolls inside the box and only its end is seen.
fn holds(draft: &str, text: &str) -> bool {
    let (d, t) = (letters(draft), letters(text));
    if t.is_empty() || draft.contains("[Pasted text") { return !draft.is_empty(); }
    let end: String = d.chars().skip(d.chars().count().saturating_sub(40)).collect();
    d == t || (t.chars().count() > 300 && end.chars().count() == 40 && t.ends_with(&end))
}

/// One process is typed into by one hand at a time.
pub(crate) struct Hand<'a>(&'a Talk, u32);
impl Drop for Hand<'_> { fn drop(&mut self) { self.0.typing.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.1); } }

impl Talk {
    pub(crate) fn find(&self, session: &str) -> Option<Live> { Register::find(&self.home, session) }
    /// Looks until the screen is as wanted; None = it was not within `ms`.
    pub(crate) fn until(&self, pid: u32, ms: u64, want: impl Fn(&Value) -> bool) -> Option<Value> {
        let end = Instant::now() + Duration::from_millis(ms);
        loop {
            if let Ok(v) = self.eye.look(pid) && want(&v) { return Some(v); }
            if Instant::now() >= end { return None; }
            sleep(Duration::from_millis(40));
        }
    }
    pub(crate) fn key(&self, pid: u32, k: (u16, u16)) -> bool { self.eye.key(pid, k.0, k.1).is_ok() }
    pub(crate) fn hand(&self, pid: u32) -> Option<Hand<'_>> {
        for _ in 0..200 {
            if self.typing.lock().unwrap_or_else(|e| e.into_inner()).insert(pid) { return Some(Hand(self, pid)); }
            sleep(Duration::from_millis(50));
        }
        None
    }
    pub(crate) fn clear(&self, pid: u32) -> bool {
        for _ in 0..80 {
            if self.eye.look(pid).is_ok_and(|v| v["draft"] == "") { return true; }
            self.key(pid, RUB_OUT);
            sleep(Duration::from_millis(35));
        }
        false
    }
    pub(crate) fn same(&self, l: &Live) -> bool { Register::now(&self.home, l.pid).is_some_and(|n| n.session == l.session) }

    /// Types one line and sends it. `seen` = the words of the box the page already took over. `typed` is told right before the keys go in.
    fn type_in(&self, l: &Live, text: &str, seen: &str, wait: u64, typed: impl Fn()) -> Result<(), Value> {
        let _hand = self.hand(l.pid).ok_or_else(|| no("busy"))?;
        if !l.cli || self.eye.look(l.pid).is_err() { return Err(no("screen")); } // a window of VS Code, a terminal run as administrator
        let odd = |v: &Value| v["raw"].is_array(); // a screen nobody knows that still stands: the person has to leave it first
        let v = self.until(l.pid, wait, |v| v["box"] == true || !v["ask"].is_null()).ok_or_else(|| no(if self.eye.look(l.pid).is_ok_and(|v| odd(&v)) { "asking" } else { "screen" }))?;
        if !v["ask"].is_null() { return Err(no("asking")); }
        let old = v["draft"].as_str().unwrap_or("");
        if !old.is_empty() {
            if letters(old) != letters(seen) && !letters(text).starts_with(&letters(old)) { return Err(json!({ "ok": false, "why": "draft", "draft": old })); }
            if !self.clear(l.pid) { return Err(no("screen")); }
        }
        if !self.same(l) { return Err(no("closed")); }
        typed();
        self.eye.text(l.pid, text).map_err(|e| json!({ "ok": false, "why": "lost", "error": e }))?;
        if self.until(l.pid, 2500 + text.len() as u64, |v| holds(v["draft"].as_str().unwrap_or(""), text)).is_none() || !self.same(l) {
            self.clear(l.pid);
            return Err(no("lost"));
        }
        for _ in 0..3 { // a list of files or commands under the box takes the first Enter for itself
            self.key(l.pid, ENTER);
            if self.until(l.pid, 900, |v| v["draft"] == "").is_some() { return Ok(()); }
        }
        self.clear(l.pid);
        Err(no("lost"))
    }

    /// A line of the person: { client, session, text, draft?, place?, open?: "resume" | "new" }.
    pub fn send(&self, q: &Value) -> Value {
        let word = |k: &str| q[k].as_str().unwrap_or("").to_string();
        let l = Line { client: word("client"), session: word("session"), text: word("text").replace("\r\n", "\n").trim_end().to_string(), open: word("open"), place: word("place"), ..Default::default() };
        if l.client.is_empty() || l.text.trim().is_empty() { return no("empty"); }
        match self.keep.take(&l) {
            Ok(Some(_)) => { // asked again: the first try, or the one that took over after a crash, says how it went
                for _ in 0..150 {
                    match self.keep.state(&l.client).as_str() {
                        "sent" => return json!({ "ok": true, "again": true }),
                        "ram" => return json!({ "ok": true, "wait": "ram" }),
                        "back" => return no("lost"),
                        _ => sleep(Duration::from_millis(100)),
                    }
                }
                return no("busy");
            }
            Ok(None) => {}
            Err(e) => return json!({ "ok": false, "why": "store", "error": e }),
        }
        let done = self.deliver(&l, &word("draft"));
        self.keep.mark(&l.client, if done["wait"] == "ram" { "ram" } else if done["ok"] == true { "sent" } else { "back" });
        self.hub.waits(self.keep.waits());
        self.hub.wake();
        done
    }
    /// Brings a line to its session, which is opened first when it is closed and the line says how.
    fn deliver(&self, l: &Line, seen: &str) -> Value {
        let (live, wait) = match self.find(&l.session) {
            Some(x) => (Ok(x), 2500),
            None if l.open.is_empty() => return no("closed"),
            None if win::free_mb() < ROOM_MB => return json!({ "ok": true, "wait": "ram" }),
            None => {
                let Some(cwd) = record::file_of(&self.home, "", &l.session).and_then(|f| record::cwd_of(&f)) else { return no("folder") };
                (self.open(&cwd, (l.open == "resume").then_some(l.session.as_str()), &Start::default()), 25_000)
            }
        };
        if let Ok(x) = &live && x.session != l.session { self.keep.moved(&l.client, &x.session); }
        match live.and_then(|x| self.type_in(&x, &l.text, seen, wait, || self.keep.mark(&l.client, "typing")).map(|_| x)) {
            Ok(x) => { self.keep.used(x.pid); json!({ "ok": true, "session": x.session }) }
            Err(why) => why,
        }
    }
    /// The lines that wait for room: one is tried when there is some. What stands in its way now (a question, words in the box) passes: it stays.
    pub fn retry(&self) {
        let Some(l) = self.keep.waiting().into_iter().next().filter(|_| win::free_mb() >= ROOM_MB) else { return };
        let done = self.deliver(&l, "");
        self.keep.mark(&l.client, if done["ok"] == true && done["wait"].is_null() { "sent" } else { "ram" });
        self.hub.waits(self.keep.waits());
    }
    /// Has this line arrived? By the record, or - for one that waits its turn while the agent works - by the screen.
    fn told(&self, l: &Live, line: &Line) -> bool {
        if record::file_of(&self.home, &l.cwd, &l.session).is_some_and(|f| record::Tail::new(f).read().iter().any(|m| is_line(m, line))) { return true; }
        let first = letters(line.text.lines().next().unwrap_or("")).chars().take(60).collect::<String>();
        let v = self.eye.ask(json!({ "op": "look", "pid": l.pid, "fresh": true, "rows": true })).unwrap_or_default();
        v["busy"] == true && v["draft"] == "" && v["rows"].as_array().is_some_and(|r| r.iter().any(|x| letters(x.as_str().unwrap_or("")).starts_with(&first)))
    }
    /// A line the last zemory-chat left half way: in the box ⇒ sent off, arrived ⇒ done, neither within the time a record needs ⇒ typed again.
    pub fn finish(&self, line: &Line) {
        let Some(l) = self.find(&line.session) else { return self.keep.mark(&line.client, if line.open.is_empty() { "back" } else { "ram" }) };
        for _ in 0..if line.state == "typing" { 25 } else { 0 } {
            let whole = self.eye.look(l.pid).is_ok_and(|v| holds(v["draft"].as_str().unwrap_or(""), &line.text));
            if whole { self.key(l.pid, ENTER); }
            if whole || self.told(&l, line) { return self.keep.mark(&line.client, "sent"); }
            sleep(Duration::from_millis(200));
        }
        let done = self.deliver(line, "");
        self.keep.mark(&line.client, if done["ok"] == true { "sent" } else { "back" });
    }

    /// Opens a session in a hidden console, the old one again or a new one, and waits until the register names it.
    pub fn open(&self, cwd: &str, resume: Option<&str>, start: &Start) -> Result<Live, Value> {
        if let Some(l) = resume.and_then(|r| self.find(r)) { return if start.say.is_empty() { Ok(l) } else { Err(no("live")) }; } // somebody opened it meanwhile: it never got the first message
        if !Path::new(cwd).is_dir() { return Err(no("folder")); }
        let id = resume.filter(|r| r.len() == 36 && r.chars().all(|c| c.is_ascii_hexdigit() || c == '-'));
        if resume.is_some() != id.is_some() { return Err(no("session")); }
        let line = format!("\"{}\"{}{}", self.claude, id.map(|i| format!(" --resume {i}")).unwrap_or_default(), start.words());
        // what one session tells the programs it starts would make the new one its child
        let of_session = |k: &str| {
            let k = k.to_uppercase();
            ["CLAUDECODE", "CLAUDE_PID", "CLAUDE_EFFORT", "CLAUDE_PROJECT_DIR"].contains(&k.as_str()) || (k.starts_with("CLAUDE_CODE_") && k != "CLAUDE_CODE_GIT_BASH_PATH")
        };
        let pid = win::open_hidden(cwd, &line, 140, 50, of_session).map_err(|e| json!({ "ok": false, "why": "open", "error": e }))?;
        self.keep.hold(pid, cwd);
        let end = Instant::now() + Duration::from_secs(20);
        while Instant::now() < end {
            if let Some(l) = Register::now(&self.home, pid) { return Ok(l); }
            if win::started(pid).is_none() { return Err(no("died")); }
            if self.eye.look(pid).is_ok_and(|v| !v["ask"].is_null()) { break; } // it asks something before it is a session (a folder never trusted)
            sleep(Duration::from_millis(100));
        }
        let _ = self.eye.ask(json!({ "op": "window", "pid": pid, "show": true }));
        Err(no("window"))
    }

    pub fn stop(&self, session: &str) -> Value {
        let Some(l) = self.find(session) else { return no("closed") };
        let Some(_hand) = self.hand(l.pid) else { return no("busy") };
        if !self.eye.look(l.pid).is_ok_and(|v| v["busy"] == true) { return no("idle"); }
        self.key(l.pid, ESC);
        let ok = self.until(l.pid, 2000, |v| v["busy"] == false).is_some();
        self.hub.wake();
        json!({ "ok": ok })
    }

    /// Answers the question on the screen: { session, ask, pick, text? }, or by one key by its name: { session, key, ask? }.
    pub fn answer(&self, q: &Value) -> Value {
        let Some(l) = self.find(q["session"].as_str().unwrap_or("")) else { return no("closed") };
        let Some(_hand) = self.hand(l.pid) else { return no("busy") };
        let Ok(v) = self.eye.look(l.pid) else { return no("screen") };
        if let Some(k) = q["key"].as_str() {
            let named = [("enter", ENTER), ("esc", ESC), ("space", SPACE), ("tab", (9, 9)), ("left", (37, 0)), ("up", (38, 0)), ("right", (39, 0)), ("down", (40, 0))];
            let Some((_, k)) = named.iter().find(|(n, _)| *n == k) else { return no("key") };
            if v["box"] == true || (q["ask"].is_string() && v["ask"]["id"] != q["ask"]) { return no("changed"); } // gone: a key would land in the box
            return json!({ "ok": self.key(l.pid, *k) });
        }
        if v["ask"].is_null() || v["ask"]["id"] != q["ask"] { return no("changed"); }
        let at = |v: &Value| v["ask"]["picks"].as_array().and_then(|p| p.iter().position(|x| x["on"] == true));
        let picks = v["ask"]["picks"].as_array().cloned().unwrap_or_default();
        let (Some(mut here), Some(to)) = (at(&v), q["pick"].as_u64().map(|n| n as usize).filter(|n| *n < picks.len())) else { return no("pick") };
        while here != to {
            let next = if here < to { here + 1 } else { here - 1 };
            self.key(l.pid, if here < to { (40, 0) } else { (38, 0) });
            if self.until(l.pid, 800, |v| at(v) == Some(next)).is_none() { return no("changed"); }
            here = next;
        }
        let text = q["text"].as_str().unwrap_or("").trim();
        if text.is_empty() {
            self.key(l.pid, if picks[to]["tick"].is_null() { ENTER } else { SPACE });
        } else {
            let _ = self.eye.text(l.pid, text);
            sleep(Duration::from_millis(250));
            self.key(l.pid, ENTER);
        }
        self.until(l.pid, 1500, |n| n["ask"] != v["ask"]);
        self.hub.wake();
        json!({ "ok": true })
    }

    /// Shows or hides the window of a session this program opened. One that stands in a terminal of the person moves out of it (`tuck`).
    pub fn window(&self, session: &str, show: bool) -> Value {
        let Some(l) = self.find(session) else { return no("closed") };
        if !self.keep.own().iter().any(|(p, _)| *p == l.pid) { return if show { no("not ours") } else { self.tuck(&l) }; }
        match self.eye.ask(json!({ "op": "window", "pid": l.pid, "show": show })) {
            Ok(v) => { self.hub.wake(); json!({ "ok": true, "shown": v["shown"] }) }
            Err(e) => json!({ "ok": false, "why": "screen", "error": e }),
        }
    }
    /// Moves a session at rest from the person's terminal to a hidden window: it is left as they would leave it, then opened again with its talk.
    /// Never by force: a session that works, asks, holds words in its box or does not want to end stays where it is.
    fn tuck(&self, l: &Live) -> Value {
        if !l.cli { return no("screen"); }
        {
            let Some(_hand) = self.hand(l.pid) else { return no("busy") };
            let Ok(v) = self.eye.look(l.pid) else { return no("screen") };
            if v["draft"].as_str().is_some_and(|d| !d.is_empty()) { return no("draft"); }
            let idle = Register::now(&self.home, l.pid).is_some_and(|n| n.session == l.session && n.status == "idle");
            if !idle || v["box"] != true || v["busy"] != false || !v["ask"].is_null() { return no("busy"); }
            let _ = self.eye.text(l.pid, "/exit");
            if self.until(l.pid, 1500, |v| v["draft"] == "/exit").is_none() || !self.same(l) { self.clear(l.pid); return no("lost"); }
            self.key(l.pid, ENTER);
            let end = Instant::now() + Duration::from_secs(12);
            while win::started(l.pid).is_some() {
                let asks = self.eye.look(l.pid).is_ok_and(|v| !v["ask"].is_null()); // work of its own still runs behind it
                if asks { self.key(l.pid, ESC); }
                if asks || Instant::now() > end { return no("busy"); }
                sleep(Duration::from_millis(100));
            }
        }
        let done = self.open(&l.cwd, Some(&l.session), &Start::default());
        self.hub.wake();
        match done { Ok(n) => json!({ "ok": true, "shown": false, "session": n.session, "pid": n.pid }), Err(why) => why }
    }
    /// Closes a session this program opened, for the person: its turn is stopped and its question left first, and its box emptied, so the word that
    /// ends it answers nothing and sends nothing.
    pub fn end(&self, session: &str) -> Value {
        let Some(l) = self.find(session) else { return no("closed") };
        if !self.keep.own().iter().any(|(p, _)| *p == l.pid) { return no("not ours"); }
        self.stop(session);
        {
            let Some(_hand) = self.hand(l.pid) else { return no("busy") };
            if self.eye.look(l.pid).is_ok_and(|v| !v["ask"].is_null()) { self.key(l.pid, ESC); }
            if self.until(l.pid, 2000, |v| v["ask"].is_null() && v["busy"] == false).is_none() { return no("busy"); }
            self.clear(l.pid);
            if self.until(l.pid, 1500, |v| v["draft"].as_str().is_none_or(str::is_empty)).is_none() { return no("draft"); }
        }
        let ok = self.leave(&l);
        self.hub.wake();
        if ok { json!({ "ok": true }) } else { no("busy") }
    }
    /// Closes a hidden session the way a person does; its window is asked to close when that did not end it.
    pub fn leave(&self, l: &Live) -> bool {
        let Some(_hand) = self.hand(l.pid) else { return false };
        let _ = self.eye.text(l.pid, "/exit");
        self.until(l.pid, 1500, |v| v["draft"] == "/exit");
        self.key(l.pid, ENTER);
        let (start, mut asked) = (now_ms(), false);
        while now_ms() < start + 14_000 {
            if win::started(l.pid).is_none() { return true; }
            if !asked && now_ms() > start + 8000 { asked = true; let _ = self.eye.ask(json!({ "op": "close", "pid": l.pid })); }
            sleep(Duration::from_millis(100));
        }
        false
    }
}
