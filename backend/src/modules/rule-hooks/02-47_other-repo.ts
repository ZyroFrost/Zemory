// 02-47 — standing in a reference repo is read-only: a zemory command that WRITES, aimed at another folder (cd · Set-Location ·
// pushd · --root), writes into that repo and its store. Flag: .allow-outside.
import { hook } from "./shared.js";

export default hook("02-47_other-repo.cjs", String.raw`
const WRITES = /\bzemory(?:\.cmd)?\s+(init|sync(?!\s+--check)|reindex|archive|migrate|adopt|setup|hook|memory\s+(?:scan|sync|embed|forget|redact)|gates\s+--write-top|project\s+move)\b/i;
// Git Bash spells a drive as /h/...: the same place as H:/... (PC 2026-11-21 - left as is, it resolved to <drive>:\h\...)
function drivePath(d) {
  const m = process.platform === "win32" ? /^\/([A-Za-z])(\/|$)/.exec(d) : null;
  return m ? m[1] + ":/" + d.slice(3) : d;
}
function outsideOf(root, dir) {
  const d = drivePath(String(dir || "").replace(/^["']|["']$/g, ""));
  if (!d || d === "-" || /^[~$%]/.test(d)) return false;
  const rel = relOf(root, d);
  return !inside(rel) && rel !== "";
}
function check(payload, root, policy) {
  try {
    const cmd = (payload.tool_input || {}).command;
    if (typeof cmd !== "string") return null;
    // a search tool's pattern is data: grep -E "memory scan|zemory archive" names commands, it runs none (2026-10-17)
    const SEARCH = /^(grep|egrep|fgrep|rg|findstr|select-string|sls)$/i;
    // split on ; & | and newlines OUTSIDE quotes: the "|" inside grep "a|b" is the pattern's
    const segs = [];
    let cur = "", q = null;
    for (const c of cmd) {
      if (q) { cur += c; if (c === q) q = null; continue; }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === ";" || c === "&" || c === "|" || c === "\n") { segs.push(cur); cur = ""; continue; }
      cur += c;
    }
    segs.push(cur);
    const live = segs.filter((seg) => !SEARCH.test((seg.trim().split(/\s+/)[0] || "").replace(/^.*[\\/]/, ""))).join(" ; ");
    if (!WRITES.test(live)) return null;
    let target = null;
    // Push-Location is PowerShell's pushd under its full name — it slipped through until 2026-10-15.
    // the bare form stops at a separator: \S+ took "X;" from "cd X; zemory archive" and judged that (PC 2026-11-21)
    const cd = /(?:^|[;&|]\s*)(?:cd|set-location|sl|pushd|push-location)\s+("[^"]+"|'[^']+'|[^\s;&|]+)/i.exec(cmd);
    // a command that first moves INTO this repo by an absolute path runs here, wherever the shell stood: judging it by
    // the shell's old folder blocked "cd <this repo>; zemory archive" three times (PC 2026-11-21)
    const cdDir = cd ? drivePath(cd[1].replace(/^["']|["']$/g, "")) : "";
    const cdHere = !!cdDir && path.isAbsolute(cdDir) && !outsideOf(root, cdDir);
    if (!cdHere && payload.cwd && outsideOf(root, payload.cwd)) target = payload.cwd;
    if (!target && cd && outsideOf(root, cd[1])) target = cd[1];
    const r = /--root[= ]("[^"]+"|'[^']+'|[^\s;&|]+)/i.exec(cmd);
    if (!target && r && outsideOf(root, r[1])) target = r[1];
    if (!target) return null;
    // target: the guard lets a scope line for that folder cover it
    return { flag: "outside", subject: cmd, target: drivePath(String(target).replace(/^["']|["']$/g, "")), msg: blocked(root, policy, "02-47", "a zemory command that writes, aimed at " + target +
      " - it writes into that repo and its store. Run it from the repo you work in; take the standard by reading docs_template/.") };
  } catch { return null; }
}`);
