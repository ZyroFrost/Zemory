// Rule_Gate_104_NoVisibleConsole - what the agent starts runs hidden: no PowerShell, cmd or other console window on the person's screen.
// Bash / PowerShell: a console program started in a NEW window (Start-Process without -WindowStyle Hidden or -NoNewWindow, cmd's
// `start` without /b) or registered as a scheduled task that opens its own window. Write / Edit: a new child_process call in
// JavaScript or TypeScript without `windowsHide`. A GUI program (a browser, Windows Terminal, Explorer, a file) is not a console
// and passes. The hook failing lets the call through.
"use strict";
const fs = require("node:fs");
const path = require("node:path");

function ownRule(root) {
  try {
    let lines = fs.readFileSync(path.join(__dirname, path.basename(__dirname) + ".md"), "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    const body = lines.filter((l, i) => i > 0 || l.trim()).slice(0, 24);
    return { rel: path.relative(root, path.join(__dirname, path.basename(__dirname) + ".md")).replace(/\\/g, "/"), text: body.join("\n").trim() };
  } catch { return null; }
}
function blocked(root, what) {
  const own = ownRule(root);
  return "BLOCKED (guard layer 1): " + path.basename(__dirname) + " - " + what + (own ? "\n\nThe rule (" + own.rel + "):\n" + own.text : "");
}

// A console program: the shells, the script hosts that keep a console, and script files they run.
const CONSOLE = /(^|[\\/\s"'])(powershell|pwsh|cmd|node|python|python3|py|bash|sh|wsl|conhost(?![^"'\s]*\s+--headless))(\.exe)?(?=$|[\s"'])|\.(ps1|bat|cmd|py|js|mjs|cjs|sh)(?=$|[\s"'])/i;
const HIDDEN = /-(windowstyle|w|win\w*)\s*[:\s]\s*["']?hidden\b|-nonewwindow\b/i;

function segments(cmd) { return String(cmd).split(/\r?\n|;|&&|\|\|/); }

// A program or its arguments held in a PowerShell variable set in the same command (`$node = (Get-Command node).Source`,
// `-Execute $node`) is judged as what the variable holds (21/12: a task ran node in a visible window through `$node`).
function varsOf(cmd) {
  const vars = {};
  for (const m of String(cmd).matchAll(/\$(\w+)\s*=\s*([^\r\n;]+)/g)) vars[m[1].toLowerCase()] = m[2].trim();
  return vars;
}
function resolve(word, vars, depth = 0) {
  const m = /^\(?\$(\w+)\)?(\.\w+)?$/.exec(String(word).trim());
  if (!m) return String(word);
  const v = vars[m[1].toLowerCase()];
  if (v === undefined || depth > 3) return String(word);
  const gc = /get-command\s+["']?([\w.-]+)["']?/i.exec(v);
  if (gc) return gc[1];
  return resolve(v.replace(/^\(|\)(\.\w+)?$/g, ""), vars, depth + 1);
}
const UNSET = /^\(?\$\w+/;

function checkCommand(cmd) {
  const vars = varsOf(cmd);
  for (const seg of segments(cmd)) {
    // Start-Process and its aliases (start · saps in PowerShell)
    const sp = /(^|[(&|{])\s*(start-process|saps|start)\s+(.+)/i.exec(seg);
    if (sp && !/\bcmd(\.exe)?\s+\/{1,2}c\s+start\b/i.test(seg)) {
      const rest = sp[3];
      const target = resolve((/-filepath\s+(["'][^"']+["']|\S+)/i.exec(rest) || /^(["'][^"']+["']|\S+)/.exec(rest.trim()) || [])[1] || "", vars);
      // 21/12 (the user): a check started and waited for (-Wait) while a feature is built may show; what is left running hides
      if (CONSOLE.test(" " + target.replace(/["']/g, "") + " ") && !HIDDEN.test(rest) && !/-wait\b/i.test(rest)) {
        return "this starts the console program " + target + " in a window of its own: `" + seg.trim().slice(0, 160) + "`. " +
          "Right: add -WindowStyle Hidden (or -NoNewWindow), or run it in this shell.";
      }
    }
    // cmd's own `start`: a new window unless /b
    const cs = /\bcmd(\.exe)?\s+\/{1,2}[ck]\s+start\b(.*)/i.exec(seg);
    if (cs && !/\s\/b\b/i.test(cs[2]) && !/\s\/wait\b/i.test(cs[2])) {
      const args = cs[2].replace(/^\s*(""|"[^"]*")?\s*/, "");
      if (CONSOLE.test(" " + args.split(/\s+/)[0].replace(/["']/g, "") + " ")) {
        return "cmd's start opens a new console window: `" + seg.trim().slice(0, 160) + "`. Right: start /b, or run the program directly.";
      }
    }
    // a scheduled task that opens a console every time it runs
    const act = /new-scheduledtaskaction\b(.*)/i.exec(seg);
    if (act) {
      const exe = resolve((/-execute\s+(["'][^"']+["']|\S+)/i.exec(act[1]) || [])[1] || "", vars);
      const arg = resolve((/-argument\s+(["'][\s\S]*?["']|\S+)/i.exec(act[1]) || [])[1] || "", vars);
      const e = exe.replace(/["']/g, "");
      if (UNSET.test(e)) {
        return "this scheduled task runs a program held in " + e + ", which the command does not set, so it cannot be told hidden: `" + seg.trim().slice(0, 160) + "`. Right: name the program - a hidden launcher (wscript with a .vbs, pythonw, conhost --headless) or PowerShell with -WindowStyle Hidden.";
      }
      // PowerShell started by the task scheduler opens its console before it reads -WindowStyle Hidden: a window flashes every run
      if (/(^|[\\/])(powershell|pwsh)(\.exe)?$/i.test(e)) {
        return "this scheduled task runs PowerShell, whose window shows every time it runs, -WindowStyle Hidden or not: `" + seg.trim().slice(0, 160) + "`. Right: a hidden launcher - wscript with a .vbs that runs the script with window style 0, or conhost --headless powershell ....";
      }
      if (/(^|[\\/])(cmd|python|python3|py|node|bash)(\.exe)?$/i.test(e) || /\.(bat|cmd)$/i.test(e)) {
        return "this scheduled task runs the console program " + e + " in a visible window every time: `" + seg.trim().slice(0, 160) + "`. Right: a hidden launcher (wscript with a .vbs, pythonw, conhost --headless).";
      }
    }
    const st = /\bschtasks(\.exe)?\s+\/create\b(.*)/i.exec(seg);
    if (st) {
      const tr = ((/\/tr\s+("(?:[^"\\]|\\.)*"|'[^']*'|\S+)/i.exec(st[2]) || [])[1] || "").replace(/^["']|["']$/g, "");
      const first = tr.trim().split(/\s+/)[0] || "";
      if (CONSOLE.test(" " + first + " ")) {
        return "this scheduled task opens a console window every time it runs (PowerShell too, -WindowStyle Hidden or not): `" + seg.trim().slice(0, 160) + "`. Right: a hidden launcher (wscript with a .vbs, pythonw, conhost --headless).";
      }
    }
  }
  return null;
}

// The new lines a file tool adds (lines already in the file are not judged).
function added(payload) {
  const ti = payload.tool_input || {};
  const tool = payload.tool_name || "";
  let add = "", old = "";
  if (tool === "Write") { add = String(ti.content || ""); try { old = fs.readFileSync(ti.file_path, "utf8"); } catch { old = ""; } }
  else if (tool === "Edit") { add = String(ti.new_string || ""); old = String(ti.old_string || ""); }
  else if (tool === "MultiEdit") for (const e of ti.edits || []) { add += "\n" + (e.new_string || ""); old += "\n" + (e.old_string || ""); }
  else return null;
  return { file: String(ti.file_path || ""), add, old };
}

// a call word followed by a space (a message of a log) or opening a group of a regex is text, not a call (23/12)
const CALL = /(?:(?<![\w.$])|\b(?:cp|child_process|childProcess|proc)\.)(spawn|spawnSync|execFile|execFileSync|execSync|exec|fork)\((?!\?)/g;
function checkCode(payload) {
  const a = added(payload);
  if (!a || !/\.(c|m)?(j|t)sx?$/i.test(a.file)) return null;
  if (/(^|[\\/])(tests?|__tests__)[\\/]|\.(test|spec)\.[cm]?[jt]sx?$/i.test(a.file)) return null; // a test runs in the agent's shell, never in the product
  let whole = a.add;
  try { whole += "\n" + fs.readFileSync(a.file, "utf8"); } catch { /* new file */ }
  if (!/child_process/.test(whole)) return null;
  const oldCalls = new Set();
  for (const m of a.old.matchAll(CALL)) oldCalls.add(a.old.slice(m.index, m.index + 200).replace(/\s+/g, " "));
  for (const m of a.add.matchAll(CALL)) {
    // the call's own text: up to its closing parenthesis
    let depth = 0, end = m.index + m[0].length - 1;
    for (; end < a.add.length && end < m.index + 1500; end++) {
      const c = a.add[end];
      if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    const call = a.add.slice(m.index, end + 1);
    if (/windowsHide/.test(call)) continue;
    if (oldCalls.has(a.add.slice(m.index, m.index + 200).replace(/\s+/g, " "))) continue; // the same call, already there
    const line = a.add.slice(0, m.index).split("\n").length;
    return "a new " + m[1] + "( call without windowsHide in " + path.basename(a.file) + " (added line " + line + "): `" +
      call.replace(/\s+/g, " ").slice(0, 140) + "`. On Windows it opens a console window for every run. Right: pass { windowsHide: true } in its options.";
  }
  return null;
}

function check(payload, root) {
  try {
    const tool = payload.tool_name || "";
    if (tool === "Bash" || tool === "PowerShell") {
      const why = checkCommand(String((payload.tool_input || {}).command || ""));
      return why ? blocked(root, why) : null;
    }
    const why = checkCode(payload);
    return why ? blocked(root, why) : null;
  } catch { return null; }
}
module.exports = { check, checkCommand };
