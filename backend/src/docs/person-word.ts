// What the person has really said in a session, read from its transcript: the ground of two laws no agent may break by its own hand
// (23/12: one night of work changed 24 laws, each under an approval flag the agent had made itself).
//   Rule_Gate_79_HarnessEdit    a part of HS changes only when the person decided that part      ⇒ undecided()
//   Rule_Keys_08_ClarifyFirst   nothing changes on a guess, after a stop, after a refused call   ⇒ heldWord()
// One source: guard.cjs (every tool call) and precommit-guard.cjs (what a commit carries) hold these very functions, put in by their own
// toString() (personWordSource); the Stop hook imports them. An error in here never blocks: the callers let the work through.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import cp from "node:child_process";

/** A part of HS: its folder name ("HS" for a file outside every part), its folder, and the repo that holds this HS. */
export interface HsPart { name: string; dir: string; repo: string }
/** One message of the person, with the last things the agent had said before it. */
export interface Talk { said: string[]; typed: string }
/** Why nothing may change now, and the words that say so. */
export interface Held { why: "guess" | "asked" | "stop" | "refused"; line: string }
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ── reading the transcript ───────────────────────────────────────────────────────────────────────────────────────────

export const wordsOf = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x && x.type === "text").map((x) => x.text || "").join("\n") : "");

