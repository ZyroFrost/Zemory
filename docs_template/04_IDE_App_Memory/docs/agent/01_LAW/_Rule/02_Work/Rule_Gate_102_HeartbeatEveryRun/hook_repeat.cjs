// Rule_Gate_102_HeartbeatEveryRun Do 9 - work that is done is not run again while nothing changed.
// Judged at PreToolUse on Bash · PowerShell, step by step: a step that runs a program (a test, a build, a check, a script) and that
//   - ended with exit 0 through heartbeat.mjs in the last 24 hours, in any session of the repo, or
//   - ended without an error in a call of this session that took a minute or more
// is blocked when no file of its folder changed since. What stands behind a pipe or a redirect does not make it another run.
// The door: # again: "<what is different now>" at the end of the command. Everything the hook cannot read lets the call through.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const SLOW = 60, DAY = 86400000, TAIL = 40 * 1048576;
const AGAIN = /#\s*again:\s*["“][^"”\n]{12,}["”]/i;
const RUNNER = /^(?:node|npm|npx|pnpm|yarn|bun|deno|python3?|py|pytest|tsc|vitest|jest|playwright|cargo|go|dotnet|make|powershell|pwsh|(?:ba)?sh)(?:\.exe|\.cmd)?\s+\S/i;
// a step of a call with several runs is known to be the slow one only when it is a test, a build or a check
const HEAVY = /\s--test\b|\btest\b|\bbuild\b|check|vitest|jest|pytest|playwright|\btsc\b|deploy/i;
// waiting and serving are meant to be started again
const WAITS = /--(?:watch|stop)\b|\bmsg\s+wait\b|\b(?:dev|serve|start|preview)\b\s*$/i;
const LEDGER = /^docs\/(?:agent\/0[45]_|\.harness-state\/)/;

