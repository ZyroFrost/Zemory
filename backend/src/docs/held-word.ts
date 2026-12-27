// Rule_Keys_08_ClarifyFirst: nothing changes on a guess, on an open question, after a stop, after a call the person refused. Read from the end of
// the transcript, before every call that changes something (guard-src-14.ts holds these very functions) and at the end of a turn (turn-evidence.ts).
import fs from "node:fs";
import { ASKS, B, E, LOG_LINE, MODIFY, REFUSES, STOPS, clausesOf, refusedBy, scriptOf, talkOf, toThem, typedBy, wordsOf, type Row } from "./person-word.js";
import { quotedIn } from "./relayed-word.js";
import { lettersOf } from "./person-letter.js";

/** Why nothing may change now, and the words that say so. */
export interface Held { why: "guess" | "asked" | "stop" | "refused"; line: string }

export const YOU = "(?:bạn|anh|chị|user|người dùng)";
/** the agent says it goes by a guess of what the person wants; "I understand you want X" is a reading put before them, no guess */
export const GUESS = new RegExp([
  B + "(?:chắc|có lẽ|hình như|có vẻ|hẳn)(?: là)? (?:ý )?(?:của )?" + YOU + " (?:muốn|cần|định|đang (?:nói|muốn|hỏi)|nói (?:về|tới)|ý|kêu|bảo)" + E,
  B + "(?:tôi|mình|em) (?:đoán|(?:tạm|tự|ngầm) (?:hiểu|cho)|giả định|cho rằng)(?: là)? (?:ý )?" + YOU + E,
  // 24/12, a FAC session: "nên mình coi đó là đồng ý xoá bản gốc", then it deleted the files - an approval read into their words
  B + "(?:tôi|mình|em) (?:coi|xem|hiểu|tính) (?:đó|đấy|câu đó|lời đó|như vậy|vậy) (?:là|như) (?:lời )?(?:đồng ý|duyệt|cho phép|bạn đã duyệt)" + E,
  B + "(?:không|chưa|ko) (?:rõ|chắc)(?: ý)? " + YOU + "[^.?\\n]{0,60}" + B + "(?:nên )?tôi (?:cứ|tạm|chọn|làm)" + E,
  "\\b(?:I(?:'ll| will)? (?:assume|guess|presume)|I'm (?:assuming|guessing)|my guess is|presumably)\\s+(?:that )?(?:you|the user|the person)\\b|\\byou (?:probably|presumably) (?:want|mean)\\b",
].join("|"), "iu");
/** quoted words are a mention: 24/12, an agent that quoted the yes it acted on («Bạn duyệt … không? -> ok làm đi») was held as if it asked again */
export const QUOTED = /"[^"\n]*"|“[^”\n]*”|«[^»\n]*»|`[^`\n]*`/g;
export const ASKED = "a question to the person is still open";
/** the question a text ends on, put to the person */
export function questionIn(text: string): string | null {
  const lines = text.normalize("NFC").split("\n").filter((l) => l.trim() && !/^\s*>/.test(l)).slice(-3), you = new RegExp(B + "(?:bạn|anh|chị|you)" + E, "iu");
  // 24/12: a question with its two choices, then what follows on a yes - a question to them may stand inside the line, not at its end;
  // "Bạn hỏi vì sao đỏ? Vì thiếu file." retells their question and asks nothing
  const retells = (s: string): boolean => /^[\s*_-]*(?:bạn|anh|chị) (?:hỏi|thắc mắc)/iu.test(s);
  const asked = (s: string): boolean => /\?[\s*_)]*$/.test(s) && you.test(s) && !retells(s);
  return lines.find((l) => { const u = l.replace(QUOTED, " "); return (/\?[\s*_)]*$/.test(l) && you.test(u) && !retells(u)) || u.split(/(?<=\?)\s+/).some(asked); }) || null;
}
/** the agent waits for the person's word with no question mark (23/12: a line that goes ahead once they agree held nothing; the law 95 check
 *  sent the agent on and it changed the files before the person said a word) */
