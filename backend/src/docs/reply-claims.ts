// Two laws judged in the reply at the end of a turn (asked by the person 05/12: every law gets a gate where a machine can
// judge it). Rule_Gate_11_VerifyClaims: a result stated as just obtained in a turn that ran nothing, and named no time it
// was measured at. Rule_Gate_95_DoItDontHandBack: the person told to run, open or press something the agent can do itself.
// Code blocks and quotes are mentions, not what the reply says.

export const prose = (s: string) => s.replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => !/^\s*>/.test(l));

// a result stated as obtained: "ran", "passed 18/18", "100/100 pass", "tests pass", "verified" (and the Vietnamese forms)
const CLAIM = /(đã (?:chạy|kiểm|test|đo)\b|đạt \d+\s*\/\s*\d+|\b\d+\s*\/\s*\d+\s*(?:đạt|pass)|\btests? (?:đạt|xanh|pass(?:ed)?)\b|xanh hết|\ball (?:tests )?(?:green|pass(?:ed)?)\b|\bverified\b)/iu;
// the claim names when or where it was measured: then it is a citation, not a fresh result
const CITED = /(lúc trước|hồi nãy|trước đó|lần trước|phiên trước|lượt trước|đo lúc|đo hôm|commit [0-9a-f]{7}|\bearlier\b|\bbefore\b|\blast (?:run|session|turn)\b)/iu;

// a test result stated as a count ("18/18 pass"): the count must be in what the turn showed
const COUNT = /(?:đạt (\d+)\s*\/\s*\d+|\b(\d+)\s*\/\s*\d+\s*(?:test|ca|bài)?\s*(?:đạt|pass|xanh))/iu;

/** null = nothing claimed without a run · string = the block reason. `calls` = the tool calls of this turn; `seen` = what the
 *  turn showed the agent (22/12: one unrelated call was enough to let "18/18 pass" through). */
