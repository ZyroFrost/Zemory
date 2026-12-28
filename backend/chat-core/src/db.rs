//! SQLite as Windows ships it (winsqlite3.dll), called by hand: the store of the chat is a real SQLite file and the build needs no C compiler.
//! Every value goes in and comes out as text; the tables here hold tens of rows.
use std::{ffi::{CStr, CString, c_char, c_int, c_void}, path::Path, ptr::{null, null_mut}, sync::Mutex};

type P = *mut c_void;
#[link(name = "kernel32")]
unsafe extern "system" {
    fn LoadLibraryExW(name: *const u16, file: P, flags: u32) -> P;
    fn GetProcAddress(lib: P, name: *const c_char) -> P;
}
struct Api {
    prepare: unsafe extern "C" fn(P, *const c_char, c_int, *mut P, *mut *const c_char) -> c_int,
    bind: unsafe extern "C" fn(P, c_int, *const c_char, c_int, isize) -> c_int,
    step: unsafe extern "C" fn(P) -> c_int,
    count: unsafe extern "C" fn(P) -> c_int,
    text: unsafe extern "C" fn(P, c_int) -> *const c_char,
    done: unsafe extern "C" fn(P) -> c_int,
    close: unsafe extern "C" fn(P) -> c_int,
    why: unsafe extern "C" fn(P) -> *const c_char,
}
pub struct Db { h: Mutex<usize>, api: Api }
impl Drop for Db { fn drop(&mut self) { unsafe { (self.api.close)(*self.h.lock().unwrap_or_else(|e| e.into_inner()) as P); } } }

/// One function of the library, as the type the field wants.
unsafe fn call<T: Copy>(lib: P, name: &CStr) -> Result<T, String> {
    let f = unsafe { GetProcAddress(lib, name.as_ptr()) };
    if f.is_null() { Err(format!("winsqlite3 has no {name:?}")) } else { Ok(unsafe { std::mem::transmute_copy::<P, T>(&f) }) }
}

impl Db {
    pub fn open(file: &Path) -> Result<Db, String> {
        unsafe {
            let name: Vec<u16> = "winsqlite3.dll\0".encode_utf16().collect();
            let lib = LoadLibraryExW(name.as_ptr(), null_mut(), 0x800); // from System32 alone
            if lib.is_null() { return Err("winsqlite3.dll was not found".into()); }
            let open: unsafe extern "C" fn(*const c_char, *mut P, c_int, *const c_char) -> c_int = call(lib, c"sqlite3_open_v2")?;
            let wait: unsafe extern "C" fn(P, c_int) -> c_int = call(lib, c"sqlite3_busy_timeout")?;
            let api = Api {
                prepare: call(lib, c"sqlite3_prepare_v2")?, bind: call(lib, c"sqlite3_bind_text")?, step: call(lib, c"sqlite3_step")?, count: call(lib, c"sqlite3_column_count")?,
                text: call(lib, c"sqlite3_column_text")?, done: call(lib, c"sqlite3_finalize")?, close: call(lib, c"sqlite3_close")?, why: call(lib, c"sqlite3_errmsg")?,
            };
            let (at, mut h) = (CString::new(file.to_string_lossy().as_bytes()).map_err(|e| e.to_string())?, null_mut());
            if open(at.as_ptr(), &mut h, 2 | 4 | 0x10000, null()) != 0 { return Err(format!("cannot open {}", file.display())); }
            wait(h, 3000);
            Ok(Db { h: Mutex::new(h as usize), api })
        }
    }
    /// Runs one statement with its values and gives back its rows.
    pub fn rows(&self, sql: &str, values: &[&str]) -> Result<Vec<Vec<String>>, String> {
        let held = self.h.lock().unwrap_or_else(|e| e.into_inner());
        let (h, a) = (*held as P, &self.api);
        unsafe {
            let (sql, mut st, mut out) = (CString::new(sql).map_err(|e| e.to_string())?, null_mut(), vec![]);
            if (a.prepare)(h, sql.as_ptr(), -1, &mut st, null_mut()) != 0 { return Err(CStr::from_ptr((a.why)(h)).to_string_lossy().into_owned()); }
            for (i, v) in values.iter().enumerate() { (a.bind)(st, i as c_int + 1, v.as_ptr().cast(), v.len() as c_int, -1); } // -1: the library keeps its own copy
            let end = loop {
                match (a.step)(st) {
                    100 => out.push((0..(a.count)(st)).map(|i| { let t = (a.text)(st, i); if t.is_null() { String::new() } else { CStr::from_ptr(t).to_string_lossy().into_owned() } }).collect()),
                    101 => break Ok(out),
                    _ => break Err(CStr::from_ptr((a.why)(h)).to_string_lossy().into_owned()),
                }
            };
            (a.done)(st);
            end
        }
    }
}