export const WAITS_ON = new RegExp([
  B + YOU + " (?:có )?(?:đồng ý|duyệt|gật(?: đầu)?|chốt|cho phép|ok|quyết|chọn|muốn|cần|bảo|nói|nhắn|cho|trả lời|gõ(?! (?:ở|trên|trong) )|xác nhận|báo)(?: [^\\n.?!;]{0,60})? (?:thì|là) (?:tôi|mình|em)" + E, // "bạn gõ ở trang Chat" says where they type (25/12)
  // 24/12, the 313 cases read one by one: "Anh cho tôi biết công ty có Intune không ... rồi tôi lên kế hoạch", "Đây là việc anh quyết."
  B + YOU + " cho (?:tôi|mình|em) biết" + E, B + "(?:đây|việc này|chỗ này|phần này|cái này) là (?:việc|chỗ|phần|chuyện) (?:của )?" + YOU + " (?:quyết|chốt|chọn|duyệt)" + E,
  B + "nếu " + YOU + " (?:muốn|đồng ý|duyệt|cần)" + E, B + YOU + " (?:muốn|cần)(?: [^\\n.?!;]{0,60})? thì (?:nói|bảo|báo|gõ)" + E,
  B + YOU + " (?:chốt|duyệt|chọn|quyết|xác nhận) giúp" + E, B + YOU + " (?:trả lời|gõ|chốt|duyệt|đồng ý|chọn) xong,? (?:thì )?(?:tôi|mình|em)" + E,
  "\\b(?:shall I|should I|do you want me to|want me to|if you (?:agree|approve|want)|let me know if|awaiting your|waiting for your)\\b",
].join("|"), "iu");
/** The wait words a report also uses for what waits elsewhere (24/12: an app repo's status line about a fix waiting on a branch held
 *  every change for two hours; a ledger note listing what waits on the person held its own write 31 times). They ask only where
 *  the agent itself waits: at the head of a sentence, right after its own I, as the label of a short head, as a wait that ends
 *  its sentence on a colon, or after a short pointing head. A negation or a "when/after" before them takes the ask away. */
const HEAD_WAIT = "(?:(?:chờ|đợi) " + YOU + " (?:duyệt|quyết|chốt|chọn|trả lời|đồng ý|gõ|cho phép|gật|xác nhận)|cần " + YOU + " (?:quyết|duyệt|chốt|chọn|đồng ý|cho phép|xác nhận|trả lời)|xin (?:phép|duyệt))";
const HEAD_ASK = "(?:cần|chờ|đợi) " + YOU + " (?:duyệt|quyết|chốt|chọn|trả lời|đồng ý|gõ|cho phép|gật|xác nhận)";
const ASPECT = "(?:(?:đang|vẫn|còn|sẽ|cũng|phải|chỉ|xin) )*";
export const WAITS_HEAD = new RegExp([
  "^(?:(?:tôi|mình|em) )?" + ASPECT + HEAD_WAIT + E,
  B + "(?:tôi|mình|em) " + ASPECT + HEAD_WAIT + E,
  "^(?:[^\\s:.!?]+ ){1,4}" + ASPECT + HEAD_WAIT + "[^:.!?\\n]{0,40}:",
  "(?<!(?:không|chưa|ko|chẳng|khỏi|khi|lúc|sau|trước)(?: \\S+)? )" + HEAD_ASK + "[^:.!?\\n]{0,40}:\\s*$",
  "^(?:[^\\s:.!?]+ ){0,3}(?:này|đó|kia|ấy) " + ASPECT + HEAD_ASK + "[^:.!?\\n]{0,40}[.:]?$",
].join("|"), "iu");
/** the sentences of a line, emphasis and list marks taken off */
export function sentencesOf(l: string): string[] {
  return l.replace(/\*\*|__/g, "").replace(/[ \t]+/g, " ").split(/(?<=[.!?:;])\s+/).map((s) => s.replace(/^[\s>*_•–-]*(?:\d+[.)]\s+)?/, ""));
}
/** a line that reminds of a question asked before ("… vẫn chờ bạn trả lời"): not asked again, and other work given goes on (the person 23/12:
 *  not approved is not forbidden; the convention law 95 already keeps) */
