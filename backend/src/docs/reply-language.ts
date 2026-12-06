// Rule_Gate_96_ReplyLanguage in what the agent SAYS, judged at the end of a turn (asked by the person 05/12: a gate, not only
// a reminder): a person who writes Vietnamese gets a Vietnamese reply. A word is Vietnamese when it carries a Vietnamese letter;
// code, quotes, paths and links are not prose. Another session's message in the transcript is not the person's words.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { typedLine, typedThisTurn } from "./turn-evidence.js";

const VI_LETTER = /[À-ỹ]/;
// English glue words: real English prose always holds some; a Vietnamese line of plain words and tech nouns ("Xem script test
// trong package.json") holds none (06/12: the call hook blocked one as English)
const EN_GLUE = new Set("the a an to of and or is are was were be been in on at for with from by as this that these those it its not no so but if then than into now will would can could should does do did has have had which what when where who all each there here".split(" "));
const PEER = /<cross-session-message[\s\S]*?(<\/cross-session-message>|$)/g;

/** The words of prose in a text: code blocks, inline code, quoted lines, links and paths taken out. */
function proseWords(s: string): string[] {
  return s.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ").replace(/^\s*>.*$/gm, " ")
    .replace(/https?:\/\/\S+|[\w.-]*[\\/][\w./\\-]+/g, " ").split(/[^\p{L}]+/u).filter((w) => w.length > 1);
}

/** null = the reply is in the person's language · string = the block reason (the person writes Vietnamese, the reply is English). */
export function replyLanguage(reply: string, said: string): string | null {
  const theirs = proseWords(said), words = proseWords(reply);
  if (theirs.filter((w) => VI_LETTER.test(w)).length < 2 || words.length < 30) return null;
  if (words.filter((w) => VI_LETTER.test(w)).length / words.length >= 0.15) return null;
  if (words.filter((w) => EN_GLUE.has(w.toLowerCase())).length < 2) return null; // plain Vietnamese among tech nouns
  return "Rule_Gate_96_ReplyLanguage: the person writes Vietnamese and this reply is in English. Rewrite the whole reply in " +
    "Vietnamese and send it again; code, names, commit messages and CLI output stay English.";
}

/** The person's own last words: this turn's typed text without another session's message, else the last such line in the
 *  file's last 1 MB (a turn woken by a peer holds no words of the person). */
export function personWords(path: string, typed: string): string {
  const own = typed.replace(PEER, "").trim();
  if (own) return own;
  const fd = openSync(path, "r");
  try {
    const size = fstatSync(fd).size, n = Math.min(size, 1024 * 1024), buf = Buffer.alloc(n);
    readSync(fd, buf, 0, n, size - n);
    const lines = buf.toString("utf8").split("\n").filter(typedLine);
    for (let i = lines.length - 1; i >= 0; i--) {
      const t = typedThisTurn(lines[i]).replace(PEER, "").trim();
      if (t) return t;
    }
    return "";
  } finally {
    closeSync(fd);
  }
}
