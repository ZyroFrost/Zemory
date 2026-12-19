// Rule_Gate_21_WhatEntersGit Do 7 - a secret the person must supply goes straight into its home through a window of its own; the
// agent never asks for the value, never sees it, never echoes it. Judged at PreToolUse: the text the agent wrote since the last
// tool result, and the call's description, are read; a sentence asking the person to give, paste or type a password, token, key
// or connection string into the chat is blocked. A sentence that sends the value to its home (a window, `.env`, the vault, the
// Credential Manager, a `! <command>` the person runs) passes.
"use strict";
const fs = require("node:fs");

// a request TO the person: "bạn/anh/you (please) give…", a sentence that opens with the verb, or "cho tôi xin…"; a sentence that
// only says a secret is missing ("tôi không có mật khẩu") or talks of model tokens is not a request
const SECRET = "(passwords?|api[ _-]?keys?|access tokens?|secret keys?|private keys?|connection strings?|mật khẩu|mat khau|chuỗi kết nối|khóa bí mật|khoá bí mật)";
const VERB = "(dán|gửi|đưa|nhập|cung cấp|paste|send|give|type|share|provide)";
const ASK = new RegExp(
  "(\\b(bạn|anh|chị|you)\\s+(hãy\\s+|vui lòng\\s+|làm ơn\\s+|please\\s+|can\\s+|could\\s+)?|^\\s*(hãy\\s+|please\\s+)?)" + VERB +
  "\\s+(cho\\s+(tôi|mình|t|em|me)\\s+|me\\s+)?[^.?!\\n]{0,30}\\b" + SECRET + "\\b|\\bcho\\s+(tôi|mình|t|em)\\s+xin\\s+[^.?!\\n]{0,20}\\b" + SECRET + "\\b",
  "i",
);
// the value goes to its own home, not the chat (no \b: JavaScript's \b does not see Vietnamese letters)
const HOME = /(window|cửa sổ|\.env|vault|két |_ConfigVault|credential manager|keychain|keyring|`! |prompt của lệnh|getpass|read -s|Read-Host -AsSecureString|\bapp\b|ứng dụng|màn hình|trang đăng nhập|login page|sign-in page|trên web|on the web|website)/i;

/** The sentence of `text` that asks for a secret into the chat, or null. */
function asks(text) {
  for (const s of String(text || "").split(/(?<=[.?!])\s+|\n/)) {
    if (ASK.test(s) && !HOME.test(s) && !/`[^`]*\b(password|token|mật khẩu)\b[^`]*`/i.test(s)) return s.trim();
  }
  return null;
}

const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((p) => p && p.type === "text").map((p) => p.text).join("\n") : "");

/** The text the agent wrote since the last tool result. */
function shownSinceResult(file) {
  const size = fs.statSync(file).size, n = Math.min(size, 1024 * 1024);
  const fd = fs.openSync(file, "r"), buf = Buffer.alloc(n);
  try { fs.readSync(fd, buf, 0, n, size - n); } finally { fs.closeSync(fd); }
  let shown = "";
  for (const line of buf.toString("utf8").split("\n").reverse()) {
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.type === "assistant") { shown = textOf(o.message && o.message.content) + "\n" + shown; continue; }
    const c = o.type === "user" && o.message && o.message.content;
    if (Array.isArray(c) && c.some((p) => p && p.type === "tool_result")) break;
    if (o.type === "user") break;
  }
  return shown;
}

function check(payload) {
  try {
    const file = payload.transcript_path;
    const shown = file && fs.existsSync(file) ? shownSinceResult(file) : "";
    const bad = asks(shown) || asks((payload.tool_input || {}).description);
    if (!bad) return null;
    return "BLOCKED (guard layer 1): Rule_Gate_21_WhatEntersGit - this asks the person to put a secret into the chat: \"" +
      bad.slice(0, 160) + "\" (Do 7). Open a window of its own where the person pastes it straight into its home (`.env`, the " +
      "vault, the Credential Manager) and say only where it goes; never ask for the value, never read it back. Write the line " +
      "again, then run the call. There is no flag for this block.\n\nThe rule: Rule_Gate_21_WhatEntersGit (Do 7).";
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check, asks };
