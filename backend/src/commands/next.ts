// zemory next - a spent session hands its repo to a new session of its own and closes itself (the person 21/12: agents did not
// close or open their own sessions, the person did it by hand every time; one shared script, called from one shared skill).
// The session runs harness-session-close first; then this command checks that close (session-close run since the last
// compaction, the tree clean), refuses while another session lives in the repo (no duplicate, skill session-launch), opens
// the new session in its own Windows Terminal window with "làm tiếp" as its first message, waits for proof that it runs (its
// registry file and its transcript), and only then ends this session: its claude process tree, its mail waiter and its
// window, from a hidden helper that outlives the session.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { findProjectRoot } from "../core/config.js";
import { launchedName, probeClaude } from "../platform/claude-probe.js";
import { closeRun } from "./next-close.js";

const USAGE = [
  "zemory next [--next \"<what the new session goes on with>\"] [--check] [--dry]",
  "  run by a spent session AFTER harness-session-close: opens a new session of this repo and closes this one",
  "  --check  only say whether this session is spent and ready   --dry  every check and the launch line, nothing opened or closed",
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

/** Today's session name for the repo: `<Repo>_Claude_<d-M-yyyy>`, `_2`, `_3` … when a session already holds it. */
export function pickName(repoFolder: string, taken: Set<string>, now = new Date()): string {
  const base = `${repoFolder}_Claude_${now.getDate()}-${now.getMonth() + 1}-${now.getFullYear()}`;
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}_${n}`.toLowerCase())) return `${base}_${n}`;
}

/** The first message (shown to the new session, so in the person's language): one line wt cannot split (no ; " ` or line break). */
export function firstMessage(oldName: string, next: string): string {
  const clean = (s: string) => s.replace(/[;`]/g, ",").replace(/"/g, "'").replace(/[\r\n]+/g, " ").trim();
  return clean(`làm tiếp${next ? ": " + next : ""}. Phiên trước ${oldName} đã chốt sổ rồi tự đóng bằng zemory next, đọc khối bàn giao mới nhất trong docs/agent/04_TODO.md rồi làm mục mở đầu tiên.`);
}

/** Session names already used in the repo: the last customTitle of each transcript written today, and the live ones. */
function takenNames(pdir: string, live: string[]): Set<string> {
  const out = new Set(live.map((n) => n.toLowerCase()));
  const today = new Date().toDateString();
  let files: string[] = [];
  try { files = readdirSync(pdir).filter((f) => f.endsWith(".jsonl")); } catch { /* no folder yet */ }
  for (const f of files) {
    try {
      if (new Date(statSync(join(pdir, f)).mtimeMs).toDateString() !== today) continue;
      const m = [...readFileSync(join(pdir, f), "utf8").matchAll(/"customTitle":"([^"]+)"/g)].pop();
      if (m) out.add(m[1].toLowerCase());
    } catch { /* unreadable */ }
  }
  return out;
}

function sessionRecords(): Array<{ pid: number; sessionId: string; cwd: string; name: string }> {
  const dir = join(claudeHome(), "sessions");
  const out: Array<{ pid: number; sessionId: string; cwd: string; name: string }> = [];
  let files: string[] = [];
  try { files = readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)); } catch { return out; }
  for (const f of files) {
    try {
      const j = JSON.parse(readFileSync(join(dir, f), "utf8"));
      out.push({ pid: Number(j.pid || f.split(".")[0]), sessionId: String(j.sessionId || ""), cwd: String(j.cwd || ""), name: String(j.name || "") });
    } catch { /* torn file */ }
  }
  return out;
}

/** Does this transcript's first message hand over from `oldName` (the message firstMessage writes)? */
export function isSuccessor(transcript: string, oldName: string): boolean {
  try {
    const head = readFileSync(transcript, "utf8").slice(0, 200_000);
    return head.includes(`Phiên trước ${oldName} đã chốt sổ rồi tự đóng bằng zemory next`);
  } catch { return false; }
}

const sameDir = (a: string, b: string): boolean => a.replace(/[\\/]+$/, "").toLowerCase().replace(/\\/g, "/") === b.replace(/[\\/]+$/, "").toLowerCase().replace(/\\/g, "/");

function wtPath(): string {
  for (const p of [process.env.ZEMORY_WT, "D:\\Software\\Dev\\WindowsTerminal\\App\\wt.exe", join(process.env.LOCALAPPDATA || "", "Microsoft", "WindowsApps", "wt.exe")])
    if (p && existsSync(p)) return p;
  return "wt.exe";
}

/** The repo's own measure of a spent session: spentOf of its generated session-latch.cjs, the one the launch latch uses. */
function spentOf(repo: string, transcript: string): string | null {
  const find = (d: string): string | null => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { const r = find(p); if (r) return r; } else if (e.name === "session-latch.cjs") return p;
    }
    return null;
  };
  const latch = find(join(repo, "docs", "agent", "01_LAW", "_Rule"));
  if (!latch) throw new Error("no session-latch.cjs in this repo: run zemory sync first");
  return (createRequire(import.meta.url)(latch) as { spentOf: (f: string) => string | null }).spentOf(transcript);
}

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
  const pdir = projectDir(repo), transcript = join(pdir, sid + ".jsonl");
  let text = "";
  try { text = readFileSync(transcript, "utf8"); } catch { return fail("this session's transcript is not on disk: " + transcript); }
  const spent = spentOf(repo, transcript);
  // the machine half of session-close first (Global Memory scan, archive + its ledger commit, tidy, validate); --check and --dry write nothing
  const run = closeRun(repo, sid, check || dry);
  let status = "";
  try { status = execFileSync("git", ["-C", repo, "status", "--short"], { encoding: "utf8", windowsHide: true }); } catch (e) { return fail("git status failed in " + repo + ": " + String((e as Error).message).split("\n")[0]); }
  const gaps = [...closeGaps(text, status), ...run.gaps];
  const live = pr.procs.map((p) => p.pid);
  const others = recs.filter((r) => r.pid !== me.pid && live.includes(r.pid) && sameDir(findProjectRoot(r.cwd) ?? r.cwd, repo));
  const oldName = me.name || launchedName(pr.procs.find((p) => p.pid === me.pid)?.cmd ?? "") || sid;
  console.log(`zemory next: ${oldName} · ${repo}\n${run.lines.join("\n")}\n  spent: ${spent ?? "no"}\n  close: ${gaps.length ? "NOT done:\n    - " + gaps.join("\n    - ") : "done (session-close since the last compaction, ledgers archived, tidy and validate green, tree clean)"}\n  other live session here: ${others.map((o) => o.name + " pid " + o.pid).join(", ") || "none"}`);
  if (check) { if (gaps.length || (spent && others.length)) process.exitCode = 1; return; }
  if (gaps.length) return fail("not closed yet: fix each line above, then run zemory next again");
  if (!spent) { console.log("zemory next: closed; this session is not spent - go on working here"); return; }
  // a live session whose first message names this one as handing over is its own successor (a close that failed after the
  // launch, 21/12): nothing more is opened, this session only closes
  const succ = others.find((o) => isSuccessor(join(pdir, o.sessionId + ".jsonl"), oldName));
  if (others.length && !succ) return fail("another session lives in this repo - never a second one; hand it the work by SendMessage");
  let proof: { pid: number; sessionId: string; name?: string } | null = succ ?? null;
  if (succ) console.log(`  successor already runs: ${succ.name} (pid ${succ.pid}) - this session only closes`);
  else {
  const name = pickName(basename(repo), takenNames(pdir, others.map((o) => o.name).concat(oldName)));
  const msg = firstMessage(oldName, next), wt = wtPath();
  const wtArgs = ["-w", "new", "new-tab", "--title", name, "-d", repo, "claude", "--permission-mode", "bypassPermissions", "--name", name, msg];
  console.log(`  new session: ${name}\n  launch: ${wt} ${wtArgs.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(" ")}`);
  if (dry) return;
  // the new window starts as one the person opens: none of this session's own variables (skill session-launch step 5)
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) if (!/^(NO_COLOR|FORCE_COLOR|CLAUDECODE|CLAUDE_CODE_.*|TERM|COLORTERM)$/i.test(k) || k === "CLAUDE_CODE_GIT_BASH_PATH") env[k] = v;
  // Windows Terminal is the window the person reads the session in (Rule_Gate_104 Do 4): it is shown, not hidden
  spawn(wt, wtArgs, { detached: true, stdio: "ignore", env, windowsHide: false }).unref();
  const until = Date.now() + 120_000;
  while (Date.now() < until && !proof) {
    await new Promise((r) => setTimeout(r, 3000));
    const r = sessionRecords().find((x) => x.name.toLowerCase() === name.toLowerCase() && x.sessionId);
    if (r && existsSync(join(pdir, r.sessionId + ".jsonl"))) proof = r;
  }
  if (!proof) return fail(`${name} did not show a registry file and a transcript within 120 s: this session stays open - look at the new window`);
  }
  if (!proof) return;
  console.log(`  ✔ ${proof.name ?? "the new session"} runs (pid ${proof.pid}, transcript ${proof.sessionId}.jsonl)\n  this session closes in 3 s: its claude process, its mail waiter, its window`);
  const ps = String.raw`Start-Sleep 3; taskkill /PID ${me.pid} /T /F | Out-Null
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'msg wait' -and $_.CommandLine -match '${sid}' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 2; Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')
[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | Where-Object { $_.Current.Name -match ([regex]::Escape('${oldName}') + '$') } | ForEach-Object { $_.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close() }`;
  // 21/12, the Dashboard trial: a detached child dies with the tool call that ran this command (the host ends its whole tree),
  // so the helper is created by WMI, outside that tree, with no window (measured: the detached probe wrote nothing, the WMI one did)
  const inner = Buffer.from(ps, "utf16le").toString("base64");
  const wmi = `$s = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ShowWindow=[uint16]0}; Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{CommandLine='powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand ${inner}'; ProcessStartupInformation=$s} | Out-Null`;
  execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", wmi], { encoding: "utf8", windowsHide: true, timeout: 30_000 });
}
