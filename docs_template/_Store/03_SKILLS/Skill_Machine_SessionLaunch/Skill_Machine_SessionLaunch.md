---
id: Skill_Machine_SessionLaunch
name: session-launch
version: 6
type: process
machine: true
description: Open a Claude Code session in another repo of this machine and hand it a task - pick the repo from the machine's list in D:\_ConfigVault\claude-code\repos.md, check that no session already runs there and that RAM is enough (1 GB free per session), say once what opens, then open the repo's newest session, in a terminal or hidden on zemory's Chat page as the setting says, with the task as its first message, prove it arrived, and work with it over letters (skill harness-message) until its result is measured - one repo at a time. Machine-level skill, owned by no repo. Use when a request needs work done in another repo, or the person asks to open a session somewhere. Vietnamese triggers - "mở session", "mở phiên bên", "mở repo", "giao cho repo", "nhờ phiên bên kia làm", "mở claude ở".
---

# session-launch — open a session in another repo, hand it the task

A request that belongs to another repo (Rule_Gate_44: a session works only in its own repo) is not done from here: it is
handed to a session OF that repo. This skill opens that session, in a terminal or hidden on zemory's Chat page, and gives it the task as its first message,
so the person does not have to open it and type the task.

## Rules that never bend
- **The person's order covers the launch.** An order whose work belongs to another repo (to complete something there, to have
  that repo opened and written to) is the yes to open the sessions it needs: say in one block what opens (step 4) and open, never a question whether to open
  (no second confirmation is asked; a question only for a missing fact). A verbatim quote relayed by the
  commanding session or a main-machine letter counts the same (Rule_Gate_61 Do 6). Ask only for a missing fact (which repo, what
  task).
- **One live session per repo.** A session already running there ⇒ do not open a second one (two sessions writing one repo
  collide): hand it the task by letter (`zemory msg send`) instead - unless it is spent (next rule).
- **A new task never goes into a spent session** (the person 15/12: only the context decides, never the age or the size of
  a session). Before a NEW task is handed to a session of another repo - by letter (`zemory msg send`) or by `--resume` - measure its
  transcript (step 2). Spent = it was compacted and has run `harness-session-close` since, or its context is at 80% or more.
  Spent ⇒ the task goes to a NEW session, whose first message runs `harness-session-open`, and never while the spent one is
  still alive (the person 21/12: a spent session is asked to close and a new one opens by itself, never while the
  spent one is still active; its documents go through the full closing procedure, nothing missed). Whoever opened it, the order is:
  1. Write it a letter with the new task with the order: write the task into your `04_TODO.md` as an open item (what, who asked, where
     the facts are, the address to report to) - the person 21/12: work given for something else still goes into the TODO, it does not wait - then
     run `harness-session-close` in full - every step, the ledgers written and committed, `git status --short` empty - then
     run `zemory next --next "<that TODO item>"`: the command checks the close, then, once the turn ends, types `/clear` into
     that session's own window and starts it again on the handover ("làm tiếp …"). Same process, same window. A session
     still at work parks its work in the ledger the same way; it is never cut.
  2. The opener opens nothing in that repo: the latch blocks a launch there while the session lives, with no flag. It goes
     on with its own work; the cleared session reports the result to the address written in the TODO item.
  3. Measure it: the ledger commit holds the task in `04_TODO.md`, `docs/.harness-state/next.log` of that repo has the
     `cleared <old id> -> <new id>` line, and the same pid now carries the new session id (`zemory peers --repo <repo>`). It
     refuses or does not answer ⇒ one line to the person with the measure.
  It does not answer, or cannot close itself ⇒ tell the person in one line, with the measure; never open beside it. The same
  task still in progress stays in its session.
- **Not closed ⇒ resumed, in every case** (`Rule_Gate_106_ResumeUnclosed`). A session that stopped (window shut, reboot, crash)
  without `harness-session-close` after its last file edit is the one to open again, however full it is, whoever asks. Not
  spent ⇒ it takes the new task. Spent ⇒ it is resumed only to close: first message = write the task into `04_TODO.md`, run
  `harness-session-close` in full, then `zemory next --next "<that item>"`. A new session opens only once the last one is closed.
  Only file edits made since 22/12/2026 17:30 count (from that day on only, older sessions do not count): an older
  session is never reopened just to be closed.
