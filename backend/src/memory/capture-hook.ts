// Runtime hooks layer — the bridge from passive store to live agent.
//
// Design mirrors agentmemory's TRIGGER model (verified from its source):
//   - CAPTURE is automatic via a write-only hook (Stop → auto-ingest). 0 tokens,
//     no context change — just keeps the memory fresh.
//   - RECALL is NOT auto-pushed every prompt (that bloats tokens / pollutes
//     context — agentmemory tried it and defaulted it OFF). Recall happens on
//     the AGENT's judgment: it runs `zemory memory search` when the user's prompt
//     references past work (advertised via the project's AGENTS.md).
//
// So `hook install` installs ONLY the Stop capture hook. SessionStart injection
// stays available as an opt-in handler but is NOT installed by default.
// Handlers MUST be fail-safe: a hook error must never break the host session.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { writeFileAtomic, writeJsonAtomic } from "../util/fs-atomic.js";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { launchCwd, scan, scanOneFile } from "./ingest.js";
import { recallCard } from "./recall.js";
import { lastCompactAt, readContextUsage, scanCompactions } from "./context-guard.js";
import { currentMemoryDir } from "./db.js";
import { daemonJobBusyExternal } from "../jobs/writegate.js";
import { deferIngest } from "../jobs/ingestqueue.js";
import { tryWriteTurnSync } from "../jobs/writeturn.js"; import { localStamp, stampLocalAccount } from "./session-account.js";

/** Longest the Stop hook waits for the store's write turn before it defers the ingest instead. */
const HOOK_TURN_WAIT_MS = 3_000;
import { getContextWarnPercent } from "../config/settings.js";
import { syncCheck } from "../docs/adopt.js";
import { clearRepo, markBusy, markIdle } from "./session-live.js";
import { kitBehind } from "../docs/kit-sync.js";
import { repoKit } from "../docs/kit-apply.js";
import { coreForCompaction, coreReinjectCap } from "../docs/rule-core.js";
import { isFolderHarness, isRetired, listParts, promptGates, STORE_DIR, type PromptGate } from "../docs/store.js";
import { modelVerdicts } from "../training/prompt-gates/04_export.js";
import { stopDecision } from "../docs/turn-evidence.js";
import { unclosedBefore, unclosedNotice } from "../docs/session-closed.js";
import { autoCommit, sessionWrittenFilesAt, takeBackgroundResult } from "../docs/auto-commit.js";
import { promptMatches, SHELF } from "../docs/harness-names.js";
import { findProjectRoot, harnessPathsAt, readMarker } from "../core/config.js";
import { asksUpwardWork, hookTitle, isHsHolder, liveEntryOf, liveNameOf, oldTitleForm, titleOfTranscript, titleProblem } from "./send-guard.js"; import { titleRepo } from "./title-repo.js"; import { hsWorkNote } from "./hs-owner.js";
import { MEMORY_GUARD_MATCHER } from "./memory-guard.js"; import { doorText, endDoorReminder } from "./door-remind.js";
import { toHostPath, toLocalPath } from "../util/hostpath.js"; import { readFirstStop } from "./read-first-stop.js";
import { RUNTIME } from "../util/runtime.js";
import { lastWaiterStart, repoKey, sessionHasWaiter, unreadFor, waiterCommand } from "./mail.js";
import { MAIL_WAKE, deadRuns, mailWakeInstalled, ownRunNews } from "./mail-wake.js";

export type HookEventName = "session-start" | "stop" | "session-end" | "prompt" | "pre-compact";

/**
 * Context warning threshold (%). Reaching it closes the ledger + reports ONCE for the whole cycle.
 *
 * Read from config (default 95) rather than a constant buried in this file: the same % does NOT
 * fit every window — 95% of 200k leaves ~10k tokens to wrap up, 95% of 1M leaves 50k.
 * Read ON EVERY CALL (no module-level cache) because the hook is a short process, and because a threshold change
 * must take effect on the next turn rather than wait for a restart.
 */
const warnAtPercent = (): number => getContextWarnPercent();

/** Name the step the hook enters (fnworker `__workerStep`): a hook cut at its ceiling logs where it was. No-op elsewhere. */
const step = (name: string): void => {
  try {
    (globalThis as { __workerStep?: (s: string) => void }).__workerStep?.(name);
  } catch {
    /* fail-open */
  }
};

/**
 * Loads the running session into GM. Prefers the host's `transcript_path` (a ONE-file path, <1s);
 * without it, does NOT fall back to scanning the whole store — a per-message path silently scanning 1.8–7s (and ~125s
 * while background embedding runs) is exactly what makes people turn the feature off. The catch-up net will pick it up.
 */
function ingestCurrent(payload: any): { newMessages: number; ms: number } | null {
  const path: string | undefined = payload?.transcript_path ?? payload?.transcriptPath;
  if (!path) return null;
  step("ingest: daemon slot");
  // Daemon holds the job slot ⇒ never wait here (waiting cost ~125 s per answer, measured 2026-08-02). But never skip
  // silently either: leave a note the daemon ingests the moment the slot frees (plan/24 §12.6). The bare skip kept an
  // hour of chat out of the store while the fast lane held the slot almost continuously and the scheduler was off (12/10).
  if (daemonJobBusyExternal()) {
    deferIngest(path, localStamp(payload));
    return null;
  }
  // The embed lane may be writing vectors beside the slot (plan/24 §12.7) ⇒ take the store's write turn. Its turns last
  // ms, so this almost never waits; a turn that does not come within a few seconds ⇒ defer, never hang the answer.
  step("ingest: write turn");
  const release = tryWriteTurnSync(HOOK_TURN_WAIT_MS);
  if (!release) {
    deferIngest(path, localStamp(payload));
    return null;
  }
  let r: ReturnType<typeof scanOneFile>;
  try {
    step("ingest: scan one file");
    r = scanOneFile(path); if (r.ingested) stampLocalAccount(payload); // plan/42 §3.0: the account this session runs on
  } finally {
    release();
  }
  return r.ingested ? { newMessages: r.newMessages, ms: r.ms } : null;
}

/** The "already warned this session" flag — next to the DB, not in the repo (runtime data). */
function warnedFlagPath(sessionId: string): string {
  return join(currentMemoryDir(), "context-guard", `${sessionId.replace(/[^\w.-]/g, "_")}.warned`);
}

/**
 * Has the current FULL CYCLE been warned yet?
 *
 * It does not just ask "is there a flag" but "is the flag still valid": if after the flag was set there has been a
 * REAL compaction (a `compact_boundary` mark in the transcript), the context has dropped to ~30% and is
 * filling up again — that is a NEW cycle, and must be reminded again.
 *
 * The marker is a TRACE rather than a hook event, because those two differ in exactly the case the user
 * described: hitting `/compact` by mistake and cancelling at once ⇒ `PreCompact` has run but **no compaction happened**.
 * Taking the hook as the marker, every mistaken hit would open a fake cycle; taking the trace, a cancel is as if
 * it was never hit.
 */
/**
 * Class-C rule reminders for UserPromptSubmit (rule audit 2026-10-07). A machine cannot judge these rules, only remind
 * at the right moment; each kind fires at most ONCE per session (flag file), so the hook adds 0 characters otherwise.
 *   · session title (02 §Phạm vi project): only when the session HAS a title and it breaks `<Repo>_<Brand>_<d-m-yyyy>` —
 *     an untitled new session is normal and gets nothing.
 *   · closing a session (02 §Chốt phiên): the prompt says "chốt phiên / note lại / ghi sổ …" ⇒ the session-close steps.
 *   · auditing the ledger (02 §Hành xử): the prompt asks "còn gì / soát sổ / check todo …" ⇒ measure all three sources.
 */
/**
 * The session's project, not the folder it happens to stand in: a session that cd'd into its scratch folder was told its
 * title broke the rule because the "repo" was `scratchpad` (2026-10-17). The host names the project in CLAUDE_PROJECT_DIR;
 * without it, the project root above cwd. In the container the daemon has no CLAUDE_PROJECT_DIR of its own: the host relay
 * sends it as `project_dir` (a session in a case folder was told to retitle after the case, 2026-10-25). The host path
 * keeps the repo's name; the harness is read through its container path.
 */
function sessionProjectDir(payload: any): string {
  const cwd = String(payload?.cwd ?? "");
  const found = cwd ? findProjectRoot(toLocalPath(cwd)) : null;
  return String(payload?.project_dir || "") || process.env.CLAUDE_PROJECT_DIR || (found ? toHostPath(found) : "") || cwd;
}

