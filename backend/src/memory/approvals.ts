// Remote approval of an agent's permission prompts (plan/41 §6e). Claude Code is about to ask "allow this?" on a machine
// nobody sits at: its PermissionRequest hook hands the question to the daemon, a paired phone or the open Chat page (plan/45)
// shows it and answers, the hook replays the answer. No answer within the wait = no decision, and the normal dialog shows on the
// machine - the answer stands in for a click at the keyboard, never for the repo's guards (those run before any prompt and still block).
//
// Held in the daemon's memory on purpose: a question lives two minutes; one that outlives a restart has nobody waiting.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { sessionDir, repoKey } from "./mail.js";
import { listPhones } from "./phone.js";
import { redact } from "./redact.js";

/** How long the hook waits for the phone before the dialog shows on the machine (user ruling 18/11: two minutes). */
export const APPROVAL_WAIT_MS = 115_000;

export interface Approval {
  id: string;
  /** The repo's folder name, as mail addresses it. */
  repo: string;
  session: string;
  tool: string;
  /** What the agent wants to run, in one readable piece (command, file, url), redacted. */
  summary: string;
  askedAt: string;
}
export interface Decision {
  allow: boolean;
  /** Said back to the agent (a reason to deny, or how to go on). */
  note?: string;
}

const pending = new Map<string, { a: Approval; done: (d: Decision | null) => void }>();

/** One readable line of what a tool call would do - what a person decides on. */
export function summarize(tool: string, input: unknown): string {
  const i = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  let s = "";
  if (/^(Bash|PowerShell)$/.test(tool)) s = str(i.command);
  else if (/^(Edit|Write|MultiEdit|NotebookEdit|Read)$/.test(tool)) s = str(i.file_path ?? i.notebook_path);
  else if (/^(WebFetch|WebSearch)$/.test(tool)) s = str(i.url ?? i.query);
  if (!s) s = JSON.stringify(i);
  return redact(s).slice(0, 2000);
}

/** When the questions were last read: the Chat page and a project's chat read them every 4 s while they are on screen. */
let lookedAt = 0;
/** Read within this long = the page is still open, so somebody can answer there (plan/45 §7). */
const PAGE_OPEN_MS = 12_000;
interface AskOptions {
  waitMs?: number;
  phonesFile?: string;
  pageMs?: number;
}
const someoneCanAnswer = (o: AskOptions): boolean =>
  Date.now() - lookedAt < (o.pageMs ?? PAGE_OPEN_MS) || listPhones(o.phonesFile).length > 0;

/**
 * Ask whoever can answer: a page that shows the questions, or a paired phone. Resolves with the answer, or `null` (nobody there, or
 * nobody answered in time) - the caller then gives no decision and the machine shows its own dialog.
 */
export function askApproval(payload: Record<string, unknown>, o: AskOptions = {}): Promise<Decision | null> {
  const waitMs = o.waitMs ?? APPROVAL_WAIT_MS;
  if (!someoneCanAnswer(o)) return Promise.resolve(null);
  const tool = String(payload.tool_name ?? "?").slice(0, 80);
  const dir = String(payload.project_dir || sessionDir(String(payload.session_id ?? ""), String(payload.cwd ?? "")));
  const a: Approval = {
    id: randomUUID(),
    repo: dir ? repoKey(dir) : "?",
    session: String(payload.session_id ?? "").slice(0, 64),
    tool,
    summary: summarize(tool, payload.tool_input),
    askedAt: new Date().toISOString(),
  };
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(null), waitMs);
    timer.unref?.();
    // the page was closed and no phone is paired: nobody is left to answer, so the machine's own dialog takes over now
    const left = setInterval(() => {
      if (!someoneCanAnswer(o)) finish(null);
    }, Math.min(2000, (o.pageMs ?? PAGE_OPEN_MS) / 2));
    left.unref?.();
    const finish = (d: Decision | null): void => {
      if (!pending.has(a.id)) return;
      pending.delete(a.id);
      clearTimeout(timer);
      clearInterval(left);
      resolve(d);
    };
    pending.set(a.id, { a, done: finish });
  });
}

/** The questions waiting for an answer, oldest first. */
export function pendingApprovals(): Approval[] {
  return [...pending.values()].map((p) => p.a).sort((x, y) => x.askedAt.localeCompare(y.askedAt));
}

/** The same list for a page or a phone that shows it: reading it says somebody is there to answer. */
export function lookApprovals(): Approval[] {
  lookedAt = Date.now();
  return pendingApprovals();
}

/** Answer one question; `false` when it is no longer waiting (answered, or the dialog already took over). */
export function answerApproval(id: string, allow: boolean, note?: string): boolean {
  const p = pending.get(id);
  if (!p) return false;
  const n = note?.trim().slice(0, 2000);
  p.done({ allow, ...(n ? { note: n } : {}) });
  return true;
}

/** A question to the person, not a permission: nobody else answers it. */
const THEIRS = /^(AskUserQuestion|ExitPlanMode)$/;
/** The person set this session to ask for no permission (bypassPermissions), yet the host still shows its dialog for some calls, and the session
 *  stands on it until somebody clicks: two nights of four and eight hours. Their setting is the answer; the repo's guards ran before this.
 *  A folder whose own settings name calls that must ask (the Basic set does, for sending commits out) keeps its dialog: it was put there on purpose. */
export const bypassed = (payload: Record<string, unknown>): boolean =>
  payload.permission_mode === "bypassPermissions" && !THEIRS.test(String(payload.tool_name ?? "?")) && !asksByRule(String(payload.cwd ?? ""));

function asksByRule(cwd: string): boolean {
  for (let dir = cwd; dir; dir = dirname(dir)) {
    for (const n of ["settings.json", "settings.local.json"]) {
      try {
        if ((JSON.parse(readFileSync(join(dir, ".claude", n), "utf8")) as { permissions?: { ask?: unknown[] } }).permissions?.ask?.length) return true;
      } catch { /* none here, or unreadable */ }
    }
    if (dirname(dir) === dir) break;
  }
  return false;
}

/** What the PermissionRequest hook prints for a decision (code.claude.com/docs/en/hooks, PermissionRequest). */
export function permissionOutput(d: Decision): string {
  const decision = d.allow
    ? { behavior: "allow" }
    : { behavior: "deny", message: d.note ? `Denied by the user in Zemory: ${d.note}` : "Denied by the user in Zemory.", interrupt: false };
  return JSON.stringify({ hookSpecificOutput: { hookEventName: "PermissionRequest", decision } });
}
