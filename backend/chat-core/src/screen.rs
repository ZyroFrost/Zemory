//! What one screen of Claude Code says about the moment: the line of the turn that runs, the question it asks, the words left in the input
//! box. The words of the talk are not read here: they come from the record of the session (record.rs). A screen this file does not know
//! is handed on whole, so the person can still answer it with keys.
use serde_json::{Value, json};
use std::hash::{DefaultHasher, Hash, Hasher};

/// The visible rows, and where the cursor stands (column, row). Claude Code keeps it at the place the next letter goes.
pub struct Pane { pub width: usize, pub rows: Vec<String>, pub cur: (i16, i16) }

const MARKS: &str = "·✢✳✶✻✽*";
const PROMPTS: &str = "❯>!#";

pub fn hash_of(x: impl Hash) -> u64 { let mut h = DefaultHasher::new(); x.hash(&mut h); h.finish() }

/// A line drawn across the screen; the name of the session may stand in it.
fn rule(row: &str) -> bool {
    let t = row.trim();
    let n = t.chars().count();
    n >= 20 && t.starts_with('─') && t.chars().filter(|c| *c == '─').count() * 2 >= n
}

/// One that starts in the first column: the host's own, never one drawn in what was typed or in a table.
fn edge(row: &str) -> bool { row.starts_with('─') && rule(row) }

/// "1m 5s" · "7s" · "2h 3m" as seconds.
fn seconds(s: &str) -> Option<u64> {
    let mut sum = 0;
    for w in s.split_whitespace() {
        let n: u64 = w[..w.len() - w.chars().last()?.len_utf8()].parse().ok()?;
        sum += n * match w.chars().last()? { 's' => 1, 'm' => 60, 'h' => 3600, _ => return None };
    }
    (!s.trim().is_empty()).then_some(sum)
}

/// "↓ 1.2k tokens" as a number.
fn tokens(s: &str) -> Option<u64> {
    let w = s.strip_suffix("tokens").or_else(|| s.strip_suffix("token"))?.trim().trim_start_matches(['↓', '↑', ' ']);
    let (n, times) = match w.chars().last()? { 'k' => (&w[..w.len() - 1], 1e3), 'm' => (&w[..w.len() - 1], 1e6), _ => (w, 1.0) };
    Some((n.parse::<f64>().ok()? * times) as u64)
}

/// The line of a running turn: "✢ Doodling… (7s · ↓ 434 tokens · thought for 1s)".
fn work(row: &str) -> Option<Value> {
    let t = row.trim_start();
    let mark = t.chars().next().filter(|c| MARKS.contains(*c))?;
    let rest = t[mark.len_utf8()..].strip_prefix(' ')?;
    let (word, tail) = rest.split_once('…')?;
    if word.is_empty() || word.chars().count() > 80 { return None; }
    let tail = tail.trim();
    let parts: Vec<&str> = tail.strip_prefix('(').map(|x| x.trim_end_matches(')').split(" · ").map(str::trim).collect()).unwrap_or_default();
    if parts.is_empty() && !tail.is_empty() { return None; }
    Some(json!({ "word": word, "secs": parts.iter().find_map(|p| seconds(p)), "tokens": parts.iter().find_map(|p| tokens(p)) }))
}

/// How far a row is indented, in characters.
fn indent(row: &str) -> usize { row.chars().take_while(|c| *c == ' ').count() }
/// What stands behind the arrow of a list. In a terminal Claude Code does not know - a console started outside of one, as a hidden session's is - it
/// draws `>` for `❯` and `√` for `✔`.
pub fn arrow(row: &str) -> Option<&str> { let t = row.trim_start(); t.strip_prefix('❯').or_else(|| t.strip_prefix('>').filter(|r| r.is_empty() || r.starts_with(' '))) }
/// The row without the mark of the answer chosen now, and whether it has it. `plain`: the mark is `>` on this screen.
fn chosen(row: &str, plain: bool) -> (bool, String) {
    let mark = if plain { '>' } else { '❯' };
    if arrow(row).is_some() && row.trim_start().starts_with(mark) { (true, row.replacen(mark, " ", 1)) } else { (false, row.to_string()) }
}
fn pick(on: bool, label: &str, tick: Option<bool>) -> Value { json!({ "label": label, "desc": "", "on": on, "tick": tick }) }

