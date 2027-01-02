//! What a session runs with - its model, how hard it thinks, what it may do unasked - read off Claude Code's own tables and set there, for this
//! session only: Enter in those tables (and `/model <name>` too) would make the choice the default of the whole machine. Nothing is pressed
//! blind: every step is seen on the screen before the next one, and a table that is not as known is left with Esc.
//! The tables of `/model` and `/effort` open over a running turn too, which goes on behind them (measured 02/01): its next call is made with the new
//! model, its next line with the new effort. The box may stand on under them, with no ear (screen.rs `over`). A question of the session that comes up meanwhile
//! waits until the table is gone.
use crate::{eye::ASKS, live::{Live, Register}, screen::arrow, talk::{ENTER, ESC, Talk, bare, left_over, no}};
use serde_json::{Value, json};
use std::{thread::sleep, time::{Duration, Instant}};

const BACK_TAB: &str = "\u{1b}[Z"; // shift+tab, as a terminal sends it
/// How long a screen may take to show what a key did. A machine at its limit takes seconds, and one given up on is a pick that is lost; a quick one is
/// never waited for.
const DRAWN: u64 = 6000;
/// The Claude Code whose tables were seen to open while it works. An older one may keep the word until its turn is over.
const AT_WORK: [u32; 3] = [2, 1, 358];
const MODEL: &str = "/model";
const EFFORT: &str = "/effort";
const FOLDED: &str = "▸"; // the heading "▸   More models", ▾ once unfolded
const MORE: [&str; 2] = ["↑", "↓"]; // "↓ 5 more": a low window shows a part of the table
#[derive(Clone, Debug, PartialEq)]
pub struct Row { pub name: String, pub note: String, pub on: bool, pub now: bool }
type Read = fn(&[String]) -> Option<Vec<Row>>;