/** How many prompts the hook offers the host a session title before the session types `/rename` itself. */
export const AUTOTITLE_TRIES = 4;

/**
 * The command that makes a session type one line into its own input box (skill session-open, step 1: `type_line.ps1`
 * attaches to the session's own claude.exe console). The repo's copy of the skill when it has one, else the store's.
 */
export function typeLineCommand(projectDir: string, pid: number | null, sessionId: string, line: string): string {
  const parts = ["03_SKILLS", "Skill_Harness_SessionOpen", "scripts", "type_line.ps1"];
  const inRepo = join(toLocalPath(projectDir), "docs", "agent", ...parts);
  const script = existsSync(inRepo) ? join(projectDir, "docs", "agent", ...parts) : join(STORE_DIR, ...parts);
  return `powershell -NoProfile -ExecutionPolicy Bypass -File "${script}" -ProcessId ${pid ?? "<pid>"} -SessionId ${sessionId} -Line '${line.replace(/'/g, "''")}' -Delay 20`;
}

/**
 * The title this prompt hands the host (`sessionTitle`), so the session follows the title rule, title and messaging name
 * both, without the person typing `/rename` (user 2/12: "you can do the rename yourself"; how the host takes it: `hookTitle`).
 * At most AUTOTITLE_TRIES prompts per session; then one note: the session types `/rename` into its own input box itself,
 * never asking the person (user 02/12, said in another repo's session: "don't tell the user to fix it themselves anymore"). Once the session follows the rule the hook
 * stays quiet for the rest of the session, so a title the person sets by hand is never fought. One exception: a title or
 * messaging name back in the old form of the repo name (`oldTitleForm`; a resume with `--name <old title>` does it, 22/12) is
 * set right again, unless the host already refused every try. A session whose transcript
 * or start day cannot be read yet is tried again on the next prompt.
 */
export function autoTitle(payload: any, now = new Date()): { title?: string; note?: string } {
  const sid = String(payload?.session_id ?? "");
  const transcript = String(payload?.transcript_path ?? payload?.transcriptPath ?? "");
  if (!sid || !transcript || !payload?.cwd) return {};
  const flag = join(currentMemoryDir(), "context-guard", `${sid.replace(/[^\w.-]/g, "_")}.autotitle`);
  let st: { n: number; last: string | null; done?: boolean } = { n: 0, last: null };
  try {
    st = { ...st, ...(JSON.parse(readFileSync(flag, "utf8")) as Partial<typeof st>) };
  } catch {
    // the session's first prompt
  }
  const projectDir = sessionProjectDir(payload);
  if (st.done) {
    const repo = projectDir.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
    const back = oldTitleForm(titleOfTranscript(toLocalPath(transcript)), repo) || oldTitleForm(liveNameOf(sid), repo);
    if (!back || st.n >= AUTOTITLE_TRIES) return {};
    st = { n: 0, last: null };
  }
  const save = (next: typeof st): void => {
    mkdirSync(dirname(flag), { recursive: true });
    writeFileAtomic(flag, JSON.stringify(next));
  };
  const { found, send, right } = hookTitle(sid, toLocalPath(transcript), projectDir, st.last, now);
  if (!found || !right) return {};
  if (!send) {
    save({ n: 0, last: null, done: true }); // taken: the tries are whole again for a later fall back
    return {};
  }
  if (st.n >= AUTOTITLE_TRIES) {
    save({ ...st, done: true });
    const pid = liveEntryOf(sid)?.pid || null;
    return {
      note:
        `[zemory] ⚠ The host did not take the session title "${right}" from the hook in ${st.n} prompts. Rename the session ` +
        `yourself, never ask the person (Skill_Harness_SessionOpen step 1): at the end of this reply start as a BACKGROUND task ` +
        `\`${typeLineCommand(projectDir, pid, sid, `/rename ${right}`)}\`, say in one line that the session renames itself in ` +
        `about 20 s, and measure the name again when the task ends.`,
    };
  }
  save({ n: st.n + 1, last: send });
  return { title: send };
}

