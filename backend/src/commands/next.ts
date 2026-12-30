// zemory next - a spent session hands over to a fresh conversation in its own window (the person 21/12: agents did not close
// or open their own sessions, the person did it by hand every time; one shared script, called from one shared skill; and
// "why not clear and start again instead of closing the terminal"). The session runs harness-session-close first; this
// command runs the skill's machine steps (flow.json, next-close.ts), refuses while work runs, the close is incomplete or
// another session lives in the repo (no duplicate, skill session-launch), then leaves a hidden one-shot task that waits for
// this turn to end, types /clear into the session's own input box and then the first message ("làm tiếp …"). Same process,
// same window, same place on the screen; a new conversation that runs harness-session-open and builds the handover.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { harnessHome, harnessState } from "../core/harness-home.js";
import { atHome } from "../docs/adapt.js";
import { clearDir, closeStateOfFile } from "../memory/close-state.js";
import { owedHere, owedLine } from "../memory/mail-owed.js";
import { launchedName, probeClaude } from "../platform/claude-probe.js";
import { closeRun, closeSkillDir } from "./next-close.js";

const USAGE = [
  "zemory next [--next \"<what the next conversation goes on with>\"] [--check] [--dry]",
  "  run by a spent session AFTER harness-session-close: clears the session in place and starts it again on the handover",
  "  --check  only say whether this session is spent and ready   --dry  every check, nothing cleared",
];

const claudeHome = (): string => process.env.ZEMORY_CLAUDE_HOME || join(homedir(), ".claude");
export const projectDir = (repo: string): string => join(claudeHome(), "projects", repo.replace(/[:\\/_. ]/g, "-"));

/** What still stops a hand-over, read from the session's transcript and `git status --short`; [] = ready. */
export function closeGaps(transcript: string, gitStatus: string): string[] {
  const gaps: string[] = [];
  const at = transcript.lastIndexOf('"compact_boundary"');
  if (!/"skill"\s*:\s*"harness-session-close"/.test(at >= 0 ? transcript.slice(at) : transcript))
    gaps.push("harness-session-close has not run" + (at >= 0 ? " since the last compaction" : " in this session") + ": run it in full first");
  const dirty = gitStatus.split(/\r?\n/).filter((l) => l.trim());
  if (dirty.length) gaps.push(`the tree is not clean (${dirty.length} path(s), first: ${dirty[0].trim()}): commit them in session-close`);
  return gaps;
}

/** The words every first message carries, and nothing else writes into a new conversation: the cleared session's transcript
 *  holds them once the message was really sent (no quote or backslash, so they read the same inside the transcript's JSON). */
export const HANDOVER_MARK = "đã chốt sổ rồi tự /clear bằng zemory next";

