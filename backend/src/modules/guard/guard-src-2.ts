// Part 2 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_2 = `function outsideRoots() {
  if (OUTSIDE_OK) return OUTSIDE_OK;
  const list = [ROOT, os.tmpdir(), process.env.TEMP, process.env.TMP, path.join(os.homedir(), ".claude", "plans")];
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
  // a file or folder mktemp makes in this very command is its own scratch, whatever its name turns out to be (23/12)
  for (const m of bare.matchAll(/(?:^|[\\s;&|(])([A-Za-z_]\\w*)="?\\$\\(mktemp\\b[^)]*\\)/g)) vars[m[1].toLowerCase()] = path.join(os.tmpdir(), "_scratch_mktemp");
  for (const m of bare.matchAll(/\\$([A-Za-z_]\\w*)\\s*=\\s*\\(?\\s*Join-Path\\s+\\$env:(?:TEMP|TMP)\\s+(["'])([^"'\\n]+)\\2/gi)) vars[m[1].toLowerCase()] = path.join(os.tmpdir(), m[3]);
  const sub = (s) => s.replace(/\\$\\{?([A-Za-z_]\\w*)\\}?/g, (all, n) => (n.toLowerCase() in vars ? vars[n.toLowerCase()] : all));
  return (t) => sub(sub(String(t))).replace(/^\\$env:(TEMP|TMP)/i, process.env.TEMP || "").replace(/^%(TEMP|TMP)%/i, process.env.TEMP || "")
    .replace(/^\\$\\{?(TEMP|TMP)\\}?(?=[\\\\/]|$)/, process.env.TEMP || "$TEMP");
}

// The folder a segment runs in: a \`cd\` / \`Set-Location\` / \`pushd\` segment moves it for the segments after it (2026-10-19:
// \`cd <scratch> && mkdir x\` was judged against the session's folder and blocked as a write into a protected path).
function segmentFolders(bare, expand) {
  let base = process.cwd();
  const out = new Map();
  for (const seg of splitSegments(bare)) { out.set(seg, base); base = cdTo(seg, base, expand); }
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
// A listing narrowed by Where-Object to scratch names (\`gci $env:TEMP | ? { $_.Name -like '_scratch_*' } | Remove-Item\`) deletes those items and
// no other: read as the -Filter it stands for. Every condition must be a plain comparison of a property, joined by -and alone: a group, a
// call, an -or, a -not or anything else not known here leaves the whole folder as the target.
const SCRATCH_NAME = /^\\$_\\.(?:Base)?Name\\s+-[ci]?(?:like\\s+(["'])_scratch_[\\w*.-]*\\1|match\\s+(["'])\\^_scratch_[\\w-]*\\2)$/i;
const PLAIN_TEST = /^\\$_\\.\\w+(?:\\s+-[ci]?(?:eq|ne|lt|le|gt|ge|like|notlike|match|notmatch)\\s+(?:'[^'\\n]*'|"[^"$\`\\n]*"|\\d+(?:[kmgt]b)?|\\$(?:true|false|null)|\\(Get-Date\\)(?:\\.Add\\w+\\(-?\\d+\\))?))?$/i;
const PIPE_DEL = /(?:^|[^\\w.-])(?:remove-item|ri|rm|rmdir|rd|del|erase)(?![\\w-])/i;
const PIPE_KEEP = /^(?:(?:where-object|where|\\?)(?=[\\s{])|sort-object\\s+\\w+(?:\\s+-desc\\w*)?$|select-object(?:\\s+-(?:first|last|skip)\\s+\\d+)+$)/i;
const PIPE_END = /^(?:(?:foreach-object|foreach|%)\\s*\\{\\s*)?(?:remove-item|ri|rm|rmdir|rd|del|erase)(?![\\w-])([^{}()\`]*)\\}?$/i;
// Is every piped delete of the line fed by a listing of its own, with nothing between that swaps the items? A delete fed by anything else
// (\`gi docs | Remove-Item\`) must not be judged by the target of the listing beside it.
function ownListing(line) {
  return line.split(/;|&&|\\|\\||\\n/).every((s) => {
    const st = s.split("|").map((x) => x.trim()), k = st.findIndex((x, i) => i > 0 && PIPE_DEL.test(x));
    if (k < 0) return true;
    const end = PIPE_END.exec(st[k]);
    return /^(?:get-childitem|gci|ls|dir)(?![\\w-])/i.test(st[0]) && st.slice(1, k).every((x) => PIPE_KEEP.test(x)) && Boolean(end) &&
      !/\\$(?!(?:(?:_|psitem)(?:\\.FullName)?|true|false)(?![\\w.:\\\\/]))/i.test(end[1]) && !st.slice(k + 1).some((x) => PIPE_DEL.test(x));
  });
}
function whereAsFilter(line) {
  if (!ownListing(line)) return line;
  return line.replace(/\\b(Get-ChildItem|gci|ls|dir)\\b([^|;&\\n{}]*)\\|\\s*(?:Where-Object|where|\\?)\\s*(?:\\{([^{};\\n]*)\\}|\\s(Name\\s+-[^|;&\\n{}]*))\\s*(?=\\|(?!\\|))/gi, (all, cmd, args, block, bareCond) => {
    const cond = block === undefined ? "$_." + bareCond.trim() : block;
    const parts = cond.split(/\\s-and\\s/i).map((p) => p.trim().replace(/^\\(([^()]*)\\)$/, "$1").trim());
    return parts.every((p) => PLAIN_TEST.test(p)) && parts.some((p) => SCRATCH_NAME.test(p)) ? cmd + args + " -Filter '_scratch_*' " : all;
  });
}
// The targets of the delete commands on a line, resolved to absolute paths: a quote glued to a word is dropped ("$S"/x -> $S/x),
// a variable set in the command and $TEMP / $TMP / $env:TEMP are expanded, a relative target is taken from the folder its
// segment runs in (cd), a Get-ChildItem -Filter is joined to its path, and the items of a pipeline ($_) are its source's.
const DEL_VALUE_PARAMS = /^-(erroraction|warningaction|informationaction|progressaction|errorvariable|warningvariable|outvariable|pipelinevariable|exclude|credential|stream|depth)$/i;
function deleteTargets(line, cmds) {
  const bare = whereAsFilter(line);
  const expand0 = literalExpander(bare);
  const expand = (t) => expand0(t).replace(/\\$\\{?(?:env:)?(TEMP|TMP)\\}?/gi, (all, v) => process.env[v.toUpperCase()] || all);
  const folders = segmentFolders(bare, expand);
  const out = [];
  for (const seg of splitSegments(bare)) {
    const glued = seg.replace(/(["'])([^"'\\s]*)\\1(?=[^\\s;&|])/g, "$2").replace(/([^\\s"'])(["'])([^"'\\s]*)\\2/g, "$1$3");
    // a PowerShell block brace ({ Remove-Item … }) is no target, a \${VAR} is kept whole
    const toks = glued.split(/[\\s'"()]+/).map((t) => (/\\$\\{/.test(t) ? t : t.replace(/^\\{+|\\}+$/g, ""))).filter(Boolean);
    const at = toks.findIndex((t) => cmds.test(cmdName(t)));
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
      if (/^(?:\\d*|&)[<>]/.test(t)) { if (/^(?:\\d*|&)[<>]{1,2}$/.test(t)) i++; continue; } // 2>/dev/null is no target (23/12: it asked a flag for the agent's own scratch)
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
  if (!t || DEVICE_OK.test(t) || path.isAbsolute(t) || /^[A-Za-z]:/.test(t) || /^~/.test(t)) return t;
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
const AWAY = new Set(); // the places outside the repo this call writes: the read-first latch asks for the structure over each (02-59_read-first.cjs)
function layoutDeny(target) {
  AWAY.add(String(target).replace(/^["']|["']$/g, ""));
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
// Rule_Gate_44 Do 5, 10a, 10c: a scope line opens the work in another repo, never that repo's harness, marker, flags or git - a
// guest that wrote the line for the host's folder could write the host's laws and widen its own grant in the host's marker.
// True when the target is one of those paths of the repo that holds it: the nearest folder above it with a marker or a .git,
// never this repo.
function hostHarness(target) {
  try {
    if (!target) return false;
    const t = normPath(target), me = normPath(ROOT);
    let dir = t;
    for (let i = 0; i < 40; i++) {
      const cut = dir.lastIndexOf("/");
      if (cut <= 0) return false;
      dir = dir.slice(0, cut);
      if (dir === me || dir.startsWith(me + "/")) return false;
      if (!fs.existsSync(dir + "/docs/.harness.json") && !fs.existsSync(dir + "/.git")) continue;
      const rel = t.slice(dir.length + 1);
      return GRANT_NEVER.some((n) => { const k = normPath(dir + "/" + n).slice(dir.length + 1); return rel === k || rel.startsWith(k + "/"); });
    }
    return false;
  } catch { return false; }
}
function denyOutside(what, subject, target) {
  if (grantOf(target)) return;
  const scope = scopeOf();
  let never = false;
  if (scope) {
    const t = target ? normPath(target) : "";
    if (t && (t === scope.dir || t.startsWith(scope.dir + "/")) && !(never = hostHarness(t))) { try { fs.utimesSync(scope.p, new Date(), new Date()); } catch {} return; }
  } else if (consumeFlag("outside", subject)) return;
  deny("BLOCKED (guard layer 1): " + what + " - " +
    (POLICY.outside_reason || "work stays inside the project folder (Rule_Gate_44_RepoScope)") + flagTip("outside") +
    (never ? "\\n(The scope line opens the work in that repo, never its harness, marker, flags or git: Rule_Gate_44_RepoScope Do 5, 10c. Its harness comes up with \`zemory sync\` run there; a write of such a path the person gave by name => make the flag anew with no scope line, for that one write.)" : scope ? "\\n(The flag there is scoped to " + scope.dir + " and does not cover this.)" : "\\nA cross-repo job the user gave: one " +
      "flag for the whole job - write the line \`scope: <that repo's folder>\` into it."));
}

`;
