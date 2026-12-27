---
id: Rule_104
name: no-visible-console
version: 7
kind: action
code: 02_Work
checked: [Rule_Gate_102_HeartbeatEveryRun, Rule_Gate_76_DeployChecksFrame, Skill_App_Base]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_104_NoVisibleConsole @v7 #c4a4f271cbb1
---
# Rule_Gate_104_NoVisibleConsole — What runs on by itself runs hidden: no console window left on the person's screen

## What
Every program that runs on by itself on the person's machine runs without a window of its own: a run left going after the call
that started it, a scheduled task, a run detached from the session, a child process of the product's code. No PowerShell, cmd,
Node, Python or other console window opens in front of the person for it, now or later. A console window takes the screen and the
focus, and closing it by mistake kills what runs in it. A check the agent starts while it builds or tests a feature, and waits for
to its end, may show its window. Programs the person is meant to see (a browser, Windows Terminal for a session, a report in
Desktop, Explorer) are not consoles and need no hiding; Do 4 says how they are opened.

## When
- The agent starts a program in the background or in a new process (Start-Process, cmd's `start`).
- The agent registers a scheduled task.
- The agent writes code that starts a child process (`spawn`, `exec`, `execFile`, `fork` of Node's `child_process`).

## Do
1. A console program left running is started hidden: `Start-Process … -WindowStyle Hidden` or `-NoNewWindow`; cmd's `start`
   only with `/b`. A check started and waited for (`Start-Process … -Wait`, `start /wait`) may show its window.
2. A scheduled task runs through a hidden launcher: `wscript` with a `.vbs`, `pythonw`, `conhost --headless`. Never PowerShell
   itself, even with `-WindowStyle Hidden` (started by a task, PowerShell shows its window before it reads that argument; in Do 1 `-WindowStyle Hidden` is Start-Process's own argument and does hide it), nor `cmd`, `python`, `node` or a
   `.bat` directly, nor a variable holding one.
3. Product code that starts a child process passes `windowsHide: true` in the call's options, on every call. A test runs in the
   agent's shell and is not covered.
4. A window the person must see (a session in Windows Terminal, a page in the browser, a file opened for them) is opened as that
   program, never through a console left open.

## Example
- Situation: the agent starts a watcher script that must keep running after the turn.
- ✗ Wrong: `Start-Process powershell -ArgumentList "-File watch.ps1"`; a blue window opens over the person's work and stays.
- ✓ Right: `Start-Process powershell -WindowStyle Hidden -ArgumentList "-File watch.ps1"`, its output written to a log the agent reads.

## Check
- Guard hook `hook.cjs` on Bash · PowerShell: Start-Process (`start` · `saps`) of a console program or script without
  `-WindowStyle Hidden` or `-NoNewWindow`, cmd's `start` of a console program without `/b`, and a scheduled task
  (`New-ScheduledTaskAction` · `schtasks /create`) that runs PowerShell (hidden or not) or another console program directly are
  blocked, with the right form (Do 1, 2). A program or argument held in a PowerShell variable is judged as what the
  command sets it to (`$node = (Get-Command node).Source`); a task whose program is a variable the command never sets is blocked.
  A GUI program, a URL, a file, `-Wait` and `start /wait` pass.
- The same hook on Write · Edit · MultiEdit: a new `spawn` · `spawnSync` · `exec` · `execSync` · `execFile` · `execFileSync` ·
  `fork` call in a JavaScript or TypeScript file that uses `child_process`, without `windowsHide` in the call, is blocked; calls
  already in the file and test files (`test/` · `tests/` · `*.test.*` · `*.spec.*`) are not judged (Do 3).
- No flag opens it. Gate examples in `gate.json` replay each case both ways.
- Do 4; judgment: which window the person must see is read from the work.

## Links
- Related: `Skill_App_Base` §B2 — an app's own background processes open no console
- Related: `Rule_Gate_102_HeartbeatEveryRun` — a hidden run still reports to the session
