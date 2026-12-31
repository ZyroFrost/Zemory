//! The Windows calls the chat needs, declared by hand: the console of a session (read its screen, type into it, show its window), the
//! processes of this machine, and the one event that lets a new zemory-chat take the place of the old one.
use std::{ffi::c_void, os::windows::ffi::OsStrExt, ptr::{null, null_mut}, thread::sleep, time::{Duration, Instant}};

pub type Handle = *mut c_void;
#[repr(C)] #[derive(Clone, Copy, Default)] pub struct Coord { pub x: i16, pub y: i16 }
#[repr(C)] #[derive(Clone, Copy, Default)] struct Rect { l: i16, t: i16, r: i16, b: i16 }
#[repr(C)] #[derive(Clone, Copy, Default)] struct Info { size: Coord, cur: Coord, attr: u16, win: Rect, max: Coord }
#[repr(C)] #[derive(Clone, Copy, Default)] pub struct Cell { pub ch: u16, pub attr: u16 }
#[repr(C)] #[derive(Clone, Copy, Default)] pub struct Key { kind: u16, pad: u16, down: i32, repeat: u16, vk: u16, scan: u16, ch: u16, ctrl: u32 }
#[repr(C)] struct Startup {
    cb: u32, r: *mut u16, desk: *mut u16, title: *mut u16, x: u32, y: u32, xs: u32, ys: u32, cols: u32, rows: u32, fill: u32, flags: u32,
    show: u16, r2: u16, r2p: *mut u8, i: Handle, o: Handle, e: Handle,
}
#[repr(C)] struct Started { process: Handle, thread: Handle, pid: u32, tid: u32 }
#[repr(C)] #[derive(Default)] struct Memory { len: u32, load: u32, total: u64, free: u64, rest: [u64; 5] }

#[link(name = "kernel32")]
unsafe extern "system" {
    fn FreeConsole() -> i32;
    fn AttachConsole(pid: u32) -> i32;
    fn GetLastError() -> u32;
    fn CloseHandle(h: Handle) -> i32;
    fn CreateFileW(name: *const u16, access: u32, share: u32, sec: *const c_void, how: u32, flags: u32, template: Handle) -> Handle;
    fn GetConsoleScreenBufferInfo(h: Handle, i: *mut Info) -> i32;
    fn ReadConsoleOutputW(h: Handle, cells: *mut Cell, size: Coord, at: Coord, r: *mut Rect) -> i32;
    fn WriteConsoleInputW(h: Handle, k: *const Key, n: u32, written: *mut u32) -> i32;
    fn GetNumberOfConsoleInputEvents(h: Handle, n: *mut u32) -> i32;
    fn SetConsoleCtrlHandler(f: *const c_void, add: i32) -> i32;
    fn GetConsoleWindow() -> Handle;
    fn CreateProcessW(app: *const u16, line: *mut u16, ps: *const c_void, ts: *const c_void, inherit: i32, flags: u32, env: *const c_void, cwd: *const u16, si: *const Startup, pi: *mut Started) -> i32;
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
    fn GetExitCodeProcess(h: Handle, code: *mut u32) -> i32;
    fn GetProcessTimes(h: Handle, made: *mut u64, ended: *mut u64, kernel: *mut u64, user: *mut u64) -> i32;
    fn CreateEventW(sec: *const c_void, manual: i32, set: i32, name: *const u16) -> Handle;
    fn SetEvent(h: Handle) -> i32;
    fn WaitForSingleObject(h: Handle, ms: u32) -> u32;
    fn GetStdHandle(which: u32) -> Handle;
    fn GlobalMemoryStatusEx(m: *mut Memory) -> i32;
}
#[link(name = "user32")]
unsafe extern "system" {
    fn ShowWindow(h: Handle, how: i32) -> i32;
    fn IsWindowVisible(h: Handle) -> i32;
    fn PostMessageW(h: Handle, msg: u32, w: usize, l: isize) -> i32;
    fn GetSystemMenu(h: Handle, revert: i32) -> Handle;
    fn DeleteMenu(menu: Handle, item: u32, how: u32) -> i32;
}