/// "2. [x] Label" as (number, ticked, label, the column the label starts at).
fn option(row: &str) -> Option<(usize, Option<bool>, String, usize)> {
    let (n, rest) = row.trim_start().split_once(". ")?;
    let n = n.parse().ok().filter(|_| n.len() <= 2)?;
    let tick = [("[ ]", false), ("☐", false), ("[x]", true), ("[✔]", true), ("[✓]", true), ("☒", true), ("☑", true), ("[√]", true), ("[×]", true)].iter().find(|(m, _)| rest.trim_start().starts_with(m));
    let label = tick.map_or(rest, |(m, _)| &rest.trim_start()[m.len()..]).trim();
    Some((n, tick.map(|t| t.1), label.to_string(), row.chars().count() - label.chars().count()))
}

const KEYS: [&str; 6] = ["esc to", "enter to", "to navigate", "tab to", "to select", "to confirm"];

/// Do these rows end with the line of keys of a question or a table, "enter to confirm · esc to cancel"? A narrow screen breaks it in two; the line of a turn
/// that says how it is stopped is none.
fn keys_last(rows: &[String]) -> bool {
    let Some(last) = rows.iter().rposition(|r| !r.trim().is_empty()).filter(|i| work(&rows[*i]).is_none()) else { return false };
    let t = rows[last.saturating_sub(1)..=last].join(" ").to_lowercase();
    t.contains('·') && KEYS.iter().any(|k| t.contains(k))
}
/// A table of Claude Code's own that our hand opens (tune.rs), by its heading; the rows are those that have the keys.
fn table(rows: &[String]) -> Option<&'static str> {
    let from = rows.iter().rposition(|r| edge(r)).map_or(0, |i| i + 1);
    let name = match rows[from..].iter().map(|r| r.trim()).find(|r| !r.is_empty())? { "Select model" => "model", "Effort" => "effort", _ => return None };
    keys_last(rows).then_some(name)
}
/// While a turn runs Claude Code draws a question or a table of its own over the box, and the box stands on under it, empty and deaf: what is typed falls into the table
/// (2.1.358; at rest it takes the place of the box). `top` = the upper line of the box. The answer is where it starts: its keys are the last row over the box, and the
/// cursor is not in the box.
fn over(p: &Pane, top: usize) -> Option<usize> {
    let end = p.rows[top + 1..].iter().position(|r| edge(r)).map_or(p.rows.len(), |i| top + 1 + i);
    if (top as i16 + 1..end as i16).contains(&p.cur.1) || !keys_last(&p.rows[..top]) { return None; }
    Some(p.rows[..top].iter().rposition(|r| edge(r)).map_or(0, |i| i + 1))
}