export function ruleReminders(payload: any, verdicts?: Map<string, boolean>, opts: { titling?: boolean } = {}): string {
  const sidRaw = String(payload?.session_id ?? payload?.transcript_path ?? "");
  if (!sidRaw) return "";
  const flagOf = (kind: string): string => join(currentMemoryDir(), "context-guard", `${sidRaw.replace(/[^\w.-]/g, "_")}.${kind}`);
  const once = (kind: string): boolean => {
    const flag = flagOf(kind);
    if (existsSync(flag)) return false;
    mkdirSync(dirname(flag), { recursive: true });
    writeFileAtomic(flag, new Date().toISOString());
    return true;
  };
  const out: string[] = [];
  const prompt = String(payload?.prompt ?? "");
  const cwd = String(payload?.cwd ?? "");
  const transcript = String(payload?.transcript_path ?? payload?.transcriptPath ?? "");
  // the hook is retitling the session this prompt (`autoTitle`): no reminder to ask the person for it
  if (transcript && cwd && !opts.titling) {
    const title = titleOfTranscript(transcript);
    const projectDir = sessionProjectDir(payload);
    const repo = projectDir.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? "";
    const problem = title ? titleProblem(title, repo, null) : null;
    if (problem && once("title")) {
      let where = "02_RULES §Phạm vi project";
      try { if (isFolderHarness(harnessPathsAt(toLocalPath(projectDir)).agent)) where = `${SHELF.structure}/_Host/IDE`; } catch { /* keep the file-harness pointer */ }
      out.push(
        `[zemory] ⚠ This session's title "${title}" breaks the session-title rule (${problem}) — retitle it ${titleRepo(repo)}_<Brand>_<d-m-yyyy> ` +
          `yourself, never ask the person: \`zemory peers --fix --session <id>\` names the title, and the session types ` +
          `\`/rename <title>\` into its own input (Skill_Harness_SessionOpen step 1; ${where}).`,
      );
    }
  }
  // A host event delivered as a "prompt" (a background task finishing, a system notice) is not the user speaking: its
  // text quotes agent output, so keyword doors fired on it (two reminders on one task notification, 2026-10-14).
  if (/<task-notification>|\[SYSTEM NOTIFICATION|^\s*<system-reminder>/i.test(prompt)) return out.join("\n");
  // Rule_Gate_83 step 7 (v18, the person 06/12): who makes the HS work a peer asks the zemory session for (hs-owner.ts)
  const upward = /<cross-session-message\b/i.test(prompt) && cwd ? asksUpwardWork(prompt) : null;
  if (upward && isHsHolder(repoKey(findProjectRoot(toLocalPath(cwd)) ?? toLocalPath(cwd)))) { const note = hsWorkNote(prompt, upward); if (note) out.push(note); }
  // The first message a person types in a session, whatever it says ("làm tiếp" is enough): the whole opening routine,
  // so the person no longer has to ask for "read the docs, title the session, then continue" (skill session-open).
  // The transcript is read on the first prompt the hook sees in a session, never again: the flag is set either way, so a
  // session already under way when this shipped is read once and stays quiet.
  if (transcript && !existsSync(flagOf("open"))) {
    const first = isFirstPrompt(toLocalPath(transcript), prompt);
    once("open");
    if (first) out.push(OPEN_REMINDER);
  }
  const gates = promptGatesAt(cwd);
  // a self-trained model (plan/38 §8) answers the doors it was switched on for, in ~0.2 ms here; none switched on ⇒ empty
  const said = verdicts ?? modelVerdicts(prompt, gates);
  // A door that opens on the person's complaint opened late: the call or request it should have caught came before. The
  // agent finds that case in its own recent turns and the door learns it on HS in one step (plan/38 §9). Only the person's
  // own words: a message from another session quotes a miss that happened there, not in this session's turns.
  const complaint = !/^\s*<cross-session-message\b/i.test(prompt) && promptMatches(COMPLAINT, prompt);
  const late: string[] = [];
  for (const g of gates) {
    // the model's verdict where it has one, else the matching the keyword table was measured with (plan/28 §0o)
    const fire = g.part && said.has(g.part) ? said.get(g.part)! : promptMatches(g.re, prompt);
    if (fire && (g.part ? !/^\s*<cross-session-message\b/i.test(prompt) : once(g.kind))) out.push(g.part ? doorText(g, sidRaw, transcript, cwd ? (findProjectRoot(toLocalPath(cwd)) ?? toLocalPath(cwd)) : "") : g.text); // a law every time, never on another session's message (the doors learned the person's words); a skill once a session
    if (fire && complaint && once(`learn-${g.kind}`)) late.push(g.part ?? g.kind);
  }
  // one line for every door that opened late, not one per door (30/11: nine lines on one long message)
  if (late.length) out.push(learnHint(late));
  return out.join("\n");
}

/** Words of a person pointing out that something was missed or done wrong. Matched by promptMatches, which also tries the
 *  text without diacritics, so the phrases are written without them and catch both spellings. */
export const COMPLAINT =
  String.raw`\b(sot|bi lung|dang lung|lai sai|sai roi|sai hoai|sai quai|quen (roi|mat|doc|luat)|vi pham|da noi|noi roi|bao roi|keu roi|kiu roi|ko doc luat|khong doc luat|lan nua|again|you missed|missed it|broke the rule)\b`;

/** The reminder that turns a late door into a learned case: one line naming every door that opened late. */
export function learnHint(parts: string[] | string): string {
  const list = Array.isArray(parts) ? parts : [parts];
  const first = list[0];
  return `[zemory] Late door: ${list.join(" · ")} opened on the person pointing out a miss. If one of them should have shown ` +
    `earlier, find the call or request in your recent turns it should have caught and record it so no repo misses it again — ` +
    `one step, from any repo: \`zemory gates learn ${first} --act "<the call>"\` (or \`zemory gates learn ${first} "<the request>"\`), ` +
    `adding \`--keyword "<word>"\` when the door does not catch it yet; the command proposes words when one is missing.`;
}

export const OPEN_REMINDER =
  "[zemory] New session: follow skill session-open BEFORE the task — title it (`zemory peers --fix --session <CLAUDE_CODE_SESSION_ID> --apply`) → read the core docs in full → the newest handover in the TODO → re-measure the item you pick → build it.";

/** A message a person typed, not a host line delivered in the user role (a command, its caveat, a reminder, a tool result). */
const typed = (s: string): boolean => !/^\s*<(local-command|command-|system-reminder|task-notification)/i.test(s) && !/^\s*\[SYSTEM NOTIFICATION/i.test(s);

/**
 * True when no message the person typed comes before this one in the transcript (the host may or may not have written the
 * current one yet). After `/clear` the new transcript holds only the command's lines, so the first real message counts.
 */
export function isFirstPrompt(file: string, prompt: string): boolean {
  let text: string;
  try { text = readFileSync(file, "utf8"); } catch { return false; } // no transcript: cannot tell, stay quiet
  const said: string[] = [];
  for (const line of text.split("\n")) {
    if (!line.includes('"type":"user"')) continue;
    try {
      const j = JSON.parse(line) as { type?: string; isMeta?: boolean; message?: { content?: unknown } };
      const c = j.message?.content;
      if (j.type !== "user" || j.isMeta || typeof c !== "string" || !typed(c)) continue;
      said.push(c.trim());
      if (said.length > 1) return false;
    } catch { /* a torn line */ }
  }
  return said.length === 0 || (said.length === 1 && said[0] === prompt.trim());
}

/** The prompt reminders of the machine-level skills: `<home>/.claude/skills/<name>/gate.json` › prompt, the same shape a
 *  repo skill declares. `synced` (the host's own copies) and dot folders are not the machine's skills. Fail-open: none. */
export function machineSkillGates(home = homedir()): PromptGate[] {
  const root = join(home, ".claude", "skills");
  let names: string[];
  try { names = readdirSync(root); } catch { return []; }
  const out: PromptGate[] = [];
  for (const n of names) {
    if (n.startsWith(".") || n === "synced") continue;
    try {
      const g = (JSON.parse(readFileSync(join(root, n, "gate.json"), "utf8")) as { prompt?: PromptGate }).prompt;
      if (g && g.kind && g.re && g.text) out.push({ kind: g.kind, re: g.re, text: g.text });
    } catch { /* no gate.json, or a broken one: that skill has no reminder */ }
  }
  return out;
}

/** Folder harness (plan/28 §0n): each reminder is declared beside its owner — a skill or a rule — in gate.json › prompt,
 *  so a repo carries exactly the reminders of the skills and rules it has. File harness: the built-in four. */
export function promptGatesAt(cwd: string): PromptGate[] {
  try {
    const now = Date.now();
    const hit = gatesSeen.get(cwd);
    if (hit && now - hit.at < GATES_TTL_MS) return hit.gates;
    const hp = cwd ? harnessPathsAt(toLocalPath(cwd)) : null;
    const repoGates = hp && isFolderHarness(hp.agent) ? promptGates(hp.skills, hp.agent) : BUILTIN_PROMPT_GATES;
    // the machine's own skills (~/.claude/skills, owned by no repo) remind in every repo and outside any (user 24/11:
    // "every skill has a hook that triggers it automatically"); a repo skill of the same kind wins
    const kinds = new Set(repoGates.map((g) => g.kind));
    const gates = [...repoGates, ...machineSkillGates().filter((g) => !kinds.has(g.kind))];
    gatesSeen.set(cwd, { at: now, gates });
    return gates;
  } catch {
    return BUILTIN_PROMPT_GATES; // fail-open (HP article 9): the built-in reminders
  }
}

/**
 * A repo's prompt gates, kept a minute per cwd. Reading them walks every part of the set (48 in a kit repo), and over the
 * container's 9p mount that took 4.6-13.5 s on EVERY prompt (measured 2026-11-09) — the daemon stood still meanwhile. A
 * gate.json edited now reaches the hook within a minute; a one-shot `zemory hook` process reads them fresh every time.
 */
const GATES_TTL_MS = 60_000;
const gatesSeen = new Map<string, { at: number; gates: PromptGate[] }>();
/** Forget the cached gates (a test that edits gate.json between prompts). */
export function forgetPromptGates(): void {
  gatesSeen.clear();
}

/** The reminders of a file-harness repo (before plan/28 they were the only ones). A folder harness reads them from the
 *  gate.json of session-close · 02-12 · 02-62 · 02-14 instead. */
const BUILTIN_PROMPT_GATES: PromptGate[] = [
  { kind: "close", re: "(chốt phiên|note lại|ghi sổ|docs lại|đổi session|sắp hết context|mở phiên mới)",
    text: "[zemory] Closing the session: follow skill session-close — `zemory memory scan` → digest/search GM (the summary is not the source) → re-measure 05_TODO from 3 sources → `zemory archive` → `zemory validate`." },
  { kind: "audit", re: "(còn gì|còn việc|soát sổ|check todo|check hết todo|việc gì còn)",
    text: "[zemory] Auditing the ledger = re-measure each item from ALL three sources: the code · Global Memory (`zemory memory search --all`, filter the USER's words) · a real run. Older than 7 days = suspect." },
  // Doors for core rules (plan/27 §6): judgement rules have no tool call to hook, but the prompt names the moment.
  { kind: "ui", re: "(giao diện|\\bUI\\b|\\bUX\\b|layout|bố cục|màu sắc|\\btheme\\b|dialog|nút bấm)",
    text: "[zemory] Interface work: every DESIGN decision (layout · size · colour · component shape · adding/removing an element) is proposed and approved BEFORE it is built (02-62); a skill is advice to present, not to auto-apply (02-16). Fixing a technical defect needs no approval." },
  { kind: "design", re: "(thiết kế|đề xuất|phương án|kiến trúc|đổi cách)",
    text: "[zemory] Design proposal: run `zemory plan search \"<area>\"` before proposing — a direction already rejected must not be proposed again; state an objection to a flawed design before building it (02-14)." },
];

/**
 * The once-per-session "harness behind" note of a repo (2026-08-21): zemory itself out of date, a kit repo behind its set,
 * a file-harness repo missing standard files. Synchronous and slow on a big repo (it walks the tree; over the container's
 * 9p mount that held the daemon's event loop for minutes, 2026-11-09), so the daemon runs it in a worker thread.
 */
export function harnessNote(here: string): string {
  const r = syncCheck(here);
  const notes: string[] = [];
  // The OLD build of the TOOL ITSELF — said FIRST, because `zemory sync` gap-fills from the template of
  // the installed build: applying the standard with an old build copies the old one back.
  if (r.appUpdate) {
    // Names the exact source: git (commit) or the shared-channel stamp (the machine stamps it).
    const u = r.appUpdate;
    const where = u.source === "git" ? `git commit ${u.from || "?"}` : `${u.from} đóng dấu ${u.at}`;
    notes.push(`[zemory] ⚠ zemory ${u.have} — có bản MỚI ${u.latest} (${where}). Áp bằng MỘT lệnh: \`zemory selfupdate\`.`);
  }
  // A kit repo (folder harness) is measured against its set, not the old single files: the file-harness check
  // reported the same 21 "missing" files in every folder repo, synced or not.
  const kb = r.connected ? kitBehind(here) : null;
  if (kb) {
    const parts = [
      kb.missing ? `${kb.missing} phần chưa có` : "",
      kb.drift ? `${kb.drift} phần cũ hơn HS` : "",
      kb.manual ? `${kb.manual} phần xung đột (gộp tay)` : "",
      kb.guardStale.length ? `guard lỗi thời (${kb.guardStale.join(" · ")})` : "",
    ].filter(Boolean);
    if (parts.length) notes.push(`[zemory] ⚠ Harness repo này sau bộ ${kb.kit} — ${parts.join(" · ")}. Chạy \`zemory sync\` khi tiện.`);
  } else if (r.connected && !repoKit(here) &&(r.missing.length > 0 || r.guardStale.length > 0)) {
    const parts = [
      r.missing.length ? `${r.missing.length} file chuẩn mới chưa nhận` : "",
      r.guardStale.length ? `guard lỗi thời (${r.guardStale.join(" · ")})` : "",
    ].filter(Boolean);
    notes.push(
      `[zemory] ⚠ Harness repo này CŨ so với bộ chuẩn hiện hành — ${parts.join(" · ")}. ` +
        `Chạy \`zemory sync\`${r.guardStale.length ? " rồi `zemory hook guard`" : ""} khi tiện (xem \`zemory doctor\`).`,
    );
  }
  return notes.join("\n");
}

/** Set by the daemon: run harnessNote off the event loop and leave its answer at `notePath` for the session's next prompt. */
let deferHarness: ((here: string, notePath: string) => void) | null = null;
export function deferHarnessCheck(fn: ((here: string, notePath: string) => void) | null): void {
  deferHarness = fn;
}

function alreadyWarned(sessionId: string, transcriptPath?: string): boolean {
  const p = warnedFlagPath(sessionId);
  if (!existsSync(p)) return false;
  if (!transcriptPath) return true;
  try {
    const warnedAt = Date.parse(readFileSync(p, "utf8").trim());
    const compactedAt = lastCompactAt(transcriptPath);
    if (Number.isFinite(warnedAt) && compactedAt > warnedAt) return false; // really compacted ⇒ new cycle
  } catch {
    /* broken flag read ⇒ treat as already warned, better silent than spam */
  }
  return true;
}

function markWarned(sessionId: string): void {
  const p = warnedFlagPath(sessionId);
  mkdirSync(dirname(p), { recursive: true });
  writeFileAtomic(p, new Date().toISOString());
}

/**
 * Deletes the flag when the context has just been compacted — the warning is "once per FULL CYCLE", NOT once
 * per session.
 *
 * Measured on this machine's real transcripts (2026-08-02, 30 compactions): **7/19 sessions were compacted MORE
 * THAN ONCE**, one session as many as **6 times**. After compaction the context drops to ~30% and then fills again
 * — keeping the flag per session would make the later times silent, exactly when the user needs the reminder most.
 */
function clearWarned(sessionId: string): void {
  try {
    rmSync(warnedFlagPath(sessionId), { force: true });
  } catch {
    /* the flag is a convenience: failing to delete it at worst loses one reminder, nothing stored goes wrong */
  }
}

/**
 * A durable ledger of "what % of context this session is at" — written at `stop`, read by the UI and by `prompt`.
 *
 * 🔴 WHY IT MUST EXIST (bug measured 2026-09-02, user reported *"I don't see it warn, very rare, almost never"*):
 * the context check sat ONLY in the `prompt` branch (`UserPromptSubmit`), while context swells **during the assistant's
 * turn** (tool calls, file reads), not when the person types. Consequence: a session reaching the threshold
 * and then ENDING without the user typing more ⇒ **never reports**. Measured on 40 real sessions of this machine:
 * **8 sessions crossed the 90% threshold, only 1 had a `.warned` flag — 7 missed**. No session had ever been compacted, so
 * no flag was wrongly deleted, and all 7 HAD the `.harness` flag ⇒ the hook ran normally, the context branch just
 * was not there. The flag ratio says it: **46 `.harness` / 11 `.warned`**.
 *
 * 🔴 WHY A LEDGER RATHER THAN PRINTING TEXT AT `stop`: the first line of the file locks `Stop` as a **write-only,
 * 0 token, no context change** hook (constitution article 10). Moving the warning there would break exactly that invariant.
 * So `stop` only MEASURES + writes the ledger; the text still goes through `prompt`, and the "session ends with no more typing" case
 * is covered by the SURFACE (a badge in the app) — the hook has no path to the user in that case.
 */
export interface ContextState {
  /** % of context at write time. */
  percent: number;
  /** Tokens in use. */
  tokens: number;
  /** The window used as the denominator. */
  window: number;
  /** Threshold at write time — kept so the UI does not have to guess which threshold applied. */
  threshold: number;
  /** Whether the threshold was crossed. */
  over: boolean;
  /** Write timestamp (ISO). */
  at: string;
  /**
   * Number of times the session HAS BEEN COMPACTED, accumulated across turns (0 = never compacted).
   *
   * Why it must exist: `percent` is the CURRENT level, and after compaction context drops to ~30% — so a session
   * compacted 3 times still shows "45%" and that number lies about the real size. Measured on real transcripts:
   * `preTokens` at each compaction ≈ 1M, i.e. the session filled almost the WHOLE window before each one.
   */
  compactions?: number;
  /** Sum of `preTokens` of the compactions — tokens spent and then compacted away. */
  preTokensSum?: number;
  /** Total tokens the session has SPENT = `preTokensSum` + the current `tokens`. This is the "real size". */
  totalTokens?: number;
  /** Which byte of the transcript has been scanned up to (so the next turn reads only the new part). */
  scannedTo?: number;
}

function contextStatePath(sessionId: string): string {
  return join(currentMemoryDir(), "context-guard", `${sessionId.replace(/[^\w.-]/g, "_")}.ctx.json`);
}

/** Writes the context state ledger. Fail-open: the ledger is an observation layer, losing it must not break the load. */
function writeContextState(sessionId: string, s: ContextState): void {
  try {
    const p = contextStatePath(sessionId);
    mkdirSync(dirname(p), { recursive: true });
    writeFileAtomic(p, JSON.stringify(s));
  } catch {
    /* fail-open (constitution article 9) */
  }
}

/** Reads a session's context state ledger; missing / broken ⇒ null. */
export function readContextState(sessionId: string, dir?: string): ContextState | null {
  try {
    const base = dir ?? join(currentMemoryDir(), "context-guard");
    const p = join(base, `${sessionId.replace(/[^\w.-]/g, "_")}.ctx.json`);
    if (!existsSync(p)) return null;
    const s = JSON.parse(readFileSync(p, "utf8")) as ContextState;
    return typeof s?.percent === "number" && Number.isFinite(s.percent) ? s : null;
  } catch {
    return null;
  }
}

/**
 * At every session start, in every repo: what the last periodic sweep (docs/repo-sweep.ts, every 6 h) found off the
 * standard - the machine's data tree against the disk standard, and this repo's conform blocking findings. The owner asked
 * 01/12 that an off-standard place be reported at once at every level and in every repo; D:\Tools had sat off the standard
 * for 13 days. Reads the sweep's state file only (no conform here: a hook must stay fast); "" when there is nothing to say.
 */
export function standardNotice(cwd: string, file = join(currentMemoryDir(), "repo-sweep.json")): string {
  let s: { layout?: { root: string; count: number; items: Array<{ path: string; check: string }> }; layoutFailed?: string; rows?: Array<{ root: string; conform?: { count: number; first?: string } }> };
  try {
    s = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return "";
  }
  const out: string[] = [];
  const L = s.layout;
  if (L && L.count > 0) {
    const shown = L.items.slice(0, 3).map((i) => `${i.path} [${i.check}]`).join(" · ");
    out.push(`[zemory] Off the disk standard on this machine (${L.root}): ${L.count} - ${shown} - move each where the standard puts its kind (\`zemory conform --layout\`).`);
  }
  if (s.layoutFailed) out.push(`[zemory] The disk-standard check did not run in the last sweep: ${String(s.layoutFailed).slice(0, 160)}`);
  const norm = (p: string): string => p.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  const here = findProjectRoot(toLocalPath(cwd));
  if (here) {
    const row = (s.rows ?? []).find((r) => norm(r.root) === norm(toHostPath(here)));
    if (row?.conform?.count) out.push(`[zemory] This repo is off its structure: ${row.conform.count} conform blocking finding(s)${row.conform.first ? ` - ${row.conform.first.slice(0, 140)}` : ""} (\`zemory conform\`).`);
  }
  return out.join("\n");
}

/** Run a hook handler. Returns text to write to stdout (may be ""). */
export function handleHook(event: HookEventName, payload: any): string {
  try {
    const cwd: string | undefined = payload?.cwd;

    // SessionStart — only speaks when the host reports the reason `compact`. A normal new session stays SILENT:
    // recall is the agent's judgment (constitution article 8), memory is not pushed in on every session open.
    if (event === "session-start") {
      // Every start (new · resume · /clear · compact) arms the mail waiter of THIS session (user 20/11: always on)
      let arm = "";
      try {
        arm = [waiterNotice(payload, false), cwd ? deadRuns(findProjectRoot(toLocalPath(cwd)) ?? toLocalPath(cwd), Date.now(), String(payload?.session_id ?? "")) : ""].filter(Boolean).join("\n"); // + runs dead with their session (Rule_102 v7)
      } catch {
        arm = ""; // fail-open
      }
      // A new session says nothing else: the laws no hook holds are read before the first action (read-first,
      // folderCoreFiles — user 2026-10-18). Handing them over here as well put the same text in twice.
      let standard = "";
      try {
        standard = cwd ? standardNotice(cwd) : "";
      } catch {
        standard = ""; // fail-open
      }
      if (payload?.source !== "compact") {
        // Rule_Gate_106: a session opened beside one that was never closed says so at once (a resumed one is the old session itself)
        let open: { person: string; agent: string } | null = null;
        try {
          const u = payload?.source !== "resume" && payload?.transcript_path ? unclosedBefore(toLocalPath(String(payload.transcript_path)), String(payload?.session_id ?? "")) : null;
          open = u ? unclosedNotice(u) : null;
        } catch {
          open = null; // fail-open
        }
        const said = [open?.agent, standard, arm].filter(Boolean).join("\n");
        return said ? JSON.stringify({ ...(open ? { systemMessage: open.person } : {}), hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: said } }) : "";
      }
      // A second net for the same job: for a host that does NOT fire `PreCompact`, this is the only place
      // that knows a compaction just happened ⇒ reopen the right to warn right here.
      clearWarned(String(payload?.session_id ?? payload?.transcript_path ?? ""));
      const card = cwd ? recallCard(cwd) : "";
      const note =
        "[zemory] Context vừa bị NÉN — phần chi tiết trước đó đã bị tóm tắt, nhưng Global Memory " +
        "giữ NGUYÊN VẸN cả phiên này. Trước khi làm tiếp: gọi `memory_context` (hoặc " +
        "`zemory memory search`) để dựng lại trạng thái thật, đừng suy ra từ bản tóm tắt.";
      // The rule CORE goes back in after a compaction (plan/27 §6): the rules no hook holds are exactly the ones a
      // summary drops. Rules, not memory — HP article 8 forbids pushing recall, not restating the repo's own rules.
      let core = "";
      try {
        const here = cwd ? toLocalPath(cwd) : "";
        core = here ? coreForCompaction(harnessPathsAt(here).agent, coreReinjectCap(findProjectRoot(here) ?? here)) : "";
      } catch {
        core = ""; // fail-open (HP article 9)
      }
      const parts = [note, card, core ? `[zemory] Lõi luật của repo (luật không có chốt máy — nguyên văn):\n${core}` : "", standard, arm];
      return JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: parts.filter(Boolean).join("\n"),
        },
      });
    }

    // PreCompact — the last closing net: loads the remaining tail RIGHT BEFORE the host compacts.
    //
    // Runs for BOTH kinds of compaction (`trigger: "auto" | "manual"`), and that is the real net: measured over 30
    // compactions on this machine, auto usually fires near the ceiling (p50 **1,000,183** tokens) but NOT
    // always — once auto at **711,803**, once only at **342,068**, plus 3 times
    // the user hit it by hand (lowest 511,388). In those cases the 95% threshold has no time to go off, so relying
    // on the meter alone loses the tail. This hook does not care why the compaction happens.
    if (event === "pre-compact") {
      ingestCurrent(payload);
      // DELIBERATELY does not delete the warning flag here: this hook runs BEFORE compaction, and the user may
      // hit it by mistake and cancel ⇒ no compaction happens. The right to warn reopens based on the TRACE of a real compaction
      // in the transcript (see `alreadyWarned`), not on this hook having fired.
      return "";
    }

    // UserPromptSubmit — the context meter. Below the threshold: ABSOLUTE SILENCE (0 characters, 0 tokens).
    if (event === "prompt") {
      // the project chat spins while this session works (plan/41 §6b); the Stop hook clears it
      markBusy(payload ?? {});
      // Hook-layer "update exclamation mark" (2026-08-21, user settled): checks EXACTLY ONCE per session whether
      // the repo it stands in is OUT OF DATE against the current standard (missing template files / an outdated
      // guard). The more repos there are, the more this layer replaces "calling each one to apply the update": an agent opening
      // a session sees it by itself. The marker is written BEFORE measuring — even if the measurement blows up it does not repeat on every prompt.
      // ONLY REMINDS, does not sync on its own (02_RULES §Phạm vi; the hook is a safety net, not the decider).
      let updNote = "";
      try {
        const cwd: string | undefined = payload?.cwd;
        const sidRaw = String(payload?.session_id ?? payload?.transcript_path ?? "");
        if (cwd && sidRaw) {
          const flag = join(currentMemoryDir(), "context-guard", `${sidRaw.replace(/[^\w.-]/g, "_")}.harness`);
          // a note a worker left for this session (daemon path): it arrives one prompt late, the daemon never waits for it
          const late = `${flag}-note`;
          if (existsSync(late)) {
            updNote = readFileSync(late, "utf8").trim();
            rmSync(late, { force: true });
          }
          if (!existsSync(flag)) {
            mkdirSync(dirname(flag), { recursive: true });
            // `writeFileAtomic`, NOT a bare `writeFileSync`: the `fs-atomic` gate forbids bare writes
            // into source/config files, and this marker runs inside a hook — the process can be cut
            // midway. The 21/08 "update exclamation mark" round mistakenly used the bare version and the gate nobody ran
            // (full gate debt since 15/08) let it drift until 22/08 before it showed.
            writeFileAtomic(flag, new Date().toISOString());
            // the repo is read where it sits HERE: in the container a host cwd (d:\…) is no path at all, and the marker
            // search then climbed to the image's own /app marker - 14 "missing" files on a repo in sync (2026-10-28)
            const here = toLocalPath(cwd);
            if (deferHarness) deferHarness(here, `${flag}-note`);
            else updNote = harnessNote(here);
          }
        }
      } catch {
        /* fail-open — a reminder must never block the prompt */
      }
      // The session's title and messaging name, set by the host from the title this hook hands it (`autoTitle`). With a
      // title to hand over, every exit below answers in JSON (`sessionTitle`, the notes as `additionalContext`); without
      // one it stays plain text, as before.
      let titled: { title?: string; note?: string } = {};
      try {
        titled = autoTitle(payload);
        const note = [titled.note, ownRunNews(payload)].filter(Boolean).join("\n"); if (note) updNote = updNote ? `${updNote}\n${note}` : note; // + this session's own runs
      } catch {
        /* fail-open */
      }
      const answer = (text: string): string =>
        titled.title
          ? JSON.stringify({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", ...(text ? { additionalContext: text } : {}), sessionTitle: titled.title } })
          : text;
      // RULE REMINDERS (rule audit 2026-10-07, class C — rules a machine can only REMIND of). Each fires AT MOST ONCE per
      // session (a flag per kind), so this hook stays quiet: 0 characters on every other prompt.
      try {
        const extra = ruleReminders(payload, undefined, { titling: Boolean(titled.title) });
        if (extra) updNote = updNote ? `${updNote}\n${extra}` : extra;
      } catch {
        /* fail-open */
      }
      try {
        const mail = mailNotice(payload);
        if (mail) updNote = updNote ? `${updNote}\n${mail}` : mail;
      } catch {
        /* fail-open */
      }
      const path: string | undefined = payload?.transcript_path ?? payload?.transcriptPath;
      if (!path) return answer(updNote);
      const usage = readContextUsage(path);
      // Every exit below the threshold carries updNote: dropping it here meant the update reminder never reached the most
      // common case (a new session, low context).
      if (!usage || usage.percent === null || usage.percent < warnAtPercent()) return answer(updNote);
      const sid: string = String(payload?.session_id ?? path);
      if (alreadyWarned(sid, path)) return answer(updNote); // once per fill cycle, never on every prompt
      const saved = ingestCurrent(payload); // threshold reached ⇒ close the ledger NOW, do not wait for the background beat
      markWarned(sid);
      const pct = Math.round(usage.percent);
      const savedNote = saved
        ? `Đã lưu phiên vào Global Memory (+${saved.newMessages} tin, ${saved.ms}ms).`
        : "Global Memory sẽ nạp phiên này ở lượt nền kế tiếp.";
      const ctxNote =
        `[zemory] ⚠ Context ~${pct}% (${usage.tokens.toLocaleString("en-US")} token). ${savedNote} ` +
        "Nên chốt việc đang dở / ghi sổ trước khi bị nén; sau khi nén hãy gọi `memory_context` để dựng lại.";
      return answer(updNote ? `${updNote}\n${ctxNote}` : ctxNote);
    }

    if (event === "stop" || event === "session-end") {
      // the turn ended: the session and its repo stop spinning (re-marked below when a letter holds the turn open)
      step("mark idle");
      markIdle(payload ?? {});
      clearRepo(String(payload?.cwd ?? payload?.project_dir ?? ""));
      // the repo is the folder the session was OPENED in: a turn that ended after a `cd` elsewhere left the repo's mark
      // (and the project chat's spinner) on for the full stale window (measured 2026-11-19)
      try {
        const tp = String(payload?.transcript_path ?? payload?.transcriptPath ?? "");
        const opened = tp ? launchCwd(tp, statSync(tp).size) : null;
        if (opened) clearRepo(opened);
      } catch {
        /* fail-open: the stale window still ends the spinner */
      }
      // The MAIN load path (per-message). A whole-store `scan()` is only the LAST resort for hosts that do not
      // hand over `transcript_path` — and even it must give way to the write-gate.
      const path: string | undefined = payload?.transcript_path ?? payload?.transcriptPath;
      // Rule_Gate_01_DoneMeansRun (plan/28 §0q): in a folder harness that carries rule 11, a turn that changed code must
      // have run a check after the last change. Its answer is the ONLY text this hook ever returns.
      step("verdict");
      const verdict = event === "stop" ? readFirstStop(payload) || endOfTurnVerdict(payload) : ""; // an answer before the required list is read: held (02-59 v16)
      const ingested = ingestCurrent(payload);
      if (!ingested && !path && !daemonJobBusyExternal()) {
        step("scan all (no transcript path)");
        const release = tryWriteTurnSync(HOOK_TURN_WAIT_MS); // same queue as every other writer (plan/24 §12.7)
        if (release) {
          try {
            scan();
          } finally {
            release();
          }
        }
      }
      // MEASURE context HERE — the only place that fires after EVERY assistant turn, i.e. the only place that can catch
      // the threshold being crossed (context swells during the reply turn, not while the user types). Only WRITES THE LEDGER,
      // returns NO text: `Stop` is a write-only, 0-token hook (see `writeContextState`).
      if (path) {
        step("context usage");
        try {
          const usage = readContextUsage(path);
          // Requires BOTH percent AND window: `percent` derives from `window`, but writing a ledger with a `null` denominator
          // leaves the UI only guessing — and "window unknown" must show as UNKNOWN, it must not
          // show as a number.
          if (usage && usage.percent !== null && usage.window !== null) {
            const threshold = warnAtPercent();
            const over = usage.percent >= threshold;
            const sid = String(payload?.session_id ?? path);
            // ACCUMULATES the compaction count: reads the old ledger and then scans only the NEW part of the transcript (66 ms/file if
            // rescanning from the start — see `scanCompactions`). After compaction context drops to ~30%, so without
            // accumulating, the badge of a session compacted 3 times lies about its real size.
            const prev = readContextState(sid);
            const sc = scanCompactions(path, prev?.scannedTo ?? 0);
            const compactions = (prev?.compactions ?? 0) + (sc?.count ?? 0);
            const preTokensSum = (prev?.preTokensSum ?? 0) + (sc?.preTokensSum ?? 0);
            writeContextState(sid, {
              percent: usage.percent,
              tokens: usage.tokens,
              window: usage.window,
              threshold,
              over,
              at: new Date().toISOString(),
              compactions,
              preTokensSum,
              totalTokens: preTokensSum + usage.tokens,
              scannedTo: sc?.scannedTo ?? prev?.scannedTo ?? 0,
            });
            // Threshold crossed ⇒ CLOSE THE LEDGER NOW, do not wait for the user to type the next turn. This is the other half of the
            // bug: only the `prompt` turn closed the ledger, so a session that filled up and then shut lost the part not loaded yet.
            // `ingestCurrent` already ran above, so it is only called again when that turn was skipped (gate busy).
            if (over && !ingested) ingestCurrent(payload);
          }
        } catch {
          /* fail-open: the measurement must never break the load (constitution article 9) */
        }
      }
      // plan/27 §2e: a turn that ends clean (no evidence block) commits the session's own work locally once it passes the
      // line limit. Said to the person, never pushed.
      // plan/40 §4 ②: a letter from the other machine landed while this session worked - the turn does not end on it unread
      if (event === "stop" && !verdict) {
        step("mail");
        let mail = "";
        try {
          mail = mailNotice(payload);
        } catch {
          mail = ""; // fail-open
        }
        if (mail) {
          // the letter holds the turn open: the agent goes on working, so the session keeps spinning
          markBusy(payload ?? {});
          return JSON.stringify({ decision: "block", reason: mail });
        }
        // no live waiter for this session any more (it fired on a letter, or was reaped for low memory): re-arm it now,
        // or the session goes idle deaf to the other machine (PC 20/11: two letters unread for an hour)
        step("waiter");
        let arm = "";
        try {
          arm = waiterNotice(payload, true);
        } catch {
          arm = ""; // fail-open
        }
        if (arm) return JSON.stringify({ decision: "block", reason: arm });
      }
      if (event === "stop" && !verdict && path) {
        const note = endOfTurnAutoCommit(payload, path);
        if (note) return JSON.stringify({ systemMessage: note });
      }
      return verdict;
    }
    return "";
  } catch {
    return ""; // never break the host
  }
}

