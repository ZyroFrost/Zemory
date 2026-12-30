//! How a session is opened in a hidden console: the words it is started with, and the one question Claude Code asks in a folder it never saw
//! (plan 45 §4a, §6f).
use crate::{live::{Live, Register}, talk::{ENTER, Talk, no}, win};
use serde_json::{Value, json};
use std::{path::Path, thread::sleep, time::{Duration, Instant}};

/// One word of a command line, quoted the way a Windows program takes it apart again.
fn quoted(s: &str) -> String {
    let (mut out, mut back) = (String::from("\""), 0);
    for c in s.chars() {
        if c == '"' { out.push_str(&"\\".repeat(back + 1)); }
        back = if c == '\\' { back + 1 } else { 0 };
        out.push(c);
    }
    out + &"\\".repeat(back) + "\""
}
/// What a session is started with when an agent opens it for another repo: its name, its first message, and no prompt nobody would see. `trust`: a
/// folder it never saw is taken as trusted, for the first session of a repo the person wrote to. `run`: { model, effort, mode } it had when it was
/// closed, which Claude Code itself forgets.
#[derive(Default)]
pub struct Start<'a> { pub name: &'a str, pub say: &'a str, pub bypass: bool, pub trust: bool, pub run: Value }
impl Start<'_> {
    pub(crate) fn words(&self) -> String {
        let mut out = String::new();
        // one plain word each: nothing in them can end the word and start another
        let plain = |k: &str| self.run[k].as_str().filter(|v| v.starts_with(|c: char| c.is_ascii_alphanumeric()) && v.chars().all(|c| c.is_ascii_alphanumeric() || ".-_".contains(c)));
        for (k, flag) in [("model", "--model"), ("effort", "--effort")] { if let Some(v) = plain(k) { out += &format!(" {flag} {v}"); } }
        if let Some(m) = if self.bypass { Some("bypassPermissions") } else { plain("mode") } { out += &format!(" --permission-mode {m}"); }
        if !self.name.is_empty() { out += &format!(" --name {}", quoted(self.name)); }
        if !self.say.is_empty() { out += &format!(" {}", quoted(self.say)); }
        out
    }
}

impl Talk {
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
        // one opened in this folder before that still asks something is no session yet, and one more beside it would ask the same
        let asks = |p: &u32| Register::now(&self.home, *p).is_none() && self.eye.look(*p).is_ok_and(|v| !v["ask"].is_null());
        let pid = match self.keep.own_in(cwd).into_iter().find(asks) {
            Some(p) if resume.is_none() && start.say.is_empty() => p,
            Some(p) => return Err(self.shown(p)),
            None => {
                let p = win::open_hidden(cwd, &line, 140, 50, of_session).map_err(|e| json!({ "ok": false, "why": "open", "error": e }))?;
                self.keep.hold(p, cwd);
                p
            }
        };
        let end = Instant::now() + Duration::from_secs(20);
        while Instant::now() < end {
            if let Some(l) = Register::now(&self.home, pid) { return Ok(l); }
            if win::started(pid).is_none() { return Err(no("died")); }
            // it asks something before it is a session: in a folder it never saw, whether that one is trusted
            if let Ok(v) = self.eye.look(pid) && !v["ask"].is_null() && !(start.trust && self.trusts(pid, &v)) { break; }
            sleep(Duration::from_millis(100));
        }
        Err(self.shown(pid))
    }
    /// Puts the window of a session that asks something on the person's screen.
    fn shown(&self, pid: u32) -> Value { let _ = self.eye.ask(json!({ "op": "window", "pid": pid, "show": true })); no("window") }
    /// Says yes to "Trust this folder?"; false = the screen asks something else, which is the person's to answer.
    fn trusts(&self, pid: u32, v: &Value) -> bool {
        let (Some(yes), Some(_hand)) = (folder_yes(&v["ask"]), self.hand(pid)) else { return false };
        if self.walk(pid, v, yes) { self.key(pid, ENTER); self.until(pid, 2000, |n| n["ask"]["id"] != v["ask"]["id"]); } // the question itself is gone: the walk alone changed its mark
        true
    }
}
/// Which answer trusts the folder, where that alone is asked: the same words stand in questions about files from outside, every worktree, the home folder.
fn folder_yes(ask: &Value) -> Option<usize> {
    if !["Trust this folder?", "Trust this repository?"].contains(&ask["lines"][0].as_str()?.trim()) { return None; }
    ask["picks"].as_array()?.iter().position(|p| p["label"].as_str().is_some_and(|l| l.starts_with("Yes, I trust this") && !l.contains("home folder")))
}

#[cfg(test)]
mod tests {
    use super::*;
    /// The questions as Claude Code 2.1.358 words them.
    #[test]
    fn the_folder_alone_is_trusted_for_the_person() {
        let ask = |line: &str, yes: &str| json!({ "lines": [line, "Only use Claude Code with files you trust"], "picks": [{ "label": "No, exit" }, { "label": yes }] });
        assert_eq!(folder_yes(&ask("Trust this folder?", "Yes, I trust this folder")), Some(1));
        for (line, yes) in [("Allow external CLAUDE.md file imports?", "Yes, allow external imports"), ("Trust every worktree listed in this folder, now or later?", "Yes, trust every listed worktree"),
            ("Trust this repository and your home folder?", "Yes, I trust this repository and my home folder")] { assert_eq!(folder_yes(&ask(line, yes)), None, "{line}"); }
    }
    #[test]
    fn a_first_message_stays_one_word_of_the_line() {
        assert_eq!(quoted(r"C:\a b\"), r#""C:\a b\\""#);
        assert_eq!(quoted(r#"say "x""#), r#""say \"x\"""#);
        let s = Start { name: "Shop_Claude_1-2-2026", say: "do it, then report", bypass: true, ..Start::default() };
        assert_eq!(s.words(), r#" --permission-mode bypassPermissions --name "Shop_Claude_1-2-2026" "do it, then report""#);
    }
    #[test]
    fn a_session_is_opened_again_with_what_it_had() {
        let words = |bypass: bool, run: Value| Start { bypass, run, ..Start::default() }.words();
        assert_eq!(words(false, json!({ "model": "claude-opus-4-6", "effort": "high", "mode": "acceptEdits" })), " --model claude-opus-4-6 --effort high --permission-mode acceptEdits");
        assert_eq!(words(true, json!({ "model": "claude-opus-4-6", "mode": "plan" })), " --model claude-opus-4-6 --permission-mode bypassPermissions");
        assert_eq!(words(false, json!({ "model": "x --name y", "effort": "--print", "mode": "a\"b" })), "", "a value of more than one word is left out");
        assert_eq!(words(false, Value::Null), "");
    }
}
