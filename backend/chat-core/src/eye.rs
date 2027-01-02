//! The eye: a small child process that attaches to the console of one session at a time, reads its screen or types into it, and leaves. A
//! person who closes a terminal at that moment ends the eye with it; the program that owns it opens another and goes on.
//! One question a line in, one answer a line out: look · keys · window · close.
use crate::{screen::{self, Pane, hash_of}, win};
use serde_json::{Value, json};
use std::{collections::HashMap, io::{BufRead, BufReader, Write}, process::{Child, Command, Stdio}, sync::{Mutex, mpsc}, time::Duration};

fn pane(rows: Vec<Vec<win::Cell>>, cur: (i16, i16)) -> Pane {
    let width = rows.first().map_or(0, |r| r.len());
    let text = |row: &Vec<win::Cell>| {
        // the second half of a wide character repeats it; the mark of a chosen answer comes back as 0x0F while its row is drawn again
        let cells: Vec<u16> = row.iter().filter(|c| c.attr & 0x0200 == 0).map(|c| match c.ch { 0 => 32, 0x0F => '❯' as u16, x => x }).collect();
        String::from_utf16_lossy(&cells).trim_end().to_string()
    };
    Pane { width, rows: rows.iter().map(text).collect(), cur }
}

/// What the eye says when a question came up under its hands: the rest of the text would have answered it.
pub const ASKS: &str = "asking";

fn answer(q: &Value, last: &mut HashMap<u32, u64>) -> Result<Value, String> {
    let pid = q["pid"].as_u64().unwrap_or(0) as u32;
    let console = win::Console::of(pid)?;
    match q["op"].as_str().unwrap_or("") {
        "look" => {
            let unread = if q["fresh"] == json!(true) { console.unread() } else { 0 }; // before the screen: what is read later is drawn later
            let (rows, cur) = console.screen()?;
            let shown = console.window(None);
            drop(console);
            let sum = hash_of((shown, rows.iter().flatten().map(|c| (c.ch, c.attr & 0x0F)).collect::<Vec<_>>()));
            if q["fresh"] != json!(true) { // the round alone keeps the memory: a look in between must not hide a change from it
                if last.insert(pid, sum) == Some(sum) && q["again"] != json!(true) { return Ok(json!({ "same": true })); }
            }
            let p = pane(rows, cur);
            let mut v = screen::read(&p);
            v["shown"] = json!(shown);
            v["unread"] = json!(unread);
            if q["rows"] == json!(true) { v["rows"] = json!(p.rows); v["cur"] = json!([p.cur.0, p.cur.1]); }
            Ok(v)
        }
        "keys" => { // `text` is typed as characters; `vk` is one key, with its character when it has one
            let mut keys = vec![];
            if let Some(t) = q["text"].as_str() { keys.extend(t.encode_utf16().flat_map(|c| win::key(c, 0))); }
            if let Some(vk) = q["vk"].as_u64() { keys.extend(win::key(q["ch"].as_u64().unwrap_or(0) as u16, vk as u16)); }
            let now = |k: &str| console.screen().map_or(Value::Null, |(rows, cur)| screen::read(&pane(rows, cur))[k].clone());
            for (wanted, k) in [("boxed", "box"), ("table", "table")] { if !q[wanted].is_null() && now(k) != q[wanted] { return Err(ASKS.into()); } }
            let asks = || !now("ask").is_null();
            console.press(&keys, || !(asks() && { std::thread::sleep(Duration::from_millis(60)); asks() })).map_err(|e| e.unwrap_or(ASKS.into()))?;
            Ok(json!({}))
        }
        "window" => Ok(json!({ "shown": console.window(q["show"].as_bool()) })),
        "close" => { console.close(); Ok(json!({})) }
        x => Err(format!("unknown question {x}")),
    }
}