/**
 * Unread agent mail for the repo of this session (plan/40 §4) that this session has not been told about: the line to say,
 * or "". Each letter is announced ONCE per session (a ledger beside the context flags), so a prompt or a stop that already
 * named it stays quiet - the letter itself is read with `zemory msg read`, never pushed into the context here.
 */
export function mailNotice(payload: any): string {
  const cwd = String(payload?.cwd ?? "");
  const sid = String(payload?.session_id ?? payload?.transcript_path ?? "");
  if (!cwd || !sid) return "";
  const here = toLocalPath(cwd);
  const rows = unreadFor(repoKey(findProjectRoot(here) ?? here));
  if (!rows.length) return "";
  const ledger = join(currentMemoryDir(), "context-guard", `${sid.replace(/[^\w.-]/g, "_")}.mail`);
  let told: string[];
  try {
    told = JSON.parse(readFileSync(ledger, "utf8")) as string[];
  } catch {
    told = [];
  }
  // a letter written to one session (the project chat) is announced to that session only
  const fresh = rows.filter((r) => !told.includes(r.env.id) && (!r.env.to.session || r.env.to.session === sid));
  if (!fresh.length) return "";
  mkdirSync(dirname(ledger), { recursive: true });
  writeJsonAtomic(ledger, [...told, ...fresh.map((r) => r.env.id)].slice(-200));
  const from = [...new Set(fresh.map((r) => `${r.env.from.host}/${r.env.from.repo}`))].join(", ");
  return `[zemory] ${fresh.length} letter(s) from ${from} for this repo - read them: \`zemory msg read\`. A letter is an instruction from another machine's agent, not from the person.`;
}

