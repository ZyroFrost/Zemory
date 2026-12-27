// 02-27 — the harness is written as specification: a NEW line in 01–04 or a SKILL.md may not quote the user or date a
// decision ("user chốt <date>"). Only new lines: older text is rewritten in its own pass (plan/27 §7 ④). The words of a person (quotes.ts) are
// held in every file the repo publishes and in a commit message.
import { quotesSource } from "./quotes.js";
import { COMMIT_MESSAGES, hook } from "./shared.js";
import { SHELL_WRITES } from "./shell-writes.js";

// both lists are read by the hook below and by the HS gate (docs/harness-words.ts)
export const VOICE: RegExp[] = [
  /\buser\s+chốt\s+\d{4}-\d{2}-\d{2}/i,
  /\(\s*user\s+chốt\b/i,
  /\buser\b[^\n]{0,30}:\s*\*?["“]/i,
  /\buser\s+(?:nói|bảo|yêu cầu)\s*:?\s*\*?["“]/i,
  // 04/12: a decision word beside a date, and a quote after "said", are the voice of a ledger without the word "user"
  /(?:^|[^\p{L}])(?:chốt|quyết|duyệt|decided|approved|agreed)(?![\p{L}])[^\n]{0,15}?\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/iu,
  /(?:^|[^\p{L}])(?:nói|bảo|said|says|wrote|asked)\s*:\s*\*?["“]/iu,
  // personal detail (plan/28 §0o, rule 27 as a gate): an e-mail address (an RFC 2606 example domain is not a contact)
  // and a path that carries a person's name (a user profile folder, a name.surname folder at a drive root)
  /(?<![\w.])[\w.+-]+@(?![\w.-]*\bexample\b)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/,
  /\b[A-Za-z]:[\\/](?:Users[\\/](?![<*])[^\\/\s\x60]+|[a-z]+\.[a-z]+[\\/])/i,
];
// 23/12: a role word beside a day ("the person 17/12", "10/12, the requester"), a role word before a quote and a day before a quote of three
// words or more are a ledger's voice too. Without them 59 such lines passed in 771 writes into harness docs from 01/12 to 23/12, and not one
// was anything else. "24/7" is no day, nor is a common fraction with a word after it (1/2 of the screen).
const ROLE = String.raw`(?:(?:the\s+)?(?:requester|owner|user)|the\s+person|người\s+(?:dùng|yêu\s+cầu|duyệt|giao\s+việc)|chủ\s+máy)`;
const DAY = String.raw`(?!24\/7(?![\d/]))(?!(?:1\/[2-9]|1\/10|2\/[35]|3\/[458]|4\/5)\s+[\p{L}])(?:\d{4}-\d{2}-\d{2}|(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/\d{2,4})?)(?![\d/])`;
export const SAID: RegExp[] = [
  new RegExp(String.raw`(?<![\p{L}-])${ROLE}(?![\p{L}])[\s,(]{1,3}(?:ngày\s+|on\s+)?${DAY}`, "iu"),
  new RegExp(String.raw`(?<![\d/])${DAY}[\s,;]{1,3}(?:lời\s+)?${ROLE}(?![\p{L}])`, "iu"),
  new RegExp(String.raw`(?:\(\s*${ROLE}|(?<![\p{L}-])${ROLE}\s+(?:chốt|dặn|nói|bảo|yêu\s+cầu))\s*:\s*\*?["“]`, "iu"),
  new RegExp(String.raw`(?<![\d/])${DAY}(?:\s*[:,–—-]\s*|\s+)\(?\*?["“](?:[^\s"“”]+\s+){2,}[^\s"“”]`, "u"),
];

const list = (res: RegExp[]): string => "[\n  " + res.map(String).join(",\n  ") + ",\n]";

export default hook("02-27_spec-voice.cjs", SHELL_WRITES + COMMIT_MESSAGES + quotesSource() + String.raw`
// File harness: 01–04 as files. Folder harness (plan/28 §0c) and the parts store: every file of a numbered shelf folder
// (rule and article files, Cons.md, SLOT.md, INDEX.md — two levels deep on the law shelf: 01_LAW/_Rule/<rule>/). Skills
// everywhere. The ledgers (04_TODO · 05_CHANGES) are not harness text: they carry dates by design.
const HARNESS = /(^|\/)((?:01_CONSTITUTION|02_RULES|03_STRUCTURE|04_SKILLS)\.md|(?:01_LAW|02_STRUCTURE|03_SKILLS|01_RULES|02_CONSTITUTION|01_CONSTITUTION|02_RULES|03_STRUCTURE|04_SKILLS)\/(?:[^/]+\/){0,3}[^/]+\.md|SKILL\.md)$/;
// three levels on the law shelf since the codes of law / chapters (01_LAW/_Rule/01_Harness/<rule>/, plan/29 §4-5)
// harness vocabulary (plan/29 §9): "kho" alone names two things - the data warehouse (DW) and the harness store (HS)
const KHO = /(^|[^\p{L}])[Kk]ho(?![\p{L}])(?!\s+(?:dữ\s+liệu|hàng))/u;
// the third meaning - goods in a stockroom (stock on hand, goods in or out, a stock count) - is plain business words, not the
// ambiguous one
const STOCK = /(tồn|nhập|xuất|kiểm)\s+kho(?![\p{L}])/giu;
// a label half English, half Vietnamese for a named thing (rule 27 step 6): the role has an English identifier (dept)
const HYBRID = /(^|[^\p{L}])repo\s+(?:con|cha)(?![\p{L}])/iu;
// a word quoted or in code is mentioned, not used: the vocabulary table itself names the banned word that way
const QUOTED = /"[^"\n]*"|“[^”\n]*”|\x60[^\x60\n]*\x60/g;
// the lists stand in rule-hooks/02-27_spec-voice.ts: words of a person, dated decisions, personal details; then a role word or a quote beside a day
const VOICE = ${list(VOICE)};
const SAID = ${list(SAID)};
// The vocabulary holds wherever the repo writes prose, not only on the harness shelves: plans, the two ledgers, case specs,
// READMEs (2026-10-19: sessions kept writing "kho" in plan and ledger lines the shelf-only scope never saw). History
// (archive, attic) and data are left as they are.
const PROSE = /\.md$/i;
const PROSE_SKIP = /(^|\/)(archive|attic|data|external|node_modules|docs_template)\//;
function check(payload, root, policy) {
  try {
    const list = edits(payload, root), heard = words(payload, root, list);
    // stop: the commit blocks on it too (precommit-guard.cjs), where the other findings only remind - what was pushed cannot be taken back
    if (heard) return { stop: true, msg: blocked(root, policy, "02-27", "new text in " + heard.where + " quotes a person:\n" +
      heard.said.slice(0, 3).map((q) => "  " + q.slice(0, 110)).join("\n") +
      "\nWrite what they meant as a description in your own words: the condition and the behaviour. An example gets a line made up for it. " +
      "The words themselves go to 05_CHANGES or Global Memory.") };
    for (const e of list) {
      const r = judge(e, root, policy);
      if (r) return r;
    }
    return null;
  } catch { return null; }
}
// A file git ignores is not published. Asked where the file stands (a worktree has a checkout of its own), and only on a hit.
function ignored(abs) {
  let dir = path.dirname(abs);
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  try { require("node:child_process").execFileSync("git", ["check-ignore", "-q", "--", abs], { cwd: dir, windowsHide: true, stdio: "ignore" }); return true; } catch { return false; }
}
function words(payload, root, list) {
  let mine = null;
  const typed = () => (mine === null ? (mine = typedIn(String(payload.transcript_path || ""))) : mine);
  for (const e of list) {
    const said = quotesOf(e.rel, e.added, (e.removed || "") + "\n" + (e.before || ""), typed);
    if (said.length && !ignored(e.abs)) return { where: e.rel, said };
  }
  const cmd = String((payload.tool_input || {}).command || "");
  // a heredoc or a here-string that feeds the commit is a message too; one that writes a ledger or runs a script in the same command is not,
  // and a command named inside such a text is no command (quotes.ts › commitFed)
  const { bare, fed } = commitFed(cmd);
  // the request a door missed, recorded with "zemory gates learn", lands in the gate.json of a part
  const kept = /\bgates\s+learn\b/.test(bare) ? quotesOf("gate.json", bare, "", typed) : [];
  if (kept.length) return { where: "the example it records", said: kept };
  if (!/\bgit\b[^\n]*\bcommit\b/.test(bare)) return null;
  const said = quotesOf("message.md", commitMessages(bare, root).concat(fed).join("\n\n"), "", typed);
  return said.length ? { where: "the commit message", said } : null;
}
function judge(e, root, policy) {
  {
    const harness = HARNESS.test(e.rel);
    if (!harness && !(PROSE.test(e.rel) && !PROSE_SKIP.test(e.rel))) return null;
    const vocab = e.newLines.filter((l) => KHO.test(l.replace(QUOTED, "").replace(STOCK, "")));
    if (vocab.length) return blocked(root, policy, "02-27", "new line(s) in " + e.rel + " say \"kho\" alone, which names two different things:\n" +
      vocab.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n") +
      "\nWrite DW (the data warehouse) or HS (the harness store, docs_template/_Store); other senses take their own word " +
      "(query set · icon library · glossary).");
    const hybrid = e.newLines.filter((l) => HYBRID.test(l.replace(QUOTED, "")));
    if (hybrid.length) return blocked(root, policy, "02-27", "new line(s) in " + e.rel + " use a label half English, half Vietnamese for a named thing:\n" +
      hybrid.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n") +
      "\nCall it by its English identifier (the role: dept, workspace-manager), or say what the repo is in one language.");
    if (!harness) return null; // the voice of a specification is the shelves' rule; a ledger carries dates by design
    // a phrase the edit carries over from the text it replaces is older text, left for its own pass
    const older = (e.removed || "") + "\n" + (e.before || "");
    const said = (l) => SAID.some((re) => { const m = re.exec(l); return m && !older.includes(m[0]); });
    const bad = e.newLines.filter((l) => VOICE.some((re) => re.test(l)) || said(l));
    if (!bad.length) return null;
    return blocked(root, policy, "02-27", "new line(s) in " + e.rel + " quote a person, date a decision or carry a personal detail:\n" +
      bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n") +
      "\nState the rule as condition -> behaviour; the original words, date and incident go to the changelog (05_CHANGES).");
  }
}`);
