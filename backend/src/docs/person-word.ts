// What the person has really said in a session, read from its transcript: the ground of two laws no agent may break by its own hand
// (23/12: one night of work changed 24 laws, each under an approval flag the agent had made itself).
//   Rule_Gate_79_HarnessEdit    a part of HS changes only when the person decided that part      ⇒ undecided(), here
//   Rule_Keys_08_ClarifyFirst   nothing changes on a guess, after a stop, after a refused call   ⇒ heldWord(), held-word.ts
// One source: guard.cjs (every tool call) and precommit-guard.cjs (what a commit carries) hold these very functions, put in by their own
// toString() (personWordSource); the Stop hook imports them. An error in here never blocks: the callers let the work through.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import cp from "node:child_process";
import { letterBy, lettersDir, lettersOf, shownLetters } from "./person-letter.js";

/** A part of HS: its folder name ("HS" for a file outside every part), its folder, and the repo that holds this HS. */
export interface HsPart { name: string; dir: string; repo: string }
/** One message of the person, with the last things the agent had said before it, and all it said since their previous message; `later` = what they
 *  typed after it, for a message taken out of its session (relayed-word.ts); `box` = picked in the question box. */
export interface Talk { said: string[]; typed: string; since?: string[]; later?: string[]; box?: boolean; letter?: string }
export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ── reading the transcript ───────────────────────────────────────────────────────────────────────────────────────────

export const wordsOf = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x && x.type === "text").map((x) => x.text || "").join("\n") : "");

/** A first message no person typed: what `zemory next` types into the session it cleared, and the task an agent opens another repo's session with
 *  ("Cần CRM: ...", "Need CRM: ..."). The host records both as typed by hand (24/12: 17 of the 297 sessions of 60 days opened so). */
export const OPENED = /đã chốt sổ rồi tự \/clear bằng zemory next|^\s*(?:(?:Cần|Need)\s+[_A-Za-z][\w.-]*\s*:|[_A-Za-z][\w.-]*\s+nhờ\s*:)/u;
/** A line the person typed, or sent while the agent worked; "" for a notice, a letter, a hook's feedback, a summary, an opening no person typed. */
export function typedBy(o: Row): string {
  const a = o.type === "attachment" ? o.attachment || {} : null;
  if (a ? a.type !== "queued_command" : o.type !== "user" || o.isMeta || o.isCompactSummary) return "";
  const origin = a ? a.origin : o.origin;
  if (origin && origin.kind !== "human") return "";
  const t = wordsOf(a ? a.prompt : o.message && o.message.content).normalize("NFC");
  if (/^\s*(?:<(?:task-notification|system-reminder|local-command|cross-session-message)|Stop hook feedback|\[Request interrupted)/.test(t)) return "";
  if (o.turnPosition && o.turnPosition.turnIndex === 1 && OPENED.test(t)) return "";
  return t.replace(/<(command-[a-z]+|local-command-[a-z]+|system-reminder)>[\s\S]*?<\/\1>/g, " ").trim();
}

/** The person stopped the agent by hand, a call they refused or the turn they broke off: null = no · "" = yes · text = what they said with it. */
export function refusedBy(o: Row): string | null {
  const c = o.type === "user" && o.message ? o.message.content : null, broke = "[Request interrupted by user";
  if (!Array.isArray(c)) return typeof c === "string" && c.startsWith(broke) ? "" : null;
  for (const x of c) {
    if (x && x.type === "text" && String(x.text).startsWith(broke)) return "";
    const t = x && x.type === "tool_result" && x.is_error === true ? wordsOf(x.content) : "";
    if (t.startsWith("The user doesn't want to ")) return ((/the user said:\s*([\s\S]*)/i.exec(t) || ["", ""])[1]).normalize("NFC").trim();
  }
  return null;
}
/** What the person picked or wrote in the question box of the host, each with the question it answers. The host writes this result after they pressed;
 *  a call whose input already holds `answers` was filled in by the agent and counts for nothing (`own`). */
export function choicesOf(o: Row, own: string[]): Array<{ ask: string; typed: string }> {
  const r = o.type === "user" ? o.toolUseResult : null, c = (o.message && o.message.content) || [];
  if (!r || !r.answers || !Array.isArray(r.questions) || (Array.isArray(c) && c.some((x: Row) => x && own.includes(x.tool_use_id)))) return [];
  return r.questions.map((q: Row) => ({
    ask: (q.question + "\n" + (q.options || []).map((p: Row) => "- " + p.label + ": " + (p.description || "")).join("\n")).normalize("NFC"),
    typed: String(r.answers[q.question] || "").normalize("NFC").trim(),
  })).filter((x: { typed: string }) => x.typed);
}
/** the host's own log of a request repeats every message in one line of megabytes */
export const LOG_LINE = /^\{"type":"(?:api-request|call-started)/;

/** A line the agent shows through a call that only prints it (`echo '…'`). The host keeps a call as it is; the text between two calls it may store reworded, and
 *  the quote in it is gone (25/12, four days of sessions: one text in three). Marked, for it is shown to be checked and says nothing to the person: it asks
 *  no question of them and puts no part before them. */
export const NOTE = "\u0001";
export function printedBy(cmd: string): string {
  const m = /^\s*(?:echo|printf|write-(?:output|host))\s+(?:'([^']*)'|"((?:[^"\\`]|[\\`][\s\S])*)")\s*$/i.exec(cmd);
  return m ? (m[1] ?? m[2].replace(/[\\`](["$\\`])/g, "$1")).normalize("NFC").trim() : "";
}
export const toThem = (texts: string[]): string[] => texts.filter((t) => !t.startsWith(NOTE));

