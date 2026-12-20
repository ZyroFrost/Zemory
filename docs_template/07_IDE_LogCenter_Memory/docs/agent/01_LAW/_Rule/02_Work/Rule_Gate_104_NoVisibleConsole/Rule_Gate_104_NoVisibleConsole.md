---
id: Rule_104
name: no-visible-console
version: 1
kind: action
code: 02_Work
checked: [Rule_Gate_102_HeartbeatEveryRun, Rule_Gate_76_DeployChecksFrame, Skill_App_Base]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_104_NoVisibleConsole @v1 #ad7b217512ce
---
# Rule_Gate_104_NoVisibleConsole — What the agent starts runs hidden: no console window on the person's screen

## What
Every program the agent starts on the person's machine runs without a window of its own: no PowerShell, cmd, Node, Python or other
console window opens in front of the person, now or later. A console window takes the screen and the focus, and closing it by
mistake kills what runs in it. Programs the person is meant to see (a browser, Windows Terminal for a session, a report in
Desktop, Explorer) are not consoles and are not covered.

## When
- The agent starts a program in the background or in a new process (Start-Process, cmd's `start`).
- The agent registers a scheduled task.
- The agent writes code that starts a child process (`spawn`, `exec`, `execFile`, `fork` of Node's `child_process`).

## Do
1. Run a console program in the agent's own shell, or start it hidden: `Start-Process … -WindowStyle Hidden` or `-NoNewWindow`;
   cmd's `start` only with `/b`.
2. A scheduled task runs through a hidden launcher: `wscript` with a `.vbs`, `pythonw`, `conhost --headless`, or PowerShell with
   `-WindowStyle Hidden` in its arguments; never `cmd`, `python`, `node` or a `.bat` directly.
3. Code that starts a child process passes `windowsHide: true` in the call's options, on every call.
4. A window the person must see (a session in Windows Terminal, a page in the browser, a file opened for them) is opened as that
   program, never through a console left open.

## Example
- Situation: the agent starts a watcher script that must keep running after the turn.
- ✗ Wrong: `Start-Process powershell -ArgumentList "-File watch.ps1"`; a blue window opens over the person's work and stays.
- ✓ Right: `Start-Process powershell -WindowStyle Hidden -ArgumentList "-File watch.ps1"`, its output written to a log the agent reads.

## Check
- Guard hook `hook.cjs` on Bash · PowerShell: Start-Process (`start` · `saps`) of a console program or script without
  `-WindowStyle Hidden` or `-NoNewWindow`, cmd's `start` of a console program without `/b`, and a scheduled task
  (`New-ScheduledTaskAction` · `schtasks /create`) that runs PowerShell without `-WindowStyle Hidden` or another console program
  directly are blocked, with the right form (Do 1, 2). A GUI program, a URL or a file passes.
- The same hook on Write · Edit · MultiEdit: a new `spawn` · `spawnSync` · `exec` · `execSync` · `execFile` · `execFileSync` ·
  `fork` call in a JavaScript or TypeScript file that uses `child_process`, without `windowsHide` in the call, is blocked; calls
  already in the file are not judged (Do 3).
- No flag opens it. Gate examples in `gate.json` replay each case both ways.
- Do 4; judgment: which window the person must see is read from the work.

## Links · Liên kết
- Related · Liên quan: `Skill_App_Base` §B2 — an app's own background processes open no console · tiến trình nền của app không mở console
- Related · Liên quan: `Rule_Gate_102_HeartbeatEveryRun` — a hidden run still reports to the session · việc chạy ẩn vẫn báo nhịp về phiên
