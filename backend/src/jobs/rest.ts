// A finished session is closed by the machine: finished sessions stood open all day, because a close needed an opener who
// remembered it. The daemon looks every 10 minutes (scheduler.ts): a session that sat idle for REST_IDLE_MS, with no run of its own alive
// and no unread letter, is asked by letter to run harness-session-close and to answer with one command - `zemory rest --ready`
// (closed: the command measures it, then a hidden one-shot task ends the process and its window) or `zemory rest --keep "<why>"`.
// The agent judges whether its work is done; the machine measures the close. A session at work, or waiting on a dialog, is never
// touched, and one that does not answer is named to the person once, never killed.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, hostname, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { closeSkillDir, liveRuns } from "../commands/next-close.js";
import { findProjectRoot } from "../core/config.js";
import { harnessHome } from "../core/harness-home.js";
import { currentMemoryDir } from "../memory/db.js";
import { forSession, queueMail, unreadFor } from "../memory/mail.js";
import { sessionFactsOf, transcriptOf } from "../memory/session-facts.js";
import { writeFileAtomic } from "../util/fs-atomic.js";

/** Idle this long = asked whether it is finished. The agent's own pick, like the two below: nobody named a number. */
export const REST_IDLE_MS = 2 * 60 * 60_000;
/** Asked and still not closed after this long = named to the person, once. */
export const REST_GRACE_MS = 60 * 60_000;
/** A session that answered --keep is not asked again before this. */
export const REST_KEEP_MS = 12 * 60 * 60_000;

export interface RestRecord { pid: number; sessionId: string; cwd: string; name: string; status: string; statusAt: number; kind: string; entry: string }
/** What the machine remembers of one session it asked. */
export interface RestNote { name: string; repo: string; askedAt: number; state: "asked" | "ready" | "kept" | "told"; until?: number; why?: string }
interface RestState { off?: boolean; notes: Record<string, RestNote> }

const claudeHome = (): string => process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude");
export const restDir = (): string => join(currentMemoryDir(), "rest");
const stateFile = (): string => join(restDir(), "state.json");
export const restLog = (): string => join(restDir(), "rest.log");

export function readRest(): RestState {
  try {
    const j = JSON.parse(readFileSync(stateFile(), "utf8")) as RestState;
    return { off: Boolean(j.off), notes: j.notes ?? {} };
  } catch {
    return { notes: {} };
  }
}
/** Change the state on a fresh read: the daemon and a session's command both write it. */
export function changeRest(change: (s: RestState) => void): void {
  mkdirSync(restDir(), { recursive: true });
  const s = readRest();
  change(s);
  writeFileAtomic(stateFile(), JSON.stringify(s, null, 2));
}
export function logRest(line: string): void {
  mkdirSync(restDir(), { recursive: true });
  appendFileSync(restLog(), `${new Date().toISOString()} ${line}\n`);
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as { code?: string }).code === "EPERM";
  }
};

/** The sessions Claude Code lists whose process runs. */
export function restRecords(): RestRecord[] {
  const dir = join(claudeHome(), "sessions");
  const out: RestRecord[] = [];
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => /^\d+\.json$/.test(f));
  } catch {
    return out;
  }
  for (const f of files) {
    try {
      const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
      const r = { pid: Number(j.pid), sessionId: String(j.sessionId ?? ""), cwd: String(j.cwd ?? ""), name: String(j.name ?? ""), status: String(j.status ?? ""), statusAt: Number(j.statusUpdatedAt ?? j.updatedAt ?? 0), kind: String(j.kind ?? ""), entry: String(j.entrypoint ?? "") };
      if (r.pid > 0 && r.sessionId && r.name && alive(r.pid)) out.push(r);
    } catch {
      /* torn file */
    }
  }
  return out;
}

export interface RestFacts {
  status: string;
  /** a terminal session of a repo that carries the close skill */
  closable: boolean;
  /** since the session last did anything */
  quietMs: number;
  runs: number;
  unread: number;
  /** when the person last typed into it (0 = never) */
  lastWord: number;
  note?: RestNote;
}
export type RestAct = "leave" | "ask" | "tell" | "forget";

/** What to do with one session now, and why. Pure: the whole rule of the sweep. */
export function restVerdict(f: RestFacts, now: number): { act: RestAct; why: string } {
  if (!f.closable) return { act: "leave", why: "not a terminal session of a repo with the close skill" };
  if (f.status !== "idle") return { act: "leave", why: `its record reads ${f.status || "nothing"}` };
  const n = f.note;
  // the person typed after the question: whatever was asked or answered before is about older work
  if (n && f.lastWord > n.askedAt) return { act: "forget", why: "the person typed into it since" };
  if (f.runs) return { act: "leave", why: `${f.runs} run(s) of its own alive` };
  if (n?.state === "kept" && now < (n.until ?? 0)) return { act: "leave", why: `kept: ${n.why ?? ""}` };
  if (n?.state === "told") return { act: "leave", why: "did not close; the person was told" };
  if (n && (n.state === "asked" || n.state === "ready"))
    return now - n.askedAt < REST_GRACE_MS ? { act: "leave", why: "asked, closing" } : { act: "tell", why: n.state === "ready" ? "said it was ready but still stands open" : "asked to close and gave no answer" };
  if (f.quietMs < REST_IDLE_MS) return { act: "leave", why: `idle for ${Math.floor(f.quietMs / 60_000)} minutes only` };
  if (f.unread) return { act: "leave", why: `${f.unread} unread letter(s)` };
  return { act: "ask", why: `idle for ${Math.floor(f.quietMs / 60_000)} minutes` };
}

