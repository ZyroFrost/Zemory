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
/** the agent waits for the person's word with no question mark (23/12: "Bạn đồng ý thì mình làm luôn." held nothing; the law 95 check
 *  sent the agent on and it changed the files before the person said a word) */
export const WAITS_ON = new RegExp([
  B + YOU + " (?:có )?(?:đồng ý|duyệt|gật(?: đầu)?|chốt|cho phép|ok|quyết|chọn|muốn|cần|bảo|nói|cho)(?: [^\\n.?!;]{0,60})? (?:thì|là) (?:tôi|mình|em)" + E,
  B + "nếu " + YOU + " (?:muốn|đồng ý|duyệt|cần)" + E, B + YOU + " (?:muốn|cần) thì (?:nói|bảo|báo|gõ)" + E,
  B + "(?:chờ|đợi) " + YOU + " (?:duyệt|quyết|chốt|chọn|trả lời|đồng ý|gõ|cho phép|gật|xác nhận)" + E,
  B + "cần " + YOU + " (?:quyết|duyệt|chốt|chọn|đồng ý|cho phép|xác nhận|trả lời)" + E, B + "xin (?:phép|duyệt)" + E,
  "\\b(?:shall I|should I|do you want me to|want me to|if you (?:agree|approve|want)|let me know if|awaiting your|waiting for your)\\b",
].join("|"), "iu");
/** the line a text ends on that puts a decision before the person: a question to them, or a wait for their word */
export function asksIn(text: string): string | null {
  const lines = text.normalize("NFC").replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => l.trim() && !/^\s*>/.test(l)).slice(-3);
  return questionIn(text) ?? lines.find((l) => WAITS_ON.test(l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, " "))) ?? null;
}

// ── the person's answer to an ask, read by its meaning (23/12, 2.383 answers in GM: 54 % of their questions carry no "?",
// and most answers to an ask are a question, another idea or new work, not a yes) ──────────────────────────────────────
/** a clause that asks, with or without "?" */
export const ASKS_MEANING = new RegExp("\\?|" + B + "(?:đúng|phải|dc|được|đc|có|xong|rồi|chưa|hay)?\\s*(?:ko|không|k|chưa|à|hả|hở|sao|gì|nào|đâu|ntn|nhỉ|chứ gì)\\s*[.!…]*$|" +
  "^\\s*(?:ủa|sao|tại sao|vì sao|là sao|tức là|ý là|nghĩa là|vậy là|có phải|liệu|cái gì|là gì|bao giờ|khi nào|ở đâu)" + E, "iu");
/** a refusal, blame for acting alone, a stop, "let me look first": never a yes, and never work given */
export const REFUSAL = new RegExp(B + "(?:ko|không|k|chưa|đừng|cấm|khỏi|khoan|đợi|chờ|dừng|ngưng|thôi)\\s+(?:\\S+\\s+){0,2}(?:được|dc|đc|duyệt|đồng ý|làm|sửa|xóa|xoá|đẩy|push|cho)" + E +
  "|" + B + "(?:ai (?:cho|mượn|kêu|bảo)|tự ý|lúc nào|cái gì mà|để t(?:ao|ui)? (?:xem|đọc|coi|kiểm|nghĩ)|t(?:ao)? (?:xem|đọc|coi) (?:lại|đã|trước))" + E, "iu");
