//! The sessions open on this machine, from Claude Code's own register (<claude home>/sessions/<pid>.json). A file outlives its process, and
//! a process id is used again, so the time the process started is compared too.
use crate::win;
use serde_json::Value;
use std::{collections::HashMap, fs, path::{Path, PathBuf}, time::SystemTime};

/// `since`: when its state last changed; `born`: when this talk began in its process, by a start or a /clear; `version`: of the Claude Code that runs it.
#[derive(Clone, PartialEq, Debug)]
pub struct Live { pub pid: u32, pub made: u64, pub session: String, pub cwd: String, pub name: String, pub status: String, pub since: u64, pub born: u64, pub cli: bool, pub version: String }
impl Live {
    pub fn repo(&self) -> &str { self.cwd.trim_end_matches(['\\', '/']).rsplit(['\\', '/']).next().unwrap_or("") }
}

pub struct Register { dir: PathBuf, seen: HashMap<PathBuf, (SystemTime, Live)> }

fn read(file: &Path) -> Option<Live> {
    let v: Value = serde_json::from_str(&fs::read_to_string(file).ok()?).ok()?;
    let word = |k: &str| v[k].as_str().unwrap_or("").to_string();
    Some(Live {
        pid: v["pid"].as_u64()? as u32, made: word("procStart").parse().unwrap_or(0), session: Some(word("sessionId")).filter(|s| !s.is_empty())?, cwd: word("cwd"), name: word("name"),
        status: word("status"), since: v["statusUpdatedAt"].as_u64().or(v["updatedAt"].as_u64()).unwrap_or(0), born: v["sessionSince"].as_u64().or(v["startedAt"].as_u64()).unwrap_or(0), cli: word("entrypoint") == "cli", version: word("version"),
    })
}
/// Does the process this file speaks of run now?
fn runs(l: &Live) -> bool { win::started(l.pid).is_some_and(|m| l.made == 0 || m.abs_diff(l.made) < 20_000_000) } // within 2 s

impl Register {
    pub fn new(home: &Path) -> Register { Register { dir: home.join("sessions"), seen: HashMap::new() } }
    pub fn list(&mut self) -> Vec<Live> {
        let mut out = vec![];
        let Ok(files) = fs::read_dir(&self.dir) else { return out };
        for f in files.flatten().filter(|f| f.path().extension().is_some_and(|x| x == "json")) {
            let (path, at) = (f.path(), f.metadata().and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH));
            if self.seen.get(&path).is_none_or(|(t, _)| *t != at) {
                match read(&path) { Some(l) => { self.seen.insert(path.clone(), (at, l)); } None => continue } // a file being written: the next look reads it
            }
            if let Some((_, l)) = self.seen.get(&path) && runs(l) { out.push(l.clone()); }
        }
        out
    }
    /// The session a process holds this very moment, read from the disk again: asked right before anything is typed.
    pub fn now(home: &Path, pid: u32) -> Option<Live> { read(&home.join("sessions").join(format!("{pid}.json"))).filter(runs) }
    /// The process that holds a session.
    pub fn find(home: &Path, session: &str) -> Option<Live> { Register::new(home).list().into_iter().find(|l| l.session == session) }
}
