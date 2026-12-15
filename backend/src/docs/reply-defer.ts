// Rule_Gate_100_NoDeferral in what the agent SAYS - cut from turn-evidence.ts (07/12, Rule_Gate_101: it reached 300 lines).
import { KHO_QUOTED } from "./turn-evidence.js";

// Rule 100 in what the agent SAYS: given work moved to a later time on the agent's own (the requester complained about it
// more than twenty times, 04/10-27/11, most in the warehouse repo: "why always wait for the night"). Future times only: "last night"
// is a report, not a deferral.
// 04/12 audit: "phiên sau", "lần chạy sau", "next run" and a clock time ("để 22h chạy") passed
// 07/12, measured on 363 real replies of this machine: the plural form (the later runs) reported runs already made in 66 of
// the 70 with no preposition before it, and a following "after"/"then" orders two events; the plural is a deferral only
// after a preposition of time or before the future marker (three false blocks in one session, all reports).
export const DEFER_VI = /(?<![\p{L}])(tối nay|đêm nay|khuya nay|sáng mai|ngày mai|để mai|mai (?:làm|chạy|kiểm|đo|xem)|qua đêm|lượt đêm|chạy đêm|làm đêm|ngoài giờ|đợi (?:tới )?(?:tối|đêm)|chờ (?:tới )?(?:tối|đêm|sáng mai)|phiên sau|(?<!(?:các|những|mọi) )(?:lượt (?:chạy )?|lần chạy )sau(?! (?:khi|đó)(?![\p{L}]))|(?:ở|để|cho|vào|tới|đến|chờ|đợi) (?:các|những|mọi) (?:lượt (?:chạy )?|lần chạy )sau|(?:các|những|mọi) (?:lượt (?:chạy )?|lần chạy )sau sẽ|hôm sau|(?:để|đợi|chờ) (?:đến |tới )?(?:lúc )?\d{1,2}(?:h\d{0,2}|:\d{2}))(?![\p{L}])/iu;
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
  const prose = reply.replace(/```[\s\S]*?```/g, "");
  const bad = prose.split("\n").filter((l) => {
    const s = l.replace(KHO_QUOTED, "");
    return DEFER_VI.test(s) || DEFER_EN.test(s);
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
