// Rule_Gate_79_HarnessEdit Do 5 (the person 24/12, "ok duyệt cả 2"): the agent that writes "you approved / gave me / settled this" quotes the
// words they typed in the same line. An app repo, 23/12: the agent wrote "Bạn đã giao cho mình chọn, nên mình làm luôn" while its question was still
// open, and the person had said nothing. A quote counts when the person typed it in this session, in one relayed into it, or in the session the
// line names; whether those words approve that very thing is for the person to read, the machine judges no meaning.
import fs from "node:fs";
import { B, E, scriptOf, talkOf } from "./person-word.js";
import { SESSION_NAME, flatOf, holdsQuote, quotesOf, relaysOf, typedAt } from "./relayed-word.js";

const WHO = "(?:bạn|anh|chị|user|người dùng)", GAVE = "(?:duyệt|giao|chốt|đồng ý|cho phép|gật(?: đầu)?)";
/** a sentence that says the person approved, gave or settled something */
export const CLAIMED = new RegExp([
  B + WHO + " (?:(?:cũng|đều) )?(?:đã|vừa(?: mới)?)(?: (?:cũng|đều|từng))? " + GAVE + E,
  B + WHO + " " + GAVE + " rồi(?=\\s*(?:[.,;:!)]|$))",
  B + "đã (?:được )?" + WHO + " " + GAVE + E,
  "\\b(?:you|the user)(?:'ve| have| had)?(?: already| just)? (?:approved|agreed to|authori[sz]ed|signed off|gave (?:me )?(?:the go-ahead|permission|approval))\\b",
].join("|"), "iu");
/** no claim: denied, a condition, a rule about approvals in general */
export const UNCLAIMED = new RegExp(B + "(?:chưa|không|ko|chẳng|nếu|khi|lúc|sau khi|trừ khi|phải|cần|if|when|unless|until|once|not|never)" + E, "iu");

/** what follows the claim makes it a question about it: "bạn đã duyệt … chưa", "bạn đã chốt gì"; so does what stands before: "cái nào bạn đã duyệt" */
export const ASKS_IT = new RegExp("^(?: (?:gì|nào|đâu|những gì))" + E + "|" + B + "chưa(?: nữa)?[\\s\\p{P}]*$|^\\s*(?:chưa|không|ko)" + E, "iu");
export const WHICH = new RegExp(B + "(?:nào|gì|đâu)\\s*$", "iu");

/** a line about lines of that kind ("93 dòng nói bạn đã duyệt") tells of the words, it claims nothing (24/12: the report of this very check was blocked) */
export const TELLS = new RegExp(B + "(?:dòng|câu|chữ|đoạn|lines?|sentences?)(?: nào)? (?:nói|viết|ghi|bảo|that says?|saying)(?: rằng| là)?\\s*$", "iu");

/** What the person picked in a question dialog of the host. */
export function pickedIn(file: string): string[] {
  const out: string[] = [];
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.includes('"answers":{') || !line.includes('"tool_result"')) continue;
    try { const o = JSON.parse(line); if (!o.isSidechain) out.push(...Object.values((o.toolUseResult && o.toolUseResult.answers) || {}).map(String)); } catch { /* a cut line */ }
  }
  return out;
}

/** The lines of a reply that claim the person's approval; a question, a quoted sentence and a code block claim nothing. */
export function claimsIn(reply: string): string[] {
  const bare = (l: string): string => l.replace(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»|`[^`\n]*`/g, " ").replace(/\*\*|__/g, "");
  return reply.normalize("NFC").replace(/```[\s\S]*?```/g, "").split("\n").filter((l) => !/^\s*>/.test(l) && bare(l).split(/(?<=[.!?;:])\s+/).some((s) => {
    const m = CLAIMED.exec(s);
    return m !== null && !/\?[\s*_)]*$/.test(s) && !ASKS_IT.test(s.slice(m.index + m[0].length)) && !WHICH.test(s.slice(0, m.index)) && !TELLS.test(s.slice(0, m.index)) && !UNCLAIMED.test(s.slice(0, m.index).split(",").pop() || "");
  }));
}

/** null = every claim quotes words the person typed · string = the block reason with the lines that do not. */
export function replyClaimsWord(reply: string, file: string): string | null {
  const claims = claimsIn(reply);
  if (!claims.length || !file || !fs.existsSync(file)) return null;
  let here: string[] | null = null, relays: string[] | null = null;
  const bad = claims.filter((l) => {
    const quotes = quotesOf(l);
    if (!quotes.length) return true;
    const holds = holdsQuote(quotes);
    here = here || [...talkOf(file).map((t) => t.typed), ...pickedIn(file)];
    if (here.some(holds)) return false;
    // only the sessions this line names, and those named by a relayed text that carries the quote: reading them all took 13 s on a long session
    relays = relays || relaysOf(file);
    const names = [l, ...relays.filter((r) => quotes.some((q) => flatOf(r).includes(flatOf(q))))].flatMap((t) => t.match(SESSION_NAME) || []);
    return ![...new Set(names)].slice(0, 6).some((name) => typedAt(name, quotes, file).length > 0);
  });
  if (!bad.length) return null;
  return "Rule_Gate_79_HarnessEdit: this line says the person approved, gave or settled something, and quotes no words they typed (Do 5). Find their words " +
    "(this session, or `zemory memory search`) and quote them in the same line in double quotes, with the session's name when typed in another one. No such words ⇒ they " +
    "have not approved: take the claim back, ask, and wait. A question still open is not an answer:\n" + bad.slice(0, 3).map((l) => "  " + l.trim().slice(0, 110)).join("\n");
}

/** All of the above as plain script, after the sources of person-word.ts and relayed-word.ts. */
export const claimedWordSource = (): string => scriptOf({ CLAIMED, UNCLAIMED, ASKS_IT, WHICH, TELLS }, {}, [pickedIn, claimsIn, replyClaimsWord]);