/** The first message of the cleared session (read by the session, so in the person's language): one line, no line break. */
export function firstMessage(oldName: string, next: string, home = "docs"): string {
  const clean = (s: string) => s.replace(/`/g, "'").replace(/[\r\n]+/g, " ").trim();
  const read = atHome(", đọc khối bàn giao mới nhất trong docs/agent/04_TODO.md rồi làm mục mở đầu tiên.", home);
  return clean(`làm tiếp${next ? ": " + next : ""}. Phiên trước ${oldName} ${HANDOVER_MARK}${read}`);
}

function sessionRecords(): Array<{ pid: number; sessionId: string; cwd: string; name: string }> {
  const dir = join(claudeHome(), "sessions");
  const out: Array<{ pid: number; sessionId: string; cwd: string; name: string }> = [];
  let files: string[];
  try { files = readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)); } catch { return out; }
  for (const f of files) {
    try {
      const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
      out.push({ pid: Number(j.pid || f.split(".")[0]), sessionId: String(j.sessionId || ""), cwd: String(j.cwd || ""), name: String(j.name || "") });
    } catch { /* torn file */ }
  }
  return out;
}

const sameDir = (a: string, b: string): boolean => a.replace(/[\\/]+$/, "").toLowerCase().replace(/\\/g, "/") === b.replace(/[\\/]+$/, "").toLowerCase().replace(/\\/g, "/");

/** Is the session spent: compacted and closed since, or at its close point - the one rule of docs/close-point.ts, the same the
 *  launch latch (which carries it as text), the Stop hook's push and the prompt warning judge by (23/12). */
const spentOf = (transcript: string): string | null => closeStateOfFile(transcript).spent;

export async function cmdNext(args: string[]): Promise<void> {
  const val = (n: string) => { const i = args.indexOf(n); return i >= 0 ? String(args[i + 1] ?? "") : ""; };
  const check = args.includes("--check"), dry = args.includes("--dry"), next = val("--next");
  const fail = (msg: string) => { console.log("zemory next: " + msg); process.exitCode = 1; };
  if (args.some((a) => a.startsWith("--") && !["--check", "--dry", "--next"].includes(a))) { for (const l of USAGE) console.log(l); process.exitCode = 1; return; }
  const sid = process.env.CLAUDE_CODE_SESSION_ID || "";
  const pr = probeClaude({ self: process.pid });
  if (!sid || !pr) return fail("not inside a Claude Code session on Windows (no CLAUDE_CODE_SESSION_ID, or the probe failed): nothing done");
  const recs = sessionRecords();
  // by the session id and a live claude.exe, not by ancestry: the installed exe runs the command outside the session's process chain
  const me = recs.find((r) => r.sessionId === sid && pr.procs.some((p) => p.pid === r.pid));
  if (!me) return fail(`this session (${sid}) has no registry file with a live claude.exe: nothing done`);
  const repo = findProjectRoot(me.cwd) ?? me.cwd;
  const transcript = join(projectDir(repo), sid + ".jsonl");
  let text: string;
  try { text = readFileSync(transcript, "utf8"); } catch { return fail("this session's transcript is not on disk: " + transcript); }
  const spent = spentOf(transcript);
  // the machine half of session-close first (flow.json of the skill); --check and --dry write nothing
  const run = closeRun(repo, sid, check || dry);
  let status: string;
  try { status = execFileSync("git", ["-C", repo, "status", "--short"], { encoding: "utf8", windowsHide: true }); } catch (e) { return fail("git status failed in " + repo + ": " + String((e as Error).message).split("\n")[0]); }
  let owed: string[] = [];
  try { owed = owedHere(repo, sid, transcript).map(owedLine); } catch { /* fail-open: a mail store that cannot be read holds nobody */ }
  const gaps = [...closeGaps(text, status), ...run.gaps, ...owed];
  const live = pr.procs.map((p) => p.pid);
  const others = recs.filter((r) => r.pid !== me.pid && live.includes(r.pid) && sameDir(findProjectRoot(r.cwd) ?? r.cwd, repo));
  const oldName = me.name || launchedName(pr.procs.find((p) => p.pid === me.pid)?.cmd ?? "") || sid;
  console.log(`zemory next: ${oldName} · ${repo}\n${run.lines.join("\n")}\n  spent: ${spent ?? "no"}\n  close: ${gaps.length ? "NOT done:\n    - " + gaps.join("\n    - ") : "done (session-close since the last compaction, ledgers archived, tidy and validate green, tree clean)"}\n  other live session here: ${others.map((o) => o.name + " pid " + o.pid).join(", ") || "none"}`);
  if (check) { if (gaps.length || (spent && others.length)) process.exitCode = 1; return; }
  if (gaps.length) return fail("not closed yet: fix each line above, then run zemory next again");
  if (!spent) { console.log("zemory next: closed; this session is not spent - go on working here"); return; }
  if (others.length) return fail("another session lives in this repo - never a second one; hand it the work by letter (zemory msg send --to <repo>)");
  const msg = firstMessage(oldName, next, harnessHome(repo));
  console.log(`  after this turn: /clear in this window, then: ${msg}`);
  if (dry) return;
  const task = startClear({ pid: me.pid, sid, repo, message: msg, was: me.name });
  console.log(`  ✔ ${task} waits for this turn to end, then clears this session in place and starts it on the handover.\n  END THE TURN NOW: one line to the person, no further tool call (the clear waits for the session to go idle).`);
}

/** The script of the hidden one-shot task (written with a BOM: the message is Vietnamese). It waits for session `pid` to go
 *  idle, stops the old conversation's mail waiter, types /clear, waits for the new conversation to settle, types `message`, then
 *  sends it with an Enter of its own and reads the new transcript (`tdir`/<new id>.jsonl) for `mark`; no mark ⇒ Enter again, at
 *  most three Enters. The result goes to `log`. Each value comes in already built: in String.raw a backslash before a
 *  placeholder keeps it unfilled (the probe read no record). `own` is this hand-over's file in `hdir`: gone = a newer one of
 *  the same session took its place (or the folder was removed), and this script ends with nothing typed and nothing deleted
 *  (27/12: two of them waited, both typed /clear, and the second message was lost).
 *  21/12 and 23/12: the message and its Enter in ONE write of the console input were taken as a paste - the Enter became part
 *  of the text and the message waited in the box until the person pressed Enter (log "message keys 670", sent by hand 1 min 49 s
 *  later). Measured 23/12 on a throwaway session: 342 characters with their Enter in one write stayed in the box; the same text,
 *  1.5 s, then Enter alone, was sent at once; "/clear" (7 keys) is sent either way. */
export function clearScript(o: { pid: number; sid: string; message: string; mark: string; rec: string; log: string; tdir: string; task: string; hdir: string; own: string; was: string; tabs: string }): string {
  const q = (s: string) => s.replace(/'/g, "''");
  const [msg, mark, rec, log, tdir, task, hdir, own] = [o.message, o.mark, o.rec, o.log, o.tdir, o.task, o.hdir, o.own].map(q);
  return String.raw`$ErrorActionPreference = 'Continue'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class NextInput {
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode)] public struct KEY { [FieldOffset(0)] public int down; [FieldOffset(4)] public ushort rep; [FieldOffset(6)] public ushort vk; [FieldOffset(8)] public ushort scan; [FieldOffset(10)] public char ch; [FieldOffset(12)] public uint ctrl; }
  [StructLayout(LayoutKind.Explicit, CharSet = CharSet.Unicode, Size = 20)] public struct REC { [FieldOffset(0)] public ushort type; [FieldOffset(4)] public KEY key; }
  [DllImport("kernel32.dll")] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr CreateFileW(string n, uint a, uint s, IntPtr sa, uint d, uint f, IntPtr t);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool WriteConsoleInputW(IntPtr h, REC[] r, uint n, out uint w);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  static REC K(char c, ushort vk, bool d) { var r = new REC(); r.type = 1; r.key.down = d ? 1 : 0; r.key.rep = 1; r.key.vk = vk; r.key.ch = c; return r; }
  public static long Type(uint pid, string text, bool enter) {
    FreeConsole(); if (!AttachConsole(pid)) return -Marshal.GetLastWin32Error();
    IntPtr h = CreateFileW("CONIN$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (h == new IntPtr(-1)) { FreeConsole(); return -1; }
    var l = new List<REC>(); foreach (char c in text) { l.Add(K(c, 0, true)); l.Add(K(c, 0, false)); }
    if (enter) { l.Add(K('\r', 0x0D, true)); l.Add(K('\r', 0x0D, false)); }
    uint w; bool ok = WriteConsoleInputW(h, l.ToArray(), (uint)l.Count, out w); CloseHandle(h); FreeConsole();
    return ok ? (long)w : -2;
  }
}
'@
$f = '${rec}'
function Rec { try { Get-Content $f -Raw | ConvertFrom-Json } catch { $null } }
function Log($t) { Add-Content -LiteralPath '${log}' -Value ((Get-Date -Format s) + ' ' + $t) -Encoding UTF8 }
function Sent($t) { if ($t -and (Test-Path -LiteralPath $t)) { [bool](Select-String -LiteralPath $t -SimpleMatch -Quiet -Encoding UTF8 -Pattern '${mark}') } else { $false } }
function Mine { Test-Path -LiteralPath '${own}' }
$r = Rec; for ($i = 0; $i -lt 1800 -and (Mine) -and $r -and $r.status -ne 'idle'; $i++) { Start-Sleep 1; $r = Rec }
Start-Sleep 2
if (-not (Mine)) { Log 'dropped: a newer zemory next of session ${o.sid} took the place of this one' }
elseif (-not $r -or $r.sessionId -ne '${o.sid}') { Log 'refused: the session ${o.sid} (pid ${o.pid}) is gone or changed before the clear' }
else {
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'msg wait' -and $_.CommandLine -match '${o.sid}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  $a = [NextInput]::Type(${o.pid}, '/clear', $true)
  $n = Rec; for ($i = 0; $i -lt 60 -and $n -and $n.sessionId -eq '${o.sid}'; $i++) { Start-Sleep 1; $n = Rec }
  if (-not $n -or $n.sessionId -eq '${o.sid}') { Log ('NOT cleared: session ${o.sid} (pid ${o.pid}) kept its conversation 60 s after /clear (clear keys ' + $a + '); no message typed') }
  else {
    for ($i = 0; $i -lt 60 -and $n -and $n.status -ne 'idle'; $i++) { Start-Sleep 1; $n = Rec }
    Start-Sleep 4
    $t = Join-Path '${tdir}' ($n.sessionId + '.jsonl')
    $b = [NextInput]::Type(${o.pid}, '${msg}', $false)
    $sent = $false; $e = 0
    while ($b -gt 0 -and -not $sent -and $e -lt 3) {
      Start-Sleep -Milliseconds 1500; $e++
      [void][NextInput]::Type(${o.pid}, '', $true)
      for ($i = 0; $i -lt 15 -and -not $sent; $i++) { Start-Sleep 1; $sent = Sent $t }
    }
    $how = if ($sent) { 'sent after ' + $e + ' Enter' } elseif ($b -le 0) { 'NOT typed' } else { 'NOT sent after ' + $e + ' Enter: the text waits in the box' }
    Log ('cleared ${o.sid} -> ' + $n.sessionId + ' (clear keys ' + $a + ', message keys ' + $b + ', ' + $how + ')'); $new = $true
  }
}
if (Mine) { schtasks /delete /tn '${task}' /f | Out-Null; Remove-Item -LiteralPath '${hdir}' -Recurse -Force -ErrorAction SilentlyContinue }
${tabScript(o)}
if ($new) { Tab }`;
}

/** The last work of the hidden task: the tab of the window takes the title the new conversation got with its first message (`was` = the title before it). A tab
 *  keeps the name it was given, so it is set the way a person sets it, by `tabs` (tab_title.ps1 of skill session-open), and tried again every `pause` seconds
 *  while another window covers it (exit 1). 30/12: this was left to the new session, which tried once, was covered, went on with its work, and the person read
 *  the name of the day before for an hour and a half. */
export function tabScript(o: { pid: number; was: string; tabs: string; pause?: number }): string {
  const q = (s: string) => s.replace(/'/g, "''");
  return String.raw`function Tab {
  $n = Rec; for ($i = 0; $i -lt 600 -and $n -and (-not $n.name -or $n.name -eq '${q(o.was)}'); $i++) { Start-Sleep 1; $n = Rec }
  for ($i = 0; $i -lt 60 -and $n; $i++) {
    $said = (& powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File '${q(o.tabs)}' -ProcessId ${o.pid} -Title $n.name 2>&1 | ForEach-Object { [string]$_ }) -join ' '
    if ($LASTEXITCODE -ne 1) { break }
    Start-Sleep ${o.pause ?? 30}; $n = Rec
  }
  Log ('tab after ' + ($i + 1) + ' tries: ' + $said)
}`;
}

/** Leave the hidden one-shot task that clears session `pid` in place and starts it on `message` (clearScript); the console
 *  input technique of skill session-open's type_line.ps1. The result is logged to docs/.harness-state/next.log; the task
 *  deletes itself and its files. One waits per session: placing another takes the first one's file away, which ends it. */
export function startClear(o: { pid: number; sid: string; repo: string; message: string; was: string }): string {
  const task = `zemory-next-${o.sid.slice(0, 8)}`, hdir = clearDir(o.sid), own = join(hdir, randomUUID());
  const ps = clearScript({
    pid: o.pid, sid: o.sid, message: o.message, mark: HANDOVER_MARK, task, hdir, own, was: o.was,
    rec: join(claudeHome(), "sessions", `${o.pid}.json`),
    log: join(harnessState(o.repo), "next.log"),
    tdir: projectDir(o.repo),
    tabs: join(dirname(closeSkillDir(o.repo)), "Skill_Harness_SessionOpen", "scripts", "tab_title.ps1"),
  });
  // 21/12, the Dashboard trial: a detached child dies with the tool call that ran this command (the host ends its whole tree),
  // and a WMI-created one runs where no window is seen. A one-shot scheduled task runs in the person's session, outside that
  // tree; it starts through wscript and a .vbs, so no window shows (Rule_Gate_104), and deletes itself and its files.
  const ps1 = join(hdir, "clear.ps1"), vbs = join(hdir, "clear.vbs");
  rmSync(hdir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  mkdirSync(hdir, { recursive: true });
  writeFileSync(own, "");
  writeFileSync(ps1, "\ufeff" + ps, "utf8");
  writeFileSync(vbs, 'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File ""' + ps1 + '""", 0, False\r\n', "latin1");
  execFileSync("schtasks", ["/create", "/tn", task, "/tr", `wscript.exe "${vbs}"`, "/sc", "once", "/st", "23:59", "/f"], { encoding: "utf8", windowsHide: true });
  execFileSync("schtasks", ["/run", "/tn", task], { encoding: "utf8", windowsHide: true });
  return task;
}