/** How long a session has been quiet, by its record alone. Never by the time of its transcript file: the host adds rows with no
 *  turn to it (mode, title, account) while the session sits idle, and two sessions idle for 12 and 13 hours read as 44 minutes.
 *  A record with no time is not quiet. */
export const quietOf = (r: Pick<RestRecord, "statusAt">, now: number): number => (r.statusAt > 0 ? Math.max(0, now - r.statusAt) : 0);

export function restFacts(r: RestRecord, note: RestNote | undefined, now: number): RestFacts & { repo: string } {
  const repo = findProjectRoot(r.cwd) ?? r.cwd;
  const closable = r.kind === "interactive" && r.entry === "cli" && existsSync(join(closeSkillDir(repo), "flow.json"));
  const file = closable ? transcriptOf(r.sessionId) : null;
  let quietMs = 0, lastWord = 0;
  if (file) {
    quietMs = quietOf(r, now);
    // the transcript is read whole only for a session that was asked: it can be tens of MB
    if (note && r.status === "idle") for (const w of sessionFactsOf(file).words) lastWord = Math.max(lastWord, Date.parse(w.at) || 0);
  }
  return {
    repo, status: r.status, closable: closable && file !== null, quietMs, lastWord, note,
    runs: liveRuns(repo, r.sessionId, now).length,
    unread: unreadFor(basename(repo)).filter((m) => forSession(m.env, r.sessionId)).length,
  };
}

/** The letter that asks. Its first line names the work, as the send guard wants of every letter. */
export function askLetter(repo: string, idleMinutes: number, home = "docs"): string {
  return [
    `Need ${repo}: this session looks finished - close it, or say why it stays`,
    `What happened: the machine measured this session idle for ${idleMinutes} minutes, with no run of its own alive and no unread letter. Finished sessions are closed by the machine; the person does not have to ask for it.`,
    "The last reply asks the person something they have not answered: the session waits for them and stays open - run `zemory rest --keep \"waits for the person's answer: <the question>\"` and nothing else.",
    `Nothing is left to do now (work that waits on another repo counts as nothing to do now): run the skill harness-session-close in full. Whatever waits goes into ${home}/agent/04_TODO.md with what is needed to go on, and the tree is committed clean. Then run \`zemory rest --ready\` and end the turn: it measures the close, and this session and its window are closed about a minute after the turn ends.`,
    "Work of your own is really in hand: run `zemory rest --keep \"<why>\"` and go on with it.",
    "Start no new work for this letter, and do not run `zemory next`. Send no letter back: the command is the answer.",
  ].join("\n");
}

/** One look at every live session. Returns what was done, for the daemon's log. */
export function restSweep(now = Date.now()): string[] {
  const out: string[] = [];
  if (process.platform !== "win32" || readRest().off) return out;
  const recs = restRecords();
  const notes = readRest().notes;
  for (const r of recs) {
    try {
      const f = restFacts(r, notes[r.sessionId], now);
      const v = restVerdict(f, now);
      if (v.act === "leave") continue;
      const repo = basename(f.repo);
      if (v.act === "forget") changeRest((s) => { delete s.notes[r.sessionId]; });
      else if (v.act === "ask") {
        // noted first: a letter that went out and was not noted would be sent again at every look
        changeRest((s) => { s.notes[r.sessionId] = { name: r.name, repo, askedAt: now, state: "asked" }; });
        queueMail({ to: { host: hostname(), repo, session: r.sessionId, title: r.name }, body: askLetter(repo, Math.floor(f.quietMs / 60_000), harnessHome(f.repo)), from: { repo: "Zemory" } });
      } else {
        changeRest((s) => { const n = s.notes[r.sessionId]; if (n) n.state = "told"; });
        tellPerson(`Phiên ${r.name} (${repo}) đã xong việc nhưng máy không tự đóng được: ${f.note?.state === "ready" ? "nó báo đã chốt sổ mà cửa sổ vẫn còn mở" : "máy nhắn chốt sổ mà nó không trả lời"}. Phiên vẫn mở nguyên, không mất gì.`);
      }
      logRest(`${v.act} ${r.name}: ${v.why}`);
      out.push(`${v.act} ${r.name}: ${v.why}`);
    } catch (e) {
      out.push(`skipped ${r.name}: ${(e as Error).message}`);
    }
  }
  // a session that is gone needs no note
  const live = new Set(recs.map((r) => r.sessionId));
  if (Object.keys(notes).some((id) => !live.has(id))) changeRest((s) => { for (const id of Object.keys(s.notes)) if (!live.has(id)) delete s.notes[id]; });
  return out;
}