const drive = (p) => p.replace(/^\/([a-z])(?=\/|$)/i, (_, d) => d + ":/");
const bare = (s) => s.trim().replace(/^(["'])([\s\S]*)\1$/, "$2").trim();

/** The runs a command starts: {dir, key, label, cap}. A folder the text does not tell gives dir "". */
function stepsOf(command, cwd) {
  let cmd = String(command).replace(/<<-?[ \t]*(["']?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\s|$)/g, "$3")
    .replace(/(^|\s)#\s[^\n"']*(?:"[^"\n]*")?[ \t]*(?=\n|$)/g, "$1").replace(/\\\r?\n/g, " ");
  const vars = {};
  for (const m of cmd.matchAll(/(?:^|[\s;&(])\$?([A-Za-z_]\w*)\s?=\s?("[^"$]*"|'[^']*'|[^\s;&|"'$()]+)(?=[\s;&]|$)/g)) vars[m[1]] = bare(m[2]);
  cmd = cmd.replace(/\$\{?([A-Za-z_]\w*)\}?/g, (all, k) => (k in vars ? vars[k] : all))
    .replace(/\s*(?:\d|&)?>>?\s*(?:&\d|"[^"]*"|'[^']*'|[^\s;&|)]+)/g, "");
  const out = [];
  let dir = cwd;
  for (const raw of cmd.match(/(?:"(?:[^"\\]|\\.)*"|'[^']*'|[^"'&;|\n()])+/g) || []) {
    let s = raw.trim().replace(/^(?:[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+)+/, "");
    const cd = /^(?:cd|pushd|set-location)\s+(?:-(?:literal)?path\s+)?(.+)$/i.exec(s);
    if (cd) { const to = drive(bare(cd[1])); dir = /[$*]|^[~-]/.test(to) || !dir ? "" : path.resolve(dir, to); continue; }
    const t = /^timeout\s+(?:-\S+\s+)*(\d+)(m?)s?\s+/.exec(s), cap = t ? Number(t[1]) * (t[2] ? 60 : 1) : 0;
    if (t) s = s.slice(t[0].length);
    let label = "";
    if (/heartbeat\.mjs\b/.test(s)) {
      const at = s.search(/\s--\s/);
      if (at < 0 || WAITS.test(s.slice(0, at))) continue;
      label = (/--label\s+["']?([\w.-]+)/.exec(s) || [])[1] || "";
      s = bare(s.slice(at + 4));
    } else if (!RUNNER.test(s)) continue;
    // code given in the command or on its input is not in the key
    if (WAITS.test(s) || /\s(?:-|-e|-c|-p|-Command|--version|--help)(?:\s|$)/i.test(s)) continue;
    out.push({ dir, key: s.replace(/\s+/g, " ").trim(), label, cap });
  }
  return out;
}

/** True when a file of the folder's repo, or a file the step names, moved after `since`; also when that cannot be told. */
function changedSince(dir, since, key) {
  const moved = (f) => { try { return fs.statSync(f).mtimeMs > since; } catch { return true; } };
  for (const w of key.match(/"[^"]+"|'[^']+'|\S+/g) || []) {
    try { const st = fs.statSync(path.resolve(dir, drive(bare(w)))); if (st.isFile() && st.mtimeMs > since) return true; } catch { /* no file */ }
  }
  try {
    const git = (...a) => execFileSync("git", ["-c", "core.quotepath=off", ...a], { cwd: dir, encoding: "utf8", timeout: 8000, windowsHide: true, maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "ignore"] });
    const top = git("rev-parse", "--show-toplevel").trim();
    // where HEAD stood at that moment: the first move after it says what it moved from
    let was = "HEAD";
    const log = path.resolve(dir, git("rev-parse", "--git-path", "logs/HEAD").trim());
    if (fs.existsSync(log)) for (const l of fs.readFileSync(log, "utf8").split("\n")) {
      const m = /^([0-9a-f]{40,}) [0-9a-f]{40,} .*> (\d+) [+-]\d{4}/.exec(l);
      if (m && Number(m[2]) * 1000 > since) { was = m[1]; break; }
    }
    if (/^0+$/.test(was)) return true;
    const names = git("-C", top, "diff", "--name-only", "-z", was) + git("-C", top, "ls-files", "-o", "--exclude-standard", "-z");
    return names.split("\0").some((f) => f && !LEDGER.test(f) && moved(path.join(top, f)));
  } catch { return true; }
}

const same = (a, b) => a.key === b.key && Boolean(a.dir) && a.dir.toLowerCase() === String(b.dir).toLowerCase();
const runsFile = (root, policy) => path.join(root, policy.flags_dir || "docs/.harness-state", "heartbeat", "runs.json");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) || {}; } catch { return {}; } };

/** The end of a wrapped run of the same step: its beat file says exit=0 and was written after the run was let through. */
function wrappedBefore(step, root, policy) {
  const file = runsFile(root, policy);
  for (const [label, r] of Object.entries(readJson(file))) {
    if (!same(step, r) || Date.now() - r.at > DAY) continue;
    try {
      const beat = path.join(path.dirname(file), label + ".beat"), end = fs.statSync(beat).mtimeMs;
      if (end >= r.at && /^DONE \S+ exit=0 /m.test(fs.readFileSync(beat, "utf8"))) return { since: r.at, end, how: "run `" + label + "`" };
    } catch { /* it never started */ }
  }
  return null;
}
function tailOf(file) {
  const fd = fs.openSync(file, "r");
  try {
    const size = fs.fstatSync(fd).size, n = Math.min(size, TAIL), b = Buffer.alloc(n);
    fs.readSync(fd, b, 0, n, size - n);
    return b.toString("utf8");
  } finally { fs.closeSync(fd); }
}
/** The last call of this session that took a minute or more, ended without an error and held the same step. */
function calledBefore(step, lines, cwd) {
  const open = new Map();
  let last = null;
  for (const l of lines) {
    if (!/"name":\s*"(?:Bash|PowerShell)"/.test(l) && !(open.size && l.includes('"tool_result"'))) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    const c = o.message && o.message.content;
    if (!Array.isArray(c)) continue;
    for (const x of c) {
      if (x.type === "tool_use" && /^(Bash|PowerShell)$/.test(x.name) && x.input && !x.input.run_in_background) {
        const steps = stepsOf(x.input.command, o.cwd || cwd);
        if (steps.some((s) => !s.label && same(step, s))) open.set(x.id, { at: Date.parse(o.timestamp), steps });
      } else if (x.type === "tool_result" && open.has(x.tool_use_id)) {
        const u = open.get(x.tool_use_id), end = Date.parse(o.timestamp), took = (end - u.at) / 1000;
        open.delete(x.tool_use_id);
        const hit = u.steps.find((s) => !s.label && same(step, s));
        // a run cut by its own timeout gave no whole answer
        if (x.is_error || !(took >= SLOW) || (hit.cap && took >= hit.cap - 3)) continue;
        if (u.steps.length > 1 && !HEAVY.test(hit.key)) continue;
        last = { since: end, end, how: "a call of " + Math.round(took) + " s" };
      }
    }
  }
  return last;
}
/** Keeps what the wrapped runs of this call do, so that any session of the repo knows their end. */
function remember(steps, root, policy) {
  const mine = steps.filter((s) => s.label && s.dir);
  if (!mine.length) return;
  const file = runsFile(root, policy), all = readJson(file);
  for (const k of Object.keys(all)) if (Date.now() - all[k].at > DAY) delete all[k];
  for (const s of mine) all[s.label] = { key: s.key, dir: s.dir, at: Date.now() };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(all));
}
/** What this call would do again for nothing, or null: one step that is new, or whose files moved, makes the call worth its time. */
function doneAlready(steps, payload, root, policy, cwd) {
  let lines = null, first = null;
  for (const step of steps) {
    if ((policy.done_before || []).includes(step.key)) { first = first || { step, was: { end: Date.now(), how: "said by the policy" } }; continue; }   // a gate example
    if (!step.dir) return null;
    let was = wrappedBefore(step, root, policy);
    if (!was) {
      if (!lines) { try { lines = tailOf(String(payload.transcript_path || "")).split("\n"); } catch { lines = []; } }
      was = calledBefore(step, lines, cwd);
    }
    if (!was || changedSince(step.dir, was.since, step.key)) return null;
    first = first || { step, was };
  }
  return first;
}

function check(payload, root, policy) {
  try {
    if (!["Bash", "PowerShell"].includes(payload.tool_name)) return null;
    const command = String((payload.tool_input || {}).command || ""), cwd = payload.cwd || root, steps = stepsOf(command, cwd);
    const done = steps.length && !AGAIN.test(command) ? doneAlready(steps, payload, root, policy || {}, cwd) : null;
    if (!done) { if (payload.session_id) remember(steps, root, policy || {}); return null; }
    return "BLOCKED (guard layer 1): Rule_Gate_102_HeartbeatEveryRun - this work is done already: `" + done.step.key.slice(0, 140) + "` ended " +
      Math.max(1, Math.round((Date.now() - done.was.end) / 60000)) + " min ago (" + done.was.how + ") and no file changed since, so it would give the " +
      "same answer.\nRight: use the answer it gave and go on with what is left. Something the files do not show is different (a server, its data, an " +
      "answer that was cut off) => end the command with `# again: \"<what is different now>\"`.";
  } catch { return null; }
}
module.exports = { check, stepsOf };