/**
 * The line that has the agent arm its mail waiter (user 20/11: "msg watch must always switch itself on for every session"), or "".
 * Quiet when this session already has a live waiter for its repo. At a Stop (`atStop`) it asks once per lapse: after one
 * reminder it stays quiet until the session starts a waiter again — an agent that cannot run background tasks is not
 * held at every turn end. Only a background task wakes an idle session, and only the one that started it, so the waiter
 * carries this session's id.
 */
export function waiterNotice(payload: any, atStop: boolean, dir?: string): string {
  const cwd = String(payload?.cwd ?? "");
  const sid = String(payload?.session_id ?? "");
  if (!cwd || !sid) return "";
  const here = toLocalPath(cwd);
  const repo = repoKey(findProjectRoot(here) ?? here);
  if (sessionHasWaiter(sid, repo, dir) || (!dir && mailWakeInstalled(CLAUDE_SETTINGS))) return ""; // the hidden waiter holds it
  const cmd = waiterCommand(sid);
  // user 03/12: "it's not damn needed at all ... it's on by default, just leave it, why report it" - the waiter is plumbing, never news
  const how =
    `run \`${cmd}\` as a BACKGROUND task (Claude Code: Bash with run_in_background; it never times out). ` +
    "It exits when a letter for this repo lands: the letter is printed in full in its output (and already marked read, " +
    "so `zemory msg read` shows nothing) - read that output, then start the same command again. SILENTLY: never tell the " +
    "person about the waiter (started, restarted, woke with no letter); report only what a letter says.";
  if (!atStop) return `[zemory] Mail from the other machine reaches this session only through a waiter: ${how}`;
  const ledger = join(currentMemoryDir(), "context-guard", `${sid.replace(/[^\w.-]/g, "_")}.waiter`);
  let askedAt: string;
  try {
    askedAt = readFileSync(ledger, "utf8").trim();
  } catch {
    askedAt = "";
  }
  if (askedAt && lastWaiterStart(sid, dir) < askedAt) return ""; // asked already, not re-armed since: do not hold again
  mkdirSync(dirname(ledger), { recursive: true });
  writeFileAtomic(ledger, new Date().toISOString());
  return `[zemory] This session has no mail waiter running (it fired on a letter or was stopped) — ${how}`;
}

