//! What the person does to a session from the page, done to its console the way they would do it at the terminal: write a line, stop the
//! turn, answer a question, show the window. Every one looks at the screen first, and reads the register right before the keys go in, so
//! nothing is typed into another session, into a question, or on top of words left in the box. How a session is opened: start.rs.
use crate::{eye::{ASKS, Eye}, hub::Hub, keep::{Keep, Line, now_ms}, land::{is_line, letters}, live::{Live, Register}, record, start::Start, tune::left, win};
use serde_json::{Value, json};
use std::{collections::{HashMap, HashSet}, path::PathBuf, sync::Mutex, thread::sleep, time::{Duration, Instant}};

pub(crate) const ENTER: (u16, u16) = (13, 13);
pub(crate) const ESC: (u16, u16) = (27, 27);
const SPACE: (u16, u16) = (32, 32);
const RUB_OUT: (u16, u16) = (85, 21); // ctrl+u: the line before the cursor; ctrl+y gives it back
pub(crate) const ROOM_MB: u64 = 1024; // what a session may take: with less free, its line waits
pub struct Talk { pub home: PathBuf, pub claude: String, pub eye: Eye, pub hub: Hub, pub keep: Keep, pub typing: Mutex<HashSet<u32>>, pub tuning: Mutex<HashMap<u32, bool>>, pub theirs: Mutex<HashSet<u32>> } // tuning: a table of ours is open there, over a session at work or not; theirs: the person asked for one

pub(crate) fn no(why: &str) -> Value { json!({ "ok": false, "why": why }) }
/// Does the box hold this text and no word more? Of a long one only the end is seen (`more` = the rows above it).
fn holds(v: &Value, text: &str) -> bool {
    let draft = v["draft"].as_str().unwrap_or("");
    let (d, t) = (letters(draft), letters(text));
    if t.is_empty() || draft.contains("[Pasted text") { return !draft.is_empty(); }
    d == t || (v["more"].as_u64() > Some(0) && !d.is_empty() && t.ends_with(&d))
}
/// Are these words the rest of an earlier try to type this text? Of a long one the box may show a piece from its middle.
fn ours(draft: &str, text: &str) -> bool {
    let (d, t) = (letters(draft), letters(text));
    t.starts_with(&d) || (d.chars().count() >= 40 && t.contains(&d))
}

