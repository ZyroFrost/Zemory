//! The door of zemory-chat: a few JSON calls on 127.0.0.1, answered only to the daemon that holds the key. One thread a call, for a page may
//! hold `events` open for 20 seconds; nothing else ever connects.
use chat_core::{start::Start, talk::Talk};
use serde_json::{Value, json};
use std::{io::{Read, Write}, net::{TcpListener, TcpStream}, sync::Arc, thread, time::Duration};

const BODY: usize = 1024 * 1024;

pub fn serve(door: TcpListener, key: String, t: Arc<Talk>) {
    let key = Arc::new(key);
    for s in door.incoming().flatten() {
        let (t, key) = (t.clone(), key.clone());
        let _ = thread::Builder::new().stack_size(256 * 1024).spawn(move || { let _ = one(s, &key, &t); });
    }
}

fn one(mut s: TcpStream, key: &str, t: &Talk) -> std::io::Result<()> {
    s.set_read_timeout(Some(Duration::from_secs(60)))?; // the daemon may stand still between its call and the words of it, on a machine at its limit
    let (mut got, mut part) = (vec![], [0u8; 4096]);
    let head = loop {
        let n = s.read(&mut part)?;
        got.extend(&part[..n]);
        if let Some(i) = got.windows(4).position(|w| w == b"\r\n\r\n") { break i; }
        if n == 0 || got.len() > 16 * 1024 { return Ok(()); }
    };
    let text = String::from_utf8_lossy(&got[..head]).into_owned();
    let mut lines = text.lines();
    let (_, path) = lines.next().unwrap_or("").split_once(' ').unwrap_or(("", "/"));
    let path = path.split(' ').next().unwrap_or("/").to_string();
    let field = |k: &str| text.lines().skip(1).filter_map(|l| l.split_once(':')).find(|(n, _)| n.eq_ignore_ascii_case(k)).map(|(_, v)| v.trim().to_string()).unwrap_or_default();
    let len: usize = field("content-length").parse().unwrap_or(0);
    let (code, out) = if field("x-chat-key") != key { (403, json!({ "ok": false, "why": "key" })) } else if len > BODY { (413, json!({ "ok": false, "why": "size" })) } else {
        let mut body = got.split_off(head + 4);
        while body.len() < len {
            let n = s.read(&mut part)?;
            if n == 0 { return Ok(()); }
            body.extend(&part[..n]);
        }
        match call(&path, &serde_json::from_slice(&body).unwrap_or(Value::Null), t) { Some(v) => (200, v), None => (404, json!({ "ok": false, "why": "path" })) }
    };
    let out = out.to_string();
    write!(s, "HTTP/1.1 {code} -\r\ncontent-type: application/json; charset=utf-8\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{out}", out.len())
}

fn call(path: &str, q: &Value, t: &Talk) -> Option<Value> {
    let session = q["session"].as_str().unwrap_or("");
    Some(match path {
        "/ping" => json!({ "ok": true, "app": "zemory-chat", "version": env!("CARGO_PKG_VERSION"), "boot": t.hub.boot }),
        "/events" => { // { boot, after, reads: { session: number }, wait: seconds }; the numbers of another run count for nothing
            let mine = q["boot"].as_str() == Some(t.hub.boot.as_str());
            let from = |v: &Value| if mine { v.as_u64().unwrap_or(0) } else { 0 };
            let reads: Vec<(String, u64)> = q["reads"].as_object().map(|m| m.iter().map(|(k, v)| (k.clone(), from(v))).collect()).unwrap_or_default();
            let mut r = t.hub.since(from(&q["after"]), &reads, Duration::from_secs(q["wait"].as_u64().unwrap_or(0).min(25)));
            r["placed"] = json!(t.keep.placed); // a message typed later that no line became was typed at the terminal
            r
        }
        "/views" => t.hub.all(),
        "/send" => t.send(q),
        "/stop" => t.stop(session),
        "/end" => t.end(session),
        "/answer" => t.answer(q),
        "/tune" => t.tune(q),
        "/window" => t.window(session, q["show"] == true),
        "/open" => match t.open(q["cwd"].as_str().unwrap_or(""), q["resume"].as_str(), &Start { name: q["name"].as_str().unwrap_or(""), say: q["say"].as_str().unwrap_or(""), bypass: q["bypass"] == true, trust: q["trust"] == true, run: q["run"].clone() }) { Ok(l) => { t.hub.wake(); json!({ "ok": true, "session": l.session, "pid": l.pid }) } Err(e) => e },
        _ => return None,
    })
}
