// The facts of one session, read from its transcript (`zemory memory digest <session> --facts`, the person 23/12, item C: the
// machine lays out what the session did, so the close does not read the whole transcript again). Measured 23/12: the close of
// session 7347d59a spent ~14 of its 55 minutes rebuilding the session from a 13.7 MB transcript by hand, because the stored
// digest of a session still running is empty. This sheet is an index, not a summary: the person's words are quoted verbatim
// with their time and the transcript line, so the agent opens exactly the places it needs (HP: no auto-summary as a source).
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { toLocalPath } from "../util/hostpath.js";
import { closeStateOfFile } from "./close-state.js";
import { launchCwd } from "./ingest.js";

const claudeHome = (): string => process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude");

/** The transcript of a session id (or its first 8 characters) among the host's project folders, or null. */
export function transcriptOf(sid: string): string | null {
  const root = join(claudeHome(), "projects");
  let dirs: string[];
  try {
    dirs = readdirSync(root);
  } catch {
    return null;
  }
  for (const d of dirs) {
    const exact = join(root, d, `${sid}.jsonl`);
    if (existsSync(exact)) return exact;
    if (sid.length >= 8) {
      try {
        const hit = readdirSync(join(root, d)).find((f) => f.startsWith(sid) && f.endsWith(".jsonl"));
        if (hit) return join(root, d, hit);
      } catch {
        // not a folder
      }
    }
  }
  return null;
}

/** Local wall-clock "dd/mm hh:mm" of an ISO stamp. */
const at = (ts: string): string => {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "--/-- --:--";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const cut = (s: string, n: number): string => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n) + "…" : one;
};
/** Text the person typed, as the host records it: not a wrapper the host or a hook put in the user's place. */
const HOST_TEXT = /^(<command-|<local-command|<system-reminder>|<task-notification>|\[SYSTEM NOTIFICATION|Base directory for this skill|This session is being continued|Caveat:|Another Claude session sent a message|<cross-session-message)/;

/** A letter as the mailbox prints it (`── mail <id>` then `from <sender>`), read on the raw line, where a newline is \\n. */
const MAIL_IN = /── mail ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\\n|\s)+from ([^\s\\]+)/g;

export interface SessionFacts {
  transcript: string;
  mb: number;
  first: string;
  last: string;
  words: Array<{ at: string; line: number; text: string }>;
  relayed: Array<{ at: string; line: number; text: string }>;
  lettersSent: Array<{ at: string; text: string }>;
  /** Letters that reached the session (a hook handed one in, or `zemory msg read` printed it): the first sight of each. */
  lettersIn: Array<{ at: string; line: number; id: string; from: string }>;
  files: Map<string, number>;
  skills: Array<{ at: string; name: string }>;
  background: Array<{ at: string; text: string }>;
  compactions: Array<{ at: string; pre: number; trigger: string }>;
}