/// The RAM of this machine nobody uses now, in MB.
pub fn free_mb() -> u64 {
    let mut m = Memory { len: size_of::<Memory>() as u32, ..Default::default() };
    if unsafe { GlobalMemoryStatusEx(&mut m) } == 0 { u64::MAX } else { m.free / 1_048_576 }
}

fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }
fn last(what: &str) -> String { format!("{what}: error {}", unsafe { GetLastError() }) }

/// The console of one process, held while this lives. Nobody else in this process may hold a console at the same time.
pub struct Console;
impl Console {
    pub fn of(pid: u32) -> Result<Console, String> {
        unsafe {
            FreeConsole();
            if AttachConsole(pid) == 0 { return Err(last("attach")); }
            SetConsoleCtrlHandler(null(), 1);
        }
        Ok(Console)
    }
    fn file(&self, name: &str) -> Result<Handle, String> {
        let h = unsafe { CreateFileW(wide(name).as_ptr(), 0xC000_0000, 3, null(), 3, 0, null_mut()) };
        if h as isize == -1 { Err(last(name)) } else { Ok(h) }
    }
    /// The visible part of the screen, row by row, and where the cursor stands in it (column, row).
    pub fn screen(&self) -> Result<(Vec<Vec<Cell>>, (i16, i16)), String> {
        let h = self.file("CONOUT$")?;
        let out = read_rows(h);
        unsafe { CloseHandle(h) };
        out
    }
    /// How many keys the program has not read yet.
    pub fn unread(&self) -> u32 {
        let mut n = 0;
        if let Ok(h) = self.file("CONIN$") { unsafe { GetNumberOfConsoleInputEvents(h, &mut n); CloseHandle(h); } }
        n
    }
    /// Presses keys at the pace of a person: the next 128 characters go in once the program has read the ones before. Claude Code takes a
    /// long run read at one go for a paste, and words marked as pasted do not count as the person's own. `on` is asked before each further part;
    /// a no ends it there: Err(None).
    pub fn press(&self, keys: &[Key], on: impl Fn() -> bool) -> Result<(), Option<String>> {
        let h = self.file("CONIN$")?;
        let mut done = 0;
        for part in keys.chunks(256) {
            let (mut n, mut left) = (0, 0);
            if done > 0 {
                let end = Instant::now() + Duration::from_secs(5); // a session at work may stand still for a moment
                while unsafe { GetNumberOfConsoleInputEvents(h, &mut left) } != 0 && left > 0 && Instant::now() < end { sleep(Duration::from_millis(2)); }
                if left > 0 { break; }
                sleep(Duration::from_millis(10));
                if !on() { unsafe { CloseHandle(h) }; return Err(None); }
            }
            if unsafe { WriteConsoleInputW(h, part.as_ptr(), part.len() as u32, &mut n) } == 0 { break; }
            done += n as usize;
        }
        unsafe { CloseHandle(h) };
        if done == keys.len() { Ok(()) } else { Err(Some(format!("typed {done} of {} keys", keys.len()))) }
    }
    /// Shows or hides the window of this console; the answer is whether it is on screen now. Its ✕ ends the session that runs in it, in the middle of
    /// its work, and the person who presses it means to put the window away: it is taken off before the window is shown, the page hides it again.
    pub fn window(&self, show: Option<bool>) -> bool {
        unsafe {
            let w = GetConsoleWindow();
            if show == Some(true) { DeleteMenu(GetSystemMenu(w, 0), 0xF060, 0); }
            if let Some(on) = show { ShowWindow(w, if on { 5 } else { 0 }); }
            IsWindowVisible(w) != 0
        }
    }
    /// Asks the window to close, as its ✕ does.
    pub fn close(&self) { unsafe { PostMessageW(GetConsoleWindow(), 0x10, 0, 0); } }
}
impl Drop for Console { fn drop(&mut self) { unsafe { FreeConsole(); } } }