/** A line the person typed, or sent while the agent worked; "" for a notice, a letter, a hook's feedback, a summary. */
export function typedBy(o: Row): string {
  const a = o.type === "attachment" ? o.attachment || {} : null;
  if (a ? a.type !== "queued_command" : o.type !== "user" || o.isMeta || o.isCompactSummary) return "";
  const origin = a ? a.origin : o.origin;
  if (origin && origin.kind !== "human") return "";
  const t = wordsOf(a ? a.prompt : o.message && o.message.content).normalize("NFC");
  if (/^\s*(?:<(?:task-notification|system-reminder|local-command|cross-session-message)|Stop hook feedback|\[Request interrupted)/.test(t)) return "";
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
/** the host's own log of a request repeats every message in one line of megabytes */
export const LOG_LINE = /^\{"type":"(?:api-request|call-started)/;

/** Every message of the person in the session. Text they pasted is not their word: it counts as something put before them. */
export function talkOf(file: string): Talk[] {
  const out: Talk[] = [];
  let said: string[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const agent = line.includes('"type":"assistant"') && line.includes('"type":"text"'), told = line.includes("the user said:") && line.includes("The user doesn't want to ");
    if (LOG_LINE.test(line) || (!agent && !told && !line.includes('"queued_command"') && !(line.includes('"type":"user"') && !line.includes('"type":"tool_result"')))) continue;
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.type === "assistant") {
      const t = wordsOf(o.message && o.message.content).normalize("NFC").trim();
      if (t) said = [...said, t].slice(-3);
      continue;
    }
    const pasted: string[] = [];
    const typed = (told ? refusedBy(o) || "" : typedBy(o)).replace(/<pasted_content[^>]*>([\s\S]*?)<\/pasted_content[^>]*>/g, (_m, body: string) => { pasted.push(body); return " "; }).trim();
    if (typed) out.push({ said: [...said, ...pasted], typed });
  }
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
export const CHANGE = new RegExp(B + "(?:" + MODIFY + "|trả (?:về|lại)|làm (?:lại|cho|xong|liền)|đưa|lên bản)" + E, "iu");
/** a clause that forbids or blames a change instead of ordering one */
export const REFUSES = new RegExp(B + "(?:(?:cấm|không|ko|k|đừng|chưa|khỏi|don'?t|do not|never|not)\\s+(?:\\S+\\s+){0,2}" + MODIFY + "|t[uự] [yý]|ai (?:cho|mượn|kêu|bảo)|sao (?:m|lại|dám)|giữ nguyên|để nguyên|" +
  MODIFY + "\\s+(?:\\S+\\s+){0,2}(?:sai|bậy|lung tung|tùm lum|láo)|who|why)" + E, "iu");
export const ASKS = new RegExp("(?:\\?|" + B + "(?:ko|không|chưa|à|hả|sao|nào|gì|đâu))\\s*$", "iu");
export const FILLER = "(?:[^\\p{L}\\p{N}]*(?:đm+|dm+|dmm|clm|dạ|rồi|vậy|thì|t|ê|ủa|mẹ|\\d+(?=[.)]))" + E + ")*[^\\p{L}\\p{N}]*";
/** a message that opens with a yes */
export const YES = new RegExp("^" + FILLER + "(?:ok\\p{L}*|ừ+m*|uh+|đúng|được|dc|đc|chốt|duyệt|đồng ý|giữ|làm|sửa|cứ|yes|yep|go|agreed?|approved?|sure)" + E, "iu");
export const YES_IN = new RegExp(B + "(?:ok\\p{L}*|giữ|được|dc|đc|duyệt|chốt|đồng ý|làm|yes|approved?)" + E, "iu");
export const HOLDS_BACK = new RegExp(B + "(?:nhưng|trừ|khoan|đừng|bỏ|chưa|but|except|wait)" + E, "iu");
/** the agent's text puts a change before the person */
export const OFFERS = /\?\s*$|đề xuất|định (?:đổi|sửa|thêm|bỏ|siết|nới|viết)|(?:đổi|sửa) thành|xin (?:duyệt|phép)|→|\bpropos|\bshall I\b/imu;
export const KIND: Record<string, string> = {
  Rule: "(?:luật|luat|laws?|rules?)", Cons: "(?:hiến pháp|khung|điều|constitution|article)", Skill: "(?:skills?|quy trình)",
  Struc: "(?:cấu trúc|template|structure)", Slot: "(?:slots?|thư mục|folder|cấu trúc)",
};
/** "this law", "these 2 laws", "fix the gate at once": the parts last spoken of, no more of them than the words say; "every law" is none.
 *  "khung", "cấu trúc", "template" are left out: they mean the frame or the layout of an app far more often than a part of HS. */
export const KINDS = "(?:luật|skill|slot|cổng(?: kiểm)?|chốt máy|hook|gate|law|rule)";
export const THIS = new RegExp("(?:" + B + "(\\d+|hai|ba|bốn|mấy|các|những)\\s+)?" + B + KINDS + "(?: [^\\s,.;]+)? (?:này|đó|kia|trên)" + E, "iu");
export const BARE = new RegExp(B + KINDS + E, "iu");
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
/** a clause split off a message; a comma inside a list of numbers does not end it */
export const clausesOf = (t: string): string[] => t.split(/,(?!\s*\d)|[.;!\n]+|->|⇒/).filter((c) => c.trim());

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
  if (num) res.push(new RegExp(word + list + num[1] + E, "iu"));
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

/** Did the person decide this part: a clause of theirs names it with a change (or says "this law" of the ones last spoken of), or a yes
 *  answers a text that put it before them - the whole message, or the words after an arrow behind the line they quoted. */
export function decidedPart(part: HsPart, talk: Talk[]): boolean {
  const names = namer(part), kind = (/^(Rule|Cons|Skill|Struc)_/.exec(part.name) || ["", "Slot"])[1];
  const orders = new RegExp(B + "(?:thêm|viết|tạo|ghi|dựng|làm|đưa|add|write|make|create)\\s+(?:\\S+\\s+){0,6}" + KIND[kind] + E, "iu");
  return talk.some(({ said, typed }) => {
    const offered = said.some((t) => OFFERS.test(t) && names(t));
    const last = [...said].reverse().find((t) => names(t) || spokenOf(t).length) || "", spoken = names(last) ? Math.max(1, spokenOf(last).length) : Infinity;
    const meant = (c: string): boolean => {
      const m = THIS.exec(c);
      return m ? spoken <= (m[1] ? Number(m[1]) || MANY[m[1].toLowerCase()] || 1 : 1) : spoken === 1 && BARE.test(c) && !EVERY.test(c) && !spokenOf(c).length;
    };
    for (const c of clausesOf(typed)) {
      if (REFUSES.test(c) || ASKS.test(c)) continue;
      if (CHANGE.test(c) ? names(c) || meant(c) : offered && names(c) && YES_IN.test(c)) return true;
      if (orders.test(c) && isNewPart(part)) return true;
    }
    const plain = offered && !HOLDS_BACK.test(typed) && !/\?\s*$/.test(typed), bits = typed.split(/->|⇒/);
    return (plain && YES.test(typed)) || bits.slice(1).some((b, i) => YES.test(b) && !ASKS.test(b) && (plain || names(bits[i])));
  });
}

/** The parts of HS among these paths that the person has not decided in this session. */
export function undecided(paths: string[], transcript: string): string[] {
  const parts = new Map<string, HsPart>();
  for (const p of paths) { const at = partOf(p); if (at) parts.set(at.name, at); }
  if (!parts.size) return [];
  const talk = talkOf(transcript);
  return [...parts.values()].filter((p) => !decidedPart(p, talk)).map((p) => p.name);
}

export const HS_WHY = " - the person has not decided this change of HS in this session (Do 1): no message they typed names it with a change, and none says yes to a " +
  "reply that put it before them. Name the part in the reply with the words it has now and the words meant, ask, wait for their answer, then change exactly that. " +
  "A broad order (check every law, fix what leaks) decides no part. A flag you make yourself is not their word: there is no flag for this.";

// ── Rule_Keys_08_ClarifyFirst: nothing changes on a guess ────────────────────────────────────────────────────────────

export const YOU = "(?:bạn|anh|chị|user|người dùng)";
/** the agent says it goes by a guess of what the person wants; "I understand you want X" is a reading put before them, no guess */
export const GUESS = new RegExp([
  B + "(?:chắc|có lẽ|hình như|có vẻ|hẳn)(?: là)? (?:ý )?(?:của )?" + YOU + " (?:muốn|cần|định|đang (?:nói|muốn|hỏi)|nói (?:về|tới)|ý|kêu|bảo)" + E,
  B + "(?:tôi|mình|em) (?:đoán|(?:tạm|tự|ngầm) (?:hiểu|cho)|giả định|cho rằng)(?: là)? (?:ý )?" + YOU + E,
  B + "(?:không|chưa|ko) (?:rõ|chắc)(?: ý)? " + YOU + "[^.?\\n]{0,60}" + B + "(?:nên )?tôi (?:cứ|tạm|chọn|làm)" + E,
  "\\b(?:I(?:'ll| will)? (?:assume|guess|presume)|I'm (?:assuming|guessing)|my guess is|presumably)\\s+(?:that )?(?:you|the user|the person)\\b|\\byou (?:probably|presumably) (?:want|mean)\\b",
].join("|"), "iu");
export const ASKED = "a question to the person is still open";
/** the question a text ends on, put to the person */
export function questionIn(text: string): string | null {
  const lines = text.normalize("NFC").split("\n").filter((l) => l.trim() && !/^\s*>/.test(l)).slice(-3);
  return lines.find((l) => /\?[\s*_)]*$/.test(l) && new RegExp(B + "(?:bạn|anh|chị|you)" + E, "iu").test(l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, " "))) || null;
}
/** null = no guess stated · string = the line; a line that asks is no guess, a quoted one is a mention */
export function guessIn(text: string): string | null {
  const lines = text.normalize("NFC").replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => !/^\s*>/.test(l) && !/\?\s*$/.test(l));
  return lines.find((l) => GUESS.test(l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, " ").replace(/[^.?!\n]*\?/g, " "))) ?? null;
}
/** The end of a turn: a reply that says it went by a guess is sent back once, to be asked as a question. */
export function replyGuess(reply: string): string | null {
  const line = guessIn(reply);
  return line === null ? null : "Rule_Keys_08_ClarifyFirst: this reply goes by a guess of what the person wants. Never guess (Do 4): ask it as a question with your " +
    "own proposal, and say what was already done on that guess, then send it again:\n  " + line.trim().slice(0, 110);
}
/** a whole clause that says stop */
export const STOPS = new RegExp("^" + FILLER + "(?:khoan(?: (?:đã|hãy|khoan))*|(?:tạm )?(?:dừng|ngưng|ngừng)(?: (?:lại|đã|hết|ngay|liền|tay|làm|việc|đi|nha|cho t|cái))*|(?:đợi|chờ)(?: (?:đã|tí|chút|xíu|t|tao|mình))+|từ từ(?: đã)?" +
  "|đừng (?:làm|chạy|sửa|đụng|động)(?: (?:gì|nữa|vội|tiếp|hết|cả|đã|nha|cho t))*|thôi(?: (?:dừng|khỏi|đừng \\S+))?|stop(?: it| now| working| everything)?|wait|hold on|pause)[\\s\\p{P}]*$", "iu");