- **Resume, never duplicate.** No live session, and the repo's newest session is not spent (step 2) ⇒ resume THAT session
  (`claude --resume <id>` or `--continue` in the launch line), however old or heavy it is, never a new one beside it,
  above all never a second `<Repo>_Claude_<day>` of the same day (the person 01/12: a session that exists is never made twice;
  the one the person opened is the right one). Measured 01/12: the person opened a department's session at 09:51 (3.3 MB, stopped 10:52); at 15:20 `zemory peers` found no
  live session and a second one of the same name and day was opened without `--continue`.
- **RAM: 1 GB free per session** (the person 26/11: the ceiling counted for one repo is 1 GB). Less ⇒ do not open; say what
  holds the memory.
- **Close only what you opened.** A session commands the sessions IT opened and may close them (step 8). A session the person
  opened, or another session opened, is never closed by you - closing it is the person's call (the person 26/11: only a repo
  that commands another one manages and closes that child session itself; a session the person opened is not closed at will).
- The task text carries no secret (it lands in a transcript and in Global Memory).
- **The opener works with the opened session itself.** The opened session reports BACK to the opener by letter (`zemory msg send`)
  (on any question, on the result); the opener answers, follows up and checks the result. Never hand the window to the person
  ("look at the window", "paste it again") - a stuck window is the opener's to clear (step 6).