fn read_rows(h: Handle) -> Result<(Vec<Vec<Cell>>, (i16, i16)), String> {
    let mut i = Info::default();
    if unsafe { GetConsoleScreenBufferInfo(h, &mut i) } == 0 { return Err(last("screen size")); }
    let (w, rows) = ((i.win.r - i.win.l + 1).max(1) as usize, (i.win.b - i.win.t + 1).max(1) as usize);
    let mut out = Vec::with_capacity(rows);
    while out.len() < rows {
        let (y, n) = (out.len(), (rows - out.len()).min(8000 / w).max(1)); // one call reads at most 64 KB
        let mut cells = vec![Cell::default(); w * n];
        let mut r = Rect { l: i.win.l, t: i.win.t + y as i16, r: i.win.r, b: i.win.t + (y + n) as i16 - 1 };
        if unsafe { ReadConsoleOutputW(h, cells.as_mut_ptr(), Coord { x: w as i16, y: n as i16 }, Coord::default(), &mut r) } == 0 { return Err(last("read")); }
        out.extend(cells.chunks(w).map(|c| c.to_vec()));
    }
    Ok((out, (i.cur.x - i.win.l, i.cur.y - i.win.t)))
}

/// One key pressed and let go: a character, or a key with no character (an arrow).
pub fn key(ch: u16, vk: u16) -> [Key; 2] {
    let k = Key { kind: 1, down: 1, repeat: 1, vk, ch, ..Default::default() };
    [k, Key { down: 0, ..k }]
}

/// Opens a program in a console of its own whose window is hidden. `drop_env` = the variables it must not inherit.
pub fn open_hidden(cwd: &str, line: &str, cols: u32, rows: u32, drop_env: impl Fn(&str) -> bool) -> Result<u32, String> {
    let mut vars: Vec<Vec<u16>> = std::env::vars_os().filter(|(k, _)| !drop_env(&k.to_string_lossy()))
        .map(|(k, v)| k.encode_wide().chain([b'=' as u16]).chain(v.encode_wide()).chain([0]).collect()).collect();
    vars.sort();
    let env: Vec<u16> = vars.concat().into_iter().chain([0]).collect();
    let mut si: Startup = unsafe { std::mem::zeroed() };
    (si.cb, si.flags, si.show, si.cols, si.rows) = (size_of::<Startup>() as u32, 1 | 8, 0, cols, rows); // use show, use the character size
    let mut pi: Started = unsafe { std::mem::zeroed() };
    let (mut line, cwd) = (wide(line), wide(cwd));
    let ok = unsafe { CreateProcessW(null(), line.as_mut_ptr(), null(), null(), 0, 0x10 | 0x400, env.as_ptr().cast(), cwd.as_ptr(), &si, &mut pi) };
    if ok == 0 { return Err(last("open")); }
    unsafe { CloseHandle(pi.process); CloseHandle(pi.thread); }
    Ok(pi.pid)
}

/// When a running process started (a Windows file time); None = it does not run. Two processes that had the same id differ here.
pub fn started(pid: u32) -> Option<u64> {
    unsafe {
        let h = OpenProcess(0x1000, 0, pid);
        if h.is_null() { return None; }
        let (mut code, mut made, mut a, mut b, mut c) = (0, 0, 0, 0, 0);
        let ok = GetExitCodeProcess(h, &mut code) != 0 && code == 259 && GetProcessTimes(h, &mut made, &mut a, &mut b, &mut c) != 0;
        CloseHandle(h);
        ok.then_some(made)
    }
}

/// One zemory-chat per name: the one that runs is told to go, then `gone` is called when a later one says the same to us.
pub fn take_over(name: &str, gone: impl FnOnce() + Send + 'static) {
    let h = unsafe { CreateEventW(null(), 0, 0, wide(&format!("Local\\{name}")).as_ptr()) } as usize;
    if h == 0 { return; }
    if unsafe { GetLastError() } == 183 { // it was there: somebody holds it
        unsafe { SetEvent(h as Handle) };
        sleep(Duration::from_millis(300));
    }
    std::thread::spawn(move || { if unsafe { WaitForSingleObject(h as Handle, u32::MAX) } == 0 { gone(); } });
}

/// Standard input and output as they were at the start: attaching to a console may swap the ones the system hands out.
pub fn std_files() -> (std::fs::File, std::fs::File) {
    use std::os::windows::io::FromRawHandle;
    unsafe { (std::fs::File::from_raw_handle(GetStdHandle(-10i32 as u32)), std::fs::File::from_raw_handle(GetStdHandle(-11i32 as u32))) }
}