/** Read the facts from a transcript file. Lines are parsed only when they can hold one of the facts. */
export function sessionFactsOf(transcript: string): SessionFacts {
  const text = readFileSync(transcript, "utf8");
  const f: SessionFacts = { transcript, mb: statSync(transcript).size / 1048576, first: "", last: "", words: [], relayed: [], lettersSent: [], lettersIn: [], files: new Map(), skills: [], background: [], compactions: [] };
  const lines = text.split("\n");
  // a call a hook blocked or that failed did nothing: each fact of a tool call waits for its result (`is_error` drops it)
  const pending = new Map<string, () => void>();
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l || l[0] !== "{") continue;
    const ts = /"timestamp":"([^"]+)"/.exec(l.slice(0, 600))?.[1] ?? /"timestamp":"([^"]+)"/.exec(l.slice(-400))?.[1];
    if (ts) {
      if (!f.first) f.first = ts;
      f.last = ts;
    }
    if (l.includes("── mail ")) for (const m of l.matchAll(MAIL_IN)) if (!f.lettersIn.some((x) => x.id === m[1])) f.lettersIn.push({ at: ts ?? "", line: i + 1, id: m[1], from: m[2] });
    const isUser = l.includes('"type":"user"'), isAssistant = l.includes('"type":"assistant"');
    const isQueued = l.includes('"queued_command"'), isCompact = l.includes('"compact_boundary"');
    if (!isUser && !isAssistant && !isQueued && !isCompact) continue;
    let o: any;
    try {
      o = JSON.parse(l);
    } catch {
      continue;
    }
    const when = String(o.timestamp ?? o.attachment?.timestamp ?? ts ?? "");
    if (o.type === "system" && o.subtype === "compact_boundary") {
      f.compactions.push({ at: when, pre: Number(o.compactMetadata?.preTokens ?? 0), trigger: String(o.compactMetadata?.trigger ?? "") });
    } else if (o.type === "attachment" && o.attachment?.type === "queued_command" && o.attachment?.origin?.kind === "human") {
      const t = String(o.attachment.prompt ?? "");
      if (!t.startsWith("<cross-session-message")) f.words.push({ at: when, line: i + 1, text: t }); // a letter typed in while the session worked
    } else if (o.type === "user" && Array.isArray(o.message?.content) && o.message.content.some((x: any) => x?.type === "tool_result")) {
      for (const x of o.message.content) {
        if (x?.type !== "tool_result") continue;
        const take = pending.get(String(x.tool_use_id));
        pending.delete(String(x.tool_use_id));
        if (take && !x.is_error) take();
      }
    } else if (o.type === "user" && !o.isMeta) {
      const c = o.message?.content;
      const t = typeof c === "string" ? c : Array.isArray(c) ? c.filter((x: any) => x?.type === "text").map((x: any) => x.text).join("\n") : "";
      if (!t.trim()) continue;
      if (/^(Another Claude session sent a message|<cross-session-message)/.test(t.trim())) { if (!t.includes("── mail ")) f.relayed.push({ at: when, line: i + 1, text: t }); } // a letter typed in stands in lettersIn
      else if (/^<command-name>\/(clear|rename|model|compact)/.test(t.trim())) f.words.push({ at: when, line: i + 1, text: (/<command-name>([^<]+)</.exec(t)?.[1] ?? "") + " " + (/<command-args>([^<]*)</.exec(t)?.[1] ?? "") });
      else if (!HOST_TEXT.test(t.trim())) f.words.push({ at: when, line: i + 1, text: t });
    } else if (o.type === "assistant" && Array.isArray(o.message?.content)) {
      for (const x of o.message.content) {
        if (x?.type !== "tool_use") continue;
        const inp = x.input ?? {};
        const cmd = String(inp.command ?? "");
        pending.set(String(x.id), () => {
          if (x.name === "Skill" && inp.skill) f.skills.push({ at: when, name: String(inp.skill) });
          if (["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(x.name) && inp.file_path) f.files.set(String(inp.file_path), (f.files.get(String(inp.file_path)) ?? 0) + 1);
          if (/zemory msg send\b/.test(cmd)) f.lettersSent.push({ at: when, text: cmd.replace(/^[\s\S]*?zemory msg send/, "zemory msg send").split("\n").slice(0, 2).join(" ⏎ ") });
          if (inp.run_in_background) f.background.push({ at: when, text: String(inp.description || cmd) });
        });
      }
    }
  }
  return f;
}

/** The commits made in the session's repo since it opened (`git log`, newest first), at most 60. */
function commitsSince(transcript: string, first: string): string[] {
  try {
    const opened = launchCwd(transcript, statSync(transcript).size);
    const root = opened ? findProjectRoot(toLocalPath(opened)) : null;
    if (!root || !first) return [];
    const out = execFileSync("git", ["-C", root, "log", `--since=${first}`, "-n", "60", "--format=%h %ad %s", "--date=format:%d/%m %H:%M"], { encoding: "utf8", windowsHide: true, timeout: 20_000 });
    return out.split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

/** The sheet `zemory memory digest <session> --facts` prints. */
export function sessionFactsText(sid: string): string {
  const transcript = transcriptOf(sid);
  if (!transcript) return `zemory memory digest --facts: no transcript of session "${sid}" under ${join(claudeHome(), "projects")}.`;
  const f = sessionFactsOf(transcript);
  const ctx = closeStateOfFile(transcript);
  const out: string[] = [];
  out.push(`zemory memory digest ${sid} --facts — read from ${transcript} (${f.mb.toFixed(1)} MB); an index, not a summary: open the lines named`);
  out.push(`  span: ${at(f.first)} → ${at(f.last)} · context now: ${ctx.used} of about ${ctx.point} tokens where ${ctx.model || "its model"} compacts (${ctx.percent}%, closes at ${ctx.at}) · harness-session-close since the last compaction: ${ctx.closedSince ? "yes" : "no"}`);
  out.push(`  compactions (${f.compactions.length}): ${f.compactions.map((c) => `${at(c.at)} ${c.trigger} ${c.pre}`).join(" · ") || "none"}`);
  out.push(`The person's words, verbatim (${f.words.length}; [time] line: text):`);
  for (const w of f.words) out.push(`  [${at(w.at)}] L${w.line}: ${cut(w.text, 600)}`);
  out.push(`Messages relayed from other sessions (${f.relayed.length}):`);
  for (const r of f.relayed) out.push(`  [${at(r.at)}] L${r.line}: ${cut(r.text, 200)}`);
  out.push(`Letters sent (${f.lettersSent.length}):`);
  for (const s of f.lettersSent) out.push(`  [${at(s.at)}] ${cut(s.text, 220)}`);
  out.push(`Letters received (${f.lettersIn.length}; first seen):`);
  for (const r of f.lettersIn) out.push(`  [${at(r.at)}] L${r.line}: ${r.id.slice(0, 8)} from ${r.from}`);
  const commits = commitsSince(transcript, f.first);
  out.push(`Commits in the repo since the session opened (${commits.length}, newest first):`);
  for (const c of commits) out.push(`  ${c}`);
  out.push(`Files the session wrote (${f.files.size}; edits):`);
  for (const [p, n] of [...f.files].sort((a, b) => b[1] - a[1]).slice(0, 60)) out.push(`  ${n} × ${p}`);
  out.push(`Skills opened (${f.skills.length}): ${f.skills.map((s) => `${at(s.at)} ${s.name}`).join(" · ") || "none"}`);
  out.push(`Runs started in the background (${f.background.length}):`);
  for (const b of f.background) out.push(`  [${at(b.at)}] ${cut(b.text, 160)}`);
  return out.join("\n");
}
