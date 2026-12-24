// Part 14 of the guard.cjs source (guard-gen.ts joins the parts in order): the two laws that stand on the person's own words.
//   Rule_Gate_79_HarnessEdit    HS changes only on their word - asked at every write of a part, and again at what a commit carries
//   Rule_Keys_08_ClarifyFirst   nothing changes on a guess, after their stop, after a call they refused
// and the door of the words they write outside this terminal (docs/person-letter.ts): no command writes as the person (Rule_Gate_61_HookSafetyNet)
// The reading of the transcript is docs/person-word.ts and docs/held-word.ts; here is only where it is asked. No transcript, or an error ⇒ nothing is asked.
import { heldWordSource } from "../../docs/held-word.js";
import { personWordSource } from "../../docs/person-word.js";
import { relayedWordSource } from "../../docs/relayed-word.js";

export const GUARD_SRC_14 = `
// ── THE PERSON'S OWN WORDS (docs/person-word.ts) ──
const cp = require("node:child_process");
${personWordSource()}${relayedWordSource()}${heldWordSource()}` + String.raw`
let TRANSCRIPT = ""; // set by main()
function denyHs(paths) {
  let open = [];
  try { open = TRANSCRIPT ? undecided(paths, TRANSCRIPT) : []; } catch { return; }
  if (open.length) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: " + open.slice(0, 6).join(", ") + (open.length > 6 ? " and " + (open.length - 6) + " more" : "") + HS_WHY);
}
const holdHs = (rel) => denyHs([path.resolve(ROOT, String(rel))]);

// what changes HS past the file tools: a part deleted or moved; a merge, a cherry-pick, a revert, a hard reset onto another tip, which bring
// changes in without the commit hook; and the command that writes a learned word into a part and commits it
function holdHsCommands(cmd) {
  const paths = [];
  let hidden = false;
  try {
    const bare = stripMessages(cmd), unq = (s) => String(s || "").replace(/^["']|["']$/g, "");
    const drive = (p) => String(p).replace(/^\/([a-z])(?=\/|$)/i, "$1:"); // Git Bash writes /d/x; the letter case of a part's name is kept
    for (const m of bare.matchAll(/\bgates\s+learn\s+["']?([A-Z][A-Za-z]*_\w+)/g)) paths.push(path.join(ROOT, "docs_template/_Store/x", m[1]));
    let dir = process.cwd();
    for (const seg of splitSegments(bare)) {
      const words = (seg.match(/"[^"]*"|'[^']*'|\S+/g) || []).map(unq);
      if (/^(?:cd|pushd|set-location|sl)$/i.test(words[0] || "") && words[1]) { dir = path.resolve(dir, drive(words[1])); continue; }
      const g = words.findIndex((w) => /^(?:.*[\\/])?git(?:\.exe)?$/i.test(w)), gone = /^(?:rm|remove-item|ri|rmdir|rd|del|erase|unlink|mv|move|move-item|mi|ren|rename|rename-item|rni)$/i;
      if (g < 0) { if (gone.test(words[0] || "")) for (const w of words.slice(1)) if (!w.startsWith("-")) paths.push(path.resolve(dir, drive(w))); continue; }
      let at = dir, i = g + 1;
      for (; i < words.length && words[i].startsWith("-"); i++) if (/^-[Cc]$/.test(words[i])) { if (words[i] === "-C") at = path.resolve(dir, drive(words[i + 1] || ".")); i++; }
      const verb = words[i], args = words.slice(i + 1);
      if (/^(?:commit|merge|cherry-pick|revert|am)$/.test(verb || "") && /core\.hookspath/i.test(seg)) hidden = true;
      if (/^(?:rm|mv)$/.test(verb || "")) for (const w of args) if (!w.startsWith("-")) paths.push(path.resolve(at, drive(w)));
      if (!/^(?:merge|cherry-pick|revert|reset)$/.test(verb || "") || (verb === "reset" && !args.includes("--hard"))) continue;
      if (!fs.existsSync(path.join(at, "docs_template", "_Store"))) continue;
      const refs = args.filter((a, k) => !a.startsWith("-") && !/^-(?:m|X|s|F)$/.test(args[k - 1] || ""));
      for (const ref of refs) {
        const how = verb === "merge" ? ["diff", "--name-only", "HEAD..." + ref] : verb === "reset" ? ["diff", "--name-only", "HEAD", ref] :
          ref.includes("..") ? ["diff", "--name-only", ref] : ["show", "--name-only", "--format=", ref];
        try {
          const out = cp.execFileSync("git", ["-C", at, ...how, "--", "docs_template/_Store"], { encoding: "utf8", windowsHide: true, timeout: 10000, stdio: ["ignore", "pipe", "ignore"] });
          for (const f of out.split(/\r?\n/)) if (f) paths.push(path.join(at, f));
        } catch { /* git answers a wrong ref itself */ }
      }
    }
  } catch { return; }
  if (hidden) deny("BLOCKED (guard layer 1): Rule_Gate_79_HarnessEdit: another core.hooksPath on a commit goes past the commit hook, which reads what the commit carries. There is no flag for this.");
  if (paths.length) denyHs(paths);
}

// Does a shell command change something: a write, a delete, a commit, an install, a start or a stop, a run of a program that does one of
// these. What only reads, measures or tests is no change: a person who says stop still wants their question answered.
const CHANGERS = /^(?:rm|rmdir|rd|del|erase|unlink|mv|move|ren|rename|cp|copy|touch|mkdir|md|tee|ln|chmod|chown|truncate|dd|rsync|robocopy|scp|sftp|kill|pkill|taskkill|schtasks|sc|shutdown|reboot|docker|npx|pip3?|uv|winget|gh|(?:new|set|add|remove|move|copy|rename|clear|out|start|stop|restart|register|unregister|enable|disable|expand|compress|install|uninstall|send)-\w+|ni|ri|mi|cpi|ac)$/i;
const NO_CHANGER = /^(?:out-(?:string|null|host)|set-location|add-type|start-sleep|set-strictmode|new-object|new-timespan)$/i;
const GIT_LOOKS = /^(?:log|status|diff|show|branch|blame|grep|ls-files|ls-tree|ls-remote|rev-parse|rev-list|cat-file|describe|shortlog|remote|reflog|merge-base|for-each-ref|config|worktree|check-ignore|check-attr|count-objects|fetch|version|help)$/;
const GIT_CHANGES = /\s(?:-[dDmMcCf]|--delete|--move|--copy|--force|--edit|--unset|--add|add|prune|remove|rename|set-url|expire)(?=\s|$)/;
const ZEMORY_WRITES = /\b(?:init|sync|reindex|archive|migrate|store|learn|selfupdate|next|send|move|tidy|scan|import|embed|relocate|forget|use|give)\b|\bhook\s+(?:guard|install|uninstall)\b/;
const RUNS_A_JOB = /[\w./\\-]*(?:deploy|publish|release|install|migrat|load|send|sync|build|make|run|push|job|task|fix)[\w-]*\.(?:m?js|cjs|ts|py|ps1|sh|bat|cmd)\b/i;
const CODE_WRITES = /writeFile|appendFile|createWriteStream|rmSync|rmdirSync|unlink|renameSync|copyFile|cpSync|mkdirSync|\.write(?:_text|_bytes|lines)?\(|open\([^)\n]*,\s*["'][wax]|to_(?:csv|excel|sql|parquet)\(|\.save\(|shutil\.|os\.(?:remove|rename|replace|makedirs|mkdir)|WriteAll|sendmail|send_message|spawn|exec(?:File)?(?:Sync)?\(|subprocess/;
const SQL_WRITES = /\b(?:insert\s+into|update\s+[\w.[\]"]+\s+set|delete\s+from|drop\s+(?:table|view|proc|database|login|user)|truncate\s+table|merge\s+into|(?:create|alter)\s+(?:or\s+(?:alter|replace)\s+)?(?:table|view|proc|function|database|login|user|index|schema|role))\b/i;
function changes(cmd) {
  for (const seg of splitSegments(stripMessages(cmd))) {
    if (!seg.trim()) continue;
    const plain = seg.replace(/"[^"]*"|'[^']*'/g, " Q "), word = cmdWordOf(seg);
    for (const m of plain.matchAll(/(?<![-=])>{1,2}\s*(&?[^\s>&|;)]+)/g)) if (!/^(?:\/dev\/null|nul|\$null|&\d|\/tmp\/.*)$/i.test(m[1])) return true;
    if (/^git(?:\.exe)?$/i.test(word)) {
      const m = /\bgit(?:\.exe)?(?:\s+(?:-[Cc]\s+\S+|--?[\w-]+(?:=\S+)?))*\s+([a-z][\w-]*)([\s\S]*)$/i.exec(plain);
      if (m && (!GIT_LOOKS.test(m[1]) || (/^(?:branch|remote|config|worktree|reflog)$/.test(m[1]) && GIT_CHANGES.test(m[2])))) return true;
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
// Only the app's own page and a phone the person paired write as them (util/person-door.ts), and what comes that way counts as typed here. A command that dresses
// up as either one, a receipt made by hand, a browser tool sent to the same address: each would put words in their mouth.
const DOOR = /\/(?:mail\/send|approval\/answer)\b/i, DRESSED = /sec-fetch-site|x-zemory-phone/i, RECEIPTS = /mail[\\/]+person\b/i;
const SENDER = /^(?:curl|wget|iwr|irm|invoke-(?:webrequest|restmethod))$/i, SENDING = /\bfetch\s*\(|\b(?:curl|wget|iwr|irm|invoke-(?:webrequest|restmethod)|axios|https?\.request|requests\.|urllib|httpx|undici)\b/i;
const MAKES_LETTER = /\bkeepLetter\s*\(|\b(?:deliverHere|receiveMail)\s*\([\s\S]*?["'\x60](?:user["'\x60]|phone-)/;
const LOADS_MAIL = /\b(?:import|require)\b[^\n;]*["'\x60][^"'\x60\n]*(?:memory[\\/]+mail|docs[\\/]+person-letter)(?:\.js)?["'\x60]/; // a script that edits this very source names the functions and loads nothing (25/12: 8 of 51,196 calls)
const BROWSER_TOOL = /^mcp__.*(?:chrome|browser|playwright|puppeteer|devtools)/i;
function holdPersonDoor(tool, ti) {
  let bad = false;
  try {
    const cmd = typeof ti.command === "string" ? ti.command : "", flat = (p) => path.resolve(ROOT, canonPath(p)).replace(/\\/g, "/").toLowerCase();
    if (/^(?:Write|Edit|MultiEdit|NotebookEdit)$/.test(tool)) bad = flat(ti.file_path || ti.notebook_path || ".").startsWith(flat(lettersDir()) + "/");
    else if (BROWSER_TOOL.test(tool)) bad = DOOR.test(JSON.stringify(ti));
    else if (cmd) {
      const segs = splitSegments(stripMessages(cmd)), runs = segs.filter((s) => SEG_INTERP.test(cmdWordOf(s)) && !/\s--test\b[^\n]*\btests?[\\/]/.test(s));
      let text = cmd.replace(/(?:-m|--message=?)\s*(['"])[\s\S]*?\1/g, " "); // and the script it runs
      for (const s of runs) {
        const f = (/(?:^|\s)["']?([^\s"']+\.(?:m?js|cjs|ts|py|ps1|sh))["']?(?=\s|$)/i.exec(s) || [])[1];
        try { if (f) text += "\n" + fs.readFileSync(path.resolve(ROOT, canonPath(f)), "utf8").slice(0, 262144); } catch { /* not a file here */ }
      }
      bad = ((runs.length > 0 || segs.some((s) => SENDER.test(cmdWordOf(s)))) && SENDING.test(text) && DOOR.test(text) && DRESSED.test(text)) || (runs.length > 0 && MAKES_LETTER.test(text) && LOADS_MAIL.test(text)) || (RECEIPTS.test(cmd) && changes(cmd));
    }
  } catch { return; }
  if (bad) deny("BLOCKED (guard layer 1): Rule_Gate_61_HookSafetyNet: this writes as the person. Only the Chat page of the app and a phone they paired do that, and what comes that way " +
    "counts as their own word (Do 6). An agent writes with zemory msg send, and takes a permission only from what they really wrote. There is no flag for this.");
}
const ACTS = /^(?:Write|Edit|MultiEdit|NotebookEdit|Agent|Task|Workflow|SendMessage)$|agent_give|account_use|project_merge/;
function holdWord(tool, ti) {
  let held = null;
  try {
    const shell = typeof ti.command === "string" && ti.command !== "";
    if (!TRANSCRIPT || !(shell ? changes(ti.command) : ACTS.test(tool))) return;
    held = heldWord(TRANSCRIPT, shell ? ti.command : tool + " " + (ti.file_path || ti.notebook_path || ""));
  } catch { return; }
  if (held) deny("BLOCKED (guard layer 1): Rule_Keys_08_ClarifyFirst: " + HELD_WHY[held.why] + (held.line ? ":\n  " + held.line.slice(0, 160) + "\n" : ".") + (held.why === "asked" || held.why === "guess" ? ASKED_TIP : HELD_TIP));
}
`;

// The commit boundary: whatever wrote a part - a tool, a script, a command of the app - what the commit carries is judged. The host gives its
// shell the session's id; a person's own terminal has none, and nothing is asked there. Runs inside precommit-guard.cjs (cp, fs, path, staged).
export const HS_AT_COMMIT = `{
const os = require("node:os");
${personWordSource()}${relayedWordSource()}` + String.raw`
  let open = [];
  try {
    const top = cp.execSync("git rev-parse --show-toplevel", { encoding: "utf8", windowsHide: true }).trim();
    const hs = staged.filter((f) => /^docs_template\/_Store\//i.test(f)), file = hs.length ? transcriptOf(process.env.CLAUDE_CODE_SESSION_ID || "") : "";
    if (file) open = undecided(hs.map((f) => path.join(top, f)), file);
  } catch { open = []; }
  if (open.length) {
    process.stderr.write("BLOCKED (pre-commit): Rule_Gate_79_HarnessEdit: " + open.join(", ") + HS_WHY + "\n");
    process.exit(1);
  }
}
`;