/** a complaint: no yes, though it may still give work ("làm cái chặn làm sai trước" is an order) */
export const COMPLAINT = new RegExp(B + "(?:sai|bậy|lủng|ngu|tào lao|vớ vẩn)" + E, "iu");
/** a yes to whatever was asked: "ok", "làm đi", "làm đề xuất đi", "cứ push khi xong đi", "đổi tên thì dc", "cho chạy" */
export const YES_MEANS = new RegExp("^(?:(?:ok\\p{L}*|ừ+|uh|ừm|được|dc|đc|đồng ý|duyệt|chốt|có|yes|đúng rồi)(?:\\s+(?:vậy|rồi|nha|nhé|luôn|hết|cả|đi))*" +
  "|(?:(?:ok\\p{L}*|rồi|thì|vậy|có)\\s+)*(?:cứ\\s+)?(?:làm|triển khai|triển|tiến hành)(?:\\s+(?:theo|đề\\s*\\p{L}+|như (?:bạn|m|vậy) (?:nói|đề\\p{L}*)|hết|luôn|cả|tất cả|tiếp|liền|cho t|theo chuẩn|khi xong|xong|(?:cái|khối|file|dòng|phần)?\\s*(?:này|đó)|đi|nha|nhé))*" +
  "|(?:ok\\p{L}*|duyệt|chốt|đồng ý)\\s+(?:theo\\s+)?(?:đề\\s*\\p{L}+|hết|cả|tất cả|luôn)\\p{L}*|[^,.;]{1,40}\\s(?:thì|là|cũng)\\s+(?:dc|đc|được|ok)|(?:\\S+\\s+){0,4}cho (?:chạy|làm|sửa|qua))[\\s\\p{P}]*$", "iu");
/** the items picked: "1-2", "12 trước", "cách 2", "A" */
export const PICKS = /^(?:(?:làm|chọn|lấy|cách|phương án|hướng|bước|việc|mục)\s+)?(?:\d{1,2}|[a-h])(?:\s*(?:-|–|,|và|với|\+)\s*(?:\d{1,2}|[a-h]))*(?:\s+(?:trước|đi|thôi|nha|nhé|luôn))*[\s\p{P}]*$/iu;
/** an order, the ways the person gives one: a work verb heading the clause ("kiểm xem đã cắt chưa"), a verb with "đi / liền / ngay"
 *  after it ("cái sửa tên phiên làm liền trước đi"), "phải / cần + verb" ("m phải liệt kê"), "t cần / t đã yêu cầu + verb" */
export const WORK_VERB = "(?:" + MODIFY + "|kiểm|check|làm|chạy|dò|xem|coi|đọc|in|mở|đóng|tắt|bật|gửi|nhắn|dọn|tạo|dựng|nạp|đẩy|push|commit|deploy|test|thử|lấy|dùng|tìm|đo|liệt kê|trả lời|báo|docs|chốt|đồng bộ|sync|cài|tiếp|nối|so|soát|rà|ưu tiên)";
export const WORK = new RegExp("^(?:(?:ok\\p{L}*|giờ|vậy|thì|rồi|còn|trong lúc (?:đợi|chờ)|nhưng|mà|làm ơn|cứ)\\s+)*" + WORK_VERB + E +
  "|" + B + WORK_VERB + "(?:\\s+\\S+){0,6}?\\s+(?:đi|liền|ngay|luôn|giùm|dùm|giúp|cho t(?:ao|ui)?)" + E + "|" + B + "(?:phải|cần|nên)\\s+(?:\\S+\\s+){0,2}" + WORK_VERB + E +
  "|" + B + "(?:t|tao|tui|tôi)\\s+(?:đã\\s+)?(?:cần|muốn|yêu cầu|kêu|bảo)\\s+(?:\\S+\\s+){0,3}" + WORK_VERB + E, "iu");
