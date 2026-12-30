//! Where a line of the page ended up: the message it became in the record of its session. A line written while the agent works lands there
//! late, so it is looked for on every round of the watch, not while the page waits for its answer. What is found is kept in chat.db and told to
//! the page and the daemon, which know from it which message was typed where.
use crate::{hub::Hub, keep::{Keep, Line, now_ms}, record::{self, START, Tail}};
use serde_json::{Value, json};
use std::{collections::HashMap, path::Path};

const BACK: u64 = 8 * 1024 * 1024; // how far a record is read back for a line sent before this program started

/// A text by its letters and digits alone: a screen breaks lines and drops spaces where it likes.
pub(crate) fn letters(s: &str) -> String { s.chars().filter(|c| c.is_alphanumeric()).collect() }
/// Without the marks Claude Code and the page put around pasted words. Those of the page stand in the record with a backslash after their `<`.
fn bare(s: &str) -> String {
    let (mut out, mut rest) = (String::new(), s);
    while let Some(i) = ["<pasted_content", "</pasted_content", "<\\pasted_content", "<\\/pasted_content"].iter().filter_map(|k| rest.find(k)).min() {
        let Some(end) = rest[i..].find('>') else { break };
        out.push_str(&rest[..i]);
        rest = &rest[i + end + 1..];
    }
    out + rest
}
/// Is this message of a record the line the person wrote on the page?
pub(crate) fn is_line(m: &Value, l: &Line) -> bool {
    let (a, b) = (bare(m["content"].as_str().unwrap_or("")), bare(&l.text));
    let (x, y) = (letters(&a), letters(&b));
    m["role"] == "user" && x == y && (!x.is_empty() || a.trim() == b.trim()) && m["at"].as_u64().is_none_or(|t| t + 2000 > l.at)
}
/// Pairs lines with messages, both oldest first; a message is given to one line only, so two lines with the same words get one each.
fn pair(lines: &[&Line], msgs: &[Value], taken: &mut Vec<String>) -> Vec<(String, String)> {
    let mut out = vec![];
    for l in lines {
        let hit = msgs.iter().filter(|m| is_line(m, l)).filter_map(|m| m["uuid"].as_str()).find(|u| !taken.iter().any(|t| t == u));
        if let Some(u) = hit { taken.push(u.into()); out.push((l.client.clone(), u.into())); }
    }
    out
}
fn told(l: &Line, uuid: &str) -> Value { json!({ "client": l.client, "session": l.session, "uuid": uuid, "place": l.place, "at": l.at }) }

#[derive(Default)]
pub struct Land { tails: HashMap<String, Tail> }
impl Land {
    /// Tells again what was found before this program started.
    pub fn start(keep: &Keep, hub: &Hub) -> Land {
        for l in keep.landed() { hub.landed(told(&l, &l.uuid)); }
        Land::default()
    }
    /// Is a line still looked for? Then every round looks.
    pub fn waits(&self) -> bool { !self.tails.is_empty() }
    pub fn round(&mut self, home: &Path, keep: &Keep, hub: &Hub) {
        let (want, mut found) = (keep.missing(), false);
        self.tails.retain(|s, _| want.iter().any(|l| l.session == *s));
        for l in &want {
            if self.tails.contains_key(&l.session) { continue; }
            let Some(f) = record::file_of(home, "", &l.session) else { continue };
            self.tails.insert(l.session.clone(), Tail::back(f, if now_ms() < l.at + 60_000 { START } else { BACK }));
        }
        for (s, tail) in &mut self.tails {
            let msgs = tail.read();
            if msgs.is_empty() { continue; }
            let lines: Vec<&Line> = want.iter().filter(|l| l.session == *s).collect();
            let mut taken = keep.landed().into_iter().filter(|l| l.session == *s).map(|l| l.uuid).collect();
            for (client, uuid) in pair(&lines, &msgs, &mut taken) {
                keep.land(&client, &uuid);
                found = true;
                if let Some(l) = lines.iter().find(|l| l.client == client) { hub.landed(told(l, &uuid)); }
            }
        }
        if found { hub.waits(keep.waits()); }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Two lines with the same words, one of them pasted, written a moment apart; the same words said years before are neither.
    #[test]
    fn a_line_finds_its_own_message() {
        let dir = std::env::temp_dir().join(format!("_scratch_zchat-land-{}-{}", std::process::id(), now_ms()));
        let record = dir.join("projects").join("repo");
        std::fs::create_dir_all(&record).unwrap();
        let (keep, hub) = (Keep::open(&dir.join("chat.db")).unwrap(), Hub::new("t".into()));
        for c in ["one", "two"] {
            keep.take(&Line { client: c.into(), session: "s".into(), text: "go on".into(), place: "page".into(), ..Default::default() }).unwrap();
            keep.mark(c, "sent");
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        let mut land = Land::start(&keep, &hub);
        let row = |uuid: &str, at: &str, text: &str| json!({ "type": "user", "uuid": uuid, "timestamp": at, "message": { "content": text } }).to_string() + "\n";
        let first = row("old", "2020-01-01T00:00:00.000Z", "go on") + &row("a", "2099-01-01T00:00:00.000Z", "go on");
        std::fs::write(record.join("s.jsonl"), &first).unwrap();
        land.round(&dir, &keep, &hub);
        assert_eq!(keep.landed().iter().map(|l| (l.client.as_str(), l.uuid.as_str())).collect::<Vec<_>>(), [("one", "a")]);
        // the second one waited its turn while the agent worked: it lands later and is found then
        let late = row("b", "2099-01-01T00:00:09.000Z", "<\\pasted_content>\ngo on\n<\\/pasted_content>");
        std::fs::write(record.join("s.jsonl"), first + &late).unwrap();
        land.round(&dir, &keep, &hub);
        assert_eq!(keep.landed().iter().map(|l| (l.client.as_str(), l.uuid.as_str())).collect::<Vec<_>>(), [("one", "a"), ("two", "b")]);
        assert!(keep.missing().is_empty());
        let r = hub.since(0, &[], std::time::Duration::ZERO);
        assert_eq!(r["landed"].as_array().unwrap().len(), 2);
        assert_eq!(r["landed"][1]["place"], "page");
        drop(keep);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