/** a clause that gives work */
export const ORDERS = new RegExp(B + "(?:" + MODIFY + "|làm|chạy|tiếp|cứ|ok\\p{L}*|ừ+|được|dc|đc|đồng ý|duyệt|chốt|gửi|mở|đóng|tắt|cài|đẩy|push|commit|deploy|test|thử|dọn|tạo|dựng|nhắn|đưa|lên|dùng|xài|lấy|bật|trả|giữ|đồng bộ|sync|go|continue|proceed|start|build|make|run|do|use)" + E, "iu");
/** the message is a stop and gives no work in its other clauses */
export const isStop = (typed: string): boolean => {
  const all = clausesOf(typed);
  return all.some((c) => STOPS.test(c)) && !all.some((c) => ORDERS.test(c) && !STOPS.test(c) && !REFUSES.test(c) && !ASKS.test(c));
};

/** What holds the agent's hands now, read from the end of the transcript; undefined = the answer lies further back. */
export function heldIn(tail: string): Held | null | undefined {
  const rows: Array<{ said?: string; typed?: string; refused?: boolean; nudged?: boolean }> = [];
  for (const line of tail.split("\n")) {
    if (LOG_LINE.test(line)) continue;
    if (line.includes(ASKED) && line.includes('"tool_result"')) { rows.push({ nudged: true }); continue; }
    const broke = line.includes("The user doesn't want to ") || line.includes("[Request interrupted by user");
    if (!broke && (line.includes('"type":"tool_result"') || !/"type":"(?:text|user|queued_command)"/.test(line))) continue;
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    const no = broke ? refusedBy(o) : null, typed = no || (no === null ? typedBy(o) : "");
    if (o.type === "assistant") rows.push({ said: wordsOf(o.message && o.message.content) });
    else if (typed) rows.push({ typed });
    else if (no !== null) rows.push({ refused: true });
  }
  let i = rows.length - 1, nudged = false;
  for (; i >= 0 && !rows[i].typed && !rows[i].refused; i--) {
    if (rows[i].nudged) { nudged = true; continue; }
    const said = rows[i].said || "", guess = guessIn(said), ask = nudged ? null : questionIn(said);
    if (guess) return { why: "guess", line: guess.trim() };
    if (ask) return { why: "asked", line: ask.trim() };
  }
  if (i >= 0 && rows[i].refused) return { why: "refused", line: "" }; // nothing typed since: a notice or a hook woke the agent
  for (; i >= 0; i--) {
    const { typed } = rows[i];
    if (!typed) continue;
    if (isStop(typed)) return { why: "stop", line: typed.slice(0, 80) };
    if (!ASKS.test(clausesOf(typed).pop() || "")) return null; // a question asked after a stop does not lift it
  }
  return undefined;
}
export function heldWord(file: string): Held | null {
  const size = fs.statSync(file).size, fd = fs.openSync(file, "r");
  try {
    for (let n = 1 << 20; ; n *= 8) {
      const len = Math.min(n, size), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      const held = heldIn(buf.toString("utf8"));
      if (held !== undefined || len === size) return held || null;
    }
  } finally { fs.closeSync(fd); }
}
export const HELD_WHY: Record<Held["why"], string> = {
  guess: "this turn says it goes by a guess of what the person wants, and nothing is changed on a guess (Do 4)",
  asked: ASKED + " (Do 2): what it asks about is not done before they answer",
  stop: "the person said stop and has given no work since (Do 8)",
  refused: "the person refused a call or broke the turn off, and has said nothing since (Do 8)",
};
export const HELD_TIP = " Reading and measuring stay open. Put the question in the reply with your own proposal, end the turn there, and act on their answer. There is no flag for this.";
export const ASKED_TIP = " This call is what you asked about ⇒ end the turn and wait. It is other work they already gave ⇒ run it again.";

/** The functions above as plain script, for the generated guards (which bring fs, path, os and cp themselves). */
export function personWordSource(): string {
  const consts = { B, E, MODIFY, CHANGE, REFUSES, ASKS, FILLER, YES, YES_IN, HOLDS_BACK, OFFERS, KINDS, THIS, BARE, EVERY, MANY, KIND, HS_WHY, YOU, GUESS, ASKED, STOPS, ORDERS, LOG_LINE, HELD_WHY, HELD_TIP, ASKED_TIP };
  const show = (v: unknown): string => (v instanceof RegExp ? String(v) : JSON.stringify(v));
  const arrows = { wordsOf, clausesOf, isStop };
  return Object.entries(consts).map(([k, v]) => `const ${k} = ${show(v)};`).join("\n") + "\n" +
    Object.entries(arrows).map(([k, v]) => `const ${k} = ${String(v)};`).join("\n") + "\n" +
    [typedBy, refusedBy, talkOf, transcriptOf, spokenOf, partOf, namer, isNewPart, decidedPart, undecided, guessIn, questionIn, heldIn, heldWord].map(String).join("\n") + "\n";
}