export function replyUnverified(reply: string, calls: number, seen?: string): string | null {
  const claims = prose(reply).filter((l) => CLAIM.test(l) && !CITED.test(l));
  if (calls > 0) {
    const absent = seen === undefined ? [] : claims.filter((l) => {
      const m = COUNT.exec(l), n = m ? m[1] ?? m[2] : "";
      return n !== "" && !new RegExp(`(?<!\\d)${n}(?!\\d)`).test(seen);
    });
    if (!absent.length) return null;
    return "Rule_Gate_11_VerifyClaims: this reply states a test count that nothing of this turn showed. Run the check and give its " +
      "own numbers, or say when and where it was measured:\n" + absent.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
  }
  const bad = claims;
  if (!bad.length) return null;
  return "Rule_Gate_11_VerifyClaims: this reply states a result as just measured, but this turn ran nothing. Run the check " +
    "now, or say when and where it was measured (a commit, an earlier turn), then send it again:\n" +
    bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

// Rule_Gate_11_VerifyClaims Do 11: data called complete after only a count. The same patterns as the guard hook
// docs_template/_Store/01_LAW/_Rule/02_Work/Rule_Gate_11_VerifyClaims/hook_complete.cjs (that one judges the line before the
// next call; this one the reply that ends the turn, which no later call shows the guard). Measured 18/12 in a department repo:
// "Kỳ T11: DW đã nạp đủ 6.912 dòng" after a COUNT(*) only - the month's cost of goods was 19 million against 17.9 billion.
// Kept equal to the hook (measured 18/12 on the replies of the 150 newest sessions: 555 -> 118 lines, the rest real claims).
export const COMPLETE = new RegExp([
  "(?<![\\p{L}])(?:dữ liệu|số liệu|dòng|kỳ t?\\d{1,2}|tháng \\d{1,2}|fact_\\w+|dw|p&l|pnl)(?![\\p{L}])[^.,;:\\n?]{0,15}?(?<!chưa |không |ko |chẳng )(?:vẫn )?(?:đã )?(?:nạp )?(?:đủ|không thiếu|ko thiếu)(?![\\p{L}])",
  "(?<![\\p{L}])(?<!chưa |không |ko )(?:đã )?nạp đủ(?![\\p{L}])",
  "\\bdata (?:is )?(?:complete|fully loaded)\\b",
].join("|"), "iu");
// a value comparison: a sum or an average of a measure, in a shell command or in the code a file write holds; a description,
// a ledger line or a `git diff` is the agent's own words, not a comparison
export const VALUES = /\b(?:sum|avg)\s*\(|\.sum\(|\bgroupby\(|values_collapsed/i;
const CODE_FILE = /\.(?:py|sql|js|mjs|cjs|ts|ps1)$/i;
export function compared(name: string, input: Record<string, unknown>): boolean {
  const i = input ?? {};
  if (/^(?:Bash|PowerShell)$/.test(String(name ?? ""))) return VALUES.test(String(i.command ?? ""));
  if (/^(?:Write|Edit|MultiEdit)$/.test(String(name ?? "")) && CODE_FILE.test(String(i.file_path ?? ""))) {
    const edits = Array.isArray(i.edits) ? (i.edits as Array<{ new_string?: unknown }>).map((e) => e?.new_string) : [];
    return VALUES.test([i.content, i.new_string, ...edits].join("\n"));
  }
  return false;
}

/** null = no completeness claimed without a value comparison · string = the block reason. */
export function replyIncomplete(reply: string, calls: Array<{ name: string; input: Record<string, unknown> }>): string | null {
  const bad = prose(reply).map((l) => l.replace(/`[^`\n]*`/g, " ").replace(/"[^"\n]*"/g, " ").replace(/\u201c[^\u201d\n]*\u201d/g, " "))
    .filter((l) => COMPLETE.test(l));
  if (!bad.length) return null;
  if (calls.some((c) => compared(c.name, c.input))) return null;
  return "Rule_Gate_11_VerifyClaims: this reply calls the data complete, but no tool call of this turn compared its VALUES " +
    "(a count of rows proves the shape only). Sum every measure of the period and set it beside the previous periods or a " +
    "second source, name what fell to zero or far from its level, then send it again:\n" +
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

// Rule_Gate_50_Git: a local commit is made without asking (06/12: the agent asked "Commit 25 files ... shall I?" and the person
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

// Rule_Gate_04_ScratchFiles Do 7: what the agent made to work is deleted by the agent, never asked about. A line that names scratch, a delete
// and an ask; one that says whose else it is, or that nothing is asked, passes. The names are read with the code marks left on: a scratch
// path mostly stands inside them.
export const TEMP_THING = /(?<![\p{L}])(?:file|tệp|thư mục|folder|đồ|bản) tạm(?! ứng)(?![\p{L}])|_scratch_|\bscratchpad\b|\bscratch (?:file|folder)|\btemp(?:orary)? (?:file|folder|director)/iu;
export const TEMP_DEL = /(?<![\p{L}])(?:x[oó][áa]|dọn)(?![\p{L}])|\b(?:delete|remove|clean up)\b/iu;
export const TEMP_WAITS = /(?<![\p{L}])(?:bạn|anh|chị|anh\/chị) (?:phải |có |mới )?(?:cho phép|đồng ý|duyệt|gật)(?![\p{L}])/iu;
export const TEMP_THEIRS = /(?<![\p{L}])của (?:bạn|anh|chị|phiên|repo|máy|người|phòng|ai)(?![\p{L}])|(?:không|chưa) (?:phải|rõ|biết|chắc)(?![\p{L}])|(?:không|khỏi|ko) (?:(?:cần |phải )?(?:hỏi|xin)|cần (?:bạn|anh|chị))(?![\p{L}])|(?<![\p{L}])tự (?:x[oó][áa]|dọn)|\b(?:not mine|another session|without asking)\b/iu;

/** null = no scratch asked about · string = the block reason with the lines that ask. */
export function replyTempAsk(reply: string): string | null {
  const said = (l: string) => l.replace(/"[^"\n]*"|\u201c[^\u201d\n]*\u201d/g, "");
  const bad = prose(reply).filter((l) => {
    const o = said(l), words = o.replace(/`[^`\n]*`/g, "");
    return TEMP_THING.test(o) && TEMP_DEL.test(words) && (ASKING.test(words.replace(/ (?:bạn|anh|chị)(?=\s*\?)/giu, "")) || TEMP_WAITS.test(words)) && !TEMP_THEIRS.test(words);
  });
  if (!bad.length) return null;
  return "Rule_Gate_04_ScratchFiles: this reply asks whether to delete a scratch file. What the agent made to work is deleted by the agent " +
    "without asking: delete it now, by its absolute path, and say it is done. Someone else made it, or it is not known who ⇒ say so, then ask:\n" +
    bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

// Rule_Gate_50_Git Do 7: in a repo with no git remote there is nothing to push to, so a report never speaks of it.
const PUSH_WORD = /\bgit push\b|\b(?:un)?push(?:ed|ing)?\b(?! notification)|(?<![\p{L}])đẩy (?:lên )?(?:git|github|remote|origin)(?![\p{L}])/iu;

/** null = a repo with a remote, or no push spoken of · string = the block reason. `typed` = the person's words of this turn. */
export function replyPushNoRemote(reply: string, hasRemote: boolean, typed = ""): string | null {
  if (hasRemote || PUSH_WORD.test(typed)) return null;
  const own = (l: string) => l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, "");
  const bad = prose(reply).filter((l) => PUSH_WORD.test(own(l)));
  if (!bad.length) return null;
  return "Rule_Gate_50_Git: this repo has no git remote, so a push is never mentioned or asked about; its backup goes through " +
    "zemory. Send the reply again without it:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

// Rule_Gate_95, the end of a reply: the agent stops to wait for the person instead of doing the work. Measured 07/12 on 14 days
// of GM: 368 replies ended waiting (delete/push/money left out); the person's next words were a go-ahead or a complaint 133
// times ("ok do it", "why not just do it") - an ask that was not needed. A real decision is also asked this way, so the Stop hook
// blocks it once: the second reply passes, and a question that names what only the person decides passes the first time.
const P = "(?:anh|chị|bạn|anh/chị)", I = "(?:tôi|mình|em)";
export const WAITS = new RegExp([
  `(?:${I} )?(?:vẫn |đang )?(?:chờ|đợi) ${P} (?:quyết|trả lời|duyệt|chọn|gật|cho phép|đồng ý|nói|gõ)`,
  `cho (?:tới|đến) khi ${P} (?:trả lời|quyết|duyệt|gõ|nói|cho)`,
  `${P} (?:đồng ý|gật|duyệt|cho phép|chọn xong) (?:thì|là) ${I}`,
  `${P} (?:có )?muốn (?:thì|là) ${I}`, // 07/12: "If you want, I'll get started right away" - an offer that waits all the same
  `${P} (?:có )?muốn ${I}[^?\\n]{0,90}(?:không|chứ|nhé)\\s*\\?`,
  `${P} (?:có )?cho ${I}?[^?\\n]{0,90}không\\s*\\?`,
  `${I} (?:làm|chạy|sửa|ghi|dời|bắt đầu|tiếp tục|làm tiếp|deploy|gửi|nhắn)[^?\\n]{0,90}(?:nhé|không)\\s*\\?`,
  `\\b(?:shall i|should i|want me to|do you want me to)\\b`,
].join("|"), "iu");
// what only the person decides: a delete, a push, money, a secret, two items that compete, a fact that is missing, and a
// new item for the TODO ledger (Rule_Gate_38: it enters only once approved - 07/12, the door would have blocked that ask), and
// more sessions at once (skill session-launch: spare RAM lets the agent propose more windows, only the person says yes - 07/12)
// 12/12 (plan/38 §10): an ask another law demands - a deploy, a write outside the repo, HS, a law or a shared skill, a plan,
// a DW/DB write, a restart, a tunnel, an install - is a decision of the person too; measured: 50 of 100 blocks were these
export const ONLY_THEIRS = /(deploy|phát hành|ra ngoài repo|ngoài repo|\bHS\b|harness|(?:sửa|đổi|thêm|viết) (?:luật|skill|hiến pháp)|skill dùng chung|bộ gốc|\bplan\b|AGENTS\.md|\bDW\b|\bDB\b|database|tạo bảng|ghi bảng|DDL|khởi động lại|restart|daemon|server|máy chủ|[a-z0-9]+-dev\b|publish|chuyển file|tải .{0,40} về|dọn|tắt (?:cả )?(?:hai )?bản|đường hầm|tunnel|cài đặt|gỡ cài|xo[áa]|\bdelete\b|push|đẩy lên|force|tiền|mua |chi phí|token|mật khẩu|bí mật|secret|việc nào trước|tranh nhau|thiếu (?:dữ kiện|thông tin|số)|chưa biết|không biết .{0,30}(?:nào|đâu)|\bTODO\b|sổ việc|(?:thêm|mở) (?:\d+ )?(?:cửa sổ|phiên|session)|song song|cùng lúc)/iu;

// 22/12: a thing named (DW, HS, a plan, a server) let through asks for work that changes nothing there - reading, measuring,
// drafting, telling another session. The name exempts the ask only when the work asked about is not one of these.
const NAMED = /(ra ngoài repo|ngoài repo|\bHS\b|harness|bộ gốc|\bplan\b|AGENTS\.md|\bDW\b|\bDB\b|database|daemon|server|máy chủ|[a-z0-9]+-dev\b)/giu;
const HARMLESS = /(?<![\p{L}])(?:tôi|mình|em)\s+(?:(?:đi|thử|vào|sẽ)\s+)?(?:đọc|xem|coi|kiểm|đo|soi|dò|tra|liệt kê|soạn|nhắn|báo)(?![\p{L}])/iu;
const theirs = (l: string): boolean => ONLY_THEIRS.test(HARMLESS.test(l) ? l.replace(NAMED, " ") : l);

// 23/12: a question about what the person MEANT (which of two, what a word stands for) is what Rule_Keys_08_ClarifyFirst demands. This door
// stopped the replies that asked it and so pushed the agent to guess; an ask another law demands passes.
export const CLARIFIES = /(?<![\p{L}])(?:chưa|không|ko) (?:rõ|chắc|hiểu)(?![\p{L}])|(?<![\p{L}])ý (?:của )?(?:bạn|anh|chị)(?![\p{L}])|(?<![\p{L}])(?:nào|gì|đâu|hay)(?![\p{L}])[^?\n]*\?|\b(?:unclear|did you mean|which)\b/iu;

// 24/12: a reply that asks for their approval waits rightly. An app repo, 23/12: a line that goes ahead once they agree
// was sent
// back, and the agent changed a settled design before the person had answered.
export const APPROVAL = /(?<![\p{L}])(?:đồng ý|duyệt|gật(?: đầu)?|cho phép|xin phép)(?![\p{L}])|\b(?:approv(?:e|al)|agree)\b/iu;

/** null = the reply does not end waiting for the person · string = the block reason. Only the reply's last lines are read. */
export function replyWaits(reply: string): string | null {
  const own = (l: string) => l.replace(/"[^"\n]*"|“[^”\n]*”|`[^`\n]*`/g, "");
  const tail = prose(reply).filter((l) => l.trim()).slice(-4);
  // a reminder of a question already asked passed the door when it was asked (plan/38 §10: 32 of 100 blocks were reminders)
  const reminder = (l: string) => /(?:^|[^\p{L}])(?:vẫn|còn) (?:đang )?(?:chờ|đợi|cần)(?![\p{L}])/iu.test(l);
  if (tail.some((l) => CLARIFIES.test(own(l)) || (WAITS.test(own(l)) && APPROVAL.test(own(l))))) return null;
  const bad = tail.filter((l) => WAITS.test(own(l)) && !theirs(l) && !reminder(l));
  if (!bad.length) return null;
  return "Rule_Gate_95_DoItDontHandBack: this reply ends by waiting for the person. Work the person's words already cover is " +
    "done now, not asked about; keep the question only for what only they decide (a delete, a push, money, two items that " +
    "compete, a missing fact) or approve, and name which, then send it again. A question they have not answered is still open: never " +
    "take it as answered and never do what it asks about:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

/** null = no work handed back · string = the block reason with the lines that hand it back. */
export function replyHandback(reply: string): string | null {
  const bad = prose(reply).filter((l) => HAND.test(l) && !ONLY_THEM.test(l));
  if (!bad.length) return null;
  return "Rule_Gate_95_DoItDontHandBack: this reply hands work back to the person. Do it yourself and say it is done; a step " +
    "only the person can take (a sign-in, a secret) is one line with the fact:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}
