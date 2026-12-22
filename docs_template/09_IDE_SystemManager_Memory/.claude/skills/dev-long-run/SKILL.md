---
id: Skill_Dev_LongRun
name: dev-long-run
version: 4
type: process
checked: [Rule_Gate_102_HeartbeatEveryRun, Rule_Gate_100_NoDeferral, Skill_Dev_Debug, Skill_Harness_SessionClose]
description: Run a long or background job so it reports back - measure the beat, start it through the heartbeat wrapper, watch it where the daemon does not, read its progress, detach a run of hours from the session, and hand its news back to the session that started it. Use before any background run, any wait over five minutes, a run that may outlive the session, or when a session closes while a run of its own is alive. Vietnamese triggers - "chạy nền", "chạy lâu", "chạy dài", "lượt chạy", "heartbeat", "nhịp", "bị treo", "chạy qua đêm", "tách khỏi phiên".
from: _Store/03_SKILLS/Skill_Dev_LongRun @v4 #984ee95839e1
---

# dev-long-run — a long run that reports back

> The duty is `Rule_Gate_102_HeartbeatEveryRun`: every long or background run beats back to the session that started it. This
> skill is how.
> Family `Dev`: the way of doing code work in any product.
> Weighed: `Rule_Gate_100_NoDeferral` says a long run starts now, not how it is watched; `Skill_Dev_Debug` finds why a run
> failed, not how it reports; `Skill_Harness_SessionClose` closes a session, and §4 here is what it does with a run still alive.

## 1. Measure the beat
- Find how long the same run took before: its log, `zemory changelog search "<run>"`, the `.beat` file of an earlier run, or a
  quick timing of a small part.
- `--every` about a tenth of that, between 15 s and 600 s; `--stall` at least two beats and at most an hour. `--basis` says
  what was measured ("the last two gates ran 40-55 min").
- `--expect` is the time it usually takes, in seconds: past 1.5 times that the session is told `OVERDUE`, again at each doubling.
- `--red <regex>` is the output line that says a failure (default: a test runner's `✖`, `not ok`, `FAIL`, a Python traceback):
  the first one is told at once as `RED`, while the run goes on.
- `--kill-on-stall` ends the run itself at a stall, for a run that can only hang once stuck (a browser gate).

## 2. Start it through the wrapper
- `node docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs --every <s> --stall <s> --expect <s>
  --label <name> --basis "<measured from>" [--kill-on-stall] -- <command>`, with `run_in_background`.
- The wrapper names the session that started it (`CLAUDE_CODE_SESSION_ID`, the owner) and writes one line per beat to
  `docs/.harness-state/heartbeat/<name>.beat`: `START` (with `session=<id>`) · `HEARTBEAT` (elapsed, CPU of the process tree,
  quiet time, last line) · `RED` · `OVERDUE` · `STALL ALARM` · `DONE exit=<n>`.
- Stop a run with `heartbeat.mjs --stop <name>`: its tree ends and the file says `DONE exit=stopped`. A run killed any other way
  is told as a death.
- The words after `--` reach the shell as given: a word holding a space or a shell sign is quoted. Several commands go as one
  string (`-- "a && b"`); a run in another folder `cd`s there first.

## 3. Watch it
- The zemory daemon watches every wrapped run outside the session and wakes only its owner, on a stall, a first failure, a
  run far past its usual time, a death with no `DONE` or a failing exit code. Nothing is armed for it.
- Where the daemon does not run, arm the watch with the Monitor tool: `node …/heartbeat.mjs --watch <name>`. It is silent and
  prints only `STALL ALARM`, once per stall until the run moves again, `RED` and `OVERDUE`. The end comes from the host's own notice of the
  background run; `--done` prints `DONE` too, for a host without one; `--beats` adds every beat, for a run the person wants to
  follow. A watch that expires is armed again with `--new`, with nothing written in the chat.
- Progress is CPU that moved since the last beat, up or down (a step that ends drops the sum), or a new output line. To see it,
  read the `.beat` file once. Never a watch that reads the `.beat` file itself or filters `HEARTBEAT` back in.
- A beat file that stops moving says the run itself died.

## 4. A run that outlives the session
- A run of hours is detached from the start: a scheduled task (`Register-ScheduledTask`, `schtasks /Create`) or a service, the
  wrapper inside it, so it does not die with the session.
- The task runs hidden (`Rule_Gate_104_NoVisibleConsole`): its action is `wscript.exe` with a `.vbs` that starts the wrapper with
  window style 0, never `node` itself, which opens a console window for the whole run:
  `CreateObject("WScript.Shell").Run "node <wrapper> --every … --label … -- <command>", 0, False`, the `.vbs` in the run's scratch
  folder, the task's working directory the repo.
- Before a session closes, list its own runs with no `DONE` (`START … session=<this id>` in `docs/.harness-state/heartbeat/`).
  For each: wait for its end; or stop it and write in the ledger what it had done and what is left; or detach it as above.

## 5. News of a run in a reopened session
- A session closed with a run unfinished gets that run's news when it is opened again, with the person's first message. It
  tells the person in one line and carries its own work on: the cause first (`Skill_Dev_Debug`), then the run again through
  the wrapper.
- A run another session started is never taken up. A run with no owner on record (older than the owner field) reaches only a
  Windows notification.

## Example
- Situation: a deploy whose browser gate took 40 to 55 minutes before.
- ✗ Wrong: start the deploy with `run_in_background` and wait for its end notice; the gate hangs on a wedged browser and three
  hours later the person asks why nothing moved.
- ✓ Right: `heartbeat.mjs --every 300 --stall 900 --expect 3000 --label deploy --basis "the last two gates ran 40-55 min" -- <deploy>`; at
  minute 15 of silence the session gets `STALL ALARM`, says so, stops the run and fixes the cause.

## Implements · Thi hành luật
- `Rule_Gate_102_HeartbeatEveryRun` — measuring the beat, the wrapper, the watch, a run that outlives the session · đo nhịp, wrapper, canh, lượt chạy sống lâu hơn phiên

## Links · Liên kết
- Related · Liên quan: `Skill_Dev_Debug` — why a run failed · vì sao lượt chạy hỏng
- Related · Liên quan: `Skill_Harness_SessionClose` — closing a session with a run still alive · đóng phiên khi còn lượt chạy
