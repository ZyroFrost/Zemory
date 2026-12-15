// Skill downloads-triage at the end of a turn (07/12, a department repo, the person: "why are the files still outside, the law says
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

/** Every absolute path a command names, slashes forward: a quoted path may hold spaces, a bare one ends at a space. */
export function commandPaths(command: string, home = homedir()): string[] {
  const out: string[] = [];
  for (const m of command.matchAll(PATH_AT)) {
    const at = m.index ?? 0, q = command[at - 1], rest = command.slice(at);
    const end = q === '"' || q === "'" ? rest.indexOf(q) : rest.search(/[\s;|&<>()`"',]/);
    out.push((end < 0 ? rest : rest.slice(0, end)).replace(/\\/g, "/").replace(/\/+$/, "")
      .replace(/^\/([a-zA-Z])\//, "$1:/")
      .replace(/^(~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)\//i, home.replace(/\\/g, "/") + "/"));
  }
  return out;
}

const IN_DOWNLOADS = /\/downloads\/[^/]/i;
/** Every file under a Downloads folder that a command names. */
export function downloadsPaths(command: string, home = homedir()): string[] {
  return commandPaths(command, home).filter((p) => IN_DOWNLOADS.test(p) && !/[*?]/.test(p));
}

// a copy into a temp or scratch folder is a working copy (to read it), not a file given a home
const WORK_COPY = /\/(temp|tmp|scratch(pad)?)(\/|$)|\/_scratch_/i;
/** The command copies a Downloads file to a home: it names a path outside Downloads that is no temp or scratch folder. */
export function copiesHome(command: string, home = homedir()): boolean {
  const paths = commandPaths(command, home);
  return paths.some((p) => IN_DOWNLOADS.test(p)) && paths.some((p) => !IN_DOWNLOADS.test(p) && !WORK_COPY.test(p));
}

/**
 * A copy left in Downloads at the end of a turn. Asked to move ⇒ every copy counts. Not asked in those words ⇒ a copy to a
 * home still counts (08/12, Zemory: "still left in the profile" named no move and no Downloads, the file was copied to the profile
 * folder and left in Downloads, the person: "the rule is move, not copy").
 */
export function downloadsLeft(calls: { name: string; input: Record<string, unknown> }[], typed: string, home = homedir()): string | null {
  const asked = asksDownloadsMove(typed);
  const plain = strip(typed.normalize("NFC"));
  if (!asked && INTO.test(plain) && !FROM.test(plain)) return null; // asked to move files INTO Downloads
  const copied = calls.filter((c) => /^(Bash|PowerShell)$/.test(c.name)).map((c) => String(c.input.command ?? ""))
    .filter((cmd) => COPY.test(cmd) && (asked || copiesHome(cmd, home)));
  const left = [...new Set(copied.flatMap((cmd) => downloadsPaths(cmd, home)))].filter((p) => existsSync(p));
  if (!left.length) return null;
  const names = left.slice(0, 5).map((p) => p.slice(p.toLowerCase().lastIndexOf("/downloads/") + 1)).join(" · ");
  const what = asked ? "the person asked to move files out of Downloads; this turn copied them" : "this turn copied files from Downloads to their home";
  return `downloads-triage: ${what} and the Downloads copy is still there - ${names}` +
    `${left.length > 5 ? ` and ${left.length - 5} more` : ""}. A move is copy, hash equal, delete the source (skill downloads-triage, rule 1 ` +
    "and step 4): prove each copy by hash, then delete its Downloads copy (.allow-outside / .allow-delete, one per action); a file " +
    "kept there on purpose is named in the reply with why. A copy left behind is not a move.";
}
