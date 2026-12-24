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
// a word that prints or searches text names a command, it runs none; any other word before it is read as running it
const TEXT = /^(?:echo|printf|write-host|write-output|git|grep|egrep|fgrep|rg|findstr|select-string|sls)$/i;
const SHELL = /^(?:bash|sh|zsh|dash|ksh|cmd|powershell|pwsh|node|python3?|py)(?:\.exe)?$/i;
const unquote = (s) => String(s).replace(/^["']|["']$/g, "");
const wordOf = (seg) => (seg.trim().replace(/^[({\s]+/, "").split(/\s+/)[0] || "").replace(/^.*[\\/]/, "");
// split on ; & | and newlines OUTSIDE quotes: the "|" inside grep "a|b" is the pattern's
function segments(cmd) {
  const segs = [];
  let cur = "", q = null;
  for (const c of cmd) {
    if (q) { cur += c; if (c === q) q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === ";" || c === "&" || c === "|" || c === "\n") { segs.push(cur); cur = ""; continue; }
    cur += c;
  }
  segs.push(cur);
  return segs;
}
function check(payload, root, policy) {
  try {
    const raw = (payload.tool_input || {}).command;
    if (typeof raw !== "string" || !WRITES.test(raw)) return null;
    // a heredoc is text unless something on the line can run it
    const bare = raw.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2\b/g, " $3 ");
    const kept = segments(bare).some((s) => SHELL.test(wordOf(s))), segs = segments(kept ? raw : bare);
    // the text of a heredoc on such a line can run in any folder the line goes to, whatever stands first
    const anywhere = kept && bare !== raw && !WRITES.test(bare);
    // each command is judged in the folder it runs in: where the shell stands, moved by every cd before it
    let here = String(payload.cwd || root);
    for (const seg of segs) {
      const cd = /^[\s({]*(?:cd|set-location|sl|pushd|push-location)\s+(?:-path\s+|-literalpath\s+|\/d\s+)?("[^"]+"|'[^']+'|[^\s;&|]+)/i.exec(seg);
      if (cd) {
        const d = drivePath(unquote(cd[1]));
        if (d !== "-" && !/^[~$%]/.test(d)) here = path.isAbsolute(d) ? d : path.resolve(here, d);
        if (!anywhere || !outsideOf(root, here)) continue;
      }
      const word = wordOf(seg), nested = /\$\(|\x60/.test(seg);
      if (!cd && (!WRITES.test(seg) || (TEXT.test(word) && !nested))) continue;
      if (/^zemory/i.test(word) && !nested && (/\s(?:--help|-h)(?=\s|$)/.test(seg) || !new RegExp("^(?:(?!\\bzemory)[\\s\\S])*" + WRITES.source, "i").test(seg))) continue;
      const r = /--root[= ]("[^"]+"|'[^']+'|[^\s;&|"']+)/i.exec(seg);
      const into = SHELL.test(word) && /(?:^|[;&|"']\s*)(?:cd|set-location|sl|pushd)\s+("[^"]+"|'[^']+'|[^\s;&|"']+)/i.exec(seg);
      const target = r ? unquote(r[1]) : into ? unquote(into[1]) : here;
      if (!outsideOf(root, target)) continue;
      // target: the guard lets a scope line for that folder cover it
      return { flag: "outside", subject: raw, target: drivePath(target), msg: blocked(root, policy, "02-47", "a zemory command that writes, aimed at " + target +
        " - it writes into that repo and its store. Run it from the repo you work in; take the standard by reading docs_template/.") };
    }
    return null;
  } catch { return null; }
}`);
