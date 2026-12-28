//! What a session runs with - its model, how hard it thinks, what it may do unasked - read off Claude Code's own tables and set there, for this
//! session only: Enter in those tables (and `/model <name>` too) would make the choice the default of the whole machine. Nothing is pressed
//! blind: every step is seen on the screen before the next one, and a table that is not as known is left with Esc.
use crate::{live::Live, talk::{ENTER, ESC, Talk, no}};
use serde_json::{Value, json};
use std::{thread::sleep, time::{Duration, Instant}};

const BACK_TAB: &str = "\u{1b}[Z"; // shift+tab, as a terminal sends it
#[derive(Clone, Debug, PartialEq)]
pub struct Row { pub name: String, pub note: String, pub on: bool, pub now: bool }
type Read = fn(&[String]) -> Option<Vec<Row>>;

/// The rows of `/model`: "❯ 5.  Haiku 5.5 ✔   Fastest for quick answers". `on` = the arrows stand there, `now` = in use.
pub fn models(rows: &[String]) -> Option<Vec<Row>> {
    let from = rows.iter().rposition(|r| r.trim() == "Select model")?;
    let list: Vec<Row> = rows[from..].iter().filter_map(|r| {
        let t = r.trim_start();
        let (on, t) = t.strip_prefix('❯').map_or((false, t), |x| (true, x.trim_start()));
        let (n, rest) = t.split_once(". ")?;
        n.parse::<u8>().ok()?;
        let (name, note) = rest.trim().split_once("  ").unwrap_or((rest.trim(), ""));
        Some(Row { now: name.contains('✔'), name: name.replace('✔', "").trim().to_string(), note: note.trim().to_string(), on })
    }).collect();
    (list.len() > 1).then_some(list)
}

/// The levels of `/effort`: words under a line, a ▲ over the one that is chosen.
pub fn efforts(rows: &[String]) -> Option<Vec<Row>> {
    let at = rows.iter().rposition(|r| r.contains('▲') && r.contains('─'))?;
    let line: Vec<char> = rows[at].chars().collect();
    let (hand, end) = (line.iter().position(|c| *c == '▲')?, line.iter().rposition(|c| *c == '─')?);
    let (mut list, mut word) = (Vec::<(usize, String)>::new(), String::new());
    for (i, c) in rows.get(at + 1)?.chars().chain([' ']).enumerate() {
        if c != ' ' { word.push(c); } else if !word.is_empty() {
            let n = word.chars().count();
            list.push((i - n + n / 2, std::mem::take(&mut word)));
        }
    }
    list.retain(|(mid, _)| *mid <= end); // beside the line stands another switch
    let near = list.iter().enumerate().min_by_key(|(_, (mid, _))| mid.abs_diff(hand))?.0;
    (list.len() > 1).then(|| list.into_iter().enumerate().map(|(i, (_, name))| Row { name, note: String::new(), on: i == near, now: i == near }).collect())
}

/// While it lives, the page is not shown the tables our own hand opened.
struct Quiet<'a>(&'a Talk, u32);
impl Drop for Quiet<'_> { fn drop(&mut self) { self.0.tuning.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.1); self.0.hub.wake(); } }