/** the kind of action a verb names, to tie an order to what was asked ("có xóa đi" answers "may I delete it") */
export const VERB_KINDS: Record<string, string> = { del: "x[oó]a|xoá|dọn|bỏ|gỡ|delete|remove", push: "đẩy|push|phát hành|release|deploy", send: "gửi|nhắn|send|mail", edit: "sửa|fix|đổi|chỉnh|thêm|ghi|viết|update", run: "mở|đóng|tắt|bật|restart|khởi động", move: "dời|chép|chuyển|move|copy" };
/** the person's own clauses: text they pasted, and what they quote before "->", are the agent's words, not theirs */
export function replyClauses(typed: string): string[] {
  return typed.normalize("NFC").replace(/<pasted_content[\s\S]*?<\/pasted_content[^>]*>/g, " ").toLowerCase().split("\n")
    .map((l) => (/->|⇒/.test(l) ? l.split(/->|⇒/).slice(1).join(" ") : l).replace(/(?<![\p{L}])(?:dm+|đm+|dcm|clm|đụ|má|mẹ|mày|chời|trời|ơi|wtf)(?![\p{L}])/giu, " ").replace(/^[\s\-*•>]+/, "").trim())
    .filter(Boolean).flatMap((l) => (PICKS.test(l) ? [l] : l.split(/(?<!\d)[.!;]+|[.!;]+(?!\d)|,(?!\s*\d)/))).map((c) => c.trim()).filter(Boolean);
}
/** Does what the person typed say yes to what the agent asked: a yes, the items picked, one of the options named, the asked act ordered? */
export function saysYes(typed: string, asked: string): boolean {
  const kinds = (t: string): string[] => Object.entries(VERB_KINDS).filter(([, re]) => new RegExp(re, "iu").test(t)).map(([k]) => k);
  const want = kinds(asked), choice = /(?<![\p{L}])(?:hay|hoặc|or)(?![\p{L}])/iu.test(asked), cs = replyClauses(typed);
  return cs.some((c, i) => {
    if (ASKS_MEANING.test(c) || REFUSAL.test(c) || COMPLAINT.test(c)) return false;
    if (PICKS.test(c) || YES_MEANS.test(c)) return true;
    if (choice && i === 0 && c.split(/\s+/).length <= 8) return true;
    return /(?:^|\s)(?:đi|luôn đi|hết đi|liền|luôn)[\s\p{P}]*$/iu.test(c) && c.split(/\s+/).length <= 5 && kinds(c).some((k) => want.includes(k));
  });
}
/** Does it give work of its own? Then that work goes on, whatever it says of the ask. */
export const givesWork = (typed: string): boolean => replyClauses(typed).some((c) => WORK.test(c) && !REFUSAL.test(c));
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
  const rows: Array<{ said?: string; typed?: string; refused?: boolean }> = [];
  for (const line of tail.split("\n")) {
    if (LOG_LINE.test(line)) continue;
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
  let i = rows.length - 1;
  for (; i >= 0 && !rows[i].typed && !rows[i].refused; i--) { // held until they type, however often the agent tries (23/12: held once, it retried and went on)
    const said = rows[i].said || "", guess = guessIn(said), ask = asksIn(said);
    if (guess) return { why: "guess", line: guess.trim() };
    if (ask) return { why: "asked", line: ask.trim() };
  }
  if (i >= 0 && rows[i].refused) return { why: "refused", line: "" }; // nothing typed since: a notice or a hook woke the agent
  // their last words answer the agent's ask: only a yes, a pick or work of their own opens its hands (23/12, AppServer 12:21: an
  // answer that blamed the agent for acting alone was read as a go, and the edits went on)
  const typed = i >= 0 ? rows[i].typed || "" : "";
  let asked: string | null = null, askText = "";
  for (let j = i - 1; typed && j >= 0 && rows[j].said !== undefined && !asked; j--) { askText = rows[j].said || ""; asked = asksIn(askText); }
  if (asked && !isStop(typed) && !saysYes(typed, askText) && !givesWork(typed)) return { why: "asked", line: asked.trim() };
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
  asked: ASKED + " (Do 2): nothing changes until they answer it with a yes, a pick, or work of their own",
  stop: "the person said stop and has given no work since (Do 8)",
  refused: "the person refused a call or broke the turn off, and has said nothing since (Do 8)",
};
export const HELD_TIP = " Reading and measuring stay open. Put the question in the reply with your own proposal, end the turn there, and act on their answer. There is no flag for this.";
export const ASKED_TIP = " Until they answer, nothing changes - neither what you asked about nor other work: end the turn with the question as your last words." +
  " A question, a complaint or a stop from them is no yes: answer it and wait. Reading and measuring stay open. There is no flag for this.";

/** All of the above as plain script, after the source of person-word.ts. */
export const heldWordSource = (): string => scriptOf({ YOU, GUESS, ASKED, WAITS_ON, ASKS_MEANING, REFUSAL, COMPLAINT, YES_MEANS, PICKS, WORK, VERB_KINDS, STOPS, ORDERS, HELD_WHY, HELD_TIP, ASKED_TIP },
  { isStop, givesWork }, [guessIn, questionIn, asksIn, replyClauses, saysYes, heldIn, heldWord]);