/// The child's whole life: it ends when the one that opened it closes the line.
pub fn serve() {
    let (input, mut out) = win::std_files();
    let mut last = HashMap::new();
    for line in BufReader::new(input).lines() {
        let Ok(line) = line else { return };
        let q: Value = serde_json::from_str(&line).unwrap_or(Value::Null);
        let mut a = answer(&q, &mut last).unwrap_or_else(|e| json!({ "err": e }));
        a["pid"] = q["pid"].clone();
        if writeln!(out, "{a}").and_then(|_| out.flush()).is_err() { return; }
    }
}

struct Line { child: Child, heard: mpsc::Receiver<String> }
/// The owner's side: asks one question at a time and opens the eye again when it is gone.
#[derive(Default)]
pub struct Eye { line: Mutex<Option<Line>> }

impl Eye {
    fn open() -> Result<Line, String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let mut child = Command::new(exe).arg("eye").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|e| format!("eye: {e}"))?;
        let (say, heard) = mpsc::channel();
        let out = child.stdout.take().ok_or("eye: no line back")?;
        std::thread::Builder::new().stack_size(64 * 1024).spawn(move || { for l in BufReader::new(out).lines().map_while(Result::ok) { if say.send(l).is_err() { return; } } }).map_err(|e| e.to_string())?;
        Ok(Line { child, heard })
    }
    /// One question. A look is asked again through a new eye when the old one died; keys never are, for nobody knows how many arrived.
    pub fn ask(&self, q: Value) -> Result<Value, String> {
        let ms = (4000 + q["text"].as_str().map_or(0, |t| t.len() as u64 * 8)).min(30_000); // a session at work takes a long text slowly
        let mut held = self.line.lock().unwrap_or_else(|e| e.into_inner());
        for turn in 0..2 {
            if held.is_none() { *held = Some(Eye::open()?); }
            let line = held.as_mut().ok_or("eye")?;
            let sent = line.child.stdin.as_mut().is_some_and(|i| writeln!(i, "{q}").and_then(|_| i.flush()).is_ok());
            if let Some(a) = sent.then(|| line.heard.recv_timeout(Duration::from_millis(ms)).ok()).flatten() {
                let v: Value = serde_json::from_str(&a).map_err(|e| e.to_string())?;
                return match v["err"].as_str() { Some(e) => Err(e.to_string()), None => Ok(v) };
            }
            let _ = line.child.kill();
            let _ = line.child.wait();
            *held = None;
            if turn == 0 && q["op"] != "look" { break; }
        }
        Err("the console was closed while it was looked at".into())
    }
    pub fn look(&self, pid: u32) -> Result<Value, String> { self.ask(json!({ "op": "look", "pid": pid, "fresh": true })) }
    pub fn text(&self, pid: u32, text: &str) -> Result<(), String> { self.ask(json!({ "op": "keys", "pid": pid, "text": text })).map(|_| ()) }
    /// Enter for the words in the box; Err(ASKS) when there is no box any more: a question that came up this moment is not answered by it.
    pub fn enter(&self, pid: u32) -> Result<(), String> { self.ask(json!({ "op": "keys", "pid": pid, "vk": 13, "ch": 13, "boxed": true })).map(|_| ()) }
    pub fn key(&self, pid: u32, vk: u16, ch: u16) -> Result<(), String> { self.ask(json!({ "op": "keys", "pid": pid, "vk": vk, "ch": ch })).map(|_| ()) }
    /// Esc for this very table and nothing else.
    pub fn shut(&self, pid: u32, table: &str) -> Result<(), String> { self.ask(json!({ "op": "keys", "pid": pid, "vk": 27, "ch": 27, "table": table })).map(|_| ()) }
    /// A key for what stands in place of the box; Err when the box is back: in the box of a session at work Esc ends the turn, and a letter stays in it.
    pub fn over(&self, pid: u32, vk: u16, ch: u16) -> Result<(), String> { self.ask(json!({ "op": "keys", "pid": pid, "vk": vk, "ch": ch, "boxed": false })).map(|_| ()) }
}
