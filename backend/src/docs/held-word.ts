// Rule_Keys_08_ClarifyFirst: nothing changes on a guess, on an open question, after a stop, after a call the person refused. Read from the end of
// the transcript, before every call that changes something (guard-src-14.ts holds these very functions) and at the end of a turn (turn-evidence.ts).
import fs from "node:fs";
import { ASKS, B, E, FILLER, LOG_LINE, MODIFY, REFUSES, clausesOf, refusedBy, scriptOf, typedBy, wordsOf, type Row } from "./person-word.js";

/** Why nothing may change now, and the words that say so. */
export interface Held { why: "guess" | "asked" | "stop" | "refused"; line: string }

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

/** All of the above as plain script, after the source of person-word.ts. */
export const heldWordSource = (): string => scriptOf({ YOU, GUESS, ASKED, STOPS, ORDERS, HELD_WHY, HELD_TIP, ASKED_TIP }, { isStop }, [guessIn, questionIn, heldIn, heldWord]);
