// Part 2 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_2 = `function outsideRoots() {
  if (OUTSIDE_OK) return OUTSIDE_OK;
  const list = [ROOT, os.tmpdir(), process.env.TEMP, process.env.TMP, path.join(os.homedir(), ".claude")];
  for (const r of POLICY.allowed_roots || []) {
    const s = String(r);
    list.push(/^~/.test(s) || path.isAbsolute(s) ? s : path.resolve(ROOT, s));
  }
  OUTSIDE_OK = [...new Set(list.filter(Boolean).map(canonPath))];
  return OUTSIDE_OK;
}

// A variable set to a literal in the same command (\`$sp = "C:\\…"\` · \`S="/c/…"\` · \`S=/c/…\`, 2026-10-19) is replaced by its value;
// a variable the command does not set stays as written. $env:TEMP / %TEMP% at the start become the temp folder. 07/12: an
// unquoted value naming another variable (\`d=/d/Apps/$r\` in a for loop) was left unset, so \`"$d/../x"\` read as a folder of the
// repo and a write outside it passed; such a value is kept now, its own variables expanded where the command sets them.
function literalExpander(bare) {
  const vars = {};
  for (const m of bare.matchAll(/(?:^|[\\s;&|(])\\$([A-Za-z_]\\w*)\\s*=\\s*(["'])([^"'\\n]+)\\2/g)) vars[m[1].toLowerCase()] = m[3];
  for (const m of bare.matchAll(/(?:^|[\\s;&|(])([A-Za-z_]\\w*)=(["'])([^"'\\n]+)\\2/g)) vars[m[1].toLowerCase()] = m[3];
  for (const m of bare.matchAll(/(?:^|[\\s;&|(])([A-Za-z_]\\w*)=([^\\s;&|"'=]+)(?=[\\s;&|]|$)/g)) if (!(m[1].toLowerCase() in vars)) vars[m[1].toLowerCase()] = m[2];
  const sub = (s) => s.replace(/\\$\\{?([A-Za-z_]\\w*)\\}?/g, (all, n) => (n.toLowerCase() in vars ? vars[n.toLowerCase()] : all));
  return (t) => sub(sub(String(t)))
    .replace(/^\\$env:(TEMP|TMP)/i, process.env.TEMP || "").replace(/^%(TEMP|TMP)%/i, process.env.TEMP || "");
}

// The folder a segment runs in: a \`cd\` / \`Set-Location\` / \`pushd\` segment moves it for the segments after it (2026-10-19:
// \`cd <scratch> && mkdir x\` was judged against the session's folder and blocked as a write into a protected path).
function segmentFolders(bare, expand) {
  let base = process.cwd();
  const out = new Map();
  for (const seg of splitSegments(bare)) {
    out.set(seg, base);
    const m = /^\\s*(?:cd|set-location|sl|pushd|chdir)\\s+(?:-path\\s+|-literalpath\\s+)?("[^"]+"|'[^']+'|\\S+)/i.exec(seg);
    if (m) {
      let d = expand(m[1].replace(/^["']|["']$/g, ""));
      if (process.platform === "win32") { const w = /^\\/([A-Za-z])(\\/|$)/.exec(d); if (w) d = w[1] + ":/" + d.slice(3); }
      if (/^~([\\\\/]|$)/.test(d)) d = os.homedir() + d.slice(1);
      if (d && d !== "-") base = path.resolve(base, d);
    }
  }
  return out;
}

// SCRATCH (plan/27 §2h c): what the agent made to work and may delete without asking - anything in the session's scratch folder
// (<tmp>/claude/<project>/<session>/scratchpad) and any path with a segment named _scratch_* (the one name for a temp file or
// folder the agent has to put elsewhere, a mkdtemp prefix included). Anything else still asks.
const SCRATCH_DIR = /\\/claude\\/[^/]+\\/[^/]+\\/scratchpad(\\/|$)/;
function isScratchPath(p) {
  const c = canonPath(p);
  if (/(^|\\/)_scratch_[^/]*(\\/|$)/.test(c)) return true;
  if (!SCRATCH_DIR.test(c)) return false;
  return [os.tmpdir(), process.env.TEMP, process.env.TMP].filter(Boolean).map(canonPath).some((r) => c.startsWith(r + "/"));
}
// The targets of the delete commands on a line, resolved to absolute paths: a quote glued to a word is dropped ("$S"/x -> $S/x),
// a variable set in the command and $TEMP / $TMP / $env:TEMP are expanded, a relative target is taken from the folder its
// segment runs in (cd), a Get-ChildItem -Filter is joined to its path, and the items of a pipeline ($_) are its source's.
const DEL_VALUE_PARAMS = /^-(erroraction|warningaction|informationaction|progressaction|errorvariable|warningvariable|outvariable|pipelinevariable|exclude|credential|stream|depth)$/i;
function deleteTargets(bare, cmds) {
  const expand0 = literalExpander(bare);
  const expand = (t) => expand0(t).replace(/\\$\\{?(?:env:)?(TEMP|TMP)\\}?/gi, (all, v) => process.env[v.toUpperCase()] || all);
  const folders = segmentFolders(bare, expand);
  const out = [];
  for (const seg of splitSegments(bare)) {
    const glued = seg.replace(/(["'])([^"'\\s]*)\\1(?=[^\\s;&|])/g, "$2").replace(/([^\\s"'])(["'])([^"'\\s]*)\\2/g, "$1$3");
    // a PowerShell block brace ({ Remove-Item … }) is no target, a \${VAR} is kept whole
    const toks = glued.split(/[\\s'"()]+/).map((t) => (/\\$\\{/.test(t) ? t : t.replace(/^\\{+|\\}+$/g, ""))).filter(Boolean);
    const at = toks.findIndex((t) => cmds.test(t.toLowerCase()));
    if (at < 0) continue;
    const here = folders.get(seg) || process.cwd();
    const rest = toks.slice(at + 1);
    let last = -1;
    for (let i = 0; i < rest.length; i++) {
      const t = rest[i];
      if (/^-(filter|include)$/i.test(t) && rest[i + 1]) {
        if (last >= 0) out[last] = path.join(out[last], expand(rest[i + 1]));
        i++;
        continue;
      }
      if (DEL_VALUE_PARAMS.test(t)) { i++; continue; }
      if (t.startsWith("-") || /^\\/[A-Za-z]$/.test(t) || /^\\$(_|psitem)\\b/i.test(t)) continue;
      if (cmds.test(t.toLowerCase()) || /^(foreach-object|%|where-object|\\?)$/i.test(t)) continue;
      let x = expand(t);
      if (process.platform === "win32") { const w = /^\\/([A-Za-z])(\\/|$)/.exec(x); if (w) x = w[1] + ":/" + x.slice(3); }
      out.push(isAbsTok(x, false) ? x : path.resolve(here, x));
      last = out.length - 1;
    }
  }
  return out;
}
const scratchOnly = (targets) => targets.length > 0 && targets.every(isScratchPath);

// A path token of a segment as an absolute path: variables expanded, a relative path joined to the segment's folder.
function inFolder(tok, base, expand) {
  let t = expand(String(tok).replace(/^["']|["']$/g, ""));
  if (process.platform === "win32") { const w = /^\\/([A-Za-z])(\\/|$)/.exec(t); if (w) t = w[1] + ":/" + t.slice(3); }
  if (!t || path.isAbsolute(t) || /^[A-Za-z]:/.test(t) || /^~/.test(t)) return t;
  return base === process.cwd() ? t : path.join(base, t);
}

function isOutside(tok, strict) {
  const t = String(tok).replace(/^["']|["']$/g, "").trim();
  if (!t || DEVICE_OK.test(t) || /^\\/tmp\\//i.test(t)) return false;
  // Inside an interpreter payload, \`/x/\` (one segment, slash-closed, optional flags) is a regex literal, not a folder at
  // the root of the disk.
  if (strict && /^\\/[^\\/\\s]+\\/[gimsuy]*$/.test(t)) return false;
  if (!isAbsTok(t, strict)) return false;
  const c = canonPath(t);
  return !outsideRoots().some((r) => c === r || c.startsWith(r + "/"));
}

// String literals that are only ARGUMENTS of a text operation are data, not a place being written. False block
// reported 2026-10-07 (session db-warehouse-fa): \`python -c "...s.replace('E:\\\\_retired','E:\\\\Legacy')..."\` edited
// two .md files INSIDE the repo and was blocked as "writing into E:\\_retired". \`os.path.join\` is NOT dropped - it
// builds write paths. The write call's own argument (\`open('C:/x','w')\`) is untouched, so a real outside write still blocks.
// An argument list may hold string literals WITH parentheses in them (\`.split("assert.match(r.say, /x/,")\`) — measured
// 2026-10-16: \`[^()]*\` stopped at the first "(" inside the string and the regex literal \`/02-10/\` reached the path check.
const TEXT_ARGS = String.raw\`\\((?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|[^()"'])*\\)\`;
function dropTextOps(s) {
  return String(s)
    // (?<!path): os.path.join / path.join build the write path and keep their arguments (2026-10-19, a write slipped through)
    .replace(new RegExp("(?<!path)\\\\.(replace|replaceAll|startswith|endswith|startsWith|endsWith|split|join|rsplit|find|rfind|index|count|includes|strip|lstrip|rstrip)\\\\s*" + TEXT_ARGS, "g"), ".$1()")
    .replace(new RegExp("\\\\b(re\\\\.sub|re\\\\.search|re\\\\.match|re\\\\.findall|print|console\\\\.log)\\\\s*" + TEXT_ARGS, "g"), "$1()")
    // a stream's event name is no path: p.stdout.on("data", ...) (2026-11-23). Only the known event names are dropped, and
    // the rest of the call is kept, so a write inside the callback is still judged
    .replace(/\\.(on|once|off|addListener|removeListener|prependListener|prependOnceListener)\\s*\\(\\s*(["'])(?:data|end|close|error|exit|finish|drain|readable|line|message|spawn|open|disconnect)\\2/g, ".$1(");
}

// LAYOUT DOOR (layout-door.cjs, policy.layout): a write target outside the repo is judged against the disk standard
// before the outside-the-repo flag is looked at, and no flag opens it - 01/12: a session flagged its own way into D:/Tools.
function layoutDeny(target) {
  if (!POLICY.layout) return;
  let msg = null;
  try { msg = require(path.join(HERE, "layout-door.cjs")).check(String(target).replace(/^["']|["']$/g, ""), POLICY); } catch { msg = null; }
  if (msg) deny(msg);
}

// 05/12 (the person): a cross-repo job they gave is asked about ONCE, not per step. A flag .allow-outside whose text holds a line
// \`scope: <folder>\` opens every write under that folder while it is used at least once an hour (each use renews it); a target
// outside it, or a branch with no path (another machine, SQL), still blocks - a scoped flag is never spent as a one-use flag.
const SCOPE_IDLE_MS = 60 * 60 * 1000;
const normPath = (p) => { let r = String(p).replace(/^["']|["']$/g, ""); if (process.platform === "win32") r = r.replace(/^\\/([a-zA-Z])(?=\\/|$)/, "$1:"); const s = path.resolve(r).replace(/\\\\/g, "/").replace(/\\/+$/, ""); return process.platform === "win32" ? s.toLowerCase() : s; }; // a Git Bash /d/x is d:/x (19/12)
function scopeOf() {
  const file = (POLICY.flags || {}).outside;
  if (!file) return null;
  const p = path.join(ROOT, POLICY.flags_dir, file);
  let text = "", mtime = 0;
  try { text = fs.readFileSync(p, "utf8"); mtime = fs.statSync(p).mtimeMs; } catch { return null; }
  const m = /^scope:\\s*(.+?)\\s*$/m.exec(text);
  if (!m) return null;
  if (Date.now() - mtime > SCOPE_IDLE_MS) { try { fs.unlinkSync(p); } catch {} return null; }
  return { p, dir: normPath(m[1]) };
}
// 08/12 (the person, Rule_Gate_44 Do 10): a HOST repo grants a guest repo a place of its own - "dashboard as the full overall manager
// of the dashboard module, it can work on any part, the other depts may help but only where they are granted". The host's own marker
// (docs/.harness.json, nearest above the target, never this repo's) holds grants: [{repo, paths: [...], by}]; a write whose
// target is inside a path granted to THIS repo (its folder name) passes without a flag. A grant never covers the host's
// harness, its marker or git: those paths stay blocked whatever the grant says. No flag is spent.
const GRANT_NEVER = ["docs/.harness.json", "docs/.harness-state", "docs/agent", "docs/hooks", ".claude", ".git", ".github"];
function grantOf(target) {
  try {
    if (!target) return null;
    const t = normPath(target);
    const me = normPath(ROOT);
    const myName = me.split("/").pop();
    let dir = t;
    for (let i = 0; i < 40; i++) {
      const cut = dir.lastIndexOf("/");
      if (cut <= 0) return null;
      dir = dir.slice(0, cut);
      if (dir === me || me.startsWith(dir + "/") || dir.startsWith(me + "/")) return null;
      let marker = null;
      try { marker = JSON.parse(fs.readFileSync(dir + "/docs/.harness.json", "utf8")); } catch { continue; }
      const rel = t.slice(dir.length + 1);
      const relOfHost = (p) => normPath(dir + "/" + String(p)).slice(dir.length + 1);
      if (GRANT_NEVER.some((n) => { const k = relOfHost(n); return rel === k || rel.startsWith(k + "/"); })) return null;
      for (const g of (marker && Array.isArray(marker.grants)) ? marker.grants : []) {
        if (!g || relOfHost(String(g.repo || "_")).split("/").pop() !== myName) continue;
        for (const raw of Array.isArray(g.paths) ? g.paths : []) {
          const p = relOfHost(raw);
          if (!p || p.startsWith("..") || p.split("/").includes("..") || /[\\[\\]^]/.test(p)) continue;
          if (p.includes("*")) {
            const esc = (s) => s.split("").map((c) => (".+?$(){}|".includes(c) ? "[" + c + "]" : c)).join("");
            if (new RegExp("^" + p.split("*").map(esc).join("[^/]*") + "$").test(rel)) return { host: dir, path: String(raw) };
          } else if (rel === p || (String(raw).endsWith("/") && rel.startsWith(p + "/"))) return { host: dir, path: String(raw) };
        }
      }
      return null;
    }
    return null;
  } catch { return null; }
}
function denyOutside(what, subject, target) {
  if (grantOf(target)) return;
  const scope = scopeOf();
  if (scope) {
    const t = target ? normPath(target) : "";
    if (t && (t === scope.dir || t.startsWith(scope.dir + "/"))) { try { fs.utimesSync(scope.p, new Date(), new Date()); } catch {} return; }
  } else if (consumeFlag("outside", subject)) return;
  deny("BLOCKED (guard layer 1): " + what + " - " +
    (POLICY.outside_reason || "work stays inside the project folder (Rule_Gate_44_RepoScope)") + flagTip("outside") +
    (scope ? "\\n(The flag there is scoped to " + scope.dir + " and does not cover this.)" : "\\nA cross-repo job the user gave: one " +
      "flag for the whole job - write the line \`scope: <that repo's folder>\` into it."));
}

// Split a segment into words the way a shell would for quoting (quotes removed, spaces inside them kept),
// so \`"C:/Program Files/x"\` stays ONE path.
function shellWords(seg) {
  const out = [];
  let cur = "";
  let q = null;
  let had = false;
  for (const c of seg) {
    if (q) { if (c === q) q = null; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; had = true; continue; }
    if (/\\s/.test(c)) { if (cur || had) out.push(cur); cur = ""; had = false; continue; }
    cur += c;
  }
  if (cur || had) out.push(cur);
  return out;
}

// \`.\` / \`(local)\` / \`127.0.0.1\` / \`localhost\` are one machine; \`tcp:\` and \`,1433\` are transport, not identity.
function normServer(raw) {
  let s = String(raw || "").trim().replace(/^["']|["']$/g, "").replace(/\\\\+/g, "\\\\").toLowerCase();
  s = s.replace(/^(tcp|np|lpc):/, "").replace(/,\\s*\\d+$/, "");
  const cut = s.indexOf("\\\\");
  const host = cut < 0 ? s : s.slice(0, cut);
  const inst = cut < 0 ? "" : s.slice(cut);
  return (/^(\\.|\\(local\\)|localhost|127\\.0\\.0\\.1)$/.test(host) ? "localhost" : host) + inst;
}

// Target servers written out in the command: \`sqlcmd -S x\` / \`-Sx\` (case-sensitive: \`-s\` is sqlcmd's column
// separator), \`Invoke-Sqlcmd -ServerInstance x\`, and \`Server=x\` / \`Data Source=x\` in a connection string.
function sqlTargets(cmd, segs) {
  const out = [];
  const interp = segs.some((s) => SEG_INTERP.test(cmdWordOf(s)));
  const zones = interp && /\\b(sqlcmd|osql|bcp)\\b/i.test(cmd) ? [cmd] : segs.filter((s) => /^(sqlcmd|osql|bcp)$/.test(cmdWordOf(s)));
  let m;
  for (const z of zones) {
    const re = /(?:^|\\s)-S(?![A-Za-z]*Instance)\\s*("[^"]*"|'[^']*'|[^\\s"';|&]+)/g;
    while ((m = re.exec(z))) out.push(m[1]);
  }
  const re2 = /-ServerInstance\\s+("[^"]*"|'[^']*'|[^\\s"';|&]+)/gi;
  while ((m = re2.exec(cmd))) out.push(m[1]);
  const re3 = /\\b(?:Server|Data\\s+Source)\\s*=\\s*["']?([^;"'\\s]+)/gi;
  while ((m = re3.exec(cmd))) out.push(m[1]);
  return out.map(normServer).filter(Boolean);
}

// Drop ONLY the payload of -m/--message and heredocs (where false positives are born), keeping the rest intact.
// Dropping EVERY quoted string was a measured hole: a command wrapped in bash -c "..." was wiped clean =>
// the guard saw nothing => every layer-1 rule went silent.
function stripMessages(cmd) {
  let out = cmd.replace(/(?:-m|--message=?)\\s*(['"])[\\s\\S]*?\\1/g, " -m MSG ");
  out = out.replace(/<<-?\\s*(['"]?)(\\w+)\\1[\\s\\S]*?^\\2/gm, " HEREDOC ");
  return out;
}

// Read \`git\` as A COMMAND, not as a fragment of a path (fixed 2026-08-20, prompted by
// the PBI repo report plus a reproduction: \`cat .git/hooks/pre-push\` was read as "git push" => BLOCKED WRONGLY
// right when someone follows the \`hook guard\` instructions):
//   (?<!\\.)  — \`git\` after a dot is a path or a name (\`.git/hooks\` · \`repo.git\`), not the command
//   (?![\\\\/]) — \`git\` glued to \`/\` or \`\\\` is a path carrying on (\`.git/hooks/...\`)
// Van bat du 8 ca do 2026-08-20: \`git push\` · \`cd x && git push\` · \`/usr/bin/git push\` ·
// \`sudo git push\` · \`env A=1 git push\`. Do NOT use "first token of the line" — the last three cases would slip.
// \`git.exe\` is git too (04/12: \`git.exe push\` passed).
const GIT_CMD = "(?<!\\\\.)\\\\bgit\\\\b(?:\\\\.exe\\\\b)?(?![\\\\\\\\/])";
const GIT_WORD = /^git(\\.exe)?$/;
// global options between \`git\` and its subcommand: \`git -C . reset --hard\` is a reset (04/12)
const GIT_OPTS = "(?:\\\\s+(?:-[Cc]\\\\s+\\\\S+|--?[\\\\w-]+(?:=\\\\S+)?))*\\\\s+";
// \`push\` must be ONE ARGUMENT, not a fragment of a longer name (and, measured 2026-08-22 by this very
// session): \`\\\\bpush\\\\b\` also matches a token INSIDE a file name because \`-\` and \`.\` are non-word characters, so
// \`git check-ignore -v docs/hooks/.allow-push\` was blocked as a real push command — that is, the very
// even the command that INSPECTS THE FLAG could not run. Requiring whitespace right before \`push\` catches only \`push\` in its real sense.
// \`push\` must also be git's SUBCOMMAND: only global options may stand between (\`git -C dir push\` · \`git --no-pager push\`).
// \`git stash push\` is a stash, not a push - it was blocked as one (2026-10-17).
// \`git subtree push\` pushes too (04/12).
const PUSH_ARG = "(?:\\\\s+(?:-[Cc]\\\\s+\\\\S+|--?[\\\\w-]+(?:=\\\\S+)?))*\\\\s+(?:subtree\\\\b[^\\\\n;|&]*?\\\\s)?push\\\\b";

// ── COMMAND POSITION: match a TOKEN where a command belongs, not a string anywhere ─────
//
// Hole measured 2026-08-26 (hit three times in ONE real working session): the guard only scanned STRINGS, so a
// command name sitting inside a piece of PROSE was blocked too:
//     echo "=== git remote (not pushed) ==="   -> blocked by the git push rule
//     echo "trying rm -rf"                     -> blocked by the recursive delete rule
// Blocking wrongly leads straight to "a noisy gate is an ignored gate" (rule 7, .claude/skills/harness-audit).
//
// The fix: split the line into SEGMENTS (outside quotes), read each segment's FIRST WORD as its
// command name, then scan only the segments where that name really IS the command. \`echo\` is never \`git\`.
//
// 🔴 MANDATORY EXCEPTION - INTERPRETERS: \`bash -c "…"\` · \`node -e "…"\` · \`python -c "…"\` carry
// the quoted content IS the real command. On meeting an interpreter (in ANY segment, including the last one in
// a pipe such as \`echo x | bash\`) we go back to scanning the WHOLE line as before - blocking wrongly beats a hole.
// A shell keyword before a command is a wrapper too (07/12: \`for d in x; do rm -rf "$d"; done\` passed, its word was \`do\`).
const SEG_WRAPPER = /^(sudo|doas|env|command|nohup|time|nice|exec|do|then|else|elif|if|while|until|!)$/i;
const SEG_INTERP = /^(bash|sh|zsh|dash|ksh|pwsh|powershell|cmd|node|nodejs|python|python3|py|perl|ruby|deno|bun)$/i;

// Split on ; | & and newlines, BUT ignore a separator that sits inside quotes.
function splitSegments(cmd) {
  const out = [];
  let cur = "";
  let q = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (q) {
      cur += c;
      if (c === q && cmd[i - 1] !== "\\\\") q = null;
      continue;
    }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === ";" || c === "\\n" || c === "&" || c === "|") { out.push(cur); cur = ""; continue; }
    cur += c;
  }
  out.push(cur);
  return out.filter((s) => s.trim());
}

// The command name of a segment: drop environment assignments (A=1), drop wrappers (sudo/env/…), take
// basename va bo nhay. \`/usr/bin/git\` -> \`git\`; \`env A=1 sudo git\` -> \`git\`.
`;
