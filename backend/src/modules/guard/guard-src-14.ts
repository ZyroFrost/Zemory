// Part 14 of the guard.cjs source (guard-gen.ts joins the parts in order): the two laws that stand on the person's own words.
//   Rule_Gate_79_HarnessEdit    HS changes only on their word - asked at every write of a part, and again at what a commit carries; once the
//                               review gate is on (modules/review/door.ts), a law changes in a work of its own and nowhere else
//   Rule_Keys_08_ClarifyFirst   nothing changes on a guess, after their stop, after a call they refused
// and the door of the words they write outside this terminal (docs/person-letter.ts): no command writes as the person (Rule_Gate_61_HookSafetyNet)
// The reading of the transcript is docs/person-word.ts and docs/held-word.ts; here is only where it is asked. No transcript, or an error ⇒ nothing is asked.
import { heldWordSource } from "../../docs/held-word.js";
import { personWordSource } from "../../docs/person-word.js";
import { relayedWordSource } from "../../docs/relayed-word.js";
import { lawDoorSource } from "../review/door.js";

export const GUARD_SRC_14 = `
// ── THE PERSON'S OWN WORDS (docs/person-word.ts) ──
const cp = require("node:child_process");
${personWordSource()}${relayedWordSource()}${lawDoorSource()}${heldWordSource()}` + String.raw`
let TRANSCRIPT = ""; // set by main()
const sixOf = (all) => all.slice(0, 6).join(", ") + (all.length > 6 ? " and " + (all.length - 6) + " more" : "");
function denyHs(paths) {
  let open = [], laws = [];
  try {
    if (gateOn()) { laws = lawsOutside(paths); paths = paths.filter((p) => !judgedLater(p)); }
    open = TRANSCRIPT && !laws.length ? undecided(paths, TRANSCRIPT) : [];
  } catch { return; }
  if (laws.length) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + sixOf(laws) + GATE_WHY);
  if (open.length) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + sixOf(open) + HS_WHY);
}
const holdHs = (rel) => denyHs([path.resolve(ROOT, String(rel))]);

// what changes HS past the file tools: a part deleted or moved; a merge, a cherry-pick, a revert, a hard reset onto another tip, a rebase or a pull
// from a branch of this clone, which bring changes in without the commit hook; and the command that writes a learned word into a part and commits it. A push sends no law nobody read.
const COMMIT_ENV = "(?:CLAUDE_CODE_SESSION_ID|CLAUDE_CONFIG_DIR|ZEMORY_REVIEWS_STATE|GLOBAL_MEMORY_DB)\\b", ENV_HERE = new RegExp(COMMIT_ENV + "|(?:^|\\s)env\\s+(?:-i|--ignore-environment|-)(?=\\s)"), ENV_SET = new RegExp("\\$env:" + COMMIT_ENV + "\\s*=|\\b(?:export|unset)\\s+(?:-v\\s+)?" + COMMIT_ENV + "|\\benv:\\\\?" + COMMIT_ENV, "i");
function holdHsCommands(cmd) {
  const paths = [];
  let hidden = "", judge = false, unread = [];
  try {
    const bare = stripMessages(cmd), unq = (s) => String(s || "").replace(/^["']|["']$/g, "");
    const drive = (p) => String(p).replace(/^\/([a-z])(?=\/|$)/i, "$1:"); // Git Bash writes /d/x; the letter case of a part's name is kept
    // a learned word of a law is handed in by the command itself once the gate is on
    for (const m of bare.matchAll(/\bgates\s+learn\s+["']?([A-Z][A-Za-z]*_\w+)/g)) if (!gateOn() || !/^(?:Rule|Cons)_/.test(m[1])) paths.push(path.join(ROOT, "docs_template/_Store/x", m[1]));
    let dir = process.cwd();
    for (const seg of splitSegments(bare)) {
      const words = (seg.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(unq), gates = words.indexOf("gates"), gate = gates > 0 ? words[gates + 1] || "" : "";
      const masked = () => ENV_HERE.test(seg.replace(/"[^"]*"|'[^']*'/g, "")) || ENV_SET.test(bare);
      if (/^(?:review|merge)$/.test(gate)) judge = true; // the two verbs only the app runs
      if (/^(?:off|undo|submit|learn|answer)$/.test(gate) && masked()) hidden = "another session id or memory folder"; // these go by the words of the session
      if (/^(?:cd|pushd|set-location|sl)$/i.test(words[0] || "") && words[1]) { dir = path.resolve(dir, drive(words[1])); continue; }
      const g = words.findIndex((w) => /^(?:.*[\\/])?git(?:\.exe)?$/i.test(w)), gone = /^(?:rm|remove-item|ri|rmdir|rd|del|erase|unlink|mv|move|move-item|mi|ren|rename|rename-item|rni)$/i;
      if (g < 0) { if (gone.test(words[0] || "")) for (const w of words.slice(1)) if (!w.startsWith("-")) paths.push(path.resolve(dir, drive(w))); continue; }
      let at = dir, i = g + 1;
      for (; i < words.length && words[i].startsWith("-"); i++) if (/^-[Cc]$/.test(words[i])) { if (words[i] === "-C") at = path.resolve(dir, drive(words[i + 1] || ".")); i++; }
      const verb = words[i], args = words.slice(i + 1);
      if (/^(?:commit|merge|cherry-pick|revert|am)$/.test(verb || "") && /core\.hookspath/i.test(seg)) hidden = "another core.hooksPath";
      if (verb === "commit" && masked()) hidden = "another session id or memory folder";
      if (verb === "push" && gateOn() && fs.existsSync(path.join(at, "docs_template", "_Store"))) {
        // what stands here, and whatever else is sent onto the main branch: "git push origin law/x:main"
        const onMain = args.filter((a) => !a.startsWith("-")).slice(1).map((r) => r.replace(/^\+/, "").split(":")).filter((r) => /^(?:refs\/heads\/)?main$/.test(r[1] === undefined ? r[0] : r[1]) && r[0]).map((r) => r[0]);
        unread = [...new Map(["HEAD", ...onMain].flatMap((tip) => [...unreadLaws(at, tip)]))].map(([f, sha]) => f + " (last read in " + sha.slice(0, 8) + ")");
        for (const tip of onMain) if (!askGit(at, ["rev-parse", "-q", "--verify", tip + "^{commit}"])) unread.push(tip + ", sent onto main under a name git does not know here,");
      }
      if (/^(?:rm|mv)$/.test(verb || "")) for (const w of args) if (!w.startsWith("-")) paths.push(path.resolve(at, drive(w)));
      const on = gateOn(), plain = args.filter((a, k) => !a.startsWith("-") && !/^-(?:m|X|s|F)$/.test(args[k - 1] || "")), here = verb === "pull" && /^(?:\.{1,2}(?:[\\/]|$)|[\\/]|[A-Za-z]:)/.test(plain[0] || "");
      if (!(on && (verb === "rebase" || here)) && (!/^(?:merge|cherry-pick|revert|reset)$/.test(verb || "") || (verb === "reset" && !args.includes("--hard")))) continue;
      if (!fs.existsSync(path.join(at, "docs_template", "_Store"))) continue;
      const refs = here ? plain.slice(1).map((r) => r.split(":")[0]) : plain, parts = on ? ["docs_template/_Store", "docs/agent/01_LAW/_Cons", "backend/src"] : ["docs_template/_Store"];
      for (const ref of refs) {
        if (on && (/^(?:origin\/|refs\/remotes\/|FETCH_HEAD$|@\{u)/.test(ref) || heldByMain(at, ref))) continue; // read where it was made; the main branch brought into a work
        const how = /^(?:merge|rebase|pull)$/.test(verb) ? ["diff", "--no-renames", "--name-only", "HEAD..." + ref] : verb === "reset" ? ["diff", "--no-renames", "--name-only", "HEAD", ref] :
          ref.includes("..") ? ["diff", "--no-renames", "--name-only", ref] : ["show", "--no-renames", "--name-only", "--format=", ref];
        try {
          const out = cp.execFileSync("git", ["-C", at, ...how, "--", ...parts], { encoding: "utf8", windowsHide: true, timeout: 10000, stdio: ["ignore", "pipe", "ignore"] });
          for (const f of out.split(/\r?\n/)) if (f) paths.push(path.join(at, f));
        } catch { /* git answers a wrong ref itself */ }
      }
    }
  } catch { return; }
  if (hidden) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + hidden + STEALTH_WHY);
  if (judge) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + LEDGER_WHY);
  if (unread.length) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + sixOf(unread) + UNREAD_WHY);
  if (paths.length) denyHs(paths);
}

// Does a shell command change something: a write, a delete, a commit, an install, a start or a stop, a run of a program that does one of
// these. What only reads, measures or tests is no change: a person who says stop still wants their question answered.
const CHANGERS = /^(?:rm|rmdir|rd|del|erase|unlink|mv|move|ren|rename|cp|copy|touch|mkdir|md|tee|ln|chmod|chown|truncate|dd|rsync|robocopy|scp|sftp|kill|pkill|taskkill|schtasks|sc|shutdown|reboot|docker|npx|pip3?|uv|winget|gh|(?:new|set|add|remove|move|copy|rename|clear|out|start|stop|restart|register|unregister|enable|disable|expand|compress|install|uninstall|send)-\w+|ni|ri|mi|cpi|ac)$/i;
const NO_CHANGER = /^(?:out-(?:string|null|host)|set-location|add-type|start-sleep|set-strictmode|new-object|new-timespan)$/i;
const GIT_LOOKS = /^(?:log|status|diff|show|branch|blame|grep|ls-files|ls-tree|ls-remote|rev-parse|rev-list|cat-file|describe|shortlog|remote|reflog|merge-base|for-each-ref|config|worktree|check-ignore|check-attr|count-objects|fetch|version|help)$/;
const GIT_CHANGES = /\s(?:-[dDmMcCf]|--delete|--move|--copy|--force|--edit|--unset|--add|add|prune|remove|rename|set-url|expire)(?=\s|$)/;
const gitLooks = (verb, rest) => (verb === "stash" && /^\s+(?:list|show)\b/.test(rest)) || (GIT_LOOKS.test(verb) && !(/^(?:branch|remote|config|worktree|reflog)$/.test(verb) && GIT_CHANGES.test(rest)));
const ZEMORY_WRITES = /\b(?:init|sync|reindex|archive|migrate|store|learn|selfupdate|next|send|move|tidy|scan|import|embed|relocate|forget|use|give)\b|\bhook\s+(?:guard|install|uninstall)\b/;
const RUNS_A_JOB = /[\w./\\-]*(?:deploy|publish|release|install|migrat|load|send|sync|build|make|run|push|job|task|fix)[\w-]*\.(?:m?js|cjs|ts|py|ps1|sh|bat|cmd)\b/i;
const CODE_WRITES = /writeFile|appendFile|createWriteStream|rmSync|rmdirSync|unlink|renameSync|copyFile|cpSync|mkdirSync|\.write(?:_text|_bytes|lines)?\(|open\([^)\n]*,\s*["'][wax]|to_(?:csv|excel|sql|parquet)\(|\.save\(|shutil\.|os\.(?:remove|rename|replace|makedirs|mkdir)|WriteAll|sendmail|send_message|spawn|exec(?:File)?(?:Sync)?\(|subprocess/;
const SQL_WRITES = /\b(?:insert\s+into|update\s+[\w.[\]"]+\s+set|delete\s+from|drop\s+(?:table|view|proc|database|login|user)|truncate\s+table|merge\s+into|(?:create|alter)\s+(?:or\s+(?:alter|replace)\s+)?(?:table|view|proc|function|database|login|user|index|schema|role))\b/i;
// beside (worksOf, part 15) judges a file and a segment first: what is written beside the work, never the work itself, is no change there.
function changes(cmd, beside) {
  for (const seg of splitSegments(stripMessages(cmd))) {
    if (!seg.trim()) continue;
    const plain = seg.replace(/"[^"]*"|'[^']*'/g, " Q "), word = cmdWordOf(seg), quoted = (m) => (seg.match(/"[^"]*"|'[^']*'/g) || [])[(plain.slice(0, m.index).match(/ Q /g) || []).length];
    for (const m of plain.matchAll(/(?<![-=])>{1,2}\s*(&?[^\s>&|;)]+)/g)) if (!/^(?:\/dev\/null|nul|\$null|&\d|\/tmp\/.*)$/i.test(m[1]) && !(beside && beside.file(m[1] === "Q" ? quoted(m) : m[1], seg))) return true;
    const own = beside ? beside.segment(seg, word, plain) : 0;
    if (own) { if (own > 1) return true; continue; }
    if (/^git(?:\.exe)?$/i.test(word)) {
      const m = /\bgit(?:\.exe)?(?:\s+(?:-[Cc]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+([a-z][\w-]*)([\s\S]*)$/i.exec(plain);
      if (m && !gitLooks(m[1], m[2])) return true;
      continue;
    }
    if (/^zemory/i.test(word) || (/^node$/i.test(word) && /\bcli\.js\b/.test(seg))) { if (ZEMORY_WRITES.test(plain) && !/\s--(?:check|dry-run|help)\b/.test(plain)) return true; continue; }
    if (/^(?:npm|pnpm|yarn)$/i.test(word)) { if (!/\s(?:test|t|ls|list|view|outdated|audit|run\s+(?:test|lint|check|typecheck)\S*)\b/.test(plain)) return true; continue; }
    if (CHANGERS.test(word) && !NO_CHANGER.test(word)) return true;
    if (/^(?:sed|perl)$/i.test(word) && /\s-[a-zA-Z]*i|\s--in-place/.test(plain)) return true;
    if (/^find$/i.test(word) && /\s-(?:delete|exec|execdir|ok)\b/.test(plain)) return true;
    if (SEG_INTERP.test(word) || /^(?:sqlcmd|psql|mysql|sqlite3)$/i.test(word)) {
      if (CODE_WRITES.test(cmd) || SQL_WRITES.test(cmd) || RUNS_A_JOB.test(plain)) return true;
      const f = (/(?:^|\s)["']?([^\s"']+\.(?:m?js|cjs|ts|py|ps1|sh|sql))["']?(?=\s|$)/i.exec(seg) || [])[1];
      try { if (f) { const body = fs.readFileSync(path.resolve(ROOT, canonPath(f)), "utf8").slice(0, 262144); if (CODE_WRITES.test(body) || SQL_WRITES.test(body)) return true; } } catch { /* not a file here */ }
    }
  }
  return false;
}
// What an open question is held against (docs/held-word.ts, NO_WAY_BACK): the line less what is known to take nothing away - a piece that only looks, a message, the
// names a known command is given. One piece this does not know (a program, code in the line or through a pipe, a script it cannot read, a quote it cannot follow)
// and the line stands as written: a deploy or a delete run by any other way is never lost here.
const LOOKS = /^(?:|#.*|[)}\]]+|:|\[\[?|\$_(?:\..*)?|%|\?|cd|chdir|pushd|popd|pwd|echo|printf|cat|tac|nl|head|tail|less|more|[ef]?grep|rg|findstr|sls|ls|dir|tree|wc|sort|uniq|cut|tr|column|paste|comm|diff|cmp|fold|rev|jq|file|stat|du|df|date|sleep|seq|true|false|test|which|where|type|command|whoami|hostname|uname|ps|tasklist|netstat|printenv|export|unset|set|local|read|for|done|fi|break|continue|exit|return|wait|basename|dirname|realpath|readlink|cygpath|md5sum|sha\d+sum|od|xxd|gc|gci|gi|(?:get|select|where|foreach|measure|sort|group|test|resolve|split|join|compare|convertto|convertfrom)-\w+|format-(?:table|list|wide|hex)|write-(?:output|host|warning|error|verbose)|out-(?:string|null|host)|(?:set|push|pop)-location|start-sleep)$/i;
const NAMES_FILES = /^(?:rm|rmdir|rd|del|erase|unlink|mv|move|ren|rename|cp|copy|touch|mkdir|md|tee|ln|chmod|chown|truncate|sed|ni|ri|mi|cpi|ac|(?:new|remove|move|copy|rename|clear)-item|(?:set|add|clear)-content|out-file)$/i;
const GIT_NAMES = /^(?:add|am|apply|branch|checkout|cherry-pick|clean|clone|commit|gc|init|merge|mv|pull|push|rebase|reset|restore|revert|rm|stash|switch|tag|update-ref)$/;
const QUOTES = /"[^"]*"|'[^']*'/g, HEREDOCS = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?^[ \t]*\2\b/gm, SHELLS_OUT = /\bsystem\s*\(|popen|execa|shelljs/i;
function doesOf(cmd) {
  let lost = false;
  const flat = stripMessages(cmd.replace(HEREDOCS, (all, q, w, rest, at) => {
    const open = cmd.slice(0, at).replace(QUOTES, ""); // a << that stands in a string is none; one in "$( ... )" is
    lost = lost || (/["']/.test(open) && !/"[^"']*\$\([^"')]*$/.test(open));
    return " HEREDOC " + rest;
  }));
  if (lost || /\\["']|\x60|(?:^|\s)#[^\n]*["']/.test(flat)) return cmd;
  const out = [], inStrings = (seg) => (seg.match(QUOTES) || []).filter((q) => q[0] === '"').flatMap((q) => q.slice(1, -1).split("$(").slice(1)).flatMap(innerSegs);
  for (const seg of innerSegs(flat).flatMap((s) => [s, ...inStrings(s)])) {
    const plain = seg.replace(QUOTES, " Q "), word = cmdWordOf(seg);
    if (/["']/.test(plain)) return cmd;
    if (LOOKS.test(word) || (/^awk$/i.test(word) && !/system\s*\(|\|/.test(seg)) || (/^find$/i.test(word) && !/\s-(?:delete|exec|ok|fprint)/.test(plain))) continue;
    if (NAMES_FILES.test(word)) { out.push(word); continue; }
    if (/^zemory$/i.test(word)) { out.push("zemory " + (plain.match(/(?<=\s)[a-z][a-z-]*(?=\s|$)/g) || []).join(" ")); continue; }
    const git = /^git$/i.test(word) ? /\bgit(?:\.exe)?(?:\s+(?:-C\s+\S+|--[\w-]+(?:=\S+)?))*\s+([a-z][\w-]*)([\s\S]*)$/.exec(plain) : null;
    if (git && gitLooks(git[1], git[2])) continue;
    if (git && GIT_NAMES.test(git[1]) && !/\s(?:-x|--exec)\b/.test(git[2])) { out.push("git " + git[1] + (git[2].match(/\s-\S+/g) || []).join("")); continue; }
    let body = "";
    if (SEG_INTERP.test(word) && !interpCarriesCode(seg)) {
      const f = (/(?:^|\s)["']?([^\s"']+\.(?:m?js|cjs|ts|py))["']?(?=\s|$)/i.exec(seg) || [])[1], at = f ? canonPath(f) : "";
      // named twice, the line may make the script it runs; after a cd a name that stands alone is another folder's
      const sure = at && flat.split(path.basename(at)).length === 2 && (path.isAbsolute(at) || !/\b(?:cd|pushd|chdir|sl|set-location)\s/i.test(flat));
      try { if (sure) body = fs.readFileSync(path.resolve(ROOT, at), "utf8"); } catch { /* not a file here */ }
      // a script read whole that writes, sends and starts nothing: the files it is given are names, its other words stay
      if (body && body.length < 262144 && !RUNS_A_JOB.test(plain) && ![CODE_WRITES, SQL_WRITES, SHELLS_OUT].some((re) => re.test(body))) { out.push(plain.replace(/\S*[\\/]\S*|\S+\.\w+(?=\s|$)/g, "")); continue; }
    }
    const runs = body || /^(?:npm|pnpm|yarn)$/i.test(word) || (CHANGERS.test(word) && !NO_CHANGER.test(word));
    if (!runs || /\bHEREDOC\b|\|/.test(flat) || /\bMSG\b|\$/.test(seg)) return cmd;
    out.push(seg);
  }
  return out.map((s) => s + " ").join("\n");
}
// Only the app's own page and a phone the person paired write as them (auth/person-door.ts), and what comes that way counts as typed here. A command that dresses
// up as either one, a receipt made by hand, a browser tool sent to the same address: each would put words in their mouth.
const DOOR = /\/(?:mail\/send|approval\/answer)\b/i, DRESSED = /sec-fetch-site|x-zemory-phone/i, RECEIPTS = /mail[\\/]+person\b/i;
const SENDER = /^(?:curl|wget|iwr|irm|invoke-(?:webrequest|restmethod))$/i, SENDING = /\bfetch\s*\(|\b(?:curl|wget|iwr|irm|invoke-(?:webrequest|restmethod)|axios|https?\.request|requests\.|urllib|httpx|undici)\b/i;
const MAKES_LETTER = /\bkeepLetter\s*\(|\b(?:deliverHere|receiveMail)\s*\([\s\S]*?["'\x60](?:user["'\x60]|phone-)/;
const REVIEWS = /state[\\/]+reviews\b/i, WRITES_REVIEW = /\b(?:appendReview|runReview|runMerge)\s*\(/, LOADS_REVIEW = /["'\x60][^"'\x60\n]*modules[\\/]+review[\\/]+(?:ledger|flow)(?:\.js)?["'\x60]/;
const LOADS_MAIL = /\b(?:import|require)\b[^\n;]*["'\x60][^"'\x60\n]*(?:memory[\\/]+mail|docs[\\/]+person-letter)(?:\.js)?["'\x60]/; // a script that edits this very source names the functions and loads nothing (25/12: 8 of 51,196 calls)
const BROWSER_TOOL = /^mcp__.*(?:chrome|browser|playwright|puppeteer|devtools)/i;
function holdPersonDoor(tool, ti) {
  let bad = false, judges = false;
  try {
    const cmd = typeof ti.command === "string" ? ti.command : "", flat = (p) => path.resolve(ROOT, canonPath(p)).replace(/\\/g, "/").toLowerCase();
    if (/^(?:Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) { const at = flat(ti.file_path || ti.notebook_path || "."); bad = at.startsWith(flat(lettersDir()) + "/"); judges = at.startsWith(flat(reviewsDir()) + "/"); }
    else if (BROWSER_TOOL.test(tool)) bad = DOOR.test(JSON.stringify(ti));
    else if (cmd) {
      const segs = splitSegments(stripMessages(cmd)), runs = segs.filter((s) => SEG_INTERP.test(cmdWordOf(s)) && !/\s--test\b[^\n]*\btests?[\\/]/.test(s));
      let text = cmd.replace(/(?:-m|--message=?)\s*(['"])[\s\S]*?\1/g, " "); // and the script it runs
      for (const s of runs) {
        const f = (/(?:^|\s)["']?([^\s"']+\.(?:m?js|cjs|ts|py|ps1|sh))["']?(?=\s|$)/i.exec(s) || [])[1];
        try { if (f) text += "\n" + fs.readFileSync(path.resolve(ROOT, canonPath(f)), "utf8").slice(0, 262144); } catch { /* not a file here */ }
      }
      bad = ((runs.length > 0 || segs.some((s) => SENDER.test(cmdWordOf(s)))) && SENDING.test(text) && DOOR.test(text) && DRESSED.test(text)) || (runs.length > 0 && MAKES_LETTER.test(text) && LOADS_MAIL.test(text)) || (RECEIPTS.test(cmd) && changes(cmd));
      judges = (REVIEWS.test(cmd) && changes(cmd)) || (runs.length > 0 && WRITES_REVIEW.test(text) && LOADS_REVIEW.test(text));
    }
  } catch { return; }
  if (judges) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + LEDGER_WHY);
  if (bad) deny("BLOCKED (guard layer 1): Rule_Gate_61_HookSafetyNet: this writes as the person. Only the Chat page of the app and a phone they paired do that, and what comes that way " +
    "counts as their own word (Do 6). An agent writes with zemory msg send, and takes a permission only from what they really wrote. There is no flag for this.");
}
const ACTS = /^(?:Write|Edit|MultiEdit|NotebookEdit|Agent|Task|Workflow|SendMessage)$|agent_give|account_use|project_merge/;
function holdWord(tool, ti) {
  let held = null;
  try {
    const shell = typeof ti.command === "string" && ti.command !== "";
    if (!TRANSCRIPT || !(shell ? changes(ti.command) : ACTS.test(tool))) return;
    let does = ti.command;
    try { if (shell) does = doesOf(ti.command); } catch { /* then the line stands as written */ }
    held = shell ? heldWord(TRANSCRIPT, ti.command, does) : heldWord(TRANSCRIPT, tool + " " + (ti.file_path || ti.notebook_path || ""));
  } catch { return; }
  if (held) deny("BLOCKED (guard layer 1): Rule_Keys_08_ClarifyFirst: " + HELD_WHY[held.why] + (held.line ? ":\n  " + held.line.slice(0, 160) + "\n" : ".") + (held.why === "asked" || held.why === "guess" ? ASKED_TIP : HELD_TIP));
}
`;

