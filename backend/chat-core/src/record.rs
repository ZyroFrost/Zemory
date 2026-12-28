//! The words of a talk, from the record Claude Code writes: the end of it when a page opens the talk, then each line as it lands. Handed on in
//! the shape Global Memory keeps them ("[tool_use:Bash]" for a step), so the page reads both the same way.
use serde_json::{Value, json};
use std::{fs::{self, File}, io::{Read, Seek, SeekFrom}, path::{Path, PathBuf}};

pub(crate) const START: u64 = 256 * 1024;

/// The record of a session: under the folder named after its repo, or wherever it is.
pub fn file_of(home: &Path, cwd: &str, session: &str) -> Option<PathBuf> {
    let (all, name) = (home.join("projects"), format!("{session}.jsonl"));
    let near = all.join(cwd.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect::<String>()).join(&name);
    if near.exists() { return Some(near); }
    fs::read_dir(all).ok()?.flatten().map(|d| d.path().join(&name)).find(|f| f.exists())
}

/// The folder a session works in, by the newest line of its record that names one.
pub fn cwd_of(file: &Path) -> Option<String> {
    let mut end = vec![];
    let len = fs::metadata(file).ok()?.len();
    File::open(file).and_then(|mut f| { f.seek(SeekFrom::Start(len.saturating_sub(START)))?; f.read_to_end(&mut end) }).ok()?;
    let text = String::from_utf8_lossy(&end);
    text.lines().rev().filter(|l| l.contains("\"cwd\"")).find_map(|l| serde_json::from_str::<Value>(l).ok()?["cwd"].as_str().map(str::to_string))
}

pub struct Tail { file: PathBuf, at: u64, rest: Vec<u8>, cut: bool }
impl Tail {
    pub fn new(file: PathBuf) -> Tail { Tail::back(file, START) }
    /// The same from `bytes` before the end.
    pub fn back(file: PathBuf, bytes: u64) -> Tail {
        let len = fs::metadata(&file).map_or(0, |m| m.len());
        Tail { file, at: len.saturating_sub(bytes), rest: vec![], cut: len > bytes }
    }
    /// The messages written since the last look.
    pub fn read(&mut self) -> Vec<Value> {
        let len = fs::metadata(&self.file).map_or(0, |m| m.len());
        if len < self.at { *self = Tail::new(self.file.clone()); }
        if len <= self.at { return vec![]; }
        let mut part = vec![];
        let Ok(n) = File::open(&self.file).and_then(|mut f| { f.seek(SeekFrom::Start(self.at))?; f.take(len - self.at).read_to_end(&mut part) }) else { return vec![] };
        self.at += n as u64;
        self.rest.extend(part);
        let Some(end) = self.rest.iter().rposition(|b| *b == b'\n') else { return vec![] }; // a line still being written waits
        let whole: Vec<u8> = self.rest.drain(..=end).collect();
        let skip = std::mem::take(&mut self.cut) as usize; // the first line of a part is cut
        whole.split(|b| *b == b'\n').skip(skip).filter_map(|l| message(&String::from_utf8_lossy(l))).collect()
    }
}

/// One line of the record as { role, content, timestamp, uuid }; None when it is no message of the talk.
pub fn message(line: &str) -> Option<Value> {
    if !["\"type\":\"user\"", "\"type\":\"assistant\"", "\"queued_command\""].iter().any(|k| line.contains(k)) { return None; }
    let o: Value = serde_json::from_str(line).ok()?;
    let yes = |k: &str| o[k] == json!(true);
    if yes("isSidechain") || yes("isMeta") || yes("isCompactSummary") { return None; }
    let (role, text) = match o["type"].as_str()? {
        "attachment" if o["attachment"]["type"] == "queued_command" => ("user", o["attachment"]["prompt"].as_str()?.to_string()), // written while the agent worked
        "user" => ("user", words(&o["message"]["content"])),
        "assistant" => ("assistant", words(&o["message"]["content"])),
        _ => return None,
    };
    (!text.trim().is_empty()).then(|| json!({ "role": role, "content": text, "timestamp": o["timestamp"], "uuid": o["uuid"], "at": o["timestamp"].as_str().and_then(millis) }))
}
/// "2026-12-25T18:09:11.225Z" as milliseconds since 1970.
fn millis(s: &str) -> Option<u64> {
    let n = |a: usize, b: usize| s.get(a..b)?.parse::<i64>().ok();
    let (y, m, d) = (n(0, 4)? - (n(5, 7)? <= 2) as i64, n(5, 7)?, n(8, 10)?);
    let days = y * 365 + y / 4 - y / 100 + y / 400 + (153 * ((m + 9) % 12) + 2) / 5 + d - 1 - 719_468;
    u64::try_from(((days * 24 + n(11, 13)?) * 60 + n(14, 16)?) * 60_000 + n(17, 19)? * 1000 + n(20, 23).unwrap_or(0)).ok()
}
fn words(c: &Value) -> String {
    if let Some(s) = c.as_str() { return s.to_string(); }
    let part = |b: &Value| match b["type"].as_str()? {
        "text" => b["text"].as_str().map(str::to_string),
        "tool_use" => Some(format!("[tool_use:{}] ", b["name"].as_str().unwrap_or("?"))),
        "tool_result" => Some("[tool_result] ".to_string()),
        _ => None,
    };
    c.as_array().map(|a| a.iter().filter_map(part).collect::<Vec<_>>().join("\n")).unwrap_or_default()
}