/// The question on the screen: its lines, and what can be picked, in the order the arrows walk. None = nothing there can be picked.
fn ask(rows: &[String], width: usize) -> Option<Value> {
    let rows = &rows[..rows.iter().rposition(|r| !r.trim().is_empty() && !rule(r))? + 1]; // a permission has a line below it too
    let from = rows.iter().rposition(|r| rule(r)).map_or(0, |i| i + 1);
    let (mut head, mut picks, mut keys, mut col): (Vec<String>, Vec<Value>, String, usize) = (vec![], vec![], String::new(), 0);
    let plain = !rows[from..].iter().any(|r| r.trim_start().starts_with('❯'));
    let mut list: Vec<(bool, String)> = rows[from..].iter().map(|r| chosen(r, plain)).collect();
    if plain && let Some(first) = list.iter().position(|(_, r)| option(r).is_some_and(|o| o.0 == 1)) { // a `>` above the answers quotes something
        for (l, r) in list[..first].iter_mut().zip(&rows[from..]) { *l = (false, r.clone()); }
    }
    let numbered = list.iter().any(|(_, r)| option(r).is_some_and(|o| o.0 == 1));
    let mark = list.iter().position(|(on, _)| *on).map(|i| indent(&list[i].1));
    let mut above = 0; // how long the framed row right above was
    for (on, row) in &list {
        let t = row.trim();
        if t.is_empty() || t.starts_with('╌') { above = 0; continue; }
        if let Some(f) = t.strip_prefix('│').filter(|_| picks.is_empty()).map(|f| f.strip_prefix(' ').unwrap_or(f)) { // the command, in a frame
            let word = f.len() - f.trim_start().len() + f.split_whitespace().next().unwrap_or("").chars().count();
            match head.last_mut().filter(|_| above > 0 && above + word + 3 > width) { // no room for its first word up there: one line, broken by the screen
                Some(h) => h.push_str(f),
                None => head.push(f.to_string()),
            }
            above = row.chars().count();
            continue;
        }
        above = 0;
        if t.contains('·') && KEYS.iter().any(|k| t.to_lowercase().contains(k)) { keys = t.to_string(); continue; }
        match option(row) {
            Some((n, tick, label, at)) if n == picks.len() + 1 => { col = at; picks.push(pick(*on, &label, tick)); }
            Some((1, tick, label, at)) => { // an earlier list was part of the question's own words
                head.extend(picks.drain(..).enumerate().map(|(i, p)| format!("{}. {}", i + 1, p["label"].as_str().unwrap_or(""))));
                col = at;
                picks.push(pick(*on, &label, tick));
            }
            _ if !numbered && (*on || Some(indent(row)) == mark) && !(picks.is_empty() && !*on && !below(&list, row)) => {
                if t.contains("   ") { return None; } // names with a value beside them: a table of settings, not answers
                picks.push(pick(*on, t, None));
            }
            _ if numbered && !picks.is_empty() && indent(row) < col => picks.push(pick(*on, t, None)), // a button under the answers: "Next"
            _ => match picks.last_mut() {
                Some(p) => { let d = format!("{} {t}", p["desc"].as_str().unwrap_or("")); p["desc"] = json!(d.trim()); }
                None => head.push(t.to_string()),
            },
        }
    }
    if picks.len() < 2 { return None; }
    let id = hash_of((&head, picks.iter().map(|p| p["label"].to_string()).collect::<Vec<_>>()));
    Some(json!({ "id": format!("{id:x}"), "lines": head, "picks": picks, "keys": keys }))
}
/// In a list with no numbers: is this row right above the chosen one, with no empty row between?
fn below(list: &[(bool, String)], row: &str) -> bool {
    let at = list.iter().position(|(_, r)| r == row).unwrap_or(0);
    list[at..].iter().take_while(|(_, r)| !r.trim().is_empty()).any(|(on, _)| *on)
}