// The commit boundary: whatever wrote a part - a tool, a script, a command of the app - what the commit carries is judged. The host gives its
// shell the session's id; a person's own terminal has none, and nothing is asked there. Runs inside precommit-guard.cjs (cp, fs, path, staged).
export const HS_AT_COMMIT = `{
const os = require("node:os");
${personWordSource()}${relayedWordSource()}${lawDoorSource()}` + String.raw`
  let open = [], laws = [];
  try {
    const top = cp.execSync("git rev-parse --show-toplevel", { encoding: "utf8", windowsHide: true }).trim(), session = process.env.CLAUDE_CODE_SESSION_ID || "", on = gateOn();
    if (on && session && fs.existsSync(path.join(top, "docs_template", "_Store"))) laws = lawsStaged(top);
    const rest = staged.filter((f) => /^docs_template\/_Store\//i.test(f) && !(on && LAW_SCOPE.test(f))), taken = on ? broughtIn(top, rest) : new Set(), hs = rest.filter((f) => !taken.has(f)), file = hs.length ? transcriptOf(session) : "";
    if (file && !laws.length) open = undecided(hs.map((f) => path.join(top, f)), file);
  } catch { open = []; }
  if (laws.length) {
    process.stderr.write("BLOCKED (pre-commit): Rule_Gate_79_HarnessEdit: " + laws.slice(0, 6).join(", ") + GATE_WHY + "\n");
    process.exit(1);
  }
  if (open.length) {
    process.stderr.write("BLOCKED (pre-commit): Rule_Gate_79_HarnessEdit: " + open.join(", ") + HS_WHY + "\n");
    process.exit(1);
  }
}
`;
