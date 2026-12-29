// Part 15 of the guard.cjs source (guard-gen.ts puts it right after part 14): the call that works, one that changes something or starts work. The hook of a
// law asks it as own.works (Rule_Gate_59_ReadFirst/hook_opening.cjs: a new session runs its opening to the end before its first such call). It is the test of
// part 14 (changes), less what is written beside the work, what a program is only asked to show, and a wait. Yes is said only of what is plainly work: a
// call this cannot judge counts as none, and the next plain one is seen.
export const GUARD_SRC_15 = String.raw`
// ── A CALL THAT WORKS ──
const PLACES = /^(?:rm|rmdir|rd|del|erase|unlink|mv|move|mi|move-item|touch|mkdir|md|tee|ri|remove-item)$/i;
const LANDS = /^(?:cp|copy|cpi|copy-item|scp|rsync|ln)$/i; // only where it lands counts
const FILLS = /^(?:ni|ac|new-item|out-file|(?:set|add|clear)-content|tee-object|export-csv)$/i; // its first word is the place, the rest goes into it
const NO_PLACE = /^-(?:encoding|itemtype|value|name|width|depth|filter|include|exclude|erroraction|ea|delimiter)$/i;
// a program that can change something, asked only to show, to check or to test
const SHOWS = [
  [/^git(?:\.exe)?$/i, /\s(?:merge-tree|name-rev)\b|\sarchive\b(?!.*\s(?:-o|--output)\b)|\stag(?:\s*$|\s+(?:-l|-n\d*|--(?:list|contains|no-contains|merged|points-at|sort))\b)|\sapply\b.*\s--(?:check|stat|numstat)\b/],
  [/^zemory$/i, /\b(?:msg\s+(?:send|read|wait)|store\s+path|(?:memory|plan|changelog)\s+(?:scan|search|show|digest))\b|\btidy\b(?!.*\s--apply\b)/],
  [/^node$/i, /\s--(?:test|check|version)\b/], [/^(?:python3?|py)$/i, /\s-m\s+(?:pytest|unittest|py_compile|compileall|mypy|ruff)\b/], [/^(?:start|stop|remove)-(?:thread)?job$/i, /./],
  [/^npx$/i, /\s(?:tsc\b.*\s--noEmit|eslint|vitest|jest|vite)\b(?!\s+build\b)/], [/^(?:npm|pnpm|yarn)$/i, /\s(?:run\s+(?!build|deploy|release|publish|install|migrat|seed|sync|push|gen)[\w:.-]+|(?:root|prefix|bin|why|explain)\b)/],
  [/^find$/i, /^(?!.*\s-(?:delete|ok)\b).*\s-exec(?:dir)?\s+(?:ls|cat|head|tail|wc|grep|stat|file|du|md5sum|sha\d+sum|basename)\b/],
  [/^docker$/i, /\s(?:ps|images|logs|inspect|stats|version|info)\b/], [/^schtasks$/i, /\/query\b/i], [/^sc$/i, /\s(?:query|queryex|qc)\b/i],
  [/^gh$/i, /\s(?:auth\s+status|(?:pr|issue|release|run|repo|workflow)\s+(?:list|view|status|diff|checks))\b/], [/^(?:pip3?|uv|winget)$/i, /\s(?:list|show|freeze|search)\b/],
];
const SHELLS = /^(?:bash|sh|zsh|dash|ksh|pwsh|powershell|cmd)$/i, IN_LINE = /\s(?:-[a-z]*c|-command|\/{1,2}c)\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)')/i;
const WRAPPED = /\bheartbeat\.mjs["']?(?=\s|$)([\s\S]*)$/, HERE_STRING = /@(['"])\r?\n([\s\S]*?)\r?\n\1@/g, JOINED = /(\$\w+)\s*=\s*\(?\s*Join-Path\s+(["'])([^"'\n]+)\2\s+(["'])([^"'\n]+)\4/gi;
const ASKS_TO_LOOK = /\s--?(?:list\w*|status|dry-?run|check|whatif|help|version|show)\b/i, MORE_JOBS = /(?:^|[_-])(?:apply|export|fill|gen|generate|import|patch|refresh|update|upload|write)(?=[_.-])[\w.-]*$/i;
const noRedirects = (s) => s.replace(/("(?:[^"\\]|\\.)*"|'[^']*')|[\d&]?>{1,2}\s*(?:"[^"]*"|'[^']*'|&?\S+)/g, (all, quoted) => quoted || " ");
const CODE_KEEPS = /\b(?:writeFile|appendFile|rm|rmdir|unlink|rename|copyFile|cp|mkdir)(?:Sync)?\(|createWriteStream\(|(?<!std(?:out|err)(?:\.buffer)?)\.write(?:_text|_bytes|lines)?\(|\bopen\([^)\n]*,\s*(?:mode\s*=\s*)?["'][rbt]*[wax+]|\.to_(?:csv|excel|parquet)\(|\.save\(|\bshutil\.|\bos\.(?:remove|rename|replace|makedirs|mkdir)\(|WriteAll(?:Text|Lines|Bytes)\(/;
const ONLY_READ = /\b(?:pathToFileURL|import|require|readFileSync|readFile|existsSync|statSync|readdirSync|open|load_workbook|read_csv|read_excel)\(\s*(["'\x60])[^"'\x60\n]*\1\s*(?:,\s*["']utf-?8["']\s*)?\)/g;

// Written beside the work: the scratch of a session, the state folder of the harness, the temp folder - but for a checkout that stands in it.
function besideWork(p, base) {
  if (/^\/(?:dev|tmp)\//.test(p)) return true;
  const c = canonPath(isAbsTok(p, false) ? p : path.join(base || process.cwd(), p)), root = [os.tmpdir(), process.env.TEMP, process.env.TMP].filter(Boolean).map(canonPath).find((r) => c === r || c.startsWith(r + "/"));
  if (isScratchPath(c) || /\/\.harness-state\//.test(c)) return true;
  for (let d = c; root && d.length > root.length; d = path.posix.dirname(d)) if (fs.existsSync(d + "/.git")) return false;
  return Boolean(root);
}
// The files and folders a segment writes, moves or deletes, as it names them.
function placesOf(seg, word, plain) {
  const t = shellWords(noRedirects(cmdParts(seg).text)).slice(1), out = [];
  if (/^(?:sed|perl)$/i.test(word)) return /\s-[a-zA-Z]*i|\s--in-place/.test(plain) ? inPlaceFiles(word.toLowerCase(), t) : [];
  if (!PLACES.test(word) && !LANDS.test(word) && !FILLS.test(word)) return [];
  for (let i = 0; i < t.length; i++) if (NO_PLACE.test(t[i])) i++; else if (!t[i].startsWith("-")) out.push(t[i]);
  return LANDS.test(word) ? out.slice(-1) : FILLS.test(word) ? out.slice(0, 1) : out;
}
// Code with the words of its line in it (skip = how many stand before the first), and a write it took under another name (writeFileSync as w) under its own.
function filledIn(code, args, skip) {
  const word = (n) => JSON.stringify(String(args[n - skip] ?? "").replace(/\\/g, "/"));
  for (const [, verb, short] of code.matchAll(/\b((?:writeFile|appendFile|rename|copyFile|unlink|rm|cp|mkdir)(?:Sync)?)\s*(?:\bas\b|:)\s*([a-zA-Z_]\w*)/g)) code = code.replace(new RegExp("(?<![\\w.$])" + short + "\\(", "g"), verb + "(");
  return code.replace(/(?:\[([^\]\n]*)\]|\b(\w+(?:\s*,\s*\w+)+))\s*=\s*(?:process|sys)\.argv(?:\.slice\((\d)\)|\[(\d):\d*\])?(?!\[)/g, (all, a, b, c, d) =>
    (a ?? b).split(",").map((n, i) => [n.trim().split(/\s*=/)[0], i + Number(c || d || 0)]).filter(([n]) => n).map(([n, i]) => n + " = " + word(i)).join("\n")).replace(/(?:process|sys)\.argv\[(\d)\]/g, (all, n) => word(n));
}
// Code is work by where it writes; where that cannot be followed, by the last path its line hands it, else by the files it names.
function codeWorks(code, args, file) {
  if (/\bsendmail\b|\bsend_message\b/.test(code) || SQL_WRITES.test(code)) return true;
  if (!CODE_KEEPS.test(code)) return false;
  const named = (s) => [...s.split(/[\s'"\x60(),;]+/).filter((t) => isAbsTok(t, true)), ...quotedFiles(s)], to = writeTargets(code) ?? scriptWriteTargets(code) ?? "";
  let places = to ? named(to) : args.filter((a) => /[\\/]|^\.{1,2}$/.test(a)).slice(-1);
  if (!places.length && !/\$\w|te?mp/i.test(to)) places = named(payloadPaths(code.replace(ONLY_READ, " "))).filter((t) => /\.\w{1,8}$/.test(t));
  return places.some((p) => !file(p));
}
function worksOf(tool, ti, depth = 0) {
  const cmd = typeof ti.command === "string" ? ti.command : "";
  if (!cmd || depth > 3) return /^(?:Write|Edit|MultiEdit|NotebookEdit)$/.test(tool) ? !besideWork(ti.file_path || ti.notebook_path || "") : tool !== "SendMessage" && ACTS.test(tool);
  const { text, docs } = remoteCutHeredocs(cmd), flat = text.replace(HERE_STRING, (all, q, body) => " __HD" + (docs.push(body) - 1) + "__ ").replace(JOINED, '$1="$3/$5"');
  const bare = stripMessages(flat), expand = literalExpander(bare), at = segmentFolders(bare, expand), given = (seg) => [...seg.matchAll(/__HD(\d+)__/g)].map((m) => docs[m[1]]).join("\n");
  const made = splitSegments(bare).filter((s) => !SEG_INTERP.test(cmdWordOf(s))).map(given).join("\n"); // what the line writes down first: the script it then runs
  // a name the line gives no value stays unknown: no plain place
  const file = (p, seg) => { const q = expand(String(p || "").replace(/["']/g, "")); return q.includes("$") || besideWork(q, at.get(seg)); };
  const segment = (seg, word, plain) => { // 1 = beside the work, 2 = work, 0 = the test of part 14 decides
    const name = /^node$/i.test(word) && /\bcli\.js\b/.test(seg) ? "zemory" : word, here = at.get(seg), wrapped = WRAPPED.exec(expand(seg));
    const inner = (command) => (worksOf("Bash", { command: (here ? 'cd "' + here + '"\n' : "") + command }, depth + 1) ? 2 : 1);
    if (/\b(?:tab_title|type_line)\.ps1\b/.test(seg) || SHOWS.some(([who, what]) => who.test(name) && what.test(plain))) return 1;
    if (name === "zemory" && /\bgates\s+(?:open|submit|answer|undo|close)\b/.test(plain)) return 2;
    if (/^(?:git|zemory|npm|pnpm|yarn|npx)$/i.test(name)) return !/\s-C\s/.test(plain) && here && besideWork(".", here) ? 1 : 0; // a trial copy in the scratch folder
    if (/^(?:sqlcmd|psql|mysql|sqlite3)$/i.test(word) && SQL_WRITES.test(given(seg))) return 2;
    if (wrapped) return inner(((/\s--\s+([\s\S]*)$/.exec(wrapped[1]) || [])[1] || "").trim().replace(/^(["'])((?:(?!\1)[\s\S])*)\1$/, "$2"));
    if (SEG_INTERP.test(word)) {
      const shell = SHELLS.test(word), said = shell ? IN_LINE.exec(seg) : INLINE().exec(seg);
      if (said && shell) return inner(said[2] ?? said[1].replace(/\\(["$\x60\\])/g, "$1"));
      const t = shellWords(noRedirects(said ? seg.slice(said.index + said[0].length) : cmdParts(seg).text)).slice(said ? 0 : 1).map(expand);
      const stdin = said ? -1 : t.indexOf("-"), k = said || stdin >= 0 ? -1 : t.findIndex((x) => /\.(?:m?js|cjs|ts|py|ps1|sh)$/i.test(x));
      let code = said ? said[3] : (k < 0 && given(seg)) || made;
      if (k >= 0) {
        if (!file(t[k], seg)) return !ASKS_TO_LOOK.test(plain) && (RUNS_A_JOB.test(t[k]) || MORE_JOBS.test(path.basename(t[k]))) ? 2 : 1; // a script of the repo, by its name
        try { code += "\n" + fs.readFileSync(path.resolve(here || ROOT, canonPath(t[k])), "utf8").slice(0, 262144); } catch { /* the line itself makes it: its text is in docs */ }
      }
      const args = t.slice(Math.max(stdin, k) + 1);
      return shell ? inner(code) : codeWorks(filledIn(code, args, said || !/^(?:node|deno|bun)/i.test(word) ? 1 : 2), args, (p) => file(p, seg)) ? 2 : 1;
    }
    const places = placesOf(seg, word, plain);
    return places.length ? (places.every((p) => file(p, seg)) ? 1 : 0) : PLACES.test(word) ? 1 : 0; // no place named: it comes down the pipe, and nothing here tells it
  };
  if (changes(flat, { file, segment })) return true;
  const read = (f) => { try { return fs.readFileSync(path.resolve(process.cwd(), f), "utf8").slice(0, 2097152); } catch { return ""; } };
  const there = /\bssh\b/.test(cmd) ? remoteJudge(cmd, REMOTE_REGS().MUTATE, read) : null; // what it changes on another machine
  return Boolean(there && there.tier === "A" && there.why);
}
`;