export const REMINDS = /(?:^|[^\p{L}])(?:vẫn|còn) (?:đang )?(?:chờ|đợi|cần)(?![\p{L}])/iu;
/** the line a text ends on that puts a decision before the person: a question to them, or a wait for their word */
export function asksIn(text: string): string | null {
  // a reminder is cut off at its sentence: "Còn chờ anh: xem bản web. Anh OK thì em ghi nhật ký." still asks in its second sentence
  const fresh = (l: string): string => l.split(/(?<=[.:;!])\s+/).filter((s) => !REMINDS.test(s)).join(" ");
  const lines = text.normalize("NFC").replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => l.trim() && !/^\s*>/.test(l)).slice(-3).map(fresh);
  const q = questionIn(text);
  const waits = (l: string): boolean => { const u = l.replace(QUOTED, " "); return WAITS_ON.test(u) || sentencesOf(u).some((s) => WAITS_HEAD.test(s)); };
  return (q && fresh(q).trim() ? q : null) ?? lines.find(waits) ?? null;
}

// ── leave to act alone (23/12, the person): an ask holds only while they have said nothing; once they write, the agent reads their
// words itself and the machine judges no meaning. Their leave to act on the agent's own proposals lifts the hold at once.
/** the person's own lines: text they pasted, and what they quote before "->", are not theirs */
export function replyClauses(typed: string): string[] {
  return typed.normalize("NFC").replace(/<pasted_content[\s\S]*?<\/pasted_content[^>]*>/g, " ").toLowerCase().split("\n")
    .map((l) => (/->|⇒/.test(l) ? l.split(/->|⇒/).slice(1).join(" ") : l)).flatMap((l) => l.split(/[.!;]+|,/)).map((c) => c.trim()).filter(Boolean);
}
/** words that hand the decision to the agent: to go by its own proposal, to do all of it, not to ask, to approve by itself; a condition grants nothing */
export const GRANTS = /(?<![\p{L}])(?:tự làm (?:theo đề\s*\p{L}+|hết|luôn|tiếp)|cứ tự (?:làm|quyết|duyệt)|(?:ko|không|khỏi) cần hỏi(?: lại)?|(?:ko|không|k) (?:được|dc|đc) hỏi(?: lại)? (?:t|tao|tui|tôi)|khỏi hỏi|(?:m|mày|bạn) tự (?:duyệt|quyết)|tự quyết|làm và duyệt)(?![\p{L}])/iu;
export const grants = (typed: string): boolean => replyClauses(typed).some((c) => GRANTS.test(c) && !/(?<![\p{L}])(?:khi nào|nếu|thì mới|mới (?:dc|được|đc))(?![\p{L}])/iu.test(c));
/** null = no guess stated · string = the line; a line that asks is no guess, a quoted one is a mention */
export function guessIn(text: string): string | null {
  const lines = text.normalize("NFC").replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => !/^\s*>/.test(l) && !/\?\s*$/.test(l));
  return lines.find((l) => GUESS.test(l.replace(QUOTED, " ").replace(/[^.?!\n]*\?/g, " "))) ?? null;
}
/** The end of a turn: a reply that says it went by a guess is sent back once, to be asked as a question. */
export function replyGuess(reply: string): string | null {
  const line = guessIn(reply);
  return line === null ? null : "Rule_Keys_08_ClarifyFirst: this reply goes by a guess of what the person wants. Never guess (Do 4): ask it as a question with your " +
    "own proposal, and say what was already done on that guess, then send it again:\n  " + line.trim().slice(0, 110);
}
/** a clause that gives work */
export const ORDERS = new RegExp(B + "(?:" + MODIFY + "|làm|chạy|tiếp|cứ|ok\\p{L}*|ừ+|được|dc|đc|đồng ý|duyệt|chốt|gửi|mở|đóng|tắt|cài|đẩy|push|commit|deploy|test|thử|dọn|tạo|dựng|nhắn|đưa|lên|dùng|xài|lấy|bật|trả|giữ|đồng bộ|sync|go|continue|proceed|start|build|make|run|do|use)" + E, "iu");
/** the message is a stop and gives no work in its other clauses */
export const isStop = (typed: string): boolean => {
  const all = clausesOf(typed);
  return all.some((c) => STOPS.test(c)) && !all.some((c) => ORDERS.test(c) && !STOPS.test(c) && !REFUSES.test(c) && !ASKS.test(c));
};

/** What nobody can take back once it ran, each with the words a clause of theirs gives it in: a delete, a push or a deploy, a message out, a write to a
 *  database, a stop or a restart. */