/// The rows of `/model`: "❯ 5.  Haiku 5.5 ✔   Fastest for quick answers". `on` = the arrows stand there, `now` = in use. The heading of the older
/// models, where the arrows stop too, and the ends of a part are rows named by their sign.
pub fn models(rows: &[String]) -> Option<Vec<Row>> {
    let from = rows.iter().rposition(|r| r.trim() == "Select model")?;
    let list: Vec<Row> = rows[from..].iter().filter_map(|r| {
        let (on, t) = arrow(r).map_or((false, r.trim_start()), |x| (true, x.trim_start()));
        if let Some((sign, note)) = t.split_once(' ').filter(|(s, _)| [FOLDED, "▾", MORE[0], MORE[1]].contains(s)) {
            return Some(Row { name: sign.to_string(), note: note.trim().to_string(), on, now: false });
        }
        let (n, rest) = t.split_once(". ")?;
        n.parse::<u8>().ok()?;
        let (name, note) = rest.trim().split_once("  ").unwrap_or((rest.trim(), ""));
        Some(Row { now: name.contains(['✔', '√']), name: name.replace(['✔', '√'], "").trim().to_string(), note: note.trim().to_string(), on })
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

#[derive(Debug, PartialEq)]
enum Step { Take, Unfold, Back, On, Nowhere }
/// What the hand does next on the way to `to`, from what the screen shows. What is not in sight is looked for behind the heading and further
/// down, once round: the table is a ring. `seen` = the rows it stood on.
fn step(list: &[Row], here: usize, to: &str, seen: &mut Vec<String>) -> Step {
    // a session that was not told the full list names a model without its number, which then opens the note
    let named = |r: &Row| r.name == to || (!r.name.starts_with("Default") && r.note.starts_with(&format!("{to} ·")));
    let goal = list.iter().position(named).or_else(|| list.iter().position(|r| r.name == FOLDED));
    if goal == Some(here) { return if list[here].name == FOLDED { Step::Unfold } else { Step::Take }; }
    let part = list.iter().any(|r| MORE.contains(&r.name.as_str()));
    if seen.contains(&list[here].name) || (goal.is_none() && !part) { return Step::Nowhere; }
    seen.push(list[here].name.clone());
    if goal.is_some_and(|g| g < here) { Step::Back } else { Step::On }
}

/// Did the session write that it set something else? "⎿  Set model to Opus 4.6 for this session only" is its newest word on it. At work it says so for a
/// moment right over the box, with no sign before it; the one with the sign is an older one then.
fn set_other(rows: &[String], to: &str, works: bool) -> bool {
    let plain = |t: &&str| t.starts_with("Set model to ") || t.starts_with("Set effort level to ");
    let signed = |t: &str| t.strip_prefix('⎿').is_some_and(|t| t.trim_start().starts_with("Set "));
    rows.iter().rev().map(|r| r.trim()).find(|t| if works { plain(t) } else { signed(t) }).is_some_and(|t| !format!("{t} ").contains(&format!(" {to} ")))
}
/// Does a Claude Code of this version open its tables while it works?
fn at_work(version: &str) -> bool {
    let n: Vec<u32> = version.split('.').map_while(|x| x.parse().ok()).collect();
    n.len() == 3 && n[..] >= AT_WORK[..]
}
/// Is what stands in the box a word of ours, left there when a question came up before its Enter or the program ended? It is no word of the person, and goes at the next
/// try. The letter that takes a sign away is ours too where nobody types at the console.
pub(crate) fn left(v: &Value) -> bool {
    let draft = v["draft"].as_str().unwrap_or("");
    [MODEL, EFFORT].contains(&bare(draft)) || (v["shown"] == false && draft == "x")
}

/// While it lives, the page is not shown the tables our own hand opened.
struct Quiet<'a>(&'a Talk, u32);
impl Drop for Quiet<'_> { fn drop(&mut self) { self.0.tuning.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.1); self.0.hub.wake(); } }

impl Talk {
    fn rows(&self, pid: u32) -> (Value, Vec<String>) {
        let v = self.eye.ask(json!({ "op": "look", "pid": pid, "fresh": true, "rows": true })).unwrap_or_default();
        let rows = v["rows"].as_array().map(|r| r.iter().map(|x| x.as_str().unwrap_or("").to_string()).collect()).unwrap_or_default();
        (v, rows)
    }
    /// What a session shows with no table of ours in the way. One that stands open in a hidden session with no hand in it was left there by a program that ended in the
    /// middle, and whatever is typed falls into it (02/01: one line of the person, five times). It is left with the one key that sets nothing; one in a terminal is theirs,
    /// and so is one they asked for on the page.
    pub(crate) fn free(&self, pid: u32) -> Option<Value> {
        let v = self.eye.look(pid).ok()?;
        let Some(t) = v["table"].as_str().filter(|_| v["shown"] == false && !self.theirs(pid) && self.keep.own().iter().any(|(p, _)| *p == pid)) else { return Some(v) };
        let _ = self.eye.shut(pid, t);
        self.until(pid, DRAWN, |v| v["table"].is_null() && (v["box"] == true || !v["ask"].is_null()))
    }
    /// The round of the watch found a table left open. It is closed by a hand like any other: where two press Esc at once, the second one ends the turn under the table.
    pub(crate) fn close_left(&self, pid: u32) {
        if let Some(_hand) = self.free_hand(pid) { self.free(pid); }
        self.hub.wake();
    }
    /// The table on the screen once it is as wanted, and the keys go to it: one seen over a box that has them is history.
    fn table(&self, pid: u32, ms: u64, read: Read, want: impl Fn(&[Row]) -> bool) -> Option<Vec<Row>> {
        let end = Instant::now() + Duration::from_millis(ms);
        loop {
            let (v, rows) = self.rows(pid);
            if v["box"] == false && let Some(t) = read(&rows).filter(|t| want(t)) { return Some(t); }
            if Instant::now() >= end { return None; }
            sleep(Duration::from_millis(40));
        }
    }
    /// Leaves the table with Esc. In a session at work Esc ends the turn: there it is pressed on a table that is seen and on nothing else.
    fn away(&self, pid: u32, read: Read, works: bool) {
        for _ in 0..3 {
            let (v, rows) = self.rows(pid);
            if v["box"] == true || (works && read(&rows).is_none()) || self.eye.over(pid, ESC.0, ESC.1).is_err() { return; }
            if self.until(pid, DRAWN, |v| v["box"] == true).is_some() { return; } // a second Esc in the box would open something else
        }
    }

    /// { session, what: "model" | "effort" | "mode", to }
    pub fn tune(&self, q: &Value) -> Value {
        let (what, to) = (q["what"].as_str().unwrap_or(""), q["to"].as_str().unwrap_or(""));
        let Some(l) = self.find(q["session"].as_str().unwrap_or("")) else { return no("closed") };
        let Some(_hand) = self.hand(l.pid) else { return no("busy") };
        let Some(v) = self.free(l.pid) else { return no("screen") };
        if !v["ask"].is_null() || !v["raw"].is_null() { return no("asking"); }
        // the line of the turn is not always on the screen: what the register says counts too, for a key too many would end that turn
        let works = v["busy"] == true || Register::now(&self.home, l.pid).is_some_and(|n| n.status == "busy" || n.status == "waiting");
        if works && (what == "mode" || !at_work(&l.version)) { return no("working"); }
        if v["box"] != true { return no("screen"); }
        if v["draft"] != "" && !((left(&v) || left_over(v["draft"].as_str().unwrap_or(""))) && self.clear(l.pid)) { return no("draft"); }
        if !self.same(&l) { return no("closed"); }
        self.asked(l.pid, false);
        self.tuning.lock().unwrap_or_else(|e| e.into_inner()).insert(l.pid, works);
        let _quiet = Quiet(self, l.pid);
        let set = || match what {
            "mode" => self.mode(&l, v["mode"].as_str().unwrap_or(""), to),
            "model" => self.choose(l.pid, MODEL, models, to, (38, 40), works),
            "effort" => self.choose(l.pid, EFFORT, efforts, to, (37, 39), works),
            _ => no("what"),
        };
        let (from, r) = (Instant::now(), set());
        // it took another row, or the screen came too late: once more, then the page is told
        let again = r["why"].as_str().is_some_and(|w| ["other", "changed", "table", "lost"].contains(&w)) && what != "mode" && from.elapsed() < Duration::from_secs(20);
        if again && self.until(l.pid, DRAWN, |v| v["box"] == true && v["draft"] == "").is_some() { set() } else { r }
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
    fn choose(&self, pid: u32, line: &str, read: Read, to: &str, (back, on): (u16, u16), works: bool) -> Value {
        let typed = self.eye.text(pid, line);
        if typed.as_ref().is_err_and(|e| e == ASKS) { return no("asking"); } // a question came up this moment: Enter would answer it
        let there = typed.is_ok().then(|| self.until(pid, DRAWN, |v| v["draft"] == line || !v["ask"].is_null())).flatten();
        let Some(v) = there else { self.clear(pid); return no("lost") };
        if v["draft"] != line || self.eye.enter(pid).is_err_and(|e| e == ASKS) { return no("asking"); }
        let Some(mut list) = self.table(pid, DRAWN, read, |_| true) else { self.away(pid, read, works); self.clear(pid); return no(if works { "working" } else { "table" }) };
        let (mut seen, mut sure) = (vec![], false);
        while let Some(here) = list.iter().position(|r| r.on) {
            let key = match step(&list, here, to, &mut seen) {
                Step::Nowhere if sure => { self.away(pid, read, works); return no("none"); }
                Step::Nowhere => { // a table still being drawn lacks rows: looked at once more, and walked again
                    sleep(Duration::from_millis(400));
                    let Some(t) = self.table(pid, DRAWN, read, |t| t.iter().any(|r| r.on)) else { break };
                    (list, sure) = (t, true);
                    seen.clear();
                    continue;
                }
                Step::Take => {
                    // the mark is drawn a moment before the table goes by it: a key at once has set the row it came from (29/12, 1 of 11)
                    sleep(Duration::from_millis(200));
                    if self.table(pid, DRAWN, read, |t| t.iter().any(|r| r.on && r.name == list[here].name)).is_none() || self.eye.over(pid, 0, u16::from(b's')).is_err() { break; }
                    // it may ask once more (another model reads a long talk anew): that question is the person's, and the page shows it
                    let left = |v: &Value| v["box"] == true || (!v["ask"].is_null() && self.table(pid, 0, read, |_| true).is_none());
                    if self.until(pid, DRAWN, left).is_none() { break; }
                    let asks = self.until(pid, 700, |v| v["box"] == true).is_none(); // a table being wiped looks like a question for a moment
                    if !asks && set_other(&self.rows(pid).1, to, works) { return no("other"); }
                    return json!({ "ok": true, "now": to, "asks": asks });
                }
                Step::Unfold => ENTER, // on the heading it unfolds the list and sets nothing
                Step::Back => (back, 0),
                Step::On => (on, 0),
            };
            let was = list[here].name.clone();
            if self.eye.over(pid, key.0, key.1).is_err() { break; }
            let Some(t) = self.table(pid, DRAWN, read, |t| t.iter().any(|r| r.on && r.name != was)) else { break };
            list = t;
        }
        self.away(pid, read, works);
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
        assert_eq!(m.iter().map(|r| (r.name.as_str(), r.on, r.now)).collect::<Vec<_>>(), [("Default (recommended)", false, false), ("Opus 5.6", false, false), ("Haiku 5.5", true, true), (FOLDED, false, false)]);
        let p = models(&rows("> /model\n  Select model\n    1.  Default (recommended)  Opus 5.6 · For complex work\n  > 2.  Opus 5.6 √             For complex work\n    3.  Fable 5.2              For the toughest\n    ▸   More models")).unwrap(); // a plain terminal
        assert_eq!(p.iter().map(|r| (r.name.as_str(), r.on, r.now)).collect::<Vec<_>>(), [("Default (recommended)", false, false), ("Opus 5.6", true, true), ("Fable 5.2", false, false), (FOLDED, false, false)]);
        let e = efforts(&rows("  Effort\n        Faster                             Smarter\n        ──────────▲───────────────────────────────      Ultracode  off\n        low     medium     high     xhigh      max      tab to toggle")).unwrap();
        assert_eq!(e.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(), ["low", "medium", "high", "xhigh", "max"]);
        assert_eq!(e.iter().position(|r| r.on), Some(1));
        assert!(models(&rows("❯ hello")).is_none() && efforts(&rows("──────────")).is_none());
    }
    /// The table as 2.1.358 draws it: a ring of stops, the older models behind the heading, `high` rows of it in sight around the arrows.
    fn drawn(open: bool, at: usize, high: usize) -> (usize, String) {
        const MAIN: [&str; 5] = ["Default (recommended)  Opus 5.6 · For complex work", "Opus 5.6               For complex work", "Fable 5.2              For the toughest", "Sonnet 5.6             For simpler tasks", "Haiku 5.5 ✔            For quick answers"];
        const OLD: [&str; 4] = ["Opus 5.5               For complex work", "Haiku 4.5              For quick answers", "Opus 5                 For complex work", "Sonnet 4.6             For simpler tasks"];
        let mut all: Vec<String> = MAIN.iter().enumerate().map(|(i, r)| format!("{}.  {r}", i + 1)).collect();
        all.push(format!("{}   More models", if open { "▾" } else { FOLDED }));
        if open { all.extend(OLD.iter().enumerate().map(|(i, r)| format!("{}.  {r}", i + 6))); }
        let from = (at + 1).saturating_sub(high);
        let mut out = String::from("  Select model\n  Your pick is the default for new sessions. For other models, use --model.\n");
        if from > 0 { out += &format!("    ↑ {from} more\n"); }
        for (i, r) in all.iter().enumerate().skip(from).take(high) { out += &format!("  {} {r}\n", if i == at { '❯' } else { ' ' }); }
        if from + high < all.len() { out += &format!("    ↓ {} more\n", all.len() - from - high); }
        (all.len(), out + "  ↑/↓ to navigate · enter to expand · esc to cancel")
    }
    #[test]
    fn every_model_is_reached_folded_or_out_of_sight_and_enter_is_pressed_on_the_heading_alone() {
        let go = |to: &str, high: usize| -> Option<String> {
            let (mut open, mut at, mut seen) = (false, 4, vec![]);
            for _ in 0..40 {
                let (n, screen) = drawn(open, at, high);
                let list = models(&rows(&screen)).unwrap();
                let here = list.iter().position(|r| r.on).unwrap();
                match step(&list, here, to, &mut seen) {
                    Step::Take => return Some(list[here].name.clone()),
                    Step::Nowhere => return None,
                    Step::Unfold => { assert_eq!((list[here].name.as_str(), at), (FOLDED, 5)); open = true; }
                    Step::Back => at = (at + n - 1) % n,
                    Step::On => at = (at + 1) % n,
                }
            }
            panic!("round and round for {to}")
        };
        for high in [3, 5, 30] {
            for to in ["Opus 5.6", "Haiku 5.5", "Fable 5.2", "Opus 5.5", "Haiku 4.5", "Opus 5", "Sonnet 4.6"] { assert_eq!(go(to, high).as_deref(), Some(to), "{to}, {high} rows in sight"); }
            assert_eq!(go("Opus 9", high), None);
        }
        let short = models(&rows("  Select model\n  ❯ 1. Default (recommended)  Opus 5.6 · For complex work\n    2. Opus                   Opus 5.6 · For complex work\n    3. Haiku ✔                Haiku 5.5 · For quick answers")).unwrap();
        let wrote = |m: &str| rows(&format!("❯ /model\n  ⎿  Set model to Opus 4.6 for this session only\n❯ /model\n  ⎿  Set model to {m} for this session only\n\n❯ "));
        let other = |r: &[String], to: &str| set_other(r, to, false);
        assert_eq!((other(&wrote("Sonnet 5.6"), "Haiku 4.5"), other(&wrote("Opus 5.6"), "Opus 5"), other(&wrote("Opus 5"), "Opus 5"), other(&rows("❯ "), "Opus 5")), (true, true, false, false));
        assert_eq!((step(&short, 0, "Opus 5.6", &mut vec![]), step(&short, 1, "Opus 5.6", &mut vec![]), step(&short, 0, "Opus 5.5", &mut vec![])), (Step::On, Step::Take, Step::Nowhere));
    }
    /// 01/01: an effort picked while the session worked waited for the end of a turn of hours.
    #[test]
    fn at_work_the_tables_open_too_and_the_newest_word_stands_over_the_box() {
        assert_eq!(["2.1.357", "2.0.999", "2.1", "", "2.1.358", "2.1.400", "2.2.0", "3.0.1"].map(at_work), [false, false, false, false, true, true, true, true]);
        let screen = |news: &str| rows(&format!("❯ /model\n  ⎿  Set model to Opus 4.6 for this session only\n● PowerShell(npm test)\n\n{news:>110}\n────\n❯ \n────"));
        let (level, model) = (screen("Set effort level to medium (this session only): balanced"), screen("Set model to Sonnet 5.6 for this session only"));
        assert_eq!([set_other(&level, "medium", true), set_other(&level, "high", true), set_other(&model, "Sonnet 5.6", true), set_other(&model, "Sonnet 5", true)], [false, true, false, true]);
        assert!(!set_other(&screen(""), "Sonnet 5.6", true), "nothing said: what was set before is no news");
        assert_eq!(["/model", "/effort", "/models", "", "see /effort", "x/model", "❯x/effort", "x"].map(|d| left(&json!({ "draft": d }))), [true, true, false, false, false, true, true, false]);
        assert_eq!([left(&json!({ "draft": "x", "shown": false })), left(&json!({ "draft": "x", "shown": true }))], [true, false], "a letter at a terminal is the person's");
    }
}