/** One line to the person, in the project chat. */
export function tellPerson(body: string): void {
  queueMail({ to: { host: hostname(), repo: "user" }, body, from: { repo: "Zemory" } });
}

/** The script of the hidden one-shot task that closes session `pid`: it waits for the turn to end, then for a minute in which
 *  nothing moves (a line the person types in it calls the close off), keeps the window's place, ends the process, closes the
 *  window by its handle and measures that both are gone (place.ps1 of skill session-launch). A window that holds other tabs is
 *  left standing. `own` gone = a newer close of the same session took over. */
export function restScript(o: { pid: number; sid: string; name: string; rec: string; log: string; task: string; hdir: string; own: string; place: string; places: string }): string {
  const q = (s: string) => s.replace(/'/g, "''");
  const [name, rec, log, task, hdir, own, place, places] = [o.name, o.rec, o.log, o.task, o.hdir, o.own, o.place, o.places].map(q);
  return String.raw`$ErrorActionPreference = 'Continue'
function Rec { try { Get-Content -LiteralPath '${rec}' -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $null } }
function Log($t) { Add-Content -LiteralPath '${log}' -Value ((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ') + ' ' + $t) -Encoding UTF8 }
function Mine { Test-Path -LiteralPath '${own}' }
function Same($r) { $r -and $r.sessionId -eq '${o.sid}' }
function Place($verb) { (& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File '${place}' $verb -Name '${name}' | Out-String).Trim() }
function Close-Session {
  $r = Rec; for ($i = 0; $i -lt 1800 -and (Mine) -and (Same $r) -and $r.status -ne 'idle'; $i++) { Start-Sleep 1; $r = Rec }
  if (-not (Mine)) { return 'dropped ${name}: a newer close took over' }
  if (-not (Same $r) -or $r.status -ne 'idle') { return 'NOT closed ${name}: its turn did not end, or the session changed' }
  $at = $r.statusUpdatedAt
  for ($i = 0; $i -lt 60; $i++) { Start-Sleep 1; $r = Rec; if (-not (Same $r) -or $r.status -ne 'idle' -or $r.statusUpdatedAt -ne $at) { return 'called off ${name}: the session went on working' } }
  $p = Get-CimInstance Win32_Process -Filter 'ProcessId=${o.pid}'
  if (-not $p -or $p.Name -ne 'claude.exe') { return 'NOT closed ${name}: pid ${o.pid} is no claude.exe' }
  $save = Place '-Save'; if ($LASTEXITCODE -ne 0) { return 'NOT closed ${name}: its place was not kept - ' + $save }
  $k = (Get-Content -LiteralPath '${places}' -Raw -Encoding UTF8 | ConvertFrom-Json).'${o.sid}'
  $r = Rec; if (-not (Same $r) -or $r.status -ne 'idle' -or $r.statusUpdatedAt -ne $at) { return 'called off ${name}: the session went on working' }
  & taskkill.exe /PID ${o.pid} /T /F | Out-Null
  Start-Sleep 2
  if ($k -and $k.tabs -le 1) {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    try {
      $w = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr][int64]$k.handle)
      if (($w.Current.Name -replace '^[^\w]+', '') -eq '${name}') { $w.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close(); Start-Sleep 2 }
    } catch { }
  }
  $gone = Place '-Gone'; if ($LASTEXITCODE -ne 0) { return 'NOT closed ${name}: ' + $gone }
  'closed ${name}: process and window measured gone'
}
Log (Close-Session | Select-Object -Last 1)
if (Mine) { schtasks /delete /tn '${task}' /f | Out-Null; Remove-Item -LiteralPath '${hdir}' -Recurse -Force -ErrorAction SilentlyContinue }`;
}

/** Leave the hidden one-shot task of restScript: outside the process tree of the call that starts it (the host ends that tree),
 *  through wscript so that no window shows, as `zemory next` does. */
export function startRest(o: { pid: number; sid: string; name: string }): string {
  const task = `zemory-rest-${o.sid.slice(0, 8)}`, hdir = join(tmpdir(), "zemory-rest", o.sid), own = join(hdir, randomUUID());
  const ps = restScript({
    ...o, task, hdir, own, log: restLog(),
    rec: join(claudeHome(), "sessions", `${o.pid}.json`),
    place: join(claudeHome(), "skills", "session-launch", "scripts", "place.ps1"),
    places: join(claudeHome(), "session-places.json"),
  });
  const ps1 = join(hdir, "rest.ps1"), vbs = join(hdir, "rest.vbs");
  mkdirSync(restDir(), { recursive: true });
  rmSync(hdir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  mkdirSync(hdir, { recursive: true });
  writeFileSync(own, "");
  writeFileSync(ps1, "\ufeff" + ps, "utf8");
  writeFileSync(vbs, 'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File ""' + ps1 + '""", 0, False\r\n', "latin1");
  execFileSync("schtasks", ["/create", "/tn", task, "/tr", `wscript.exe "${vbs}"`, "/sc", "once", "/st", "23:59", "/f"], { encoding: "utf8", windowsHide: true });
  execFileSync("schtasks", ["/run", "/tn", task], { encoding: "utf8", windowsHide: true });
  return task;
}
