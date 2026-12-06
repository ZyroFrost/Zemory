// Two laws judged in the reply at the end of a turn (asked by the person 05/12: every law gets a gate where a machine can
// judge it). Rule_Gate_11_VerifyClaims: a result stated as just obtained in a turn that ran nothing, and named no time it
// was measured at. Rule_Gate_95_DoItDontHandBack: the person told to run, open or press something the agent can do itself.
// Code blocks and quotes are mentions, not what the reply says.

export const prose = (s: string) => s.replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => !/^\s*>/.test(l));

// a result stated as obtained: "ran", "passed 18/18", "100/100 pass", "tests pass", "verified" (and the Vietnamese forms)
const CLAIM = /(đã (?:chạy|kiểm|test|đo)\b|đạt \d+\s*\/\s*\d+|\b\d+\s*\/\s*\d+\s*(?:đạt|pass)|\btests? (?:đạt|xanh|pass(?:ed)?)\b|xanh hết|\ball (?:tests )?(?:green|pass(?:ed)?)\b|\bverified\b)/iu;
// the claim names when or where it was measured: then it is a citation, not a fresh result
const CITED = /(lúc trước|hồi nãy|trước đó|lần trước|phiên trước|lượt trước|đo lúc|đo hôm|commit [0-9a-f]{7}|\bearlier\b|\bbefore\b|\blast (?:run|session|turn)\b)/iu;

/** null = nothing claimed without a run · string = the block reason. `calls` = the tool calls of this turn. */
export function replyUnverified(reply: string, calls: number): string | null {
  if (calls > 0) return null;
  const bad = prose(reply).filter((l) => CLAIM.test(l) && !CITED.test(l));
  if (!bad.length) return null;
  return "Rule_Gate_11_VerifyClaims: this reply states a result as just measured, but this turn ran nothing. Run the check " +
    "now, or say when and where it was measured (a commit, an earlier turn), then send it again:\n" +
    bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

// The person asked to do it: a request word before or after the verb ("please", "help me", "I need you to" and their
// Vietnamese forms), or an English "you can run". Measured 05/12 on 5589 texts of 30 sessions: the agent's own first-person
// word and a bare "you open ..." telling what happens both cried wolf, so neither counts.
const ACT = "(?:chạy|mở|bấm|nhấn|xoá|xóa|sửa|cài)";
export const HAND = new RegExp(`(?<![\\p{L}])(?:(?:anh|chị|bạn)\\s+(?:hãy|cứ|thử)\\s+${ACT}|(?:anh|chị|bạn)\\s+${ACT}\\s+(?:giúp|hộ|dùm|giùm)|(?<!không\\s)(?:cần|nhờ|mời)\\s+(?:anh|chị|bạn)\\s+(?:\\p{L}+\\s+)?${ACT})(?![\\p{L}])` +
  "|\\b(?:please|you (?:can|could|should|need to|may want to))\\s+(?:run|open|click|press|execute|delete|edit|install)\\b|\\brun the following\\b", "iu");
// a step only the person can take: their sign-in, a secret, an interactive login (the `! <command>` hint)
export const ONLY_THEM = /(đăng nhập|mật khẩu|mã otp|xác thực|password|passphrase|sign[ -]?in|log[ -]?in|\botp\b|2fa|\buac\b|quyền admin|`!\s)/iu;

// Rule_Gate_50_Git: a local commit is made without asking (06/12: the agent asked "Commit 25 file ... không?" and the person
// answered that the law says commit). A question line naming a commit; a line that also names a push or a delete asks about
// that (those do ask), and a line naming a commit hash reports one made.
export const COMMIT_ASK = /\bcommit/iu;
export const ASKING = /(?:(?<![\p{L}])(?:không|chưa|nhé|nha|chứ|hả|ko)\s*\?|\b(?:shall|should|may|can) (?:i|we)\b|\bwant me to\b|\bdo you want\b)/iu;
export const ASK_OK = /(\bpush|đẩy|(?<![\p{L}])x[oó][áa](?![\p{L}])|\bdelete\b|\b[0-9a-f]{7,40}\b)/iu;

/** null = no commit asked about · string = the block reason with the lines that ask. */
export function replyCommitAsk(reply: string): string | null {
  // a quoted question is a mention (06/12: a report quoting its own test line in double quotes was blocked)
  const own = (l: string) => l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, "");
  const bad = prose(reply).filter((l) => { const o = own(l); return COMMIT_ASK.test(o) && ASKING.test(o) && !ASK_OK.test(l); });
  if (!bad.length) return null;
  return "Rule_Gate_50_Git: this reply asks whether to commit. A local commit is made without asking: commit now, then say " +
    "it is done with its hash; only a push or a delete is asked about:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

/** null = no work handed back · string = the block reason with the lines that hand it back. */
export function replyHandback(reply: string): string | null {
  const bad = prose(reply).filter((l) => HAND.test(l) && !ONLY_THEM.test(l));
  if (!bad.length) return null;
  return "Rule_Gate_95_DoItDontHandBack: this reply hands work back to the person. Do it yourself and say it is done; a step " +
    "only the person can take (a sign-in, a secret) is one line with the fact:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}