/// How often ctrl+u is pressed at this look. Never into an empty box: there it leaves its own sign on the screen, which no key takes away again (31/12).
fn rubs(v: &Value) -> usize { if v["unread"] != 0 || (v["draft"] == "" && v["more"] == 0) { 0 } else if v["more"] != 0 { 4 } else { 1 } }
/// Is this that sign alone, no word of anybody? It goes with the next letter, which ctrl+u then takes along. A session draws it too in its first seconds (02/01).
pub(crate) fn left_over(draft: &str) -> bool { !draft.is_empty() && draft.chars().all(|c| c == '❯') }
/// The words of a box without that sign and the letter that takes it away (clear): a program that ended between the two leaves both before its word.
pub(crate) fn bare(draft: &str) -> &str { draft.trim_start_matches([SIGN_OFF, '❯', ' ']) }
const SIGN_OFF: char = 'x';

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
    /// None = another hand is there.
    pub(crate) fn free_hand(&self, pid: u32) -> Option<Hand<'_>> { self.typing.lock().unwrap_or_else(|e| e.into_inner()).insert(pid).then(|| Hand(self, pid)) }
    pub(crate) fn hand(&self, pid: u32) -> Option<Hand<'_>> {
        for _ in 0..200 {
            if let Some(h) = self.free_hand(pid) { return Some(h); }
            sleep(Duration::from_millis(50));
        }
        None
    }
    /// The person wrote `/model` or `/effort` on the page: that table is theirs, shown there as a question, and nobody closes it for them.
    pub(crate) fn theirs(&self, pid: u32) -> bool { self.theirs.lock().unwrap_or_else(|e| e.into_inner()).contains(&pid) }
    pub(crate) fn asked(&self, pid: u32, by_them: bool) {
        let mut t = self.theirs.lock().unwrap_or_else(|e| e.into_inner());
        if by_them { t.insert(pid); } else { t.remove(&pid); }
    }
    /// Before a new program takes the place of this one: what a hand has begun is carried to its end, `most` at the longest. One cut off in the middle leaves its table open.
    pub fn finish_hands(&self, most: Duration) {
        let end = Instant::now() + most;
        while !self.typing.lock().unwrap_or_else(|e| e.into_inner()).is_empty() && Instant::now() < end { sleep(Duration::from_millis(30)); }
        sleep(Duration::from_millis(100)); // the one who asked gets the answer
    }
    /// Empties the box for as long as that changes it: each line takes two presses, its words and its break. Keys a session has not read yet would still
    /// come into it, and those it just read may not be drawn: it is empty once it was so in two looks with none waiting. The letter for the sign is owed
    /// until it was seen: that of the first seconds goes by itself, and the box looked empty while our letter was still on its way (02/01: "x/model").
    pub(crate) fn clear(&self, pid: u32) -> bool {
        let (mut last, mut still, mut owed) = (Value::Null, 0, false);
        while still < 80 {
            let v = self.eye.look(pid).unwrap_or_default();
            let now = json!([v["draft"], v["more"], v["unread"]]);
            owed &= !v["draft"].as_str().unwrap_or("").contains(SIGN_OFF);
            if v["box"] == true && !owed && now == json!(["", 0, 0]) && now == last { return true; }
            still = if now == last { still + 1 } else { 0 };
            if left_over(v["draft"].as_str().unwrap_or("")) {
                if v["box"] == true && v["unread"] == 0 && !owed && still >= 15 { owed = self.eye.text(pid, &SIGN_OFF.to_string()).is_ok(); }
            } else { for _ in 0..rubs(&v) { self.key(pid, RUB_OUT); } }
            last = now;
            sleep(Duration::from_millis(35));
        }
        false
    }
    pub(crate) fn same(&self, l: &Live) -> bool { Register::now(&self.home, l.pid).is_some_and(|n| n.session == l.session) }

    /// Types one line and sends it. `seen` = the words of the box the page already took over. `typed` is told right before the keys go in.
    fn type_in(&self, l: &Live, text: &str, seen: &str, wait: u64, typed: impl Fn()) -> Result<(), Value> {
        let _hand = self.hand(l.pid).ok_or_else(|| no("busy"))?;
        if !l.cli || self.free(l.pid).is_none() { return Err(no("screen")); } // a window of VS Code, a terminal run as administrator
        let odd = |v: &Value| v["raw"].is_array(); // a screen nobody knows that still stands: the person has to leave it first
        let v = self.until(l.pid, wait, |v| (v["box"] == true && v["unread"] == 0) || !v["ask"].is_null()).ok_or_else(|| no(if self.eye.look(l.pid).is_ok_and(|v| odd(&v)) { "asking" } else { "screen" }))?;
        if !v["ask"].is_null() { return Err(no("asking")); }
        let old = v["draft"].as_str().unwrap_or("");
        if !old.is_empty() || v["more"] != 0 {
            if (letters(old) != letters(seen) || v["more"] != 0) && (old.is_empty() || !(ours(old, text) || ours(bare(old), text) || left(&v))) { return Err(json!({ "ok": false, "why": "draft", "draft": old, "more": v["more"] })); }
            if !self.clear(l.pid) { return Err(no("screen")); }
            // a line that had gone came back to the box with these words: the message that comes now is not its own
            for o in self.keep.missing().iter().filter(|o| o.session == l.session && o.state == "sent" && !letters(&o.text).is_empty() && holds(&v, &o.text)) { self.keep.mark(&o.client, "back"); }
        }
        if !self.same(l) { return Err(no("closed")); }
        typed();
        if let Err(e) = self.eye.text(l.pid, text) {
            if e == ASKS { return Err(no("asking")); } // what stands under the question is taken out at the next try
            self.clear(l.pid);
            return Err(json!({ "ok": false, "why": "lost", "error": e }));
        }
        if self.until(l.pid, 2500 + text.len() as u64, |v| holds(v, text)).is_none() || !self.same(l) {
            self.clear(l.pid);
            return Err(no("lost"));
        }
        self.asked(l.pid, left(&json!({ "draft": text.trim() })));
        for _ in 0..3 { // a list of files or commands under the box takes the first Enter for itself
            if self.eye.enter(l.pid).is_err_and(|e| e == ASKS) { return Err(no("asking")); } // what stands under the question is taken out at the next try
            if self.until(l.pid, 900, |v| v["draft"] == "").is_some() { return Ok(()); }
        }
        // the whole text stood there and Enter went in: a session that draws late has sent it, and typed again it would be there twice
        if self.until(l.pid, 10_000, |v| v["box"] == true && v["draft"] == "").is_some() { return Ok(()); }
        self.clear(l.pid);
        Err(no("lost"))
    }

    /// A line of the person: { client, session, text, draft?, place?, open?: "resume" | "new", cwd? = the folder of a repo that has no session yet, trust? }.
    pub fn send(&self, q: &Value) -> Value {
        let word = |k: &str| q[k].as_str().unwrap_or("").to_string();
        let l = Line { client: word("client"), session: word("session"), text: word("text").replace("\r\n", "\n").trim_end().to_string(), open: word("open"), place: word("place"), run: if q["run"].is_object() { q["run"].to_string() } else { String::new() }, ..Default::default() };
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
        let done = self.deliver(&l, q);
        self.keep.mark(&l.client, if done["wait"] == "ram" { "ram" } else if done["ok"] == true { "sent" } else { "back" });
        self.hub.waits(self.keep.waits());
        self.hub.wake();
        done
    }
    /// Brings a line to its session, which is opened first when it is closed and the line says how; `q` = the call it came with (send).
    fn deliver(&self, l: &Line, q: &Value) -> Value {
        let first = q["cwd"].as_str();
        let (live, wait) = match self.find(&l.session) {
            Some(x) => { let young = now_ms() < x.born + 60_000; (Ok(x), if young { 25_000 } else { 2500 }) } // one that has just opened shows its box late
            None if l.open.is_empty() => return no("closed"),
            None if win::free_mb() < ROOM_MB => return if first.is_none() { json!({ "ok": true, "wait": "ram" }) } else { no("ram") },
            None => {
                let worked = || record::file_of(&self.home, "", &l.session).and_then(|f| record::cwd_of(&f));
                let Some(cwd) = first.map(String::from).or_else(worked) else { return no("folder") };
                (self.open(&cwd, (l.open == "resume").then_some(l.session.as_str()), &Start { trust: q["trust"] == true, run: serde_json::from_str(&l.run).unwrap_or_default(), ..Start::default() }), 25_000)
            }
        };
        if let Ok(x) = &live && x.session != l.session { self.keep.moved(&l.client, &x.session); }
        match live.and_then(|x| self.type_in(&x, &l.text, q["draft"].as_str().unwrap_or(""), wait, || self.keep.mark(&l.client, "typing")).map(|_| x)) {
            Ok(x) => { self.keep.used(x.pid); json!({ "ok": true, "session": x.session }) }
            Err(why) => why,
        }
    }
    /// The lines that wait for room: one goes when there is some. What stands in its way now (a question, words in the box) passes: it stays, and those
    /// for other sessions go before it.
    pub fn retry(&self) {
        let mut stuck = HashSet::new();
        for l in self.keep.waiting() {
            if win::free_mb() < ROOM_MB { break; }
            if stuck.contains(&l.session) { continue; }
            let done = self.deliver(&l, &Value::Null);
            let went = done["ok"] == true && done["wait"].is_null();
            self.keep.mark(&l.client, if went { "sent" } else { "ram" });
            if went { break; }
            stuck.insert(l.session);
        }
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
        let Some(l) = self.find(&line.session) else { return self.keep.mark(&line.client, if line.open.is_empty() || line.session.is_empty() { "back" } else { "ram" }) };
        for _ in 0..if line.state == "typing" { 25 } else { 0 } {
            let whole = self.eye.look(l.pid).is_ok_and(|v| holds(&v, &line.text));
            if whole { let _ = self.eye.enter(l.pid); }
            if whole || self.told(&l, line) { return self.keep.mark(&line.client, "sent"); }
            sleep(Duration::from_millis(200));
        }
        let done = self.deliver(line, &Value::Null);
        self.keep.mark(&line.client, if done["ok"] == true { "sent" } else { "back" });
    }

    pub fn stop(&self, session: &str) -> Value {
        let Some(l) = self.find(session) else { return no("closed") };
        let Some(_hand) = self.hand(l.pid) else { return no("busy") };
        if self.free(l.pid).is_none_or(|v| v["busy"] != true) { return no("idle"); }
        self.key(l.pid, ESC);
        let ok = self.until(l.pid, 2000, |v| v["busy"] == false).is_some();
        self.hub.wake();
        json!({ "ok": ok })
    }

    /// Moves to one of the answers with the arrows, a step at a time; false = the screen went on to something else.
    pub(crate) fn walk(&self, pid: u32, v: &Value, to: usize) -> bool {
        let at = |v: &Value| v["ask"]["picks"].as_array().and_then(|p| p.iter().position(|x| x["on"] == true));
        let Some(mut here) = at(v) else { return false };
        while here != to {
            let next = if here < to { here + 1 } else { here - 1 };
            self.key(pid, if here < to { (40, 0) } else { (38, 0) });
            if self.until(pid, 800, |v| at(v) == Some(next)).is_none() { return false; }
            here = next;
        }
        true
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
        let picks = v["ask"]["picks"].as_array().cloned().unwrap_or_default();
        let Some(to) = q["pick"].as_u64().map(|n| n as usize).filter(|n| *n < picks.len()) else { return no("pick") };
        if !self.walk(l.pid, &v, to) { return no("changed"); }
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
            if self.free(l.pid).is_some_and(|v| !v["ask"].is_null()) { self.key(l.pid, ESC); }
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

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn an_empty_box_is_not_rubbed_out_and_the_sign_that_left_is_known() {
        let v = |draft: &str, more: u64, unread: u64| json!({ "draft": draft, "more": more, "unread": unread });
        assert_eq!([rubs(&v("", 0, 0)), rubs(&v("a", 0, 0)), rubs(&v("", 3, 0)), rubs(&v("a", 0, 2))], [0, 1, 4, 0]);
        assert_eq!([left_over("❯"), left_over("❯❯"), left_over(""), left_over("❯ a")], [true, true, false, false]);
        assert_eq!(["x/model", "❯x/model", "/model", "x", "hello x"].map(bare), ["/model", "/model", "/model", "", "hello x"]);
    }
    /// 02/01: the program was replaced in the middle of a pick of the model, and its table stood open in that session from then on.
    #[test]
    fn a_program_that_is_replaced_finishes_what_its_hands_began() {
        let dir = std::env::temp_dir().join(format!("_scratch_zchat-hands-{}-{}", std::process::id(), now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let t = std::sync::Arc::new(Talk { home: dir.clone(), claude: String::new(), eye: Eye::default(), hub: Hub::new("t".into()), keep: Keep::open(&dir.join("chat.db")).unwrap(), typing: Default::default(), tuning: Default::default(), theirs: Default::default() });
        let took = |most: u64| { let from = Instant::now(); t.finish_hands(Duration::from_millis(most)); from.elapsed().as_millis() };
        assert!(took(4000) < 1000, "no hand is at work: it goes at once");
        let works = t.clone();
        let hand = std::thread::spawn(move || { let _hand = works.hand(7); sleep(Duration::from_millis(900)); });
        while t.typing.lock().unwrap().is_empty() { sleep(Duration::from_millis(5)); }
        let n = took(20_000);
        assert!((700..15_000).contains(&n) && t.typing.lock().unwrap().is_empty(), "it waits for the hand, not for the whole time: {n} ms");
        hand.join().unwrap();
        let _stuck = t.hand(8);
        assert!((400..3000).contains(&took(400)), "a hand that never ends does not keep it");
        drop(_stuck);
        drop(t);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