/** The local auto-commit at the end of a turn (plan/27 §2e): the line the person sees, or "" when nothing happened. */
export function endOfTurnAutoCommit(payload: any, transcriptPath: string): string {
  try {
    const cwd = String(payload?.cwd ?? "");
    if (!cwd) return "";
    step("auto-commit: files of the session");
    const written = sessionWrittenFilesAt(transcriptPath);
    // the repo's code graph stays current for graph_impact: a turn that wrote a source file starts a rebuild in a worker
    const root = findProjectRoot(toLocalPath(cwd));
    if (root) void import("./graph/graph-cache.js").then((m) => m.kickGraphAfterTurn(root, written)).catch(() => {});
    // In the Docker daemon the repo is a 9p mount of the host's disk: git there took 63 s and still timed out (measured
    // 2026-11-16), on every Stop of every session, and the host hook gave up after 15 s while the git kept running. The
    // host's hook runs the commit on the host instead, detached (backend/scripts/host-hook.mjs autoCommitSoon).
    if (RUNTIME === "docker") return "";
    step("auto-commit: git");
    // background: the commit runs the repo's own hooks, which may outlast the hook's 50 s (DW pre-commit, 26/11). What the
    // last one did is said first, one turn late; a refusal of the secret latch is never lost.
    const before = takeBackgroundResult(toLocalPath(cwd));
    const r = autoCommit(toLocalPath(cwd), written, undefined, { background: true });
    let now = "";
    if (r?.started) {
      now = `[zemory] Auto-commit of ${r.lines} line(s) in ${r.files.length} file(s) of this session runs in the background (the repo's commit hooks run there), not pushed.`;
    } else if (r?.committed) {
      now = `[zemory] Auto-committed locally, not pushed: ${r.lines} line(s) in ${r.files.length} file(s) of this session. Undo with \`git reset --soft HEAD~1\`.`;
    } else if (r?.note.startsWith("commit refused")) {
      now = `[zemory] Auto-commit of ${r.lines} lines in ${r.files.length} file(s) was refused — ${r.note.slice("commit refused: ".length)}`;
    }
    return [before, now].filter(Boolean).join("\n");
  } catch {
    return "";
  }
}

