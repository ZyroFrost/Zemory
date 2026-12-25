//! What must outlive this program, in chat.db: the sessions it opened in hidden consoles, and the lines on their way into a session. A new
//! zemory-chat reads both and goes on; a line sent twice with the same mark is typed once.
use crate::{db::Db, win};
use serde_json::{Value, json};
use std::{path::Path, time::{SystemTime, UNIX_EPOCH}};

pub struct Keep { db: Db }
pub fn now_ms() -> u64 { SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64) }
/// A line on its way. `state`: `new` (nothing typed) · `typing` (its keys were sent) · `sent` · `ram` (waits for room to open its session) ·
/// `back` (given back to the person). `open`: what to do when the session is closed - `resume` it, open a `new` one, or nothing.
#[derive(Clone, Default)]
pub struct Line { pub client: String, pub session: String, pub text: String, pub state: String, pub open: String, pub at: u64 }

impl Keep {
    pub fn open(file: &Path) -> Result<Keep, String> {
        let db = Db::open(file)?;
        db.rows("CREATE TABLE IF NOT EXISTS own(pid TEXT PRIMARY KEY, made TEXT NOT NULL, cwd TEXT NOT NULL, used TEXT NOT NULL)", &[])?;
        db.rows("CREATE TABLE IF NOT EXISTS outbox(client TEXT PRIMARY KEY, session TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL, open TEXT NOT NULL, at TEXT NOT NULL)", &[])?;
        db.rows("DELETE FROM outbox WHERE CAST(at AS INTEGER) < CAST(? AS INTEGER)", &[&(now_ms() - 7 * 86_400_000).to_string()])?;
        Ok(Keep { db })
    }
    pub fn hold(&self, pid: u32, cwd: &str) {
        let made = win::started(pid).unwrap_or(0).to_string();
        let _ = self.db.rows("INSERT OR REPLACE INTO own VALUES(?, ?, ?, ?)", &[&pid.to_string(), &made, cwd, &now_ms().to_string()]);
    }
    pub fn used(&self, pid: u32) { let _ = self.db.rows("UPDATE own SET used = ? WHERE pid = ?", &[&now_ms().to_string(), &pid.to_string()]); }
    /// The hidden sessions that still run, each with the time it was last written to; one that ended is forgotten.
    pub fn own(&self) -> Vec<(u32, u64)> {
        let mut out = vec![];
        for r in self.db.rows("SELECT pid, made, used FROM own", &[]).unwrap_or_default() {
            let (pid, made, used) = (r[0].parse().unwrap_or(0), r[1].parse().unwrap_or(0), r[2].parse().unwrap_or(0));
            if win::started(pid) == Some(made) { out.push((pid, used)); } else { let _ = self.db.rows("DELETE FROM own WHERE pid = ?", &[&r[0]]); }
        }
        out
    }
    fn lines(&self, tail: &str, values: &[&str]) -> Vec<Line> {
        let rows = self.db.rows(&format!("SELECT client, session, text, state, open, at FROM outbox {tail}"), values).unwrap_or_default();
        rows.into_iter().map(|r| {
            let mut r = r.into_iter();
            let mut s = || r.next().unwrap_or_default();
            Line { client: s(), session: s(), text: s(), state: s(), open: s(), at: s().parse().unwrap_or(0) }
        }).collect()
    }
    /// Takes a line in. The answer is what is already known of its mark: None = it is new, or was given back and is tried again.
    pub fn take(&self, l: &Line) -> Result<Option<Line>, String> {
        if let Some(old) = self.lines("WHERE client = ?", &[&l.client]).pop().filter(|o| o.state != "back") { return Ok(Some(old)); }
        self.db.rows("INSERT OR REPLACE INTO outbox VALUES(?, ?, ?, 'new', ?, ?)", &[&l.client, &l.session, &l.text, &l.open, &now_ms().to_string()]).map(|_| None)
    }
    /// The lines that wait for room, oldest first.
    pub fn waiting(&self) -> Vec<Line> { self.lines("WHERE state = 'ram' ORDER BY CAST(at AS INTEGER)", &[]) }
    /// The same for the page.
    pub fn waits(&self) -> Value { json!(self.waiting().iter().map(|l| json!({ "client": l.client, "session": l.session, "text": l.text, "at": l.at })).collect::<Vec<_>>()) }
    pub fn state(&self, client: &str) -> String { self.lines("WHERE client = ?", &[client]).pop().map(|l| l.state).unwrap_or_default() }
    pub fn mark(&self, client: &str, state: &str) { let _ = self.db.rows("UPDATE outbox SET state = ? WHERE client = ?", &[state, client]); }
    /// The lines the last zemory-chat left half way, from the last ten minutes; older ones are given up.
    pub fn half_way(&self) -> Vec<Line> { self.lines("WHERE state IN ('new', 'typing') AND CAST(at AS INTEGER) > CAST(? AS INTEGER)", &[&(now_ms() - 600_000).to_string()]) }
}