/// The rows of the box from `first` on, up to its lower line, as what was typed: a row that ran to the edge goes on in the next one.
fn typed(p: &Pane, first: String, from: usize, end: usize) -> String {
    let mut text = first;
    for y in from..end {
        if p.rows[y - 1].chars().count() + 4 <= p.width { text.push('\n'); } else if !text.ends_with(' ') { text.push(' '); }
        text.push_str(p.rows[y].strip_prefix("  ").unwrap_or(&p.rows[y]));
    }
    text.trim_end().to_string()
}
/// A text of more rows than the screen has. In the plain look of Claude Code (tui "default") the box shows them all, so its upper line is out of sight and
/// what stands over the lower one is the end of the text; in the full-screen look the box has ten rows (hidden). What tells it from a question or the talk:
/// the cursor stands in it, every row is indented as the box does it, and right under the lower line comes the host's own, never a list of answers.
fn headless(p: &Pane) -> Option<(usize, String, u64)> {
    let end = p.rows.iter().rposition(|r| edge(r)).filter(|e| *e > 0 && (0..*e as i16).contains(&p.cur.1))?;
    let foot: Vec<&String> = p.rows[end + 1..].iter().filter(|r| !r.trim().is_empty()).collect();
    if foot.is_empty() || foot.len() > 4 || !p.rows[end + 1].starts_with("  ") || foot.iter().any(|r| r.contains('❯') || arrow(r).is_some()) { return None; }
    let whole = PROMPTS.contains(p.rows[0].chars().next().unwrap_or(' ')); // only the line itself is out of sight
    if !p.rows[whole as usize..end].iter().all(|r| r.trim().is_empty() || r.starts_with("  ")) { return None; }
    let first: String = if whole { p.rows[0].chars().skip(1).collect() } else { p.rows[0].clone() };
    Some((0, typed(p, first.trim_start().to_string(), 1, end), !whole as u64))
}

/// How many rows of a long text the box does not show: it shows ten, and says "─── ↑ 15 more ───" in the line above them, "↓" in the one under them.
fn hidden(rule: &str, way: char) -> u64 { rule.split_once(way).and_then(|(_, r)| r.trim_start().split_once(" more")?.0.parse().ok()).unwrap_or(0) }

/// The words typed and not sent: the row of the box's upper line, what the box shows, how many rows it does not. The box is the last pair of lines across
/// the screen with a prompt mark right under the upper one, or with rows hidden above it. They start in the first column; a line drawn in what was typed
/// stands two further in. A box taller than the screen has one line only (headless).
fn draft(p: &Pane) -> Option<(usize, String, u64)> {
    let rules: Vec<usize> = (0..p.rows.len()).filter(|i| edge(&p.rows[*i])).collect();
    for w in rules.windows(2).rev() {
        let (top, end) = (w[0], w[1]);
        let (over, more) = (hidden(&p.rows[top], '↑'), hidden(&p.rows[top], '↑') + hidden(&p.rows[end], '↓'));
        let Some(first) = p.rows.get(top + 1).filter(|_| end > top + 1).map(|r| r.trim_start()) else { continue };
        let mark = first.chars().next().unwrap_or(' '); // rows hidden above: the first one shown may be an empty one
        if over == 0 && !PROMPTS.contains(mark) { continue; }
        // the cursor right after the mark: the box is empty and what stands there is a hint of the host
        if end == top + 2 && p.cur.1 as usize == top + 1 && (p.cur.0 as usize) <= indent(&p.rows[top + 1]) + 2 { return Some((top, String::new(), more)); }
        let mut text = if over > 0 { first } else { first[mark.len_utf8()..].trim_start_matches([' ', '\u{a0}']) }.to_string();
        if mark == '!' && over == 0 { text.insert(0, '!'); }
        return Some((top, typed(p, text, top + 2, end), more));
    }
    headless(p)
}

/// What the session may do unasked, by the line under the box: "⏵⏵ auto mode on (shift+tab to cycle)" is "auto".
fn mode(rows: &[String]) -> Option<String> {
    rows.iter().find_map(|r| {
        let t = r.trim_start().strip_prefix("⏵⏵").or_else(|| r.trim_start().strip_prefix('⏸'))?.trim_start();
        let name = t.strip_suffix(" on").or_else(|| t.split_once(" on ").map(|x| x.0))?;
        Some(name.trim_end_matches(" mode").to_string())
    })
}

