// Rule_Gate_27_HarnessLanguage Do 4 - the words of a person in what the repo publishes. One reading for hook 02-27 (a write, a commit message, a
// staged file), the check of HS (docs/gate-examples.ts) and the sweep of every file git holds (docs/harness-words.ts). The functions go into the
// hook as they stand (quotesSource), so each names only what is put there with it.
import fs from "node:fs";
import { OPENED, choicesOf, scriptOf, typedBy, wordsOf } from "../../docs/person-word.js";

/** What people type to an agent and nobody writes in a document. "rau má" and "trà nha đam" are food, "5 m" is a length, and a letter alone in
 *  brackets, "(m)" or "(t)", is the unit of a label. */
export const CHAT = /(?<![\p{L}\p{N}_/'’-]|\d )(?!(?<=\()[tm]\))(?:t|m|ko|dc|đc|kiu|(?<!rau )má|nha(?! (?:khoa|sĩ|đam))|nè|ntn|kp|tao|mày|tui|tụi|nùi|quài|đéo|dm+|wtf|xàm)(?![\p{L}\p{N}_/-])|^(?:T|M|Ko|Dm|Mày|Tao|Tui|Tụi) (?=\p{Ll})/u;
const MARKED = /[À-ỹ]/;
/** What stands before a quote and says whose it is: a role word, then a colon; "their exact words:"; a day and a colon ("(v42, the user 07/11: ",
 *  "14/11: "). A role word with any other sign before the quote ("the user settled 2026-09-02 - ", "the user caught it (") tells it of a sentence
 *  only: a label of the app stands there too. What is said TO a person, code between back quotes, and a call ("% (user, query(db, ") are nobody's words. */
const ROLE = String.raw`(?<!(?<![\p{L}])(?:to|cho|với)\s+(?:the\s+)?)(?:(?:the\s+)?(?:requester|owner|user)|the\s+person|người\s+(?:dùng|yêu\s+cầu|duyệt|giao\s+việc)|chủ\s+máy)`;
const DAY = String.raw`(?:\d{4}-\d{2}-\d{2}|(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/\d{2,4})?)`;
const BY_PERSON = new RegExp(String.raw`(?<![\p{L}\p{N}_<-])(?:${ROLE}(?:['’]s)?(?![\p{L}_>-])(?:(?!\.\s)[^"“'\x60:]){0,90}|(?:verbatim|(?:exact|own) words|word for word|nguyên (?:văn|lời|câu))[^"“'\x60:]{0,20}):\s*[*_(]*$`, "iu");
const NEAR_PERSON = new RegExp(String.raw`(?<![\p{L}\p{N}_<-])${ROLE}(?:['’]s)?(?![\p{L}_>(-])(?:(?!\w\()[^"“'\x60.;]){0,60}(?:[-–—:(,]|\d)\s*[*_(]*$`, "iu");
const ON_DAY = new RegExp(String.raw`(?<![\d/])${DAY}\s*:\s*[*_(]*$`, "u");
/** A pattern, markup or a template in quotes is code, no sentence, and nobody types "⇒" to an agent; a person's line may still hold one ">" or "=". */
const CODE_SIGN = /[|\\<>{}=$⇒]/, TEMPLATE = /[|\\{}$⇒]|<[^>]*>/;
/** The four ways to quote; a curly one also stands for an escaped quote inside a string. A list of words put in one string is no quote. */
const QUOTES = [
  /“([^“”"]{1,400})[”“]/gu,
  /(?<![\p{L}\p{N}"])"(?=\S)([^"]{1,400})(?<=\S)"(?![\p{L}\p{N}]|\.split\()/gu,
  /(?<![\p{L}\p{N}'])'(?=\S)([^']{1,400})(?<=\S)'(?![\p{L}\p{N}]|\.split\()/gu,
  /`([^`]{1,400})`/gu,
];
const PUBLISHED = /\.(?:md|txt|html?|css|scss|[cm]?[jt]sx?|vue|svelte|py|psm?1|sh|sql|json|ya?ml|toml|cs|java|kts?|go|rs|php|rb|swift)$/i;
const PROSE_FILE = /\.(?:md|txt|html?|s?css)$/i;
/** The memory of a repo, where the words go; code of others; data and builds. The examples of law 27 itself show what it stops. */
const NOT_JUDGED = /(?:^|\/)0\d_(?:TODO|CHANGES)\.md$|(?:^|\/)(?:archive|attic|external|node_modules|\.harness-state|docs\/plan)\/|(?:^|worktrees\/[^/]+\/)(?:data|dist)\/|Rule_Gate_27_HarnessLanguage\/gate\.json$/;
/** A test may need a typed line made up for it, chat words and all: only the words typed in this session are a quote there. */
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__|fixtures)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)test_[^/]+\.py$/i;
/** Data packed with a repo: the labels of a report stand there as its own system has them, and their makers write chat words too. Those alone sign
 *  nobody there; a role word or a day before the quote, and the words typed in this session, still do. */
const PACKED_DATA = /(?:^|\/)resources\/.*\.json$/i;

export const plain = (s: string): string => ` ${s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** The runs in quotes of a text, three words or more. A paragraph of a document and a comment of code are read across their lines, other code
 *  line by line; `note` = it stands in one of the first two, `told` = what stands before it says it is a person's. */
export function quotedIn(text: string, prose: boolean): Array<{ said: string; note: boolean; told: boolean }> {
  const out: Array<{ said: string; note: boolean; told: boolean }> = [];
  const read = (run: string, note: boolean): void => {
    const text = run.replace(/\\[nrt]/g, " ").replace(/\\+"/g, "“");
    for (const re of QUOTES) for (const m of text.matchAll(re)) {
      const said = m[1].replace(/\s+/g, " ").trim(), before = text.slice(Math.max(0, m.index - 130), m.index), words = said.split(" ").length;
      if (words < 3) continue;
      const told = m[0][0] !== "`" && (BY_PERSON.test(before) || (MARKED.test(said) && ON_DAY.test(before)) || (words > 5 && NEAR_PERSON.test(before)));
      if (!(told && MARKED.test(said) ? TEMPLATE : CODE_SIGN).test(said)) out.push({ said, note, told });
    }
  };
  let run = "";
  for (const l of [...text.split(/\r?\n/), ""]) {
    const note = prose ? l.replace(/^[\s>]+/, "").trim() : (/^\s*(?:\/\/+|#+|\/?\*+|--)\s?(.*)$/.exec(l) || ["", ""])[1].trim();
    if (note) { run += " " + note; continue; }
    if (run) read(run, true);
    run = "";
    if (l.trim()) read(l, false);
  }
  // the text a function of a script opens with stands on several lines
  if (!prose) for (const m of text.matchAll(/("""|''')([\s\S]*?)\1/g)) if (m[2].includes("\n")) read(m[2].replace(/\s+/g, " "), true);
  return out;
}

/* eslint-disable no-useless-assignment -- the text of this function is the hook of Rule_Gate_27_HarnessLanguage in every repo: it stays as it is */
/** What the person typed or picked in the question box in one session, as plain words. */
export function typedIn(transcript: string): string {
  let text = "", said = "";
  try { text = fs.readFileSync(transcript, "utf8"); } catch { return ""; }
  for (const l of text.split("\n")) {
    if (!(l.includes('"type":"user"') || l.includes('"queued_command"')) || (l.includes('"tool_use_id"') && !l.includes('"answers"'))) continue;
    try { const o = JSON.parse(l); said += "\n" + typedBy(o) + "\n" + choicesOf(o, []).map((c) => c.typed).join("\n"); } catch { /* a line half written */ }
  }
  return plain(said.replace(/<pasted_content\b[\s\S]*?<\/pasted_content\b[^>]*>/g, " "));
}
/* eslint-enable no-useless-assignment */

/** The words of a person a file would carry: `older` = what it held before, `typed` = what they typed in this session. */
export function quotesOf(rel: string, text: string, older = "", typed: () => string = () => ""): string[] {
  if (!PUBLISHED.test(rel) || NOT_JUDGED.test(rel)) return [];
  const had = plain(older), chat = !TEST_FILE.test(rel) && !PACKED_DATA.test(rel), out = new Set<string>();
  for (const { said, note, told } of quotedIn(text, PROSE_FILE.test(rel))) {
    if (had.includes(plain(said))) continue;
    if (told || (chat && MARKED.test(said) && CHAT.test(said)) || ((note || rel.endsWith(".json")) && said.split(" ").length > 4 && typed().includes(plain(said)))) out.add(said);
  }
  return [...out];
}

/** A heredoc of a shell, or a here-string of PowerShell, with the text it carries. */
const HERE_TEXT = /<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)\n([\s\S]*?)\n[ \t]*\2(?!\w)|@(['"])[ \t]*\r?\n([\s\S]*?)\r?\n\5@/g;
const GIT_COMMIT = /(?<![\w./-])git\b[^\n;&|]*?\bcommit\b/;
/** The file a commit reads its message from. */
const COMMIT_FILE = /(?<![\w./-])git\b[^\n;&|]*?\bcommit\b[^\n;&|]*?\s(?:-F|--file)(?:\s+|=)("[^"\n]+"|'[^'\n]+'|[^\s;&|]+)/;
/** A line that goes on from the one above: the backslash of a shell, the back quote of PowerShell. */
const GOES_ON = /[\\`]\r?\n/g;
/** Where one command of a line ends and the next begins; a pipe hands its text on, so it ends none. */
const CMD_END = /&&|\|\||;/g;
/** A line with what stands in whole quotes blanked, so that a sign inside a string ends no command. */
export const unquoted = (s: string): string => s.replace(/"[^"\n]*"|'[^'\n]*'/g, (q) => "x".repeat(q.length));
/** The last command of what stands before a place of a line, and the rest of that command after it. */
export const lastCommand = (s: string): string => s.slice([...unquoted(s).matchAll(CMD_END)].reduce((from, m) => (m.index ?? 0) + m[0].length, 0));
export const firstCommand = (s: string): string => s.slice(0, [...unquoted(s).matchAll(CMD_END)].map((m) => m.index ?? 0)[0] ?? s.length);

/** A command that commits, and the text that reaches the commit as its message: `bare` = the command without the text of its heredocs and
 *  here-strings, `fed` = the texts among them that feed `git commit` - hung on the commit itself (`-F - <<EOF`, `-m "$(cat <<EOF`, `-m @'`) or
 *  piped into it, kept in a variable the commit names, or written to the file its `-F` reads. A heredoc that writes a ledger or runs a script
 *  in the same command is no message, and a commit named inside such a text is no commit. */
export function commitFed(cmd: string): { bare: string; fed: string[] } {
  const docs: Array<{ before: string; after: string; text: string }> = [];
  const bare = cmd.replace(HERE_TEXT, (all: string, _q: string | undefined, _tag: string | undefined, rest: string | undefined, body: string | undefined, _hq: string | undefined, here: string | undefined, at: number): string => {
    let from = cmd.lastIndexOf("\n", at - 1) + 1;
    while (from > 1 && /[\\`]\r?$/.test(cmd.slice(0, from - 1))) from = cmd.lastIndexOf("\n", from - 2) + 1; // its line goes on from the one above
    const end = cmd.indexOf("\n", at + all.length);
    // what follows the closing mark of a here-string still belongs to its command: '@ | git commit -F -
    docs.push({ before: cmd.slice(from, at).replace(GOES_ON, " "), after: here === undefined ? rest ?? "" : cmd.slice(at + all.length, end < 0 ? cmd.length : end), text: body ?? here ?? "" });
    return all.slice(0, all.indexOf("\n") + 1);
  }).replace(GOES_ON, " ");
  const lines = bare.split("\n").filter((l) => GIT_COMMIT.test(l));
  if (!lines.length) return { bare, fed: [] };
  const file = (COMMIT_FILE.exec(bare)?.[1] ?? "").replace(/^["']|["']$/g, "");
  const feeds = (d: { before: string; after: string }): boolean => {
    const lead = lastCommand(d.before), own = lead + " " + firstCommand(d.after);
    if (GIT_COMMIT.test(own)) return true;
    const name = (/(?:^|[\s;(])([A-Za-z_]\w*)=["']?\$\([^)]*$/.exec(lead) ?? /\$([A-Za-z_]\w*)\s*=\s*$/.exec(lead))?.[1];
    if (name && lines.some((l) => new RegExp("\\$\\{?" + name + "(?!\\w)", "i").test(l))) return true;
    return file !== "" && file !== "-" && own.includes(file);
  };
  return { bare, fed: docs.filter(feeds).map((d) => d.text) };
}

/** All of it for the hook, which brings fs itself. */
export const quotesSource = (): string => scriptOf(
  { OPENED, CHAT, MARKED, BY_PERSON, NEAR_PERSON, ON_DAY, CODE_SIGN, TEMPLATE, QUOTES, PUBLISHED, PROSE_FILE, NOT_JUDGED, TEST_FILE, PACKED_DATA, HERE_TEXT, GIT_COMMIT, COMMIT_FILE, GOES_ON, CMD_END },
  { wordsOf, plain, unquoted, lastCommand, firstCommand }, [typedBy, choicesOf, quotedIn, typedIn, quotesOf, commitFed]);
