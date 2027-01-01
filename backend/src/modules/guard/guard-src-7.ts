// Part 7 of the guard.cjs source (guard-gen.ts joins the parts in order; cut by line so the output is unchanged).
export const GUARD_SRC_7 = `  // RULE HOOKS (policy.rule_hooks, plan/27 §3): each returns null, a block message, or { msg, flag, subject } = blocked
  // unless the one-use flag is granted. A failing hook lets the action through (HP article 9).
  const verdict = (r, label) => {
    if (!r) return;
    if (typeof r === "object") {
      // a hook's outside block that names its target is covered by a scope line for that folder (19/12: zemory sync in a repo
      // the person gave as a job asked again every time - the scoped flag is never spent as a one-use one)
      if (r.flag === "outside" && r.target) { const sc = scopeOf(), t = normPath(r.target); if (sc && (t === sc.dir || t.startsWith(sc.dir + "/")) && !hostHarness(t)) return; }
      if (r.flag && consumeFlag(r.flag, r.subject || label)) return;
      deny(r.msg + (r.flag ? flagTip(r.flag) : ""));
    }
    deny(String(r));
  };
  // Every law hook sees the call as written and, when something stands round a command (timeout 60 x, A=1 x, O=$(x), $o = x, if x; then,
  // for ... do x, { x }, ( x )), as the shell runs it too. 23/12: 118 blocking examples of the laws' hooks were run again in those forms;
  // 6 to 21 of them went through in each, the browser check of a deploy among them.
  const plain = isCommandTool ? unwrapped(String(ti.command), payload.tool_name === "PowerShell") : "", asRun = plain && plain !== ti.command ? { ...payload, tool_input: { ...ti, command: plain } } : null;
  // the fourth argument: the letters the person wrote to this session from the Chat page or their phone (docs/person-letter.ts), for a hook that waits for their
  // word, and whether a call works (part 15), for one that holds the first that does
  const own = { lettersOf: (text, file) => lettersOf(text, file), works: (name, input) => worksOf(name, input) };
  const ask = (file) => { const { check } = require(file); return check(payload, ROOT, POLICY, own) || (asRun ? check(asRun, ROOT, POLICY, own) : null); };
  for (const h of POLICY.rule_hooks || []) {
    let r = null;
    try { r = ask(path.join(HERE, h.file)); } catch { r = null; }
    verdict(r, h.file);
  }
  // FOLDER HARNESS (plan/28 §0d): every rule folder that carries hooks, same contract as above. A rule that took in another
  // rule (plan/28 §0q) carries one hook*.cjs per check (hook.cjs · hook_names.cjs …); each one its gate.json › hook names is
  // called (08/12: Rule_Gate_102's flow test hook_test.cjs, beside its hook, ran on every call and left files in the temp folder).
  for (const d of POLICY.rule_dirs || []) {
    let files = [], listed;
    try { files = fs.readdirSync(path.join(ROOT, d)).filter((f) => /^hook[\\w-]*\\.cjs$/.test(f)).sort(); } catch { files = []; }
    try { listed = [JSON.parse(fs.readFileSync(path.join(ROOT, d, "gate.json"), "utf8")).hook].flat().filter(Boolean); } catch { listed = null; }
    if (listed && listed.length) files = files.filter((f) => listed.includes(f));
    for (const f of files) {
      let r = null;
      try { r = ask(path.join(ROOT, d, f)); } catch { r = null; }
      verdict(r, d + "/" + f);
    }
  }
  // ACTION DOORS (act-doors.cjs, policy.act_doors): a judgment law's reminder on the agent's own call, once per session.
  // A failure of the file itself lets the action through.
  if ((POLICY.act_doors || []).length) {
    let actMsg = null;
    try { actMsg = require(path.join(HERE, "act-doors.cjs")).check(payload, ROOT, POLICY); } catch { actMsg = null; }
    if (actMsg) deny(actMsg);
  }
  // REPLY DOOR (reply-door.cjs, 06/12): the laws judged in what the agent says (27 · 95 · 100), judged on the text written
  // since the last tool result before this call runs, not only at the end of the turn. A failure lets the call through.
  let replyMsg = null;
  try { replyMsg = require(path.join(HERE, "reply-door.cjs")).check(payload, ROOT); } catch { replyMsg = null; }
  if (replyMsg) deny(replyMsg);
  // SESSION LAUNCH (session-latch.cjs, skill session-launch): one live session per repo, one opened session alive at a time
  // on the machine; the flag .allow-launch opens one more on the word of the person. A failure of the file lets the call through.
  if (isCommandTool) {
    let lr = null;
    try { lr = require(path.join(HERE, "session-latch.cjs")).check(payload, ROOT, POLICY); } catch { lr = null; }
    verdict(lr, "session-latch");
  }
  // SESSION CLOSE (session-latch.cjs checkClosed, 05/12): after a kill of a named claude.exe, every call waits until its
  // Windows Terminal window is closed (measured by its title); the close itself passes. A failure lets the call through.
  let cr = null;
  try { cr = require(path.join(HERE, "session-latch.cjs")).checkClosed(payload, ROOT, POLICY); } catch { cr = null; }
  verdict(cr, "session-close");
  // READ BEFORE WRITE (02-59_read-first.cjs, policy.read_first) - LAST, so the more specific blocks above keep their message.
  // A failure of the latch itself lets the action through: a broken guard must not block blindly.
  let rfMsg = null;
  try { rfMsg = require(path.join(HERE, "02-59_read-first.cjs")).readFirst({ ...payload, written: [...WROTE], away: [...AWAY], beside: besideWork, works: worksOf(tool, ti) }, ROOT, POLICY); } catch { rfMsg = null; }
  if (rfMsg) deny(rfMsg);
  process.exit(0);
}
main();

// The Python / JavaScript an interpreter gets inline (-c, -e): m[2] the interpreter, m[3] the quoted code.
function INLINE() { return /((?:^|[\\s;&|({"'\\\\/])(node|nodejs|deno|bun|python3?|py)(?:\\.exe)?["']?\\s+(?:-[\\w-]+(?:=\\S+)?\\s+)*?(?:-e|-c|-p|--eval|--print)\\s+)("(?:[^"\\\\]|\\\\.)*"|'[^']*')/gi; }
function dropInlineCode(bare) { return bare.replace(INLINE(), (m, head) => head + " CODE "); }

// A delete in code handed to an interpreter on this very line: inline, or a heredoc, in whatever segment it stands. A heredoc a shell
// reads is judged as a command line of its own. A target that is scratch (a temp folder, a _scratch_ name) asks nothing.
function lineCodeDeletes(cmd, bare, regs) {
  const expand = literalExpander(bare), none = /(?!)/, all = { MASS_DEL: regs.MASS_DEL, RECURSIVE_DEL: regs.RECURSIVE_DEL, NET_DEL: none, NET_DEL_M: none };
  const read = (lang, code) => { try { return lang === "py" ? pyDeletes(code, expand, regs) : jsScriptDeletes(code, all); } catch { return null; } };
  for (const m of bare.matchAll(INLINE())) {
    const code = m[3][0] === '"' ? m[3].slice(1, -1).replace(/\\\\(["\\\\$\`])/g, "$1") : m[3].slice(1, -1);
    const hit = read(/^py/i.test(m[2]) ? "py" : "js", code);
    if (hit) return hit;
  }
  const HEREDOC = /<<-?\\s*(['"]?)(\\w+)\\1([^\\n]*)\\n([\\s\\S]*?)^\\s*\\2\\b/gm;
  for (let h; (h = HEREDOC.exec(cmd)); ) {
    // who reads it: the command it stands on, or the interpreter that command's output is piped into (cat <<EOF | python)
    const line = cmd.slice(cmd.lastIndexOf("\\n", h.index) + 1, h.index), piped = h[3].split("|").slice(1).map(cmdWordOf).find((w) => SEG_INTERP.test(w));
    const word = piped || cmdWordOf(splitSegments(line).pop() || "");
    if (/^(bash|sh|zsh|dash|ksh)$/.test(word)) { checkBash(h[4]); continue; }
    const lang = /^(python|python3|py)$/.test(word) ? "py" : /^(node|nodejs|deno|bun)$/.test(word) ? "js" : "";
    const hit = lang && read(lang, h[1] ? h[4] : expand(h[4]));
    if (hit) return hit;
  }
  return null;
}

// The first delete of a Python text that does not aim at scratch, or null. A target is followed: a literal, a name to every value it is
// given (=, with ... as, for ... in), os.path.join / Path(a) / b / a + b by their first part, the tempfile module.
function pyDeletes(body, expand, regs) {
  const text = String(body).replace(/^\\s*#.*$/gm, ""), temp = [os.tmpdir(), process.env.TEMP, process.env.TMP].filter(Boolean).map(canonPath);
  const inTemp = (p) => {
    if (/(^|[\\\\/])\\.\\.([\\\\/]|$)/.test(p)) return false;
    if (/^\\/tmp\\//.test(p) || /(^|[\\\\/])_scratch_/.test(p)) return true;
    return isAbsTok(p, false) && (isScratchPath(p) || temp.some((r) => canonPath(p).startsWith(r + "/")));
  };
  // the text from i to the first of the stop characters that stands outside quotes and brackets
  const upTo = (s, i, stops) => {
    let d = 0, q = "", k = i;
    for (; k < s.length; k++) {
      const c = s[k];
      if (q) { if (c === "\\\\") k++; else if (c === q) q = ""; continue; }
      if (c === '"' || c === "'") q = c;
      else if ("([{".includes(c)) d++;
      else if (")]}".includes(c)) { if (d === 0) break; d--; }
      else if (d === 0 && stops.includes(c)) break;
    }
    return s.slice(i, k);
  };
  const safe = (expr, depth) => {
    let e = String(expr).trim();
    while (e.startsWith("(") && upTo(e, 1, "").length === e.length - 2) e = e.slice(1, -1).trim();
    if (!e || depth > 6) return false;
    const lit = /^[rRuUbBfF]{0,2}(["'])([\\s\\S]*?)\\1/.exec(e);
    if (lit) { const f = /^\\{([^}]+)\\}/.exec(lit[2]); return f ? safe(f[1], depth + 1) : inTemp(expand(lit[2])); }
    if (/^(?:tempfile\\.)?(?:mkdtemp|mkstemp|mktemp|gettempdir|NamedTemporaryFile|TemporaryDirectory)\\s*\\(/.test(e) || /^os\\.(?:environ(?:\\.get\\(|\\[)|getenv\\()\\s*["'](?:TEMP|TMP|TMPDIR)["']/.test(e)) return true;
    const call = /^(?:os\\.path\\.(?:join|abspath|normpath|realpath|expandvars)|(?:pathlib\\.)?Path|str|glob\\.i?glob|sorted|list|reversed)\\s*\\(([\\s\\S]*)$/.exec(e);
    if (call) return !/\\.\\.[\\\\/"']/.test(call[1]) && safe(upTo(call[1], 0, ","), depth + 1);
    if (e.startsWith("[")) { const items = e.match(/[rf]?(["'])(?:\\\\.|(?!\\1)[^\\\\])*\\1/g) || []; return items.length > 0 && items.every((x) => safe(x, depth + 1)); }
    const head = /^([A-Za-z_]\\w*)([\\s\\S]*)$/.exec(e);
    if (!head || /\\.\\.[\\\\/"']|\\.parents?\\b/.test(head[2]) || (head[2].trim() && !/^\\s*(?:[/+]|\\.(?:name|joinpath|with_\\w+|glob|rglob|iterdir|resolve)\\b)/.test(head[2]))) return false;
    const n = head[1], given = [...text.matchAll(new RegExp("(?:^|[\\\\n;:])[ \\\\t]*" + n + "\\\\s*=(?!=)\\\\s*", "g"))].map((m) => upTo(text, m.index + m[0].length, "\\n;"))
      .concat([...text.matchAll(new RegExp("\\\\bfor\\\\s+" + n + "\\\\s+in\\\\s+", "g"))].map((m) => upTo(text, m.index + m[0].length, ":\\n")))
      .concat([...text.matchAll(new RegExp("\\\\bwith\\\\s+([^\\\\n]*?)\\\\s+as\\\\s+" + n + "\\\\b", "g"))].map((m) => m[1]));
    return given.length > 0 && given.every((g) => safe(g, depth + 1));
  };
  const say = (s) => s.replace(/\\s+/g, " ").slice(0, 90);
  for (const m of text.matchAll(/\\b(?:os\\.(?:remove|unlink|rmdir|removedirs)|(?:shutil\\.)?rmtree)\\s*\\(/g)) {
    const arg = upTo(text, m.index + m[0].length, ",");
    if (!safe(arg, 0)) return say(m[0] + arg + ")");
  }
  for (const m of text.matchAll(/([A-Za-z_][\\w.]*(?:\\([^()\\n]*\\))?|\\([^()\\n]*(?:\\([^()\\n]*\\)[^()\\n]*)*\\))\\.(?:unlink|rmdir)\\s*\\(/g)) if (m[1] !== "os" && !safe(m[1], 0)) return say(m[0] + ")");
  // Python that runs a shell: the shell's own delete words in it
  if (/\\b(?:subprocess|os\\.system|os\\.popen|Popen)\\b/.test(text)) { const s = regs.RECURSIVE_DEL.exec(text) || regs.MASS_DEL.exec(text.replace(/rmtree\\s*\\(/g, "(")); if (s) return s[0].trim(); }
  return null;
}
`;