/// { busy, work, ask, table, box, draft, more, mode } and, for a screen that is neither at rest nor known, `raw`: its rows. `box` = what is typed goes into it.
pub fn read(p: &Pane) -> Value {
    let typed = draft(p);
    let under = typed.as_ref().and_then(|(top, ..)| mode(&p.rows[*top..]));
    let foot = p.rows.iter().rev().filter(|r| !r.trim().is_empty()).take(5).any(|r| r.contains("esc to interrupt"));
    let front = typed.as_ref().and_then(|(top, ..)| over(p, *top).map(|from| from..*top)); // what stands over the box and has the keys
    let above = front.as_ref().map(|r| r.start).or(typed.as_ref().map(|(top, ..)| *top)).unwrap_or(p.rows.len());
    let line = p.rows[above.saturating_sub(24)..above].iter().rev().find_map(|r| work(r));
    let busy = foot || line.as_ref().is_some_and(|w| !w["secs"].is_null());
    let rows = front.as_ref().map(|r| &p.rows[r.clone()]).or(typed.is_none().then_some(&p.rows[..]));
    let typed = if front.is_some() { None } else { typed };
    let ask = rows.and_then(|r| ask(r, p.width));
    let lost = typed.is_none() && ask.is_none() && !busy;
    json!({
        "busy": busy, "work": if busy { line } else { None }, "ask": ask, "table": rows.and_then(table), "box": typed.is_some(), "more": typed.as_ref().map_or(0, |t| t.2), "draft": typed.map(|t| t.1).unwrap_or_default(),
        "mode": under, "raw": if lost { json!(p.rows) } else { Value::Null },
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    /// A box of Claude Code as wide as the screen, with these rows in it and `over` more above them.
    fn boxed(over: u64, rows: &[&str]) -> Value {
        let top = if over > 0 { format!("{}─── ↑ {over} more ───", "─".repeat(60)) } else { "─".repeat(80) };
        let mut all = vec!["● an answer".to_string(), String::new(), top];
        all.extend(rows.iter().enumerate().map(|(i, r)| if i == 0 && over == 0 { format!("❯ {r}") } else if r.is_empty() { String::new() } else { format!("  {r}") }));
        let cur = (4, all.len() as i16 - 1);
        all.extend(["─".repeat(80), "  ⏵⏵ auto mode on (shift+tab to cycle)".to_string()]);
        read(&Pane { width: 80, rows: all, cur })
    }
    /// 30/12: a letter of eight rows was typed, not found in the box and wiped, again and again: the first row shown was the empty one over its words.
    #[test]
    fn a_long_text_stands_in_the_box_whatever_its_first_row_shown_holds() {
        let v = boxed(12, &["", "one", "two", "", "</end>"]);
        assert_eq!((&v["box"], &v["more"], v["draft"].as_str().unwrap().trim_start()), (&json!(true), &json!(12), "one\ntwo\n\n</end>"));
        let line = "─".repeat(24);
        assert_eq!(boxed(0, &["look at", &line, "what is it"])["draft"], format!("look at\n{line}\nwhat is it"));
        assert_eq!((&boxed(0, &["go on"])["draft"], &boxed(0, &["go on"])["more"]), (&json!("go on"), &json!(0)));
    }
    /// 30/12: the plain look shows every row of a long text, so its upper line was out of sight: a letter of 108 rows stood half typed in the box for good.
    #[test]
    fn a_text_taller_than_the_screen_is_known_by_its_end_and_a_question_is_never_taken_for_one() {
        let line = "─".repeat(80);
        let see = |rows: &[&str], cur: (i16, i16)| read(&Pane { width: 80, rows: rows.iter().map(|r| r.to_string()).collect(), cur });
        let foot = "  ⏵⏵ auto mode on (shift+tab to cycle)";
        let v = see(&["     1. one", "     2. two", "", "  </end>", &line, foot, ""], (8, 3));
        assert_eq!((&v["box"], &v["more"], &v["draft"], &v["ask"], &v["mode"]), (&json!(true), &json!(1), &json!("1. one\n   2. two\n\n</end>"), &Value::Null, &json!("auto")));
        let v = see(&["❯ go", "  on", &line, foot], (4, 1)); // the line alone is out of sight
        assert_eq!((&v["draft"], &v["more"]), (&json!("go\non"), &json!(0)));
        let v = see(&["", &line, foot, ""], (2, 0)); // nearly emptied: something may stand above
        assert_eq!((&v["box"], &v["draft"], &v["more"]), (&json!(true), &json!(""), &json!(1)));
        // the end of an answer, then a question: the cursor stands under all of it
        let asks = ["  words of the answer", "  and more of them", &line, " Do you want to proceed?", " ❯ 1. Yes", "   2. No", "", " Esc to cancel · Tab to amend"];
        for cur in [(0, 8), (3, 1)] { assert_eq!(see(&asks, cur)["box"], false); }
        assert_eq!(see(&asks, (0, 8))["ask"]["picks"].as_array().unwrap().len(), 2);
        assert_eq!(see(&["● words of an answer", "  and more of them", &line, foot], (3, 1))["box"], false);
        assert_eq!(see(&asks.map(|r| r.replace('❯', ">")).each_ref().map(|r| r.as_str()), (3, 1))["box"], false);
    }
    /// 02/01: a model was picked while the session worked. The table stood over the box, which was drawn on under it: every line typed after that fell into the table.
    /// The screens are those of Claude Code 2.1.358.
    #[test]
    fn what_stands_over_the_box_has_the_keys_and_the_box_is_none_then() {
        const MODEL: [&str; 11] = ["  Select model", "  Your pick is the default for new sessions. For other models, use --model.", "", "    1.  Default (recommended)  Opus 5.6 · For complex work and everyday tasks", "    3.  Fable 5.2              For your toughest challenges",
            "  ❯ 4.  Sonnet 5.6             Most efficient for simpler tasks", "    ▸   More models", "", "  ◐ Medium effort (default) ←/→ to adjust", "", "  ↑/↓ to navigate · s to use this session only · enter to save · esc to cancel"];
        const EFFORT: [&str; 8] = ["  Effort", "", "                    Faster                             Smarter", "                    ──────────▲───────────────────────────────      Ultracode  off", "                    low     medium     high     xhigh      max      tab to toggle", "",
            "                                   The default effort for this model", "  ←/→ to adjust · s to use this session only · enter to save · esc to cancel"];
        const SWITCH: [&str; 8] = ["  Switch model?", "  Your next response will be slower and use more tokens", "", "  This conversation is cached for the current model.", "", "  ❯ 1. Yes, switch to Sonnet 5.6", "    2. No, go back", "  enter to confirm · esc to cancel"];
        const WORKS: [&str; 2] = ["● PowerShell(Start-Sleep -Seconds 40)", "✢ Leavening… (22s · ↓ 499 tokens)"];
        const OVER: [&str; 2] = ["● done", "✻ Churned for 4m 53s · done 12:09 PM"];
        let line = "─".repeat(100);
        // `on` = the row of the front the cursor stands in; None = under all of it, as the table of the effort leaves it; the box itself when it is the front's length
        let see = |before: &[&str], front: &[&str], on: Option<(i16, usize)>, boxed: bool| {
            let mut rows: Vec<String> = before.iter().map(|r| r.to_string()).chain([line.clone()]).chain(front.iter().map(|r| r.to_string())).collect();
            if boxed { rows.extend([String::new(), line.clone(), "❯".into(), line.clone(), "  ⏵⏵ bypass permissions on".into()]); }
            let cur = on.map_or((0, rows.len() as i16), |(x, y)| (x, (before.len() + 1 + y) as i16));
            read(&Pane { width: 120, rows, cur })
        };
        for boxed in [true, false] { // over the box while it works, in place of it at rest
            let v = see(&WORKS, &MODEL, Some((2, 5)), boxed);
            assert_eq!((&v["box"], &v["table"], &v["busy"], &v["draft"], v["ask"].is_null()), (&json!(false), &json!("model"), &json!(true), &json!(""), false), "box drawn: {boxed}");
            let v = see(&WORKS, &EFFORT, None, boxed);
            assert_eq!((&v["box"], &v["table"], &v["busy"], &v["ask"], &v["raw"]), (&json!(false), &json!("effort"), &json!(true), &Value::Null, &Value::Null), "box drawn: {boxed}");
            let v = see(&WORKS, &SWITCH, Some((2, 5)), boxed);
            assert_eq!((&v["box"], &v["table"], v["ask"]["picks"].as_array().unwrap().len(), &v["ask"]["lines"][0]), (&json!(false), &Value::Null, 2, &json!("Switch model?")), "box drawn: {boxed}");
        }
        assert_eq!(see(&WORKS, &MODEL, Some((2, 5)), true)["mode"], "bypass permissions");
        // the turn ended under the open table, as the person found it; the row the arrow stood in was drawn over by the keys that fell into it
        let found: Vec<&str> = MODEL.iter().map(|r| if r.starts_with("  ❯") { "  ❯❯❯❯❯❯❯❯❯❯ 5.5 √             For complex work and everyday tasks" } else { *r }).collect();
        let v = see(&OVER, &found, Some((12, 5)), true);
        assert_eq!((&v["box"], &v["table"], &v["busy"]), (&json!(false), &json!("model"), &json!(false)));
        // a narrow screen breaks the line of keys
        let narrow: Vec<&str> = MODEL[..10].iter().copied().chain(["  ↑/↓ to navigate · s to use this session only · enter to save · esc", "  to cancel"]).collect();
        assert_eq!(see(&OVER, &narrow, Some((2, 5)), true)["table"], "model");
        // an answer that quotes the table: the cursor stands in the box, and the box is one
        let v = see(&OVER, &MODEL, Some((2, MODEL.len() + 2)), true);
        assert_eq!((&v["box"], &v["table"], &v["ask"]), (&json!(true), &Value::Null, &Value::Null));
        // a screen half drawn: the cursor is on its way, no line of keys stands over the box
        assert_eq!(see(&OVER, &["● an answer"], Some((4, 0)), true)["box"], true);
        assert_eq!(see(&OVER, &["✢ Doodling… (7s · ↓ 434 tokens · esc to interrupt)"], Some((4, 0)), true)["box"], true);
    }
    /// Every session opened by the machine drew `>`, no row was known as the chosen one, so no question and no table could be walked.
    #[test]
    fn the_arrow_of_a_plain_terminal_is_an_arrow_and_a_quote_is_not() {
        let line = "─".repeat(80);
        let on = |rows: &[&str]| read(&Pane { width: 80, rows: rows.iter().map(|r| r.to_string()).collect(), cur: (0, rows.len() as i16) })["ask"].clone();
        let at = |v: &Value| v["picks"].as_array().unwrap().iter().map(|p| (p["label"].as_str().unwrap().to_string(), p["on"] == true)).collect::<Vec<_>>();
        let v = on(&[&line, "  Switch model?", "  > quoted", "", "    1. Yes, switch to Fable 5.2", "  > 2. No, go back", "", " enter to confirm · esc to cancel"]);
        assert_eq!(at(&v), [("Yes, switch to Fable 5.2".to_string(), false), ("No, go back".to_string(), true)]);
        assert_eq!(v["lines"], json!(["Switch model?", "> quoted"]));
        let v = on(&[&line, "  Pick some", "  ❯ 1. [✔] > one", "    2. [ ] two", " enter to select · esc to cancel"]);
        assert_eq!(at(&v), [("> one".to_string(), true), ("two".to_string(), false)]);
        let v = on(&[&line, "  Pick some", "  > 1. [√] one", "    2. [ ] two", " enter to select · esc to cancel"]);
        assert_eq!((&v["picks"][0]["tick"], &v["picks"][0]["on"], &v["picks"][1]["tick"]), (&json!(true), &json!(true), &json!(false)));
        let v = on(&[&line, "  Trust it?", "  > Yes", "    No", " enter to confirm · esc to cancel"]);
        assert_eq!(at(&v), [("Yes".to_string(), true), ("No".to_string(), false)]);
    }
}