- **Several repos ⇒ one at a time by default: ONE opened session alive at any moment, unless the person allows more.** The
  next one opens only after the previous reported its result, the opener checked it, the previous ran session-close (its
  ledger commit measured) and it is CLOSED - its claude process, its mail waiter and its window gone (step 8). Several at once
  only on the person's word for it in this session (how many, for which work); not on the opener's own judgment - not for
  speed, for "the machine has RAM", for a deploy that ships first and checks after, or for an order to hurry (the person
  30/11: the one opened is closed before the next begins; opening several is not forbidden outright, it needs the
  person's permission). Measured 30/11: without that word the opener had Reconcile, Harvest, CRM and Infrastructure open together, the
  machine fell to 1.8 GB free, two checks hung, and another session opened a second Reconcile because it could not see the
  first. Before any launch, list the claude.exe whose first message names this session as opener; one alive and no word of
  the person for more ⇒ do not launch.
  - **RAM decides how many MAY run; only the person decides how many DO.** Several repos queued and free RAM ≥ 1 GB for each
    extra one (step 3) ⇒ the opener may PROPOSE more windows: one line with the measure (free GB, sessions running, which
    repos would run together) and the question; then it opens one and goes on one at a time until the person answers (the
    person 07/12: it depends on RAM too, and the agent may only propose another window and then ask). Never open the second
    on the proposal alone. RAM under 1 GB per extra one ⇒ no proposal: one at a time.
- **No close before its books, and none while it holds another repo's work** (step 8). The person 25/11: closing a case or a
  session always means writing down where things stand at that moment, even when the session is not used up; and one that
  holds work given by another repo may not be closed.
- **The place before the kill, the measure by handle after it** (22/12: seven sessions closed, two windows left as
  `Command Prompt`, one session cut in the middle of its ledger, no window's place kept: the place on the screen is saved whenever a repo is closed).
  Every close, whoever opened the session, in this order, one session at a time, each in a call of its own:
  `scripts/place.ps1 -Save -Name <session>` (exit 0, and its line reads `idle`) → the kill → its window closed by the handle
  that line printed → `scripts/place.ps1 -Gone -Name <session>` (exit 0). A kill the guard blocked ends the close: the window
  is not touched. A resumed session gets its window back with `scripts/place.ps1 -Back -Name <session>` (exit 0).
- **Never close a session still at work.** Its record `~/.claude/sessions/<pid>.json` reads anything but `idle` (`busy`, or
  `shell` - a command still running), or it holds a task
  another session sent it whose result has not gone back ⇒ no kill and no window close, whoever opened it. Ask it by
  letter (`zemory msg send`); close it only after it answers that nothing is left and its record reads `idle`. The guard blocks it
  (session-latch.cjs › checkClosed): a kill by pid, by a variable found from its `--name`, every claude, or a close of its
  window. A session that hangs: the flag `.allow-kill-busy`, only on the person's word (the person 10/12, after an opener
  killed a session in the middle of its work, twice: a repo still at work is never cut off).
- **No close of a dirty repo.** The opened session itself proves its repo clean before it reports done (`git status --short`
  empty, the line quoted in its report), and the opener measures it again; anything left - a file `zemory sync` wrote
  included - is committed by that session first, never left as 'not part of this job' (the person 26/11: a repo is closed only
  after its ledgers are written, this is a law, and each session itself proves its repo clean first; a department's repo was closed with the store's
  `scripts/task_run.py` v24 uncommitted). Done ⇒ close it at once, window included: no finished session is left open.

## Step 1 — Find the repo
- Read `D:\_ConfigVault\claude-code\repos.md`: every line `cd /d "<path>" && claude` is one repo. Match the name the request
  gives (folder name, case-insensitive, a leading `_` left out; a short name such as `DW` = the data
  warehouse's repo).
- No match, or two ⇒ ask which one, listing the candidates.
- A new repo enters the list by itself: `zemory init` (zemory ≥ 4.35.0, `repo-list.ts`) adds its line to the group its path
  belongs to, beside registering it with the daemon. A repo made any other way (a clone, a `git init` alone) ⇒ add its line
  `cd /d "<path>" && claude` to its group in the same turn the repo is made. The check: `zemory doctor` in a repo reds
  `repo list: ✗` when the list lacks it, and `zemory gates` in the repo that keeps HS reds every repo of the registry the list
  lacks - fix the list before handing work to that repo.

## Step 2 — Is a session already running there?
- `zemory peers --repo <RepoFolderName>` ⇒ a live session ⇒ write it the task by letter (step 5's message), no new window.
  Since zemory 4.20.0 it also lists a session another session opened with `--name` that Claude Code has not listed yet (it
  is missing from `ListAgents` too): status `unregistered`, address `uds:\\.\pipe\LOCAL\cc-msg-<id>` (the pipe that
  claude.exe serves) - send to that address. Measured 30/11: Reconcile pid 19260 had only a `<pid>.<hash>.key` in
  `~/.claude/sessions/` and no transcript, `zemory peers` and `ListAgents` both missed it, and a second Reconcile was opened.
- Older zemory, or in doubt: list the running claude.exe yourself and read each command line - one with
  `--name <Repo>_Claude_` is a live session of that repo, whatever any list says
  (`Get-CimInstance Win32_Process -Filter "Name='claude.exe'" | Select-Object ProcessId, CommandLine`).
- Machine check (zemory 4.20.0, in every repo with a guard): a command that starts `claude ... --name <Repo>_Claude_...`
  is blocked while that repo has a live session, or while another session opened by a session is alive; the block names
  the session and its address. A second session of one repo has no flag at all, whatever was said (the person 21/12: a hard
  rule, a repo is never opened twice and no agent passes this by a flag): the live session takes the task by letter (`zemory msg send`); a spent
  one is asked to run `harness-session-close` in full and close itself, and the new one opens only after its close is measured
  (the rule above). The flag `.allow-launch` (one use per launch) opens only one more opened
  session in ANOTHER repo, on the person's word for that.
- The newest session of the repo (the one `--continue` resumes): the newest `*.jsonl` in
  `%USERPROFILE%\.claude\projects\<dir>`, `<dir>` = the repo path with every `:` `\` `/` `_` `.` and space turned into `-`.
  Note its title (the last `"customTitle"` line) and its last write time, for step 4.
  No session yet, or the newest one is spent AND closed ⇒ open a NEW session instead (`claude` without `--continue`): its first
  message runs `session-open` by itself. Measure spent with the guard's own check (prints the reason, or nothing):
  `node -e "const m=require(require('path').resolve(process.argv[1]));console.log(m.spentOf(process.argv[2])||'')" <session-latch.cjs> <transcript>`
  - `<session-latch.cjs>`: the guard's file of that name in the opener's repo, anywhere under `docs/agent/01_LAW/_Rule/`.
  - Its window: `modelSettings › <model> › autoCompactWindow` in `~/.claude/settings.json` when it is a number, else 1M for
    a `[1m]` model or a model of generation 5, else 200k.
- A heavy transcript is no reason for a new session; it is resumed while not spent. `--continue` on a 38 MB transcript once
  sat at its loading prompt for 4 minutes (CRM, 24/11): the step 6 proof catches it, then tell the person in one line.

## Step 3 — RAM
```powershell
$os = Get-CimInstance Win32_OperatingSystem
$free = $os.FreePhysicalMemory / 1MB
$c = Get-Process claude -ErrorAction SilentlyContinue
"free {0:N1} GB of {1:N1} GB · {2} Claude processes, {3:N0} MB" -f $free, ($os.TotalVisibleMemorySize/1MB), $c.Count, (($c | Measure-Object WorkingSet64 -Sum).Sum/1MB)
```
- One session costs ~0.35 GB at rest and up to ~1 GB while it runs tests or a build (measured 24/11: 5 sessions = 1.7 GB).
- Free ≥ 1 GB ⇒ open one session. Under 1 GB ⇒ do not open: list the five largest processes
  (`Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 5 Name, @{n='MB';e={[int]($_.WorkingSet64/1MB)}}`)
  and the Claude sessions that look idle, and tell the person; close only a session you opened yourself and have finished
  with (step 8), never one the person or another session opened.

## Step 4 — Say once, then open
One short block, then open at once (no waiting for a yes, Rule 1):
- repo and path · session: newest (title, last active) or new · RAM: free GB, sessions running
- the first message, word for word (step 5 rules)

## Step 5 — Open and hand over
The first message: one line, plain, self-contained — what to do, why, where the facts are (files · CHANGES entry · commit).
Quote the person's own words verbatim when the task is theirs: under Rule_Gate_61 Do 6 that quote is their word in the opened
session too, for what it names - the opened session makes its flags on it and never asks for a confirm in its window
(Do 7). It ENDS with the way back, naming this session's own name (the first line of `ListAgents`): 'The session that opened this one is
<opener name>, everything between you goes by letter to it (zemory msg send --to <its repo>). The words of the person quoted verbatim above are the approval for exactly the work they name
(Rule_Gate_61 Do 6) - do it at once, ask for no confirmation. NEVER stop and wait for a person in this window - a fact missing or a
decision needed goes to it by letter (zemory msg send) (the measure, a proposal, one question), then wait for the answer by message. When the work is done run
the skill session-close, commit everything left (files zemory sync wrote included) until git status --short is empty, then report the result
(work commit, ledger commit, the empty git status line, the measures) to it by letter.' No receipt line: a message with no work for the receiver is blocked by
`Rule_Gate_89_MessageOnlyWithWork` (Harvest 25/11) - the first message back is a question or the result. No double quotes
(`"` breaks the command line: use `'`), no semicolons (`;` splits a `wt` command), no line breaks.
- Why: an opened session that asks in its own window waits for a person who is not watching it; the opener never sees the
  question (the window itself is not readable from here, and a screenshot catches whichever tab is in front). Harvest 24/11 sat idle waiting for a decision with its work uncommitted. DW 25/11 refused a
  relayed order as not typed in its own window - the reason for Rule_Gate_61 Do 6 ①.
- The opener answers every question it gets: from what it knows, or by asking its own person and passing the answer on.

The session is NAMED at launch with `--name`, on the title rule `<Repo>_Claude_<d-m-yyyy>` (nothing after the date: one
session a day, the person 22/12; no agent renames a session; `_Host/IDE` § Sessions). `<Repo>` is the folder name with every `_` turned into `-` and a leading
`_` dropped (the person 21/12: `_` separates the parts, `-` joins the words of one part, like the date): `Repo-Check_Claude_…`
for `Repo_Check`, `DB-ERP_Claude_…` for `_DB_ERP`; the folder keeps its name. Without it Claude Code names the session
after the task (`Live_check.mjs cổng 5191 Harvest`, 24/11) - that name is its address in `ListAgents` and its window title,
and `zemory peers --fix` later fixes only the stored title, not the live name.

**Terminal or Zemory** (the person 28/12): the setting "Agents open sessions in" of zemory's System page says where an opened session
shows. One command reads it, runs the checks of steps 2 and 3 with the guard's own judge, names the session and opens it:

`zemory agent open --to <Repo or its path> --say "<first message>"`   (`--dry` = say what would open, open nothing)
- The person said where for this one ("mở bằng terminal", "mở bằng zemory") ⇒ add `--by terminal` or `--by zemory`: their word wins
  over the setting, for that one launch. Nobody said ⇒ no `--by`.
- **Zemory** = a hidden session: no window, read and written to on the Chat page. The command prints its session id and pid.
  Chat off or failing ⇒ it opens in a terminal and says why: pass that line on to the person.
- It refuses (exit 1, the reason printed) ⇒ do what the reason says: a live session gets the task by letter; a session that is spent and not
  closed is opened with `--to-close`, its message only to write the task into `04_TODO.md`, run harness-session-close, then `zemory next`.
  Never go round a refusal with the block below.
- A hidden session at rest for 15 minutes ends by itself. It asked something and ended before the answer ⇒ the same command again with the
  answer as `--say`: it resumes that session.
- The block below is for a machine whose zemory has no `agent open`, and for several sessions at once on the person's word (the guard's
  flag speaks for that block only).

```powershell
$repo = 'D:\Workspace\...\<Repo>'
$name = ((Split-Path $repo -Leaf) -replace '^_+', '' -replace '_', '-') + '_Claude_' + (Get-Date -Format 'd-M-yyyy')
$msg  = '<first message>'
$cont = ''                      # '--resume <id>' of the repo's session (step 2) - then $name stays that session's OWN title
$wt   = 'D:\Software\Dev\WindowsTerminal\App\wt.exe'
# never launch a message wt would split or cut: stop here instead (04/12: four ';' in a message opened three error tabs per
# window - "error 2147942402 when launching" - and the session got only the text before the first ';')
if ($msg -match '[;"`\r\n]' -or $msg.Contains('{<') ) { throw "the first message holds ; or a quote, a backtick or a line break: rewrite it with , or . first" }
# (04/12 and 15/12, the person: a session is reopened, never a new one beside it, until it is spent - only the context decides,
# never its age or size - and never a date that is not today) the repo's newest transcript is resumed while it is not spent;
# a spent one is never resumed for a new task; a name is never typed by hand: its date is today's
$pdir  = Join-Path $env:USERPROFILE ('.claude\projects\' + ($repo -replace '[:\\/_. ]', '-'))
$latch = Get-ChildItem 'docs\agent\01_LAW\_Rule' -Recurse -Filter 'session-latch.cjs' -ErrorAction SilentlyContinue | Select-Object -First 1
$last  = Get-ChildItem $pdir -Filter '*.jsonl' -ErrorAction SilentlyContinue | Where-Object { $_.BaseName -match '^[0-9a-f-]{36}$' } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
# the guard's own judge answers for this launch line: empty = go; else the session to resume, or why it is not resumed. A session
# that is not closed is resumed even when it is spent, to be closed (Rule_Gate_106_ResumeUnclosed)
$stop = if ($last -and $latch) { node -e "const p=require('path'),m=require(p.resolve(process.argv[1])),r=m.resumable('claude '+process.argv[4]+' --name x',process.argv[2],process.argv[3],Date.now());console.log(r?(r.resuming?'session '+r.id+' is closed and spent ('+r.spent+'): a new task goes to a NEW session':'resume '+r.id+' - never a new one'+(r.unclosed?'; it is NOT CLOSED ('+r.unclosed+' file edits)'+(r.full?', and spent: resume it to run harness-session-close, then zemory next':''):'')):'')" $latch.FullName (Split-Path $repo -Leaf) (Split-Path $pdir) "$cont" } else { '' }
if ($stop) { throw $stop }
if (-not $cont -and $name -notmatch ('_Claude_' + (Get-Date -Format 'd-M-yyyy') + '(_\d+)?$')) { throw "the name $name does not carry today's date" }
# (05/12) Claude Code 2.1.336 (and, by the 80 folders without one since 24/11, the versions before it), launched this way, works but writes NO transcript (no <id>.jsonl, only <pid>.<hash>.key
# in sessions\): the whole chat is lost on the machine. 2.1.337 writes it. Measured 05/12 in the same folder, same line.
$v = [version]((& claude --version) -replace '^([\d.]+).*','$1')
if ($v -lt [version]'2.1.337') { throw "Claude Code $v writes no transcript for a launched session: update it first (claude update)" }
# (10/12: a launched window had no colour; it looks like one the person opened) Start-Process hands the new window this
# agent's own environment: NO_COLOR=1 turned every colour off, and CLAUDECODE / CLAUDE_CODE_* (this session's id, messaging pipe
# and token) belong to this session, not the new one. Unset, in this process only, each one the person did not set in Windows.
Get-ChildItem Env: | Where-Object { $_.Name -match '^(NO_COLOR|FORCE_COLOR|CLAUDECODE|CLAUDE_CODE_.*|TERM|COLORTERM)$' -and
  $null -eq [Environment]::GetEnvironmentVariable($_.Name, 'User') -and $null -eq [Environment]::GetEnvironmentVariable($_.Name, 'Machine') } |
  ForEach-Object { [Environment]::SetEnvironmentVariable($_.Name, $null, 'Process') }
Start-Process $wt -ArgumentList "-w new new-tab --title $name -d `"$repo`" claude $cont --permission-mode bypassPermissions --name $name `"$msg`""
```
- A session resumed after a close goes back where its window stood: `powershell -NoProfile -ExecutionPolicy Bypass -File
  "$env:USERPROFILE\.claude\skills\session-launch\scripts\place.ps1" -Back -Name <session>` right after the launch (exit 0; no
  place kept ⇒ say so to the person).
- Copy this block as it is, the guard line included: a hand-written launch line without it repeated the fault (04/12), and a hand-written name carried tomorrow's date and
  stood beside the repo's session of the same day instead of resuming it (04/12: `Infrastructure_Claude_5-12-2026`,
  `Reconcile_Claude_5-12-2026` opened new while `*_4-12-2026` were the sessions to resume). After
  the launch, list the windows' titles (step 6): ONE window per launch, titled by the session; a second window or tab named by
  a piece of the message means it was split - close it, kill the session, launch again.
- **The window starts as one the person opens** (10/12): the lines unsetting this agent's environment run before
  `Start-Process`, never left out. Without them the session showed no colour at all (`NO_COLOR=1` of the agent's shell) and
  carried the opener's session id and messaging token. Measured 10/12: a window opened by the block got `NO_COLOR=1`,
  `CLAUDECODE=1` and the opener's `CLAUDE_CODE_SESSION_ID`; with them, none, the person's own `CLAUDE_CODE_GIT_BASH_PATH` kept.
- Open in the terminal the person uses - Windows Terminal (portable, `D:\Software\Dev\WindowsTerminal\App\`) - in a NEW
  window of its own (`-w new`): never a tab inside a window that holds other sessions (`-w 0` put Harvest beside this
  session, 25/11), never a bare `cmd` window.
- **Never a prompt in the opened window** (every repo opened runs with its prompts bypassed). Two sessions on the PC sat for hours on a permission prompt and a trust prompt nobody saw.
  So, before the first launch on a machine: `~/.claude/settings.json` has `permissions.defaultMode: "bypassPermissions"` and
  `skipDangerousModePermissionPrompt: true`; and the repo folder has `hasTrustDialogAccepted: true` under `projects` in
  `~/.claude.json` (a folder never opened in Claude asks "Do you trust the files in this folder?" otherwise). The launch line
  passes `--permission-mode bypassPermissions` as well. Hooks still block (push, delete, flags): bypass removes only the
  host's prompts. A decision that needs the person goes back to the opener by letter (`zemory msg send`), never asked in the window.
- **One session commands, the rest report up** (one commanding session; the sessions two or three levels below it work on their own and send up exactly what is needed). The person
  talks to ONE session only. Every session below it, at any depth (laptop -> PC -> repo session), sends its question or
  result UP to the session that opened it, which passes it up again - never asks the person in its own window, never
  tells the person to type a command there. Each level:
  - asks up only for a missing fact or a decision nobody gave, with the exact item, word for word (the TODO line, the file,
    the diff in short) - never a confirm of what a relayed word already covers;
  - passes an answer down as the person's verbatim words AND the exact item they answered about (Rule_Gate_61 Do 6 counts
    a quote for what it names);
  - reports up what was measured (commit, numbers), not "passed it on" - a level that only relayed says so in one line
    and keeps waiting.

## Step 6 — Prove it arrived
- A hidden session (Zemory) has no window: the proof is its transcript below and its first letter; what it shows is read on the Chat page. The lines
  on titles, spinners and windows are for a terminal.
- Proof = the window's task title with a spinner (below), then its first letter (a question or the result). Its name in `ListAgents` is the `--name` given at launch
  (without one, the task title: `Deploy_linux.ps1 theo Rule_Gate_76 v3`, CRM 24/11), and it may be missing from `ListAgents` for a long time
  (CRM: absent at 14:40, its full report arrived after its ~24 min deploy) - absence is not failure while the window works.
- While waiting, the window's title shows it was taken: Claude Code retitles the window to the task with a spinner
  (Windows Terminal hosts every window in one process: list its visible windows' titles with `EnumWindows` on the
  WindowsTerminal pid - `◑ <name>` working, `✳ <name>` idle).
- **The transcript must exist within a minute** (05/12): `~/.claude/sessions/<pid>.json` of its claude.exe names its
  `sessionId`, and `~/.claude/projects/<dir>/<sessionId>.jsonl` exists and grows (2.1.337: 10-30 s after launch). Only a
  `<pid>.<hash>.key` and no `.jsonl` ⇒ the session writes no transcript (measured on 2.1.336; on the machine 80 session
  folders of 24/11 - 04/12 have no `.jsonl`, the versions before 2.1.336 not tested one by one; Infrastructure_4-12 only came
  back from claude.ai): stop it, update Claude Code, launch again. Earlier notes here said a launched session's transcript is "not on disk while it runs" - that was this fault.
- Meanwhile measure in the repo itself (its `git log`, `zemory conform`) rather than wait blind.
- Title still the plain name of the cmd line (no spinner) after 2-3 min ⇒ the window sits on a prompt. Clear it yourself: stop the
  process tree YOU started (`taskkill /PID <its claude.exe> /T /F` - find it by the command line holding the message; never
  another process, never the terminal window that holds other tabs). Then check the app's check ports (the
  system manager's `config/apps.yaml › check_ports`): a check it was running can outlive it (Harvest 25/11: `npx vite preview` on 5191 stayed
  up after its session was stopped and blocked the next session's run) - stop that leftover tree too, by its ids and open again as a NEW session (no `--continue`). Still stuck ⇒ one line to the person with the measure.
- Report in one block: repo · session (resumed title, or new) · the message sent · proved yes/no.

## Step 7 — Work with it until done
- Its questions come as letters: answer them from what this session knows and the person's words; a decision only the
  person owns and nobody gave yet ⇒ ask the person, then pass the answer on verbatim.
- Its result comes as a letter: measure it yourself (the commit exists, the check it names is green - e.g.
  `zemory conform` in that repo) before calling it done; not green ⇒ send it back with the measure.
- Silent for long while its title spins is fine. Its title idle (`✳`), no message, and still not in `ListAgents` after
  ~10 min ⇒ measure in the repo; open it again (`--continue`) with a message asking for its result only if the measure
  does not settle it.
- To reply, copy the `from` of its message as `to` (the pipe address works even while `ListAgents` does not list it).
- Then the next repo of the list, if any - only after step 8 closed this one (one opened session alive at a time, unless the person allowed more).

## Step 8 — Close it only after its books are written
- A hidden session (Zemory) has no window and no place: books written and the session idle, measured the same way ⇒ stop its claude process by
  the pid the command printed, or let it end by itself after 15 minutes at rest. No `place.ps1`, no window check.
- You close only a session YOU opened (Rule 4): its work is done and measured (step 7), or the person says to close it.
  A session the person opened, or another session opened, is never closed by you - tell the person, they decide.
  'khoan' / 'wait' stops a close at once.
- Send it first, by letter (`zemory msg send`): 'Need <Repo>: this session is about to be closed. Run the skill session-close now - write down where things stand
  even if the work is not finished (unfinished work as [~] in 04_TODO, with how far it got and the next step), commit the ledgers, then write (zemory msg send) to
  <opener name>: the ledger commit, and which work of another repo this session still holds.' Then wait for its answer.
- **It is still at work** (its record reads anything but `idle`) ⇒ do NOT close it: wait for its answer by message, never kill it to stop
  a wait. The guard blocks the kill and the window close (flag `.allow-kill-busy`, the person's word only).
- **It holds work from another repo** (a task another session sent it whose result has not gone back) ⇒ do NOT close it; tell
  the person which task and from whom. Before the message, look yourself too: the recent transcripts of other sessions that
  name its pipe (`Select-String -SimpleMatch <its cc-msg id>` over `~/.claude/projects/*/*.jsonl` of the last two days).
- **Measure its answer**: the ledger commit exists (`git -C <repo> log -1 --format=%h -- docs/agent/04_TODO.md docs/agent/05_CHANGES.md`)
  and the tree is clean. Then keep its place (`scripts/place.ps1 -Save -Name <session>`; not exit 0 ⇒ no kill), and
  stop only the tree YOU started (`taskkill /PID <its claude.exe, or the cmd you opened> /T /F`); a
  Windows Terminal window of its own is closed by its handle after its title is read again (`WM_CLOSE`), never the terminal
  process and never another window. Then its check ports (step 6) and its mail waiter (`zemory msg wait --session <its id>`
  outlives the kill as a detached `node` + `sh`, NOT a descendant of the killed tree - walking the tree missed 8 of 9 on 26/11).
  Find it by its session id: the opened session's id is the folder or file named `<id>*` under
  `~/.claude/projects/<repo dir>/`, or the `sessionId` in `~/.claude/sessions/<its pid>.json`; stop every process whose command line holds
  `msg wait` and `--session <that id>`. A waiter whose session is alive is never stopped: live = a `~/.claude/sessions/<pid>.json`
  with that `sessionId` whose pid is running AND is `claude.exe`, or a running `claude.exe` launched into that repo.
- **`scripts/place.ps1 -Gone -Name <session>` ends every close**: it looks for the window by its HANDLE, the shell by its pid.
  A session the person typed `claude` for in a cmd window leaves that window under the title `Command Prompt`: no search by
  the session's name finds it (22/12: Dept_QA, Reconcile).
- **A close is measured, not assumed** (the person 05/12, after asking four or five times: when they say so, check from the beginning). After
  every close, run this and show its lines: no window may still carry the closed session's title. A kill leaves the window
  open on `[process exited with code 1]` - 04/12 Infrastructure_Claude_5-12-2026 and Reconcile_Claude_5-12-2026 stood so
  from the afternoon to past midnight while the opener called them closed. When the person says something is still open,
  run the same check over EVERY window and process first, before any answer.
```powershell
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$c = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ClassNameProperty, 'CASCADIA_HOSTING_WINDOW_CLASS')
$w = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | Where-Object { $_.Current.Name -match [regex]::Escape($name) + '$' }
foreach ($x in $w) { $x.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close() }   # a window of the closed session, by its title
Start-Sleep 2; $left = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $c) | ForEach-Object { $_.Current.Name }
$left; if ($left -match [regex]::Escape($name) + '$') { throw "window $name is still open: the session is NOT closed" }
```
- **Before any kill, read the pid's image name and command line.** A `sessions/<pid>.json` outlives its session and Windows
  reuses pids: the PC 26/11 killed `27200` from a stale `27200.json` of Tarot_Study (dead since 23/11) and hit VS Code's
  NetworkService instead. Kill only a `claude.exe` whose command line names the session (`--name <it>`), or a `node`/`sh` whose
  command line holds `msg wait --session <its id>`.
- Why: an opener 25/11 stopped CRM, Infrastructure and Harvest right after their last commits; none had written its
  `05_CHANGES` entry, and (Claude Code ≤ 2.1.336, step 6) a launched session left no transcript on disk (its folder held
  only a hook's output), so the next session of those repos had nothing but `git log`. Their three mail waiters were still running afterwards.

## Check
- Every launch follows an order of the person that covers the work (typed here, or a verbatim quote under Rule_Gate_61 Do 6);
  no "Mở không?" asked.
- No launch into a repo with a live session, or under 1 GB free. Every launch is a new Windows Terminal window of its own, named by `--name`.
- Machine: the guard's session latch (`session-latch.cjs`, zemory 4.20.0) blocks a launch into a repo with a live session, and a
  launch while another opened session is alive, unless the person's word made the flag `.allow-launch`; since zemory 4.36.11 a
  launch into a repo with a live session, or beside its session to resume, has no flag (only the other-repo case keeps it); since zemory 4.22.1 it
  also blocks a NEW launch (no `--resume` / `--continue` / `-r` / `-c` after `claude`) while the repo's newest transcript in
  `~/.claude/projects/<dir>/` is not spent, naming its id and the `claude --resume <id>` line; since zemory 4.33.1 only the
  context decides (no age, no size): a spent and closed session lets a new launch through (one not closed never does: `Rule_Gate_106_ResumeUnclosed`), and a
  `--resume` / `--continue` into a spent and closed session is blocked with the reason (compacted and closed since, or context at 80% and more); `zemory peers` lists
  the sessions Claude Code has not listed (`unregistered`, with their `uds:` address). Since zemory 4.24.13 a kill (`taskkill /PID`,
  `/IM claude.exe`, `Stop-Process`, `kill`) that hits a claude.exe launched with `--name X` holds every later call while a
  Windows Terminal window whose title ends in X is still open; the block carries the `WindowPattern.Close` lines, a closing
  command passes, and the flag `.allow-keep-window` keeps the window once on the person's word.
- Every launch ends with step 6's proof, yes or no.
- Every first message names the opener, quotes the person's word verbatim, asks for a letter back and forbids waiting on a
  person (or a confirm) in its own window; every launch ends with the result measured by the opener (step 7), never with the
  window handed to the person.
- Every close shows two lines of `place.ps1`: `-Save` before the kill, `-Gone` GREEN after it; every resume shows `-Back` GREEN.
- Every close follows step 8: only a session you opened, no work of another repo held, its ledger commit measured, then only
  the tree you started is stopped (and its mail waiter).
