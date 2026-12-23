// Rule_Gate_100_NoDeferral in what the agent SAYS - cut from turn-evidence.ts (07/12, Rule_Gate_101: it reached 300 lines).
import { KHO_QUOTED } from "./turn-evidence.js";

// Rule 100 in what the agent SAYS: given work moved to a later time on the agent's own (the requester complained about it
// more than twenty times, 04/10-27/11, most in the warehouse repo: "why always wait for the night"). Future times only: "last night"
// is a report, not a deferral.
// 04/12 audit: "phiên sau", "lần chạy sau", "next run" and a clock time ("để 22h chạy") passed.
// 23/12, every line it blocked 14/12-22/12 read one by one: 17 of 135 were deferrals. The rest: "chờ tối đa 60 phút" (at most), pay for
// "ngoài giờ", reports of runs ("the next run was green"), and the handover the person had just asked for by closing the session.
/** A named hour: the work stands there whoever speaks ("the real run is at 03:20 đêm nay" - "do it now, why tomorrow morning"). */
export const DEFER_VI = /(?<![\p{L}])(?:tối nay|đêm nay|khuya nay|sáng mai|ngày mai|để mai|mai (?:làm|chạy|kiểm|đo|xem)|làm đêm|chạy đêm|(?:đợi|chờ) (?:tới |đến )?(?:(?:tối|đêm)(?! (?:đa|thiểu)(?![\p{L}]))|sáng mai)|(?:để|đợi|chờ) (?:đến |tới )?(?:lúc )?\d{1,2}(?:h\d{0,2}|:\d{2})|(?:các|những|mọi) (?:lượt (?:chạy )?|lần chạy )sau sẽ)(?![\p{L}])/iu;
/** The next session, run or day, the night, after hours: words that mostly tell about runs. They move work only when the line sends
 *  it there ("để ... phiên sau") or says what will be done there ("lượt sau mới đo lại"); "so that the next one can ..." sends nothing. */
export const DEFER_NEXT = /(?<![\p{L}])(?:(?:để|dời|hẹn|hoãn|gác|đẩy|chuyển|đợi|chờ|sang|vào|cho(?=[^.;:,()]* (?:phiên sau|qua đêm)))(?: [^\s.;:,()"]+){0,4} (?:(?:phiên|lượt(?: chạy)?|lần chạy|hôm) sau|qua đêm|lượt đêm|ngoài giờ)(?! (?:khi|đó|lần|mỗi|không|khỏi|cũng|biết|tìm|thấy|hiểu|đỡ|dùng|làm đúng|dựng lại)(?![\p{L}]))|(?:tôi|mình|em)(?: [^\s.;:,()"]+){1,5} (?:ở|vào) (?:phiên|lượt(?: chạy)?|lần chạy) sau|(?:phiên|lượt(?: chạy)?|lần chạy|hôm) sau(?! (?:khi|đó|lần|mỗi)(?![\p{L}]))(?: [^\s.;:,()"]+){0,2} (?:sẽ|phải|cần|làm(?! (?:đúng|theo))|dời|bắt đầu|(?:chạy|kiểm|đo|nạp) lại|mới (?:làm|chạy|kiểm|đo))|(?:chạy|làm|deploy|nạp|kiểm|đo|sửa)(?: lại)? ngoài giờ)(?![\p{L}])/iu;
/** Work already done, told in the evening it was done ("phần tôi sửa tối nay"). */
export const DEFER_PAST = /(?<!(?<![\p{L}])sẽ [^.;:,()|]{0,30})(?<![\p{L}])(?:xong|commit|(?:đã|phần|mã)(?: (?!lịch|hẹn|để|sẽ|còn|lại)[^\s.;:,()|]+){1,4}) (?:tối nay|đêm nay)(?![\p{L}])/giu;
/** The person asked for the session to be closed, or the close ran in this turn: what it leaves for the next session is its own job. */
export const CLOSING = /session-close|(?:chot|dong|doi|docs?|note) (?:lai |luon |het )?(?:phien|session|so|case|repo)|ghi so|note lai|docs lai|tong ket lai|(?:het|can) (?:context|ngu canh)/i;
export const DEFER_EN = /\b(tonight|overnight|tomorrow|after hours|off-hours|next (?:session|run|turn)|later today)\b/i;
/** The requester's own words that set a time: then the time is theirs, not the agent's deferral. Whole words only: "email"
 *  holds "mai" and let every deferral through (04/12). */
export const NAMES_TIME = /(?<![\p{L}\d])(đêm|tối|khuya|mai|ngoài giờ|night|tonight|tomorrow|after hours|\d{1,2}(?:h\d{0,2}|:\d{2}))(?![\p{L}])/iu;

/** The person only ASKED what is left (07/12: "so what work is left"): no work was given, so none is to be done. The block told
 *  the agent to "go on with the work" and it made four commits nobody asked for ("I only asked what needs doing"). */
export const ASKS_LEFT = /(còn (?:gì|việc gì|việc nào|gì nữa)(?: (?:làm|cần làm))?|việc gì (?:làm|cần làm|nữa)|cần làm gì|làm gì (?:nữa|tiếp)|what(?:'s| is) left|anything (?:left|else) to do)/iu;

/** null = the reply moves nothing to later · string = the block reason with the lines that do (code and quotes are mentions). */
export function replyDeferral(reply: string, typed = ""): string | null {
  if (typed && NAMES_TIME.test(typed)) return null;
  const closing = CLOSING.test(typed.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d"));
  const prose = reply.replace(/```[\s\S]*?```/g, "");
  const bad = prose.split("\n").filter((l) => {
    let s = l.replace(KHO_QUOTED, "").replace(DEFER_PAST, "");
    if (/(?:bạn|anh|chị)(?: đã)? dặn|như (?:bạn|anh|chị|anh\/chị)(?: đã)? (?:nói|yêu cầu|chốt)/iu.test(s)) return false; // their own earlier word, told back
    if (closing) s = s.replace(/phiên sau|next session/giu, "");
    return DEFER_VI.test(s) || DEFER_NEXT.test(s) || DEFER_EN.test(s);
  });
  if (!bad.length) return null;
  if (typed && ASKS_LEFT.test(typed))
    return "Rule_Gate_100_NoDeferral: the person only asked what is left - no work was given, so do NONE of it now. Rewrite the " +
      "reply as the list alone, without a time for any item (no \"next turn\", no \"tomorrow\"), and end the turn:\n" +
      bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
  return "Rule_Gate_100_NoDeferral: this reply moves given work to a later time (tonight · overnight · tomorrow · the next run) on " +
    "the agent's own. Do it now, as a loop - run, measure, fix, run again - until it is measured done; a long run starts now in " +
    "the background and is watched; a real blocker is one line with its measurement, never a date. Only the requester names a " +
    "later time. Rewrite the reply and go on with the work:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}