impl Talk {
    /// The table on the screen once it is as wanted. It stands in place of the box: one seen beside the box is history.
    fn table(&self, pid: u32, ms: u64, read: Read, want: impl Fn(&[Row]) -> bool) -> Option<Vec<Row>> {
        let end = Instant::now() + Duration::from_millis(ms);
        loop {
            let v = self.eye.ask(json!({ "op": "look", "pid": pid, "fresh": true, "rows": true })).unwrap_or_default();
            let rows: Vec<String> = v["rows"].as_array().map(|r| r.iter().map(|x| x.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default();
            if v["box"] == false && let Some(t) = read(&rows).filter(|t| want(t)) { return Some(t); }
            if Instant::now() >= end { return None; }
            sleep(Duration::from_millis(40));
        }
    }
    fn away(&self, pid: u32) {
        for _ in 0..3 {
            if self.eye.look(pid).is_ok_and(|v| v["box"] == true) { return; }
            self.key(pid, ESC);
            if self.until(pid, 900, |v| v["box"] == true).is_some() { return; }
        }
    }

    /// { session, what: "model" | "effort" | "mode", to? }: with `to` it is set, without it the choices of a table are told.
    pub fn tune(&self, q: &Value) -> Value {
        let (what, to) = (q["what"].as_str().unwrap_or(""), q["to"].as_str());
        let Some(l) = self.find(q["session"].as_str().unwrap_or("")) else { return no("closed") };
        let Some(_hand) = self.hand(l.pid) else { return no("busy") };
        let Ok(v) = self.eye.look(l.pid) else { return no("screen") };
        if !v["ask"].is_null() || !v["raw"].is_null() { return no("asking"); }
        if v["busy"] == true { return no("working"); }
        if v["box"] != true { return no("screen"); }
        if v["draft"] != "" { return no("draft"); }
        if !self.same(&l) { return no("closed"); }
        self.tuning.lock().unwrap_or_else(|e| e.into_inner()).insert(l.pid);
        let _quiet = Quiet(self, l.pid);
        match (what, to) {
            ("mode", Some(to)) => self.mode(&l, v["mode"].as_str().unwrap_or(""), to),
            ("model", to) => self.choose(&l, "/model", models, to, (38, 40)),
            ("effort", to) => self.choose(&l, "/effort", efforts, to, (37, 39)),
            _ => no("what"),
        }
    }
    /// Shift+Tab walks the modes in a ring: round once, and it stands where it stood.
    fn mode(&self, l: &Live, was: &str, to: &str) -> Value {
        let mut here = was.to_string();
        for _ in 0..8 {
            if here == to { return json!({ "ok": true, "now": here }); }
            if self.eye.text(l.pid, BACK_TAB).is_err() { return no("screen"); }
            let Some(v) = self.until(l.pid, 1500, |v| v["box"] != true || v["mode"].as_str().is_some_and(|m| m != here)) else { return no("changed") };
            if v["box"] != true { return no("asking"); } // the first time in a mode may ask: the page shows it
            here = v["mode"].as_str().unwrap_or("").to_string();
            if here == was { break; }
        }
        no("none")
    }
    fn choose(&self, l: &Live, line: &str, read: Read, to: Option<&str>, (back, on): (u16, u16)) -> Value {
        let pid = l.pid;
        if self.eye.text(pid, line).is_err() || self.until(pid, 2500, |v| v["draft"] == line).is_none() { self.clear(pid); return no("lost"); }
        self.key(pid, ENTER);
        let Some(mut list) = self.table(pid, 4000, read, |_| true) else { self.away(pid); self.clear(pid); return no("table") };
        let Some(to) = to else {
            self.away(pid);
            return json!({ "ok": true, "list": list.iter().map(|r| json!({ "name": r.name, "note": r.note, "now": r.now })).collect::<Vec<_>>() });
        };
        let Some(goal) = list.iter().position(|r| r.name == to) else { self.away(pid); return no("none") };
        while let Some(here) = list.iter().position(|r| r.on) {
            if here == goal {
                if self.eye.text(pid, "s").is_err() { break; }
                // it may ask once more (another model reads a long talk anew): that question is the person's, and the page shows it
                let left = |v: &Value| v["box"] == true || (!v["ask"].is_null() && self.table(pid, 0, read, |_| true).is_none());
                let Some(v) = self.until(pid, 4000, left) else { break };
                return json!({ "ok": true, "now": to, "asks": v["box"] != true });
            }
            let next = if here < goal { here + 1 } else { here - 1 };
            self.key(pid, (if here < goal { on } else { back }, 0));
            let Some(t) = self.table(pid, 900, read, |t| t.get(next).is_some_and(|r| r.on)) else { break };
            list = t;
        }
        self.away(pid);
        no("changed")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn rows(s: &str) -> Vec<String> { s.lines().map(str::to_string).collect() }
    #[test]
    fn the_tables_of_claude_code() {
        let m = models(&rows("❯ /model\n  Select model\n  Your pick is the default for new sessions. For other models, use --model.\n    1.  Default (recommended)  Opus 5.6 · For complex work\n    2.  Opus 5.6               For complex work\n  ❯ 5.  Haiku 5.5 ✔            Fastest for quick answers\n    ▸   More models\n  ◐ Medium effort (default) ←/→ to adjust")).unwrap();
        assert_eq!(m.iter().map(|r| (r.name.as_str(), r.on, r.now)).collect::<Vec<_>>(), [("Default (recommended)", false, false), ("Opus 5.6", false, false), ("Haiku 5.5", true, true)]);
        let e = efforts(&rows("  Effort\n        Faster                             Smarter\n        ──────────▲───────────────────────────────      Ultracode  off\n        low     medium     high     xhigh      max      tab to toggle")).unwrap();
        assert_eq!(e.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(), ["low", "medium", "high", "xhigh", "max"]);
        assert_eq!(e.iter().position(|r| r.on), Some(1));
        assert!(models(&rows("❯ hello")).is_none() && efforts(&rows("──────────")).is_none());
    }
}