/** Every message of the person in the session. Text they pasted is not their word: it counts as something put before them. Nor is an opening no
 *  person typed, or a line the agent typed into its own box (type_line.ps1 of skill session-open). What they wrote to this session on the Chat page or their
 *  phone stands at the time they wrote it (person-letter.ts). `left` = another session, read whole: also a letter it never showed, and no line of a run no person sat at (the host's `entrypoint` begins `sdk-`: a program wrote its prompt). `tail` takes what the agent said, or showed (NOTE), after the last. `text` = the talk itself, of a session with no file here (talk-far.ts). */
export function talkOf(file: string, tail?: string[], left = false, text = fs.readFileSync(file, "utf8")): Talk[] {
  const out: Talk[] = [], keyed: string[] = [], own: string[] = [], letters = lettersOf(text, file, left);
  let said: string[] = [], since: string[] = [];
  const hear = (words: string, letter?: string): void => {
    const pasted: string[] = [];
    const typed = words.replace(/<pasted_content[^>]*>([\s\S]*?)<\/pasted_content[^>]*>/g, (_m, body: string) => { pasted.push(body); return " "; }).trim();
    if (!typed || (!letter && (keyed.includes(typed) || (!out.length && OPENED.test(typed))))) return;
    out.push({ said: [...said, ...pasted], since: [...since, ...pasted], typed, ...(letter ? { letter } : {}) }); since = [];
  };
  const upTo = (at: string): void => { while (letters.length && (!at || letters[0].at < at)) { const l = letters.shift()!; hear(l.body, l.id); } };
  for (const line of text.split("\n")) {
    const agent = line.includes('"type":"assistant"') && (line.includes('"type":"text"') || line.includes("type_line.ps1") || /"command":"\s*(?:echo|printf|write-(?:output|host))\s/i.test(line)), told = line.includes("the user said:") && line.includes("The user doesn't want to ");
    const box = line.includes('"answers":{') && line.includes('"questions":[');
    if (LOG_LINE.test(line) || (!agent && !told && !box && !line.includes('"queued_command"') && !(line.includes('"type":"user"') && !line.includes('"type":"tool_result"')))) continue;
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain || (left && /^sdk-/.test(String(o.entrypoint || "")))) continue;
    if (letters.length && o.timestamp) upTo(o.timestamp);
    if (box) {
      for (const x of o.type === "assistant" ? (o.message && o.message.content) || [] : []) if (x && x.type === "tool_use" && x.input && x.input.answers) own.push(x.id);
      for (const { ask, typed } of choicesOf(o, own)) { out.push({ said: [...said, ask], since: [...since, ask], typed, box: true }); since = []; }
      if (o.type !== "assistant") continue;
    }
    if (o.type === "assistant") {
      const c = o.message && o.message.content, t = wordsOf(c).normalize("NFC").trim();
      for (const x of Array.isArray(c) ? c : []) if (x && x.type === "tool_use") for (const m of String((x.input && x.input.command) || "").matchAll(/-Line\s+(["'])([\s\S]*?)\1/g)) keyed.push(m[2].normalize("NFC").trim());
      if (t) { said = [...said, t].slice(-3); since.push(t); } // all of the turn: a question asked early in a long one is still the one they answer
      for (const x of Array.isArray(c) ? c : []) { const p = x && x.type === "tool_use" ? printedBy(String((x.input && x.input.command) || "")) : ""; if (p) since.push(NOTE + p); }
      continue;
    }
    hear(told ? refusedBy(o) || "" : typedBy(o));
  }
  upTo("");
  if (tail) tail.push(...since);
  return out;
}

/** The transcript of a session by its id (the host gives a shell the id, not the path), or "". */
export function transcriptOf(sid: string): string {
  const base = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects");
  if (!/^[\w-]+$/.test(sid) || !fs.existsSync(base)) return "";
  for (const d of fs.readdirSync(base)) { const f = path.join(base, d, sid + ".jsonl"); if (fs.existsSync(f)) return f; }
  return "";
}

// ── words ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const B = "(?<![\\p{L}\\p{N}])", E = "(?![\\p{L}\\p{N}])";
export const MODIFY = "(?:s[uử]a|ch[iỉ]nh|đổi|si[eế]t|nới|th[eê]m|bỏ|gỡ|xo[aá]|x[oó]a|vi[eế]t|ghi|cập nhật|bổ sung|gộp|tách|dời|chuyển|đụng|động|fix|tighten|loosen|change|edit|add|remove|drop|rewrite|update|restore|revert|merge|split|touch)";
/** a clause that wants something changed */
export const CHANGE = new RegExp(B + "(?:" + MODIFY + "|trả (?:về|lại)|khôi phục|làm (?:lại|cho|xong|liền)|đưa|lên bản)" + E, "iu");
/** a clause that forbids or blames a change instead of ordering one */
export const REFUSES = new RegExp(B + "(?:(?:cấm|không|ko|k|đừng|chưa|khỏi|don'?t|do not|never|not)\\s+(?:\\S+\\s+){0,2}(?:" + MODIFY + "|trả (?:về|lại)|khôi phục)|(?:cấm|không|ko|k|đừng|chưa|khỏi)\\s+(?:duyệt|đồng ý|ok)|" +
  "(?:không|ko|k|chưa)\\s+(?:được|dc|đc)[\\s\\p{P}]*$|cấm (?:làm|sửa|đụng) (?:luật|điều|skill|slot|cái)|t[uự] [yý]|ai (?:cho|mượn|kêu|bảo)|sao (?:m|lại|dám)|giữ nguyên|để nguyên|" +
  MODIFY + "\\s+(?:\\S+\\s+){0,2}(?:sai|bậy|lung tung|tùm lum|láo)|cái gì mà|để t(?:ao|ui)? (?:xem|đọc|coi|kiểm|nghĩ)|who|why)" + E, "iu"); // 23/12: a refusal, a question thrown back and a wish to read it first each read as a yes
export const ASKS = new RegExp("(?:\\?|" + B + "(?:ko|không|chưa|à|hả|sao|nào|gì|đâu))\\s*$", "iu");
export const FILLER = "(?:[^\\p{L}\\p{N}]*(?:đm+|dm+|dmm|clm|dạ|rồi|vậy|thì|t|ê|ủa|mẹ|\\d+(?=[.)]))" + E + ")*[^\\p{L}\\p{N}]*";
/** a whole clause that says stop */
export const STOPS = new RegExp("^" + FILLER + "(?:khoan(?: (?:đã|hãy|khoan))*|(?:tạm )?(?:dừng|ngưng|ngừng)(?: (?:lại|đã|hết|ngay|liền|tay|làm|việc|đi|nha|cho t|cái))*|(?:đợi|chờ)(?: (?:đã|tí|chút|xíu|t|tao|mình))+|từ từ(?: đã)?" +
  "|đừng (?:làm|chạy|sửa|đụng|động)(?: (?:gì|nữa|vội|tiếp|hết|cả|đã|nha|cho t))*|thôi(?: (?:dừng|khỏi|đừng \\S+))?|stop(?: it| now| working| everything)?|wait|hold on|pause)[\\s\\p{P}]*$", "iu");
/** words that press for a change not made yet, though they hold a "not": "sao chưa sửa luật 27" */
export const PRESSES = new RegExp(B + "(?:sao\\s+(?:\\S+\\s+){0,2}(?:chưa|không|ko|k)|chưa\\s+(?:\\S+\\s+){0,2}" + MODIFY + ")" + E, "iu");
/** Does this later message take back what they said of a thing: a clause forbids it by name, or (`stops`) is nothing but a stop. */
export function takesBack(typed: string, names: (t: string) => boolean, stops = false): boolean {
  return clausesOf(typed).some((c) => (REFUSES.test(c) && names(c) && !ASKS.test(c) && !PRESSES.test(c)) || (stops && STOPS.test(c)));
}
/** what may follow "làm / sửa / cứ / giữ" in a yes: words that point at what was asked, never an object of their own. 25/12, measured on 54 sessions: 4 of
 *  12 such yeses were none - an order of its own, a scolding and a plea each opened the law asked about before it */
export const SAME = "(?:\\s+(?:đi|luôn|liền|ngay|lẹ|nhanh|hết|cả|tất|toàn|bộ|hai|ba|bốn|\\d+(?:\\s*[-–,]\\s*\\d+)*|với|và|cái|mấy|các|những|mục|câu|việc|hướng|cách|phương|án|luật|skill|[A-H]|đó|đấy|này|kia|trên|nó|vậy|thế|như|theo|đúng|y|đề|xuất|nghị|kế|hoạch|m|mày|mi|bạn|t|tao|tui|nói|trình|cho|giúp|dùm|giùm|nha|nhé|nhen|nhá|nè|á|ạ|ha|hen|chứ|má|mẹ|cha|trời|dm+|đm+|lại|mà|làm|sửa|thôi|được|dc|đc))*(?:\\s+(?:trừ|rồi|xong)(?=\\s)[^,.;\\n]*)?\\s*(?=[^\\p{L}\\p{N}\\s]|$)";
/** a message that opens with a yes */
export const YES = new RegExp("^" + FILLER + "(?:(?:giữ|làm|sửa|cứ|tự làm)" + SAME + "|ok\\p{L}*|ừ+m*|uh+|đúng|được|dc|đc|chốt|duyệt|đồng ý|đã\\s+(?:duyệt|đồng ý|ok\\p{L}*|chốt)|yes|yep|go|agreed?|approved?|sure|[^,.;\\n]{1,40}\\s(?:thì|là|cũng)\\s+(?:dc|đc|được|ok))" + E, "iu"); // 23/12: a yes said to have been given before was missed
export const YES_IN = new RegExp(B + "(?:ok\\p{L}*|giữ|được|dc|đc|duyệt|chốt|đồng ý|làm|cho (?:chạy|làm|sửa|qua)|yes|approved?)" + E, "iu"); // 23/12: two laws named and let run was missed
/** a yes to all of it, wherever it stands in the message; an order to put it all back is one too (23/12: typed under a list of changes, it was missed) */
export const YES_ALL = new RegExp(B + "(?:ok\\p{L}*|giữ|duyệt|chốt|đồng ý|làm|sửa|trả (?:về|lại)|khôi phục|approve|restore|revert)\\s+(?:[^\\s,.;]+\\s+)?(?:hết|cả|tất cả|toàn bộ|all)" + E, "iu");
/** a clause that presses that their yes stands: a verb of saying, then the yes; an order with an object of its own ("đã bảo làm cái nút") is none,
 *  nor a yes they deny (never given, or given when) or lay on someone else (who says they gave it; the agent gave it) */
export const SAID_YES = new RegExp("(?<!" + B + "(?:(?:ai|đâu|tưởng|nếu)\\s+(?:\\S+\\s+){0,3}|(?:m|mày|mi|nó|bạn|không|ko|k|chưa)\\s+))" + B +
  "(?!.*" + B + "(?:đâu|bao giờ|(?:hồi|khi|lúc|bữa|chỗ|câu) nào|chưa)" + E + ")đã\\s+(?:nói|bảo|gõ|kêu|trả lời)\\s+(?:là\\s+)?(?:ok\\p{L}*|duyệt|đồng ý|được|dc|đc|chốt|(?:làm|sửa)(?:\\s+(?:đi|luôn|liền|hết|rồi|mà|má|nha|dm+))*[\\s\\p{P}]*$)" + E, "iu");
export const HOLDS_BACK = new RegExp(B + "(?:trừ|khoan|đừng|bỏ|chưa|except|wait)" + E, "iu"); // 23/12: a yes with a complaint behind it - a bare "nhưng" takes nothing back
/** a word that approves by its own meaning, not a bare "ok": it answers the last question since the person's previous message */
export const EXPLICIT = new RegExp(B + "(?:duyệt|đồng ý|approved?)" + E, "iu");
/** words after an arrow that take the yes before it back */
export const NOPE = new RegExp("^[^\\p{L}\\p{N}]*(?:không|ko|k|chưa|đừng|thôi|no|nope)" + E, "iu");
/** the agent's text puts a change before the person: it asks, proposes, waits for their word; "v27 → v28" alone reports what was done */
export const OFFERS = /\?[\s*_)"”]*$|(?:duyệt|đồng ý|cho phép|sửa|đổi|thêm)[^?\n]*(?:không|ko|chưa|nhé)\s*\?|đề xuất|định (?:đổi|sửa|thêm|bỏ|siết|nới|viết)|xin (?:duyệt|phép)|(?:chờ|đợi|nhờ) bạn (?:duyệt|quyết|chốt|chọn)|bạn (?:duyệt|chọn|chốt) (?:điều|mục|cái|luật|thì|là|giúp)|\bpropos|\bshall I\b/imu;
/** a question about a change with more said after it on its line (24/12: a question in bold with a proposal behind it put nothing before them) */
export const ASKED_IN = /(?:duyệt|đồng ý|cho phép|sửa|đổi|thêm)[^?\n]*(?:không|ko|chưa|nhé)\s*\?/iu;
/** words about changing HS itself, not a page that has to obey it: "sửa luật …", "sửa hai phép kiểm này trên HS" */
export const ON_HS = new RegExp(B + MODIFY + "\\s+(?:\\S+\\s+){0,2}(?:HS|harness|luật|phép kiểm|skill|laws?|rules?)" + E, "iu");
/** the same with what the law is about after it: "siết luật kiểm chú thích"; "sửa luật này" and "sửa luật không" point at a part named before them */
export const HS_SUBJECT = new RegExp(ON_HS.source + "\\s+(?!(?:này|đó|kia|trên|như|theo|vậy|không|ko|chưa|nhé|luôn|chứ|thì|và|hay|hoặc)" + E + ")\\p{L}{2,}", "iu");
/** words that speak of HS as such: an order about "this law" or "the skill" is one about HS, not about the app at hand */
export const LAW_WORD = new RegExp(B + "(?:HS|harness|luật|luat|skills?|hooks?|cổng|chốt|phép kiểm|quy tắc|quy trình|gates?|laws?|rules?)" + E, "iu");
/** an order about all of it decides no part: read every law again, find which one leaks, change only what needs it */
export const BROAD = new RegExp(B + "(?:(?:hết|mọi|tất cả|toàn bộ|từng|các|mấy|những)\\s+(?:(?:cả|các|mấy|cái|những|bộ)\\s+)*(?:HS|harness|luật|skills?|hooks?|cổng)(?!\\s+(?:này|đó|kia|trên))|(?:HS|luật|skill)\\s+(?:nào|hết)|(?:coi|xem|dò|kiểm|rà|tìm|còn)\\s+(?:\\S+\\s+){0,3}cái nào|cái nào\\s+(?:\\S+\\s+){0,2}(?:cần|lủng|sai|sót|thiếu|hở|chưa|còn))" + E, "iu");
/** a clause that says how something must be from now on, with or without a verb of change */
export const DEMANDS = new RegExp(B + "(?:" + MODIFY + "|phải|cấm|tắt|bật|áp(?: dụng)?|đặt|chặn|đóng (?:thành|lại)|dựng|làm|trả (?:về|lại)|khôi phục|must|should)" + E, "iu");
/** a clause that bars changing laws as such; a blame, that something leaks again though its gate stands, bars nothing */
export const BARS = new RegExp(B + "(?:(?:cấm|không|ko|k|đừng|khỏi|don'?t|never|not)\\s+(?:\\S+\\s+){0,3}(?:" + MODIFY + "|chế|làm)|giữ nguyên|để nguyên)" + E, "iu");
/** a clause that holds the work off: look first, nothing is done yet */
export const HOLDS_OFF = new RegExp(B + "(?:chưa|đừng|khoan|không|ko|k|khỏi)\\s+(?:\\S+\\s+)?làm" + E, "iu");
/** the agent's text leaves something to them, asked or not: it waits for a decision, for a line to be typed, for an approval */
export const LEAVES = /(?:chờ|đợi|nhờ|cần|nếu|để) (?:bạn|anh|chị|user)(?![\p{L}])|(?:bạn|anh|chị) (?:gõ|bảo|gật|duyệt|chốt|chọn|quyết)(?![\p{L}])/iu;
/** an item of a list, up to the rule it opens with */
export const ITEM_HEAD = /^\s*(?:[-*•|]|\d{1,2}[.)])\s+[*_"“`]*(?:(?:luật|phép kiểm|rule)\s+)?[*_"“`]*/iu;
/** a line that names a file */
export const FILE_IN = /`[^`\n]*(?:[\\/]|\.[a-z]{1,5}\b)[^`\n]*`|[\w-]+\.(?:md|[cm]?js|ts|json|py|ps1|sql|html|css|xlsx?|docx|pdf|zip|exe|ya?ml)\b|\w\/[\w.-]+\/\w/i;
/** a number before one of these counts things and names none: "3 file", "2 luật này" */
export const COUNT = "\\s*(?:cái|việc|luật|mục|phần|điều|skill|file|dòng|câu|bài|ngày|giờ|phút|tiếng|tháng|năm|lần|repo|phiên)(?!\\p{L})";
export const KIND: Record<string, string> = {
  Rule: "(?:luật|luat|laws?|rules?)", Cons: "(?:hiến pháp|khung|điều|constitution|article)", Skill: "(?:skills?|quy trình)",
  Struc: "(?:cấu trúc|template|structure)", Slot: "(?:slots?|thư mục|folder|cấu trúc)",
};
/** "this law", "these 2 laws", "fix the gate at once": the parts last spoken of, no more of them than the words say; "every law" is none.
 *  "khung", "cấu trúc", "template" are left out: they mean the frame or the layout of an app far more often than a part of HS. */
export const KINDS = "(?:luật|skill|slot|cổng(?: kiểm)?|chốt máy|hook|gate|law|rule)";
export const THIS = new RegExp("(?:" + B + "(\\d+|hai|ba|bốn|mấy|các|những)\\s+)?" + B + KINDS + "(?: [^\\s,.;]+)? (?:này|đó|kia|trên)" + E, "iu");
export const BARE = new RegExp(B + KINDS + E, "iu");
/** a law named as the measure of other work, not as what changes: an order to fix something so that it follows the law */
export const BY_LAW = new RegExp(B + "(?:đúng|theo|đạt|hợp|bám)\\s+(?:\\S+\\s+)?" + KINDS + E, "iu");
/** a part the agent names as the measure of its own work: "theo Rule_Gate_27 thì phải ghi rõ" (24/12: it opened law 27 to an order to fix the law that was typed about session names) */
export const MEASURE = /(?<![\p{L}\p{N}])(?:đúng|theo|đạt|hợp|bám)\s+[`*_"“]*(?:(?:Rule|Cons|Skill|Struc)_\w+|(?:luật|điều|skill|rule|law)\s+\S+)/giu;
export const EVERY = new RegExp(B + "(?:hết|mọi|các|tất cả|toàn bộ|những|từng|mấy|nào|all|every|any)" + E, "iu");
export const MANY: Record<string, number> = { hai: 2, ba: 3, "bốn": 4, "mấy": 5, "các": 5, "những": 5 };
/** the parts a text speaks of, each once: a law by its number, a skill or a template by its name (a skill's host name is the same skill) */
export function spokenOf(text: string): string[] {
  const seen = new Set<string>();
  for (const m of text.matchAll(/(?<![\w/-])(?:app|pbi|doc|db|dev|harness|task|frame|machine)-[a-z]+(?:-[a-z]+)*(?![\w/-])/g)) seen.add(m[0]);
  for (const m of text.matchAll(/(?:Rule|Cons)_[A-Za-z]+_0*(\d+)\w*|((?:Skill|Struc)_\w+)|(?:luật|điều|slot|laws?|rules?)\s+(?:số\s*)?(\d+(?:\s*(?:,|·|và|and|\+)\s*\d+)*)/giu))
    for (const n of m[3] ? m[3].match(/\d+/g) || [] : [m[1] || m[2]]) seen.add(n.replace(/^0+(?=\d)/, "").replace(/^Skill_/, "").replace(/([a-z0-9])([A-Z])|_/g, (_x, a, b) => (a ? a + "-" + b : "-")).toLowerCase());
  return [...seen];
}
/** the numbered or lettered items of a text ("1. …", "**A. …", "| 2 | …"), each with the lines under it */
export function itemsOf(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let key = "", gap = false;
  for (const l of text.split("\n")) {
    const m = /^[\s|>*_#-]*(?:(?:mục|việc|hướng|phương án|câu|bước|item|option)\s+)?(\d{1,2}|[A-H])(?:[.):]|\s*\||\s+[-–—])/iu.exec(l);
    if (m) key = m[1].toUpperCase(); else if (/^#/.test(l) || (gap && /^\S/.test(l))) key = "";
    gap = !l.trim();
    if (key) out.set(key, (out.get(key) || "") + "\n" + l);
  }
  return out;
}
/** the items a message picks: "làm 1-2", "hướng A", "1 với 3"; a count ("cả 3", "2 luật này") and the number of a law pick none */
export function picksIn(text: string): string[] {
  const one = new RegExp("(?<![\\p{L}\\p{N}.:/-])(?<!(?:cả|đủ|hết|khung|bản)\\s+)(?<!(?:luật|điều|slot|laws?|rules?)\\s+(?:số\\s+)?)(\\d{1,2}|[A-H])(?:\\s*(?:-|–|đến|tới)\\s*(\\d{1,2}))?(?![\\p{L}\\p{N}%/:]|\\.\\d|" + COUNT + ")", "gu");
  const out: string[] = [];
  for (const [, a, b] of text.matchAll(one)) for (let i = Number(a), end = b ? Number(b) : i; ; i++) { out.push(Number.isNaN(i) ? a : String(i)); if (!(i < end)) break; }
  return out;
}
/** a clause split off a message; a comma inside a list of numbers does not end it, nor the dots of a version ("khung 1.78.0") */
export const clausesOf = (t: string): string[] => t.split(/,(?!\s*\d)|(?<!\d)\.|\.(?!\d)|[;!\n]+|->|⇒/).filter((c) => c.trim());

// ── Rule_Gate_79_HarnessEdit: the person's word for a part of HS ─────────────────────────────────────────────────────

/** The part of HS a path belongs to; null outside HS, and for the frame's version numbers its release raises. */
export function partOf(abs: string): HsPart | null {
  const m = /^(?:(.*)\/)?docs_template\/_Store(?:\/(.*))?$/i.exec(String(abs).replace(/\\/g, "/"));
  if (!m) return null;
  const segs = (m[2] || "").split("/").filter(Boolean), repo = m[1] || ".";
  if (/^shell_floor\.json$/i.test(segs[segs.length - 1] || "")) return null;
  const i = segs.findIndex((s) => /^[A-Z][A-Za-z]*_\w+$/.test(s));
  return i < 0 ? { name: "HS", dir: "", repo } : { name: segs[i], dir: [repo, "docs_template/_Store", ...segs.slice(0, i + 1)].join("/"), repo };
}

/** Does a text name this part: its full or host name, its kind with its number, or its kind with its short name. */
export function namer(part: HsPart): (text: string) => boolean {
  if (part.name === "HS") {
    const any = new RegExp(B + "(?:HS|harness|README|" + Object.values(KIND).join("|") + ")" + E, "iu");
    return (t) => any.test(t);
  }
  const kind = (/^(Rule|Cons|Skill|Struc)_/.exec(part.name) || ["", "Slot"])[1], word = B + KIND[kind];
  const spaced = (w: string): string => w.replace(/([a-z0-9])([A-Z])/g, "$1[ _-]?$2");
  const parts = part.name.split("_"), last = spaced(parts[parts.length - 1]);
  const nick = [last], alone = [part.name];
  if (kind === "Skill" && parts.length > 2) alone.push(spaced(parts[parts.length - 2]) + "[ _-]" + last);
  try {
    const head = fs.readFileSync(path.join(part.dir, part.name + ".md"), "utf8"), name = /^name:\s*([\w-]+)/m.exec(head);
    if (name && name[1].includes("-")) alone.push(name[1]);
    if (kind === "Rule") for (const s of head.matchAll(/^- Implements[^\n]*?Skill_[A-Za-z]+_([A-Za-z0-9]+)/gm)) nick.push(spaced(s[1])); // "the grill law"
  } catch { /* a part not on disk has only its own name */ }
  const num = /_0*(\d+)(?:_|$)/.exec(part.name), list = "\\s*(?:số\\s*)?(?:\\d+\\s*(?:,|·|và|and|\\+)\\s*)*0*";
  const res = [new RegExp(B + "(?:" + alone.join("|") + ")" + E, "iu"), new RegExp(word + "\\s+(?:[^\\s,.;]+\\s+)?(?:" + nick.join("|") + ")" + E, "iu")];
  if (num) res.push(new RegExp(word + list + num[1] + E + "(?!\\.\\d)", "iu")); // "khung 1.78.0" is a version of the frame, not article 1
  return (t) => res.some((re) => re.test(t));
}

/** A part the last commit does not hold yet. */
export function isNewPart(part: HsPart): boolean {
  if (!part.dir) return false;
  if (!fs.existsSync(part.dir)) return true;
  try {
    return cp.execFileSync("git", ["-C", part.repo, "ls-tree", "HEAD", "--", part.dir.slice(part.repo.length + 1)],
      { encoding: "utf8", windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim() === "";
  } catch { return false; }
}

/** The rules a skill holds, by the marks in its text ("… [filter-kind]"), the way agents speak of them; null for any other part. */
export function marksOf(part: HsPart): RegExp | null {
  const ids = new Set<string>();
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith(".md")) for (const m of fs.readFileSync(f, "utf8").matchAll(/(?<![\w"'\]`])\[(?!data-|aria-)([a-z][a-z0-9]*(?:-[a-z0-9]+)+)\](?!\()/g)) ids.add(m[1]);
    }
  };
  try { if (part.name.startsWith("Skill_")) walk(part.dir); } catch { /* a part not on disk has no marks */ }
  return ids.size ? new RegExp("(?<![\\p{L}\\p{N}-])(?:" + [...ids].join("|") + ")(?![\\p{L}\\p{N}-])", "iu") : null;
}

/** a line of the agent that asks */
export const asksLine = (l: string): boolean => /\?[\s*_)"”]*$/.test(l) || ASKED_IN.test(l);
/** The lines of the agent's text that ask for a change of HS by its subject, with no part and no file named ("may I tighten the rule on the glossary?"). A yes to
 *  them approves that change; which part it is, the line the agent shows under the yes says (relayed-word.ts), and `isAbout` holds it to the subject. */
export const subjectAsked = (text: string): string => text.split("\n").filter((l) => asksLine(l) && HS_SUBJECT.test(l) && !FILE_IN.test(l) && !spokenOf(l).length).join("\n");
/** words that every question and every part of HS uses: they give no subject */
export const COMMON = new RegExp("^(?:bạn|mình|tôi|t|m|ai|có|không|ko|chưa|cho|để|và|hay|hoặc|là|thì|mà|này|đó|kia|các|mọi|những|từng|mỗi|một|hai|ba|bốn|năm|theo|như|về|của|trong|ngoài|trên|dưới|ở|khi|nào|gì|với|lại|đang|sẽ|đã|được|bị|từ|tới|đến"
  + "|thế|sao|vậy|nhé|luôn|chỉ|cũng|phải|nên|cần|muốn|mới|cũ|thêm|bỏ|sửa|đổi|siết|nới|chặn|cấm|kiểm|duyệt|làm|việc|điều|đề|xuất|luật|skill|hs|harness|cổng|chốt|phép|agent|repo|người|dùng|the|a|an|of|to|and|or|is|are|in|on|for|this|that|it|its|with|by|be|as|no|not|rule|law)$", "u");
/** What a text is about: its pairs of words in a row, neither of them common ("chú thích", "trang báo", "báo cáo"). */
export function topicsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const c of text.normalize("NFC").toLowerCase().split(/[^\p{L}\p{N} \t-]+/u)) {
    const w = c.split(/[ \t-]+/).filter(Boolean);
    w.forEach((x, i) => { if (i && !COMMON.test(x) && !COMMON.test(w[i - 1])) out.add(w[i - 1] + " " + x); });
  }
  return out;
}
/** Is a question about this part: does it share a topic with the part's title and first section, or two with all of its text, in either language? Measured on ten
 *  questions and the 116 parts of HS: 14 parts are about one question, against 27 when one topic anywhere in the text is enough. */
export function isAbout(part: HsPart, asked: string): boolean {
  const texts = [".md", ".vi.md"].map((x) => { try { return fs.readFileSync(path.join(part.dir, part.name + x), "utf8"); } catch { return ""; } });
  const head = topicsOf(texts.map((t) => t.split(/^## /m).slice(0, 2).join("\n")).join("\n")), whole = topicsOf(texts.join("\n")), topics = [...topicsOf(asked)];
  return topics.some((t) => head.has(t)) || topics.filter((t) => whole.has(t)).length > 1;
}
/** Does the agent's text put this part before the person? A question that names a file or another part asks about that alone. */
export function offerOf(text: string, names: (t: string) => boolean, marks: RegExp | null = null): boolean {
  const lines = text.split("\n"), asks = lines.filter(asksLine);
  if (OFFERS.test(text) && names(text) && (!asks.length || asks.some((l) => names(l) || !(FILE_IN.test(l) || spokenOf(l).length)))) return true;
  // every report speaks of a skill's rules, so a mark alone asks nothing: the question is about changing HS and names it, or heads the list that does
  return marks !== null && asks.some((l) => {
    if (!ON_HS.test(l)) return false;
    if (marks.test(l)) return true;
    for (const x of lines.slice(lines.indexOf(l) + 1)) {
      const head = ITEM_HEAD.exec(x);
      if (head && x.slice(head[0].length).search(marks) === 0) return true;
      if (!head && /^\S/.test(x)) return false; // the list is over
    }
    return false;
  });
}

/** Did the person decide this part? A clause of theirs names it with a change, or says "this law" of the ones last spoken of. Or they say
 *  yes to the last text that asked: the whole of it, the items or laws they pick, the line they quote before an arrow. */
export function decidedPart(part: HsPart, talk: Talk[]): boolean {
  const named = namer(part), marks = marksOf(part), kind = (/^(Rule|Cons|Skill|Struc)_/.exec(part.name) || ["", "Slot"])[1], no = (/^(?:Rule|Cons)_[A-Za-z]+_0*(\d+)_/.exec(part.name) || [])[1];
  const bare = no ? new RegExp("(?<![\\p{L}\\p{N}.:/_-])0*" + no + "(?![\\p{L}\\p{N}:/_%-]|\\.\\d|" + COUNT + ")", "u") : null;
  const orders = new RegExp(B + "(?:thêm|viết|tạo|ghi|dựng|làm|đưa|add|write|make|create)\\s+(?:\\S+\\s+){0,6}" + KIND[kind] + E, "iu");
  const flat = (t: string): string => t.replace(/[*_`|#>\s-]+/g, " ").trim();
  // approved, then taken back: only what they typed from there on decides (25/12: a yes for a law, later a stop for the same law, and it stayed open)
  const mine = (t: string): boolean => named(t) || (marks !== null && marks.test(t)), from = talk.reduce((k, t, i) => (takesBack(t.typed, mine) ? i : k), -1);
  return talk.some(({ said: all, since, typed, later }, i) => {
    if (i < from || (later || []).some((t) => takesBack(t, mine))) return false;
    const fresh = from >= 0 && i > from ? talk.slice(from + 1, i + 1).flatMap((t) => t.since || t.said) : null, said = fresh ? all.filter((t) => fresh.includes(t)) : all; // a question they refused is closed
    // (23/12, an ok to make the change, typed after three replies on other work) a word that approves by its meaning answers the last
    // question since their previous message; a bare "ok" answers only the last three replies. A later question is still the one answered.
    const lastAsk = (texts: string[]): string => [...texts].reverse().find((t) => OFFERS.test(t)) || "";
    const put = lastAsk(said) || (since && EXPLICIT.test(typed) ? lastAsk(toThem(since)) : ""), byName = offerOf(put, named), byMark = !byName && offerOf(put, named, marks), offered = byName || byMark, laws = spokenOf(put), items = itemsOf(put), clauses = clausesOf(typed);
    const names = (t: string): boolean => named(t) || (offered && bare !== null && bare.test(t)) || (marks !== null && marks.test(t) && (byMark || ON_HS.test(t))); // a law put before them is named by its number alone, a rule of a skill by its mark
    const picked = (t: string): string[] => picksIn(t).filter((k) => items.has(k) && !laws.includes(k));
    const at = (t: string): boolean => names(t) || picked(t).some((k) => names(items.get(k) || ""));
    const others = (t: string): boolean => spokenOf(t).length > 0 || picked(t).length > 0 || (t.match(/\d+/g) || []).some((n) => laws.includes(n));
    const last = said.map((t) => t.replace(MEASURE, " ")).reverse().find((t) => named(t) || spokenOf(t).length) || "", spoken = named(last) ? Math.max(1, spokenOf(last).length) : Infinity;
    const meant = (c: string): boolean => {
      const m = THIS.exec(c);
      return m ? spoken <= (m[1] ? Number(m[1]) || MANY[m[1].toLowerCase()] || 1 : 1) : spoken === 1 && BARE.test(c) && !BY_LAW.test(c) && !EVERY.test(c) && !spokenOf(c).length;
    };
    for (const c of clauses) {
      if (REFUSES.test(c) || ASKS.test(c)) continue;
      if (CHANGE.test(c) ? at(c) || meant(c) : at(c) && YES_IN.test(c) && !HOLDS_BACK.test(c) && (offered || said.some(named))) return true;
      if (orders.test(c) && isNewPart(part)) return true;
    }
    const pieces = (t: string): string[] => [...itemsOf(t).values(), ...t.split(/\n\s*\n|\n(?=\s*[-*•|])/).filter((p) => !itemsOf(p).size)]; // an item, a bullet, a paragraph
    const quoted = (q: string): boolean => at(q) || (offered && OFFERS.test(q) && !others(q) && !FILE_IN.test(q)) || (flat(q).length > 11 && said.some((t) => pieces(t).some((p) => named(p) && flat(p).includes(flat(q)))));
    const bits = typed.split(/->|⇒/), ok = (b: string): boolean => YES.test(b) && !ASKS.test(b) && !HOLDS_BACK.test(b) && !REFUSES.test(b);
    if (bits.length > 1) {
      if (bits.slice(1).some((b, i) => ok(b.trim().split("\n")[0]) && quoted(bits[i].trim().split("\n").slice(i ? 1 : 0).join("\n")))) return true;
      // (23/12) an arrow from their own yes to a remark of their own quotes nothing: the yes stands
      // when nothing after the arrow takes it back
      const head = bits[0].trim().split("\n")[0], rest = bits.slice(1);
      return offered && ok(head) && (at(head) || !others(head)) && !rest.some((b) => HOLDS_BACK.test(b) || REFUSES.test(b) || NOPE.test(b));
    }
    if (!offered || /\?\s*$/.test(typed) || clauses.some((c) => (HOLDS_BACK.test(c) || REFUSES.test(c)) && (at(c) || !others(c)))) return false;
    const kept = clauses.map((c) => { const m = HOLDS_BACK.exec(c); return m ? (/\p{L}{4,}|\d/u.test(c.slice(m.index + m[0].length)) ? c.slice(0, m.index) : "") : c; }).join("\n"); // "all but law 29"
    return (at(kept) || !others(kept)) && !ASKS.test(kept.trim()) && (YES.test(typed) || clauses.some((c) => (YES_ALL.test(c) || SAID_YES.test(c)) && !REFUSES.test(c) && !ASKS.test(c)));
  });
}

export const HS_WHY = " - the person has not decided this change of HS, as far as the machine can read (Do 1). This is a reminder, not a lock: read what they typed yourself, " +
  "here and in the session a letter names. Their words approve it => run a call that only prints one line, echo '<part>: \"<those words, verbatim>\"' (with the session's " +
  "name when typed in another one), then make the same call again: it passes. The same line in your text counts too, but the host may store that text reworded. What counts: an order that names the part; their yes, or their pick in the question box, to a text that put it before them, by its name or by its subject; an order of their last four messages, " +
  "or of a letter, that gives this very change by its subject (\"this law\", and what it has to say). Never ask again for what they said already. The closing reply then names the part with those words, so a wrong reading is seen and taken back. " +
  "What never counts: words given to other work, a question, a refusal, words they took back later, a broad order (check every law, fix what leaks), a flag you make yourself. " +
  "No words of theirs approve it => put the part before them once, with the words it has now and the words meant, and go on with the other work they gave. There is no flag for this.";

/** Constants, one-line functions and functions as plain script, for the generated guards. */
export function scriptOf(consts: Record<string, unknown>, arrows: Record<string, unknown>, fns: unknown[]): string {
  const show = (v: unknown): string => (v instanceof RegExp ? String(v) : Array.isArray(v) ? "[" + v.map(show).join(", ") + "]" : JSON.stringify(v));
  return Object.entries(consts).map(([k, v]) => `const ${k} = ${show(v)};`).join("\n") + "\n" + Object.entries(arrows).map(([k, v]) => `const ${k} = ${String(v)};`).join("\n") + "\n" + fns.map(String).join("\n") + "\n";
}
/** All of the above; the guard brings fs, path, os and cp itself. */
export const personWordSource = (): string => scriptOf(
  { B, E, MODIFY, CHANGE, REFUSES, ASKS, FILLER, STOPS, PRESSES, YES, YES_IN, YES_ALL, SAID_YES, HOLDS_BACK, EXPLICIT, NOPE, OFFERS, ASKED_IN, ON_HS, HS_SUBJECT, COMMON, LAW_WORD, BROAD, DEMANDS, BARS, HOLDS_OFF, LEAVES, MEASURE, ITEM_HEAD, FILE_IN, COUNT, KINDS, THIS, BARE, BY_LAW, EVERY, MANY, KIND, HS_WHY, LOG_LINE, OPENED, NOTE }, { wordsOf, clausesOf, toThem, asksLine, subjectAsked },
  [lettersDir, letterBy, shownLetters, lettersOf, typedBy, refusedBy, choicesOf, printedBy, talkOf, transcriptOf, takesBack, spokenOf, itemsOf, picksIn, partOf, namer, isNewPart, marksOf, topicsOf, isAbout, offerOf, decidedPart]);
