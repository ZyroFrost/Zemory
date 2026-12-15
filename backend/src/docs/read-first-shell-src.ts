// The shell half of the read-before-write latch (02-59): which commands only LOOK and which ACT. Split out of
// read-first-src.ts (05/12, the file was over 300 lines); READ_FIRST_SOURCE joins it back in. String.raw: DO NOT use
// backticks or dollar-brace inside the source below.
export const READ_FIRST_SHELL = String.raw`// Shell commands that only LOOK: they run before the docs are read (searching memory, listing, git status...).
const LOOK = new Set(["ls", "dir", "pwd", "cd", "echo", "cat", "type", "head", "tail", "wc", "grep", "rg", "findstr", "tree",
  "stat", "file", "du", "df", "which", "where", "whoami", "hostname", "date", "true", "sleep",
  "get-childitem", "gci", "get-content", "gc", "select-string", "sls", "get-item", "gi", "test-path", "get-process", "gps",
  "get-date", "measure-object", "select-object", "where-object", "foreach-object", "format-table", "format-list", "out-string",
  "sort-object", "group-object", "convertfrom-json", "convertto-json", "resolve-path", "split-path", "join-path",
  "get-ciminstance", "write-output", "write-host", "get-filehash", "get-acl", "get-command", "get-location", "set-location",
  "start-sleep", "out-null", "get-member", "invoke-webrequest", "irm", "iwr", "curl"]);
const GIT_LOOK = /^(status|log|diff|show|rev-parse|ls-files|fetch|branch|remote|rev-list|blame|grep|ls-remote|describe|shortlog|cat-file|check-ignore)$/;
// Reading Global Memory and finding sessions IS how an agent learns what the docs do not say — never blocked (user 2026-10-08:
// "reading zemory and searching are the commands that point it at GM… do not ban session searches and GM reads").
const ZEMORY_LOOK = [/^memory (search|show|digest|info|stats|scan|status|context|conflicts|audit|verify|channel status|key (show|path))\b/,
  /^(peers|gates|validate|doctor|help|--version|-v)\b/, /^graph (impact|neighbors|path|docs|fitness)\b/,
  /^paths check\b/, /^sync --check\b/, /^plan (search|ls|show)\b/, /^changelog search\b/,
  // the opening routine (skill session-open steps 1 and 3) runs BEFORE the docs are read: titling (peers, above) and the
  // mail - blocked, a session read the docs and never came back to title itself (a department repo 20/11 kept "2-11-2026")
  /^msg (read|ls|wait|watch)\b/];

function segments(cmd) {
  const out = [];
  let cur = "", q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) { cur += c; if (c === q && cmd[i - 1] !== "\\") q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    // "2>&1" / "&>" are redirects, not command separators — splitting there made "1" a command (blocked every
    // "zemory memory search x 2>&1 | ..."; reported 2026-10-08).
    if (c === "&" && (cmd[i - 1] === ">" || cmd[i + 1] === ">")) { cur += c; continue; }
    if (c === ";" || c === "\n" || c === "&" || c === "|") { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}
function words(seg) {
  let s = seg.replace(/^\$[A-Za-z_][\w:]*\s*=\s*/, "").replace(/^\(+/, ""); // PowerShell "$x = <cmd>" · "(cmd)"
  const toks = s.split(/\s+/).map((t) => t.replace(/^["'(]+|["')]+$/g, "")).filter(Boolean);
  while (toks.length && (/^[A-Za-z_]\w*=/.test(toks[0]) || /^(sudo|env|command|nohup|time|nice|exec|&)$/i.test(toks[0]))) toks.shift();
  return toks;
}
// Does a shell command ACT (write · run a script · commit · send)? Anything not on the LOOK list acts — strict by design:
// before the docs are read, only reading is allowed.
function shellActs(cmd) {
  // A redirect into a real file writes (2>&1 · >$null · >/dev/null · > nul do not).
  if (/(^|[^\d&])>{1,2}\s*(?!&|\$null|\/dev\/null|nul\b)[^\s|;&]/i.test(cmd.replace(/(["'])(?:(?!\1).)*\1/g, ""))) return true;
  for (const seg of segments(cmd)) {
    // A property ASSIGNMENT on an object writes, whatever command produced it: "(Get-Item f).LastWriteTime = ..." (real trial).
    if (/\)\s*\.\s*[A-Za-z_]\w*\s*=(?!=)/.test(seg)) return true;
    // A request that SENDS data acts (a mail API, a webhook): curl -X POST / -d · Invoke-WebRequest -Method Post / -Body.
    if (/^(curl|invoke-webrequest|iwr|irm|invoke-restmethod)\b/i.test(seg.trim()) && /\s(-X\s*(POST|PUT|PATCH|DELETE)|-d\b|--data|-F\b|-Method\s+(Post|Put|Patch|Delete)|-Body\b|-InFile\b)/i.test(seg)) return true;
    // 05/12: a download saved to a file writes it (curl -o · -O · --output · -OutFile)
    if (/^(curl|invoke-webrequest|iwr|irm|invoke-restmethod)\b/i.test(seg.trim()) && /\s(-o\b|-O\b|--output\b|--remote-name\b|-OutFile\b)/.test(seg)) return true;
    // 05/12: the block a ForEach-Object / Where-Object runs is judged as commands ("ls | % { Remove-Item $_ }" acts)
    const block = /^\s*(foreach-object|foreach|where-object|%|\?)\s*\{([\s\S]*?)\}?\s*$/i.exec(seg);
    if (block) {
      const inner = segments(block[2]).filter((s) => !/^[$"'\[(]/.test(s)).join("; ");
      if (inner && shellActs(inner)) return true;
      continue;
    }
    const w = words(seg);
    if (w.length > 1 && /^npx$/i.test(w[0])) w.shift(); // "npx zemory peers"
    if (!w.length) continue;
    // a bare variable printed ("$env:CLAUDE_CODE_SESSION_ID; zemory peers --fix ..." - the warehouse repo 24/11) only looks
    if (w.length === 1 && /^\$[A-Za-z_][\w:]*$/.test(w[0])) continue;
    const name = w[0].replace(/\\/g, "/").split("/").pop().toLowerCase().replace(/\.(exe|cmd|ps1)$/, "");
    if (LOOK.has(name)) continue;
    if (name === "git") {
      // Skip git's GLOBAL options before the subcommand: "git -C <dir> status" is a look (Dept_FIN 2026-10-08).
      let i = 1;
      while (i < w.length && w[i].startsWith("-")) {
        if (/^(-C|-c|--git-dir|--work-tree|--namespace|--exec-path)$/.test(w[i])) i += 2;
        else i += 1;
      }
      // 05/12: "git branch -D x" deletes, "git branch x" creates, "git remote add" changes - only the listing forms look
      const rest = w.slice(i + 1);
      const changes = (w[i] === "branch" && (rest.some((a) => /^(-[dDmMcCfu]|--(delete|move|copy|force|set-upstream-to|unset-upstream|edit-description)\b)/.test(a)) ||
        (rest.some((a) => !a.startsWith("-")) && !rest.some((a) => /^(-l|--list|--contains|--no-contains|--merged|--no-merged|--points-at|--sort|--format)\b/.test(a))))) ||
        (w[i] === "remote" && /^(add|remove|rm|rename|set-url|set-head|set-branches|prune|update)$/.test(rest[0] || ""));
      if (GIT_LOOK.test(w[i] || "") && !changes) continue;
    }
    if (name === "zemory" && ZEMORY_LOOK.some((re) => re.test(w.slice(1).join(" ")))) continue;
    if (name === "node" && w[1] && /dist[\\/]cli\.js$/.test(w[1]) && ZEMORY_LOOK.some((re) => re.test(w.slice(2).join(" ")))) continue;
    return true;
  }
  return false;
}

// 05/12: code handed inline to an interpreter (node -e · python -c · pwsh -Command) is a script too - a script_re door reads
// it as it reads a script file the command runs.
function inlineCode(cmd) {
  return segments(String(cmd || "")).filter((s) =>
    /^(node|python3?|py|deno|bun|pwsh|powershell|bash|sh)(\.exe)?\s(?:[^"']*\s)?(-e|-p|-c|--eval|--print|-Command)\s/i.test(s.trim()));
}

// The scripts a command RUNS — the first script after an interpreter, or a script standing as the command itself. A file the
// command merely names (a test fed to "node --test", a path handed to grep) is not run: reading its text made a test that
// names a mail library in a fixture demand write-style (caught in the zemory session that fixed Dept_FIN's report, 2026-10-08).
// Moved here from read-first-src.ts (12/12, that file was over 300 lines); it uses fs, path and norm of the joined source.
const INTERP = /^(python|python3|py|node|deno|bun|pwsh|powershell|bash|sh|cmd|uv|poetry)$/;
const TESTISH = /(^|[\\\/])(tests?|__tests__)[\\\/]|\.test\.|_test\.|(^|[\\\/])test_[^\\\/]*$/i;
function scriptsRun(cmd) {
  const out = [];
  for (const seg of segments(cmd)) {
    // A quoted string standing first is a VALUE ("$f = 'x.js'"), not a command — caught live the same day.
    if (/^["']/.test(seg.replace(/^\$[A-Za-z_][\w:]*\s*=\s*/, "").trim())) continue;
    const w = words(seg);
    if (!w.length) continue;
    const name = w[0].replace(/\\/g, "/").split("/").pop().toLowerCase().replace(/\.exe$/, "");
    // A script token is a PLAIN path — "@('a.cjs','b.json')" (a PowerShell array) is data, not a run (caught live).
    const isScript = (x) => /^[\w.\-\\\/:~]+\.(py|ps1|js|mjs|cjs|cmd|bat|sh)$/i.test(x);
    let s = null;
    if (isScript(w[0])) s = w[0];
    else if (INTERP.test(name)) s = w.slice(1).find(isScript) || null;
    if (s && !TESTISH.test(s)) out.push(s);
  }
  return out;
}

// Contents of the script files a text names (relative to the repo root or to the naming file's folder), following
// "hops" more levels. Files over 512 KB or unreadable are skipped (fail-open).
const SCRIPT_RE = /[A-Za-z0-9_.\-\\\/:]+\.(py|ps1|js|mjs|cjs|cmd|bat|sh)\b/gi;
function scriptsOf(root, text, hops, from, seen) {
  seen = seen || new Set();
  const out = [];
  for (const m of String(text).match(SCRIPT_RE) || []) {
    const rel = m.replace(/^["']+/, "");
    for (const base of [from, root]) {
      if (!base) continue;
      const abs = path.resolve(base, rel);
      if (seen.has(norm(abs))) break;
      let st = null;
      try { st = fs.statSync(abs); } catch {}
      if (!st || !st.isFile() || st.size > 512 * 1024) continue;
      seen.add(norm(abs));
      let txt = "";
      try { txt = fs.readFileSync(abs, "utf8"); } catch { break; }
      out.push(txt);
      if (hops > 0) out.push(...scriptsOf(root, txt, hops - 1, path.dirname(abs), seen));
      break;
    }
  }
  return out;
}`;