export const NO_WAY_BACK: Array<[RegExp, RegExp]> = [
  [/(?:^|[\s;&|("'])(?:rm|rmdir|rd|del|erase|unlink|ri|remove-item|clear-content|shred)(?=\s)|\bgit\s(?:\S+\s+)*?(?:rm|clean|reset|restore|checkout|stash|branch\s+-[dD])(?=\s|$)|rmSync|rmdirSync|unlinkSync|rmtree|os\.remove|\.unlink\(|\s-delete\b/i,
    /xo[aá]|x[oó]a|dọn|gỡ|h[uủ][yỷ]|bỏ(?! (?:qua|vào|vô))|trả (?:về|lại)|hoàn|delete|remove|clean|drop|revert/iu],
  [/\bgit\s(?:\S+\s+)*?push\b|\bgh\s|deploy|publish|release|\b(?:rsync|scp|sftp)\b|docker\s+(?:push|compose\s+up)/i, /đẩy|push|deploy|phát hành|release|publish|đưa (?:\S+ ){0,3}lên|lên (?:bản|server|máy chủ|mạng|git)/iu],
  [/^SendMessage\b|send[_-]?(?:mail|message)|\bmsg\s+send\b|smtp/i, /gửi|nhắn|báo(?! cáo)|trả lời|mail|send|tell/iu],
  [/\b(?:insert\s+into|update\s+[\w.[\]"]+\s+set|delete\s+from|drop\s+\w+|truncate\s+table|merge\s+into|(?:create|alter)\s+(?:or\s+\w+\s+)?(?:table|view|proc|function|database|login|user|index|schema|role))\b|\bto_sql\(/i,
    /(?:nạp|ghi|cập nhật|xo[aá]|x[oó]a|sửa|thêm|đổi|tạo|chạy|load|update|insert|delete|drop|create)[^\n]*(?:bảng|cột|dữ liệu|dòng|data|db|dw|sql|view|table)|nạp|đồng bộ|sync/iu],
  [/\b(?:kill|pkill|taskkill|shutdown|reboot|schtasks|systemctl)\b|\b(?:stop|restart)-(?:process|service|computer)\b|docker\s+(?:\S+\s+)*?(?:stop|rm|restart|down|kill)\b/i, /tắt|dừng|ngưng|đóng|khởi động|(?:mở|bật|chạy) lại|restart|reset|kill|stop/iu],
];
/** A question or a guess holds as a reminder: once a line shown AFTER it quotes words of theirs that give work, that work goes on, the person at the
 *  machine or not (25/12: a block only reminds, the person may be away). What the question names, and what nobody can take back, goes on only
 *  when the quoted words speak of that very thing. `does` = the command less what is known to take nothing away (guard-src-14.ts, doesOf): a delete or a
 *  deploy named in a piece that only looks, in a message or in the name of a file is none. */
export function goesOn(file: string, line: string, doing: string, does = doing): boolean {
  const tail: string[] = [], talk = talkOf(file, tail), at = tail.map((s) => s.includes(line) && toThem([s]).length > 0).lastIndexOf(true), flat = (t: string): string => t.replace(/\\/g, "/").toLowerCase();
  if (at < 0) return false;
  const kinds = /^(?:Write|Edit|MultiEdit|NotebookEdit) /.test(doing) ? [] : NO_WAY_BACK.filter(([act]) => act.test(does));
  const things = [...line.matchAll(/`([^`\n]{3,})`|([\w./\\-]*[\w-]\.[a-z]{1,5})(?!\w)/gi)].map((m) => flat(m[1] || m[2]).split("/").filter(Boolean).pop() || "").filter((x) => x.length > 2 && flat(doing).includes(x));
  return quotedIn(file, talk, tail.slice(at + 1).map((s) => ({ s, at: talk.length })), () => true).some(({ all, i }) => {
    const { typed, since } = all[i], ask = toThem(since || []).reverse().find((t) => asksIn(t) !== null) || "";
    return ORDERS.test(typed) && !all.slice(i + 1).some((t) => isStop(t.typed)) && kinds.every(([, gives]) => clausesOf(typed).some((c) => gives.test(c) && !ASKS.test(c))) &&
      things.every((x) => flat(typed).includes(x) || flat(ask).includes(x));
  });
}

/** What holds the agent's hands now, read from the end of the transcript `file`; undefined = the answer lies further back. What the person wrote to this
 *  session on the Chat page or their phone counts at the time they wrote it: before a question it answers nothing, after it they have spoken. */
export function heldIn(tail: string, file = ""): Held | null | undefined {
  const rows: Array<{ said?: string; typed?: string; refused?: boolean; at?: string }> = [];
  for (const line of tail.split("\n")) {
    if (LOG_LINE.test(line)) continue;
    const broke = line.includes("The user doesn't want to ") || line.includes("[Request interrupted by user");
    if (!broke && (line.includes('"type":"tool_result"') || !/"type":"(?:text|user|queued_command)"/.test(line))) continue;
    let o: Row;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    const no = broke ? refusedBy(o) : null, typed = no || (no === null ? typedBy(o) : "");
    if (o.type === "assistant") rows.push({ said: wordsOf(o.message && o.message.content), at: o.timestamp });
    else if (typed) rows.push({ typed, at: o.timestamp });
    else if (no !== null) rows.push({ refused: true, at: o.timestamp });
  }
  for (const l of file ? lettersOf(tail, file) : []) { const k = rows.findIndex((r) => (r.at || "") > l.at); rows.splice(k < 0 ? rows.length : k, 0, { typed: l.body, at: l.at }); }
  let i = rows.length - 1, last = i;
  while (last >= 0 && !rows[last].typed && !rows[last].refused) last--;
  const leave = last >= 0 && grants(rows[last].typed || ""); // "tự làm theo đề xuất / tự làm hết": the agent's own proposals go ahead
  for (; i >= 0 && !rows[i].typed && !rows[i].refused; i--) { // held until they type, however often the agent tries (23/12: held once, it retried and went on)
    const said = rows[i].said || "", guess = guessIn(said), ask = leave ? null : asksIn(said);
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
/** `doing` = the shell command, or the tool with the file it writes; "" at the end of a turn. `does` = what of it is held against NO_WAY_BACK. */
export function heldWord(file: string, doing = "", does = doing): Held | null {
  const size = fs.statSync(file).size, fd = fs.openSync(file, "r");
  try {
    for (let n = 1 << 20; ; n *= 8) {
      const len = Math.min(n, size), buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      const held = heldIn(buf.toString("utf8"), file);
      if (held === undefined && len < size) continue;
      return held && !((held.why === "asked" || held.why === "guess") && goesOn(file, held.line, doing, does)) ? held : null; // a stop and a refused call stand until they write
    }
  } finally { fs.closeSync(fd); }
}
export const HELD_WHY: Record<Held["why"], string> = {
  guess: "this turn says it goes by a guess of what the person wants, and nothing is changed on a guess (Do 4)",
  asked: ASKED + " (Do 2)",
  stop: "the person said stop and has given no work since (Do 8)",
  refused: "the person refused a call or broke the turn off, and has said nothing since (Do 8)",
};
export const HELD_TIP = " Reading and measuring stay open. Put the question in the reply with your own proposal, end the turn there, and act on their answer. There is no flag for this.";
export const ASKED_TIP = " This is a reminder, not a lock: read what they typed yourself, here and in their other sessions. Words they typed already give this work" +
  " => run a call that only prints them, echo '\"<their words, verbatim>\"' (with the session's name when typed in another one), and make the same call again: it passes. The same line in your text counts too, but the host may store that text reworded. What the question names, and what nobody can take" +
  " back (a delete, a push, a deploy, a message out, a write to a database, a stop or a restart), passes only when the quoted words speak of that very thing. Nothing they typed covers it => leave that one thing alone, go on with the other work they gave, and end the turn" +
  " with the question as your last words; once they write, do what they say. Their \"tự làm theo đề xuất\" /" +
  " \"tự làm hết\" lets your own proposals go ahead. Reading and measuring stay open. There is no flag for this.";

/** All of the above as plain script, after the source of person-word.ts. */
export const heldWordSource = (): string => scriptOf({ YOU, GUESS, QUOTED, ASKED, WAITS_ON, WAITS_HEAD, REMINDS, GRANTS, ORDERS, NO_WAY_BACK, HELD_WHY, HELD_TIP, ASKED_TIP },
  { isStop, grants }, [guessIn, questionIn, sentencesOf, asksIn, replyClauses, goesOn, heldIn, heldWord]);