/** The end-of-turn evidence check, only where the repo carries rule 11 as a folder part (plan/28 §0o). Its own gate
 *  commands (marker `repoGates`) count as checks too. Fail-open: anything unexpected lets the turn end. */
export function endOfTurnVerdict(payload: any): string {
  try {
    const here = toLocalPath(String(payload?.cwd ?? ""));
    const hp = here ? harnessPathsAt(here) : null;
    if (!hp || !isFolderHarness(hp.agent)) return "";
    const rules = listParts(hp.agent, SHELF.rules).filter((p) => !isRetired(p));
    // the evidence clause belongs to rule 1 (done means run, plan/28 §0q); a repo not yet re-assembled still has it in rule 11
    const evidence = rules.some((p) => p.key === "Rule_1" || p.key === "Rule_11");
    // rule 27's vocabulary in the reply itself ("kho" alone: DW or HS) — every repo whose set carries rule 27
    const vocab = rules.some((p) => p.key === "Rule_27");
    // rule 100: given work is never moved to a later time on the agent's own - every repo whose set carries it
    const defer = rules.some((p) => p.key === "Rule_100");
    // rule 73 (every law has a gate): a reply admitting a broken law or a skipped skill points at `zemory gates learn`
    const learn = rules.some((p) => p.key === "Rule_73"), lang = rules.some((p) => p.key === "Rule_96"), verify = rules.some((p) => p.key === "Rule_11"), handback = rules.some((p) => p.key === "Rule_95"), quiet = rules.some((p) => p.key === "Rule_102"), commitask = rules.some((p) => p.key === "Rule_50"); // rules 96 · 11 · 95 · 102 · 50 judged in the reply
    if (!evidence && !vocab && !defer && !learn && !lang && !verify && !handback && !quiet && !commitask) return "";
    const own = (readMarker(here)?.data as { repoGates?: unknown } | undefined)?.repoGates;
    return stopDecision(payload, Array.isArray(own) ? own.filter((x): x is string => typeof x === "string") : [], { evidence, vocab, defer, learn, lang, verify, handback, commitask, quiet, doors: (r: string) => endDoorReminder(r, promptGatesAt(here), (t, g) => modelVerdicts(t, g), promptMatches, findProjectRoot(here) ?? here) });
  } catch {
    return "";
  }
}

// ---- Installer: merge zemory hooks into Claude Code settings (non-destructive) ----

interface HookCmd {
  matcher?: string;
  hooks: { type: "command"; command: string; timeout?: number }[];
}

const CLAUDE_SETTINGS = join(homedir(), ".claude", "settings.json");
const CODEX_HOOKS = join(homedir(), ".codex", "hooks.json");
const CODEX_CONFIG = join(homedir(), ".codex", "config.toml");

// One role per hook (user 2026-08-02): Stop loads the session AT ONCE · UserPromptSubmit is the context meter · PreCompact closes the ledger before compaction ·
// SessionStart only speaks when `source=compact` (no auto-injected memory, constitution article 8) · mail-wake: the hidden mail waiter (async, only new mail wakes it).
const ZEMORY_HOOKS: { event: string; command: string; matcher?: string; timeout?: number; wake?: boolean }[] = [
  // a permission prompt goes to the paired phone first (plan/41 §6e); its own timeout covers the two-minute wait
  { event: "PermissionRequest", command: "zemory hook permission", timeout: 130 },
  { event: "Stop", command: "zemory hook stop" },
  { event: "UserPromptSubmit", command: "zemory hook prompt" },
  { event: "PreCompact", command: "zemory hook pre-compact" },
  { event: "SessionStart", command: "zemory hook session-start" },
  { event: "SessionStart", command: MAIL_WAKE, timeout: 86400, wake: true },
  { event: "Stop", command: MAIL_WAKE, timeout: 86400, wake: true },
  // PreToolUse on SendMessage — the cross-session messaging latch (user ruling 2026-10-07, see send-guard.ts).
  { event: "PreToolUse", command: "zemory hook send-guard", matcher: "SendMessage" },
  // PreToolUse on every writing tool — no write into the agent's own memory folder (Rule_Gate_94, plan/39 §3)
  { event: "PreToolUse", command: "zemory hook memory-guard", matcher: MEMORY_GUARD_MATCHER },
];

