/**
 * Rule_Gate_106_ResumeUnclosed - is a session closed, and which one of a repo is waiting to be? One judge for two doors: the
 * session latch (an agent that launches a session; the source of `workNotClosed` is put into the generated guard file as it is) and
 * the SessionStart hook (a session the person opened by hand).
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";

/**
 * The work a transcript holds that no close covers: null = nothing to close (nothing was changed, or it was closed or written
 * down and nothing was changed after that). A run with no person in it (`claude -p`) has no session to come back to.
 * Closed: harness-session-close ran, or `zemory next` measured the close complete. Written down: `05_CHANGES.md` was edited, or committed through the shell. Work: a file edit, or a
 * commit made through the shell (most edits are made there); the agent's own scratch and a commit of harness copies are none.
 * Measured 23/12: a session with its ledger committed and the tree clean was sent back to for two notes in its scratch folder.
 * Only work done since the rule began counts (22/12: only from now on, not the old sessions): a session whose work
 * is older is never reopened just to be closed. The time is the line's own, so a touched file does not bring an old session back.
 * Plain JavaScript on purpose, with no outside name: its text is copied into the guard.
 */
export function workNotClosed(text: string): { edits: number; closedBefore: boolean; last: string[] } | null {
  const since = Date.parse("2026-12-22T10:30:00Z"); // 17:30 local, the moment it was said
  const scratch = /[\\/](temp|tmp|scratchpad)[\\/]|_scratch_/i, ledger = /05_CHANGES\.md/;
  const git = /(^|[\n;&|({])\s*((do|then|else)\s+)?(timeout\s+\d+\s+)?git\s+(-C\s+("[^"]*"|\S+)\s+)?(add|commit)\b[^\n;]*/g;
  let done: string[] = [], closed = false, quiet = false, person = false, closing = false, next = "";
  // 28/12: a word typed in the middle of a close made the books it still wrote look like new work. While a close is under way the books are
  // no work: from its start until it is measured complete or something else is changed. A plan written after that is new work.
  const book = /(^|[\\/])(docs[\\/](agent[\\/]04_TODO\.md|plan[\\/]|archive[\\/])|tasks[\\/][^\\/\s]+[\\/]spec\.md)/;
  for (const line of text.split("\n")) {
    if (line.indexOf('"type":"user"') < 0 && line.indexOf('"tool_use"') < 0) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    if (o.entrypoint && o.entrypoint !== "sdk-cli") person = true;
    const c = o.message && o.message.content;
    if (o.type === "user") {
      // `zemory next` (--check at the end of every close, --next to hand over) measured the close complete: that settles it
      if (next && Array.isArray(c)) for (const b of c) if (b.type === "tool_result" && b.tool_use_id === next && /close: done \(|zemory-next-\S+ waits for this turn to end/.test(JSON.stringify(b.content || ""))) { done = []; closed = true; closing = false; }
      if (o.isMeta || o.isCompactSummary || typeof c !== "string") continue; // the summary of a compaction is the host's, not the person's
      if (/<command-name>\/?(harness-)?session-close</.test(c)) { done = []; closed = quiet = closing = true; }
      else if (!/^\s*<(command-|local-command|task-notification|system-reminder)/.test(c)) quiet = false;
      continue;
    }
    if (o.type !== "assistant" || !Array.isArray(c)) continue;
    for (const b of c) {
      if (b.type !== "tool_use") continue;
      const input = b.input || {};
      // the close itself writes the ledgers: what it changes before the next request is part of it
      if (b.name === "Skill" && /session-close$/.test(String(input.skill || ""))) { done = []; closed = quiet = closing = true; continue; }
      let work = "";
      if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(b.name)) {
        const file = String(input.file_path || input.notebook_path || "");
        if (ledger.test(file)) { done = []; closed = true; }
        else if (!scratch.test(file) && !(closing && book.test(file))) work = file.split(/[\\/]/).pop() || "a file";
      } else if (/^(Bash|PowerShell)$/.test(b.name)) {
        const command = String(input.command || "");
        // the command itself, not a search for its name
        if (/(^|[\n;&|({])\s*(timeout\s+\d+\s+)?(("[^"\n]*"|\S*)node(\.exe)?"?\s+\S*cli\.js"?|zemory(\.\w+)?)\s+next\s[^\n;&|]*--(next|check)\b/.test(command)) next = b.id;
        const run = (command.match(git) || []).join("\n");
        if (!/\bcommit\b/.test(run)) continue;
        if (ledger.test(run)) { done = []; closed = true; }
        // commits of nothing but the books, each by the paths it names; a message is no path
        const each = command.replace(/\s(-m|--message)[\s=]*@?("(\\[^]|[^"\\])*"|'[^']*')@?/g, " ").match(/\bgit\s+(-C\s+("[^"]*"|\S+)\s+)?commit\b[^\n;&|]*/g) || [];
        const paths = each.map((g) => ((/\s--only\s+(.*)/.exec(g) || [])[1] || "").split(/\s-/)[0].trim().split(/\s+/).filter((p) => p !== "--" && !/^\d*>/.test(p)));
        if (closing && paths.length && paths.every((ps) => ps.length && ps.every((p) => book.test(p)))) continue;
        if (!ledger.test(run) && !/docs[\\/]agent[\\/]0[123]_/.test(run)) work = "commit " + ((/-m\s+\S?["']([^"\n]{1,60})/.exec(run) || [])[1] || "");
      }
      if (!work || quiet) continue;
      closing = false;
      if (!(Date.parse(o.timestamp) < since)) done.push(work.trim());
    }
  }
  return person && done.length ? { edits: done.length, closedBefore: closed, last: Array.from(new Set(done)).slice(-3) } : null;
}

export interface Unclosed { id: string; title: string; at: Date; edits: number; closedBefore: boolean; last: string[]; live: boolean }

/**
 * When the agent last answered in a session: the time on its last assistant line, 0 when it has none. Never the file's own time:
 * titling a session writes to its file, and on 22/12 that picked the wrong session in 8 of 26 repos (one was sent back almost three months).
 * A resume that only looks leaves no answer, so it does not count either.
 * Plain JavaScript with no outside name but `readTail(bytes)`: its text is copied into the guard too.
 */
export function lastAnswerAt(size: number, readTail: (bytes: number) => string): number {
  for (let n = 262144; ; n *= 8) {
    const lines = readTail(Math.min(n, size)).split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].indexOf('"assistant"') < 0 || lines[i].indexOf("<synthetic>") >= 0) continue;
      let o; try { o = JSON.parse(lines[i]); } catch { continue; }
      const at = o.type === "assistant" && !o.isSidechain ? Date.parse(o.timestamp) : NaN;
      if (!Number.isNaN(at)) return at;
    }
    if (n >= size) return 0;
  }
}

/** The last `bytes` of a file as text. */
export function tailOf(file: string, size: number, bytes: number): string {
  const fd = openSync(file, "r"), buf = Buffer.alloc(bytes);
  try { readSync(fd, buf, 0, bytes, size - bytes); } finally { closeSync(fd); }
  return buf.toString("utf8");
}

/** The session of this repo that must be gone back to: the newest one a person worked in, other than `self`, when it is not closed. */
export function unclosedBefore(transcript: string, self: string, running: (id: string) => boolean = isRunning): Unclosed | null {
  const dir = dirname(transcript);
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => /^[0-9a-f-]{36}\.jsonl$/i.test(f) && f !== `${self}.jsonl` && f !== basename(transcript))
    .map((f) => { const p = join(dir, f), size = statSync(p).size; return { f, at: new Date(lastAnswerAt(size, (n) => tailOf(p, size, n))) }; })
    .filter((x) => x.at.getTime() > 0).sort((a, b) => b.at.getTime() - a.at.getTime());
  for (const { f, at } of files.slice(0, 12)) {
    const text = readFileSync(join(dir, f), "utf8");
    if (!/"entrypoint":"(?!sdk-cli)/.test(text)) continue; // a run with no person in it
    const open = workNotClosed(text), id = f.slice(0, -6);
    // a session opened and left with nothing done is not the last one worked in: the one before it is judged
    if (!open && !/"name":"(Edit|Write|MultiEdit|NotebookEdit|Skill)"|\bgit [^"\\]*\bcommit\b/.test(text)) continue;
    if (!open) return null;
    return { id, title: [...text.matchAll(/"customTitle"\s*:\s*"([^"]+)"/g)].at(-1)?.[1] ?? "", at, ...open, live: running(id) };
  }
  return null;
}

/** Is a Claude Code process holding this session now? A record outlives its process, so the pid is asked too. */
function isRunning(id: string): boolean {
  const dir = join(process.env.ZEMORY_CLAUDE_HOME || join(process.env.USERPROFILE || process.env.HOME || "", ".claude"), "sessions");
  try {
    return readdirSync(dir).some((f) => {
      if (!/^\d+\.json$/.test(f) || !readFileSync(join(dir, f), "utf8").includes(id)) return false;
      try { process.kill(Number(f.slice(0, -5)), 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
    });
  } catch {
    return false;
  }
}

/** The two texts of a session opened beside an unclosed one: the line the person sees at once, and what the agent does with it. */
export function unclosedNotice(u: Unclosed): { person: string; agent: string } {
  const two = (n: number): string => String(n).padStart(2, "0");
  const when = `${u.at.getDate()}/${u.at.getMonth() + 1} ${two(u.at.getHours())}:${two(u.at.getMinutes())}`;
  const name = u.title || u.id;
  const back = u.live ? "phiên đó đang mở ở cửa sổ khác, quay lại cửa sổ đó" : `đóng phiên này rồi chạy: claude --resume ${u.id}`;
  return {
    person: `⚠ PHIÊN CŨ CHƯA CHỐT: ${name} (ghi lần cuối ${when}, ${u.edits} thay đổi chưa vào sổ${u.closedBefore ? " sau lần chốt gần nhất" : ""}: ${u.last.join(" · ")}). Đừng làm ở phiên mới này: ${back}`,
    agent: `[zemory] Rule_Gate_106_ResumeUnclosed: this is a NEW session, and the repo's last session is not closed: ${name} (${u.id}, last written ${when}, ${u.edits} change(s) no close covers: ${u.last.join(" · ")}${u.live ? ", still running in another window" : ""}). ` +
      `The first reply says so before anything else, in the person's language, and gives the way back: ${u.live ? "the window it runs in" : `\`claude --resume ${u.id}\``}. No work is started here until the person has answered; only their own word, after that warning, lets this session go on.`,
  };
}
