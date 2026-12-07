// Skill downloads-triage at the end of a turn (07/12, Dept_OPS, the person: "why are the files still outside, the law says
// move them - did you break the law or did the law miss it"): asked to move files out of Downloads, the agent copied them
// home and left the Downloads copies; the skill says a move is copy, hash equal, delete the source, and no hook read the
// end of that turn.
import { existsSync } from "node:fs";
import { homedir } from "node:os";

// the Vietnamese words for move and for change both lose their marks to "doi": a word typed with marks is matched with them
const MOVE_MARKED = /(?<![\p{L}\p{N}])(dời|chuyển|move[sd]?|moving)(?![\p{L}\p{N}])/iu;
const MOVE_PLAIN = /\b(doi|chuyen|move[sd]?|moving)\b/i;
const DOWNLOAD = /\b(down ?loads?|donwloads?)\b/i;
const INTO = /\b(vao|sang|qua|into|to) (thu muc |folder |the )?(down ?loads?|donwloads?)\b/i;
const FROM = /\b(tu|trong|o|from|in|out of) (thu muc |folder |the )?(down ?loads?|donwloads?)\b/i;
const strip = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");

/** The person asked, this turn, to move files out of Downloads (not into it). */
export function asksDownloadsMove(typed: string): boolean {
  const t = typed.normalize("NFC"), plain = strip(t);
  if (!(MOVE_MARKED.test(t) || MOVE_PLAIN.test(t)) || !DOWNLOAD.test(t)) return false;
  return !INTO.test(plain) || FROM.test(plain);
}

// a command that copies; a move (mv, Move-Item) leaves no source behind and needs no word
const COPY = /(?:^|[\s;&|(])(?:cp|copy|copy-item|cpi|xcopy)(?=\s)|shutil\.copy|copyfile|cpsync|\[(?:system\.)?io\.file\]::copy/i;
// where a path starts: a drive, a git-bash drive, or the home folder as a shell names it - at the start of a word
const PATH_AT = /(?<![^\s"'=(])(?:[A-Za-z]:|\/[a-zA-Z](?=\/)|~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)[\\/]/gi;

/** Every file under a Downloads folder that a command names: a quoted path may hold spaces, a bare one ends at a space. */
export function downloadsPaths(command: string, home = homedir()): string[] {
  const out: string[] = [];
  for (const m of command.matchAll(PATH_AT)) {
    const at = m.index ?? 0, q = command[at - 1], rest = command.slice(at);
    const end = q === '"' || q === "'" ? rest.indexOf(q) : rest.search(/[\s;|&<>()`"',]/);
    const p = (end < 0 ? rest : rest.slice(0, end)).replace(/\\/g, "/").replace(/\/+$/, "")
      .replace(/^\/([a-zA-Z])\//, "$1:/")
      .replace(/^(~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)\//i, home.replace(/\\/g, "/") + "/");
    if (/\/downloads\/[^/]/i.test(p) && !/[*?]/.test(p)) out.push(p);
  }
  return out;
}

export function downloadsLeft(calls: { name: string; input: Record<string, unknown> }[], typed: string, home = homedir()): string | null {
  if (!asksDownloadsMove(typed)) return null;
  const copied = calls.filter((c) => /^(Bash|PowerShell)$/.test(c.name)).map((c) => String(c.input.command ?? "")).filter((cmd) => COPY.test(cmd));
  const left = [...new Set(copied.flatMap((cmd) => downloadsPaths(cmd, home)))].filter((p) => existsSync(p));
  if (!left.length) return null;
  const names = left.slice(0, 5).map((p) => p.slice(p.toLowerCase().lastIndexOf("/downloads/") + 1)).join(" · ");
  return `downloads-triage: the person asked to move files out of Downloads; this turn copied them and the Downloads copy is still there - ${names}` +
    `${left.length > 5 ? ` and ${left.length - 5} more` : ""}. A move is copy, hash equal, delete the source (skill downloads-triage, rule 1 ` +
    "and step 4): prove each copy by hash, then delete its Downloads copy (.allow-outside / .allow-delete, one per action); a file " +
    "kept there on purpose is named in the reply with why. A copy left behind is not a move.";
}