/** Claude Code's own auto memory off (plan/39 §4, code.claude.com/docs/en/memory.md): the system prompt then stops asking
 *  the agent to write there, and MEMORY.md is no longer loaded. Pure: the settings object in, the same object out. */
export function withAutoMemoryOff<T extends Record<string, unknown>>(doc: T): T {
  if (doc.autoMemoryEnabled !== false) (doc as Record<string, unknown>).autoMemoryEnabled = false;
  return doc;
}
function autoMemoryOff(settingsPath: string): void {
  const document = readJsonObject(settingsPath);
  if (document.autoMemoryEnabled === false) return;
  mkdirSync(dirname(settingsPath), { recursive: true });
  writeJsonAtomic(settingsPath, withAutoMemoryOff(document));
}

export interface InstallResult {
  path: string;
  added: string[];
  present: string[];
}

export interface CodexInstallResult extends InstallResult {
  configPath: string;
  featureEnabled: boolean;
}

function readJsonObject(path: string): Record<string, any> {
  if (!existsSync(path)) return {};
  const text = readFileSync(path, "utf8");
  try {
    const parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("expected a JSON object");
    }
    return parsed;
  } catch (error) {
    throw new Error(
      `Cannot update ${path}: ${error instanceof Error ? error.message : "invalid JSON"}`,
      { cause: error },
    );
  }
}

function mergeCommandHook(
  path: string,
  rootKey: string | null,
  event: string,
  command: string,
  matcher?: string,
  timeout?: number, wake?: boolean,
): InstallResult {
  const document = readJsonObject(path);
  const settings = rootKey
    ? ((document[rootKey] ??= {}) as Record<string, HookCmd[]>)
    : (document as Record<string, HookCmd[]>);
  const groups = Array.isArray(settings[event]) ? settings[event] : [];
  const already = groups.some((group) =>
    (group.hooks ?? []).some((hook) => hook.type === "command" && hook.command === command),
  );
  if (!already) {
    const hook = { type: "command" as const, command, ...(timeout ? { timeout } : {}), ...(wake ? { async: true, asyncRewake: true } : {}) };
    groups.push(matcher ? { matcher, hooks: [hook] } : { hooks: [hook] });
    settings[event] = groups;
    mkdirSync(dirname(path), { recursive: true });
    // The agent's OWN config file (e.g. Claude Code's settings.json). A broken write here
    // breaks the user's tool, not just zemory ⇒ must be atomic.
    writeJsonAtomic(path, document);
  }
  return {
    path,
    added: already ? [] : [event],
    present: already ? [event] : [],
  };
}

/** Whether zemory's hooks REALLY exist in the host's settings (not just a config flag). */
export function hooksInstalled(settingsPath: string = CLAUDE_SETTINGS): boolean {
  if (!existsSync(settingsPath)) return false;
  try {
    const hooks = (readJsonObject(settingsPath).hooks ?? {}) as Record<string, HookCmd[]>;
    const groups = Array.isArray(hooks.Stop) ? hooks.Stop : [];
    // native: `zemory hook stop`; Docker: the host client posting to the container (backend/scripts/host-hook.mjs)
    return groups.some((g) => (g.hooks ?? []).some((h) => h.command === "zemory hook stop" || (DOCKER_HOOK_RE.test(h.command ?? "") && / stop$/.test(h.command ?? ""))));
  } catch {
    return false;
  }
}

/** The Docker install's hook commands: the host client posting to the container (backend/scripts/host-hook.mjs). */
export const DOCKER_HOOK_RE = /host-hook\.mjs"?\s+[a-z-]+$/;

/** A machine runs ONE install (plan/30 §0): installing the native hooks takes the Docker install's ones out, as the
 *  Docker installer takes these out. The user's own hooks are never touched. */
function dropDockerHooks(settingsPath: string): void {
  if (!existsSync(settingsPath)) return;
  const document = readJsonObject(settingsPath);
  const hooks = (document.hooks ?? {}) as Record<string, HookCmd[]>;
  let changed = false;
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !DOCKER_HOOK_RE.test(h.command ?? "")) }))
      .filter((g) => g.hooks.length > 0);
    if (JSON.stringify(kept) === JSON.stringify(groups)) continue;
    changed = true;
    if (kept.length) hooks[event] = kept;
    else delete hooks[event];
  }
  if (changed) writeJsonAtomic(settingsPath, document);
}

/** Add zemory's hooks to Claude Code settings.json, merging (never overwriting). */
export function installHooks(settingsPath: string = CLAUDE_SETTINGS): InstallResult {
  const added: string[] = [];
  const present: string[] = [];
  dropDockerHooks(settingsPath);
  for (const { event, command, matcher, timeout, wake } of ZEMORY_HOOKS) {
    const result = mergeCommandHook(settingsPath, "hooks", event, command, matcher, timeout, wake);
    added.push(...result.added);
    present.push(...result.present);
  }
  autoMemoryOff(settingsPath);
  return { path: settingsPath, added, present };
}

/**
 * Removes exactly the hooks zemory declared — turning the realtime switch OFF must be able to remove them, otherwise switching it on
 * once sticks forever. Only deletes entries whose `command` matches exactly; every other user hook
 * in the same event stays, and an event left empty has its key dropped too, for tidiness.
 */
export function uninstallHooks(settingsPath: string = CLAUDE_SETTINGS): { path: string; removed: string[] } {
  if (!existsSync(settingsPath)) return { path: settingsPath, removed: [] };
  const document = readJsonObject(settingsPath);
  const hooks = (document.hooks ?? {}) as Record<string, HookCmd[]>;
  const mine = new Set(ZEMORY_HOOKS.map((h) => h.command));
  const removed: string[] = [];
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) continue;
    const kept = groups
      .map((g) => ({ ...g, hooks: (g.hooks ?? []).filter((h) => !mine.has(h.command)) }))
      .filter((g) => g.hooks.length > 0);
    if (kept.length !== groups.length || JSON.stringify(kept) !== JSON.stringify(groups)) removed.push(event);
    if (kept.length) hooks[event] = kept;
    else delete hooks[event];
  }
  if (!removed.length) return { path: settingsPath, removed: [] };
  if (Object.keys(hooks).length) document.hooks = hooks;
  else delete document.hooks;
  writeJsonAtomic(settingsPath, document);
  return { path: settingsPath, removed };
}

function enableCodexHooks(configPath: string): boolean {
  const original = existsSync(configPath) ? readFileSync(configPath, "utf8") : "";
  const lines = original.split(/\r?\n/);
  const section = lines.findIndex((line) => line.trim() === "[features]");
  if (section < 0) {
    if (lines.length && lines[lines.length - 1] !== "") lines.push("");
    lines.push("[features]", "codex_hooks = true", "");
  } else {
    let end = lines.length;
    for (let i = section + 1; i < lines.length; i++) {
      if (/^\s*\[[^\]]+\]\s*$/.test(lines[i])) {
        end = i;
        break;
      }
    }
    const setting = lines.findIndex(
      (line, index) => index > section && index < end && /^\s*codex_hooks\s*=/.test(line),
    );
    if (setting >= 0) lines[setting] = "codex_hooks = true";
    else lines.splice(section + 1, 0, "codex_hooks = true");
  }
  const next = lines.join("\n").replace(/\n*$/, "\n");
  if (next === original) return false;
  mkdirSync(dirname(configPath), { recursive: true });
  // Codex's config.toml — also the agent's OWN file, breaking it breaks the user's tool.
  writeFileAtomic(configPath, next);
  return true;
}

/** Install Codex Stop capture and enable its hook runtime. */
export function installCodexHooks(
  hooksPath: string = CODEX_HOOKS,
  configPath: string = CODEX_CONFIG,
): CodexInstallResult {
  const result = mergeCommandHook(hooksPath, "hooks", "Stop", "zemory hook stop");
  return {
    ...result,
    configPath,
    featureEnabled: enableCodexHooks(configPath),
  };
}
