---
id: Rule_102
name: heartbeat-every-run
version: 11
kind: action
code: 02_Work
checked: [Rule_Gate_100_NoDeferral, Rule_Keys_03_ShowSteps, Rule_Keys_22_FailLoud, Rule_Gate_01_DoneMeansRun]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun @v11 #0279c2e025f8
---
# Rule_Gate_102_HeartbeatEveryRun — Every long or background run beats back to the session on a measured beat

## What
Anything left running — a deploy, a browser check, a build, a measurement, a dev server, a script, a background agent — reports
to the session on a beat set before it starts: still running (with its progress), done (with its exit code), or stalled (no
progress past a threshold: an alarm the agent acts on at once). A hang is never found by the person asking. No exceptions. The
beats go to the beat file; the chat hears only an alarm and the end, never "nothing new" (v5, 05/12: a notice per beat buried
the person's messages).

## When
- Before any call with `run_in_background`, any foreground call allowed to wait more than five minutes, any watch longer than
  five minutes.
- The law covers the agent's timed runs (a deploy, a build, a measurement, a dev server, a script, a background agent). The mail
  waiter is zemory's hidden hook `zemory hook mail-wake` (SessionStart and Stop, `async` + `asyncRewake`, wired by
  `zemory hook install`): a letter wakes the session by itself and nothing else shows, so the agent starts no waiter (v7, the
  person 05/12: "a session diluted by waits"). Only on a machine without that hook does the agent run `zemory msg wait` in the
  background, as zemory's standing pipe: never wrapped, watched or stopped.

## Do
1. Measure the beat first: how long did the same run take before (its log, the changelog, a quick timing)? Set `--every` to about
   a tenth of that, between 15 s and 600 s, and `--stall` to at least two beats and at most an hour. Write what you measured in
   `--basis`.
2. Start the run in the background through the wrapper of this law:
   `node docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs --every <s> --stall <s> --label <name>
   --basis "<measured from>" [--kill-on-stall] -- <command>`. It runs the command and writes one line per beat to
   `docs/.harness-state/heartbeat/<name>.beat`: `START` · `HEARTBEAT` (elapsed, CPU of the process tree, quiet time, last line)
   · `STALL ALARM` · `DONE exit=<n>`. The words after `--` reach the shell as given (v10, 07/12: they were joined bare, so a
   path with spaces came apart and an argument `x|y` piped into a program named `y`): each word holding a space or a shell
   sign is quoted. To chain commands, give them as one string (`-- "a && b"`); to run in another folder, `cd` there first.
3. The zemory daemon watches every run started through the wrapper, outside the session (v8, the person 05/12: the base code
   sees the problem and kicks the agent): it judges each beat file in code and wakes the session of that repo only when the run
   stalls (no output, no CPU, no I/O past `--stall`), dies with no `DONE` (its session ended, its wrapper was killed) or ends
   with a failing exit code. The wake is one `[zemory-watch]` line; act on it at once (Do 4). Global Memory never keeps it. No
   Monitor is armed. Only where the daemon does not run, arm the watch with the Monitor tool: `node …/heartbeat.mjs --watch <name>`. The watch is silent: it prints only
   `STALL ALARM`, once per stall until the run moves again; the end comes from the host's own notice of the background run
   (`--done` prints `DONE` too, for a host without one; `--beats` adds every beat, for a run the person wants to follow) (v7).
   A beat file that stops moving says the run itself died. A watch that expires is armed again with `--new`, and the agent writes nothing in the chat for it:
   an expiry or a beat with no news gets no reply. Progress is CPU that moved since the last
   beat, up or down (a step that ends drops the sum), or a new output line. A silent watch is not a broken one: to see
   progress, read the `.beat` file once; never a watch that reads the `.beat` file itself or filters `HEARTBEAT` back in (v6).
4. A `STALL ALARM` or a dead run ⇒ tell the person at once, stop the run, find why, fix, run again. Never wait for them to notice.
5. The command itself also bounds every outside wait (browser protocol, HTTP, SSH, database) and ends itself, not green, when it
   stops moving.
6. The run, its wrapper and its watch die with the session that started them (v7, a department repo 05/12: a 5 h copy ended
   with a session restart and its beat file stopped at "HEARTBEAT 3h4m" with no alarm). A run longer than a session can be
   trusted with (hours) is detached from it: a scheduled task or a service, the wrapper inside it. At the next session start
   zemory names every beat file with no `DONE` that stopped moving past its `--stall`: restart that run at once.

## Example
- Situation: a deploy whose browser gate took 40 to 55 minutes before.
- ✗ Wrong: start the deploy with `run_in_background` and wait for its end notice; the gate hangs on a wedged browser and three
  hours later the person asks why nothing moved.
- ✓ Right: start it through the wrapper with `--every 120 --stall 900 --basis "the last two gates ran 40-55 min"`, arm the watch;
  at minute 15 of silence the session gets `STALL ALARM`, says so, stops the run and fixes the cause.

## Check
- Guard hook on Bash · PowerShell: a call with `run_in_background` that is not the wrapper with `--every`, `--stall`, `--label`
  and a `--basis` is blocked; so is a beat out of range, and a foreground `timeout` over 300000 ms.
- The same hook, on the next other call of the session: a run started through the wrapper whose watch is not armed yet
  (no `<name>.watched` written by `--watch`) gets one reminder, shown once (retry passes). Never a lock: the arming Monitor call
  always passes (v1 blocked every call until the watch, the arming call too, and locked the session). `hook_test.cjs` replays
  that flow and fails on any lock.
- On Monitor (once the host's guard matcher names it): a watch longer than five minutes that does not run the wrapper is blocked;
  so is a watch that reads a `.beat` file directly, and the wrapper's watch filtered for `HEARTBEAT` without `--beats` (v6, a
  department repo 05/12: such a tail put a beat in the chat every ten minutes for hours).
- Guard hook (v7): `zemory msg wait` started by the agent on a machine whose settings carry `zemory hook mail-wake` is blocked.
- zemory daemon (v8): every 30 s it judges each run heartbeat.mjs listed in `<tmp>/zemory-heartbeat/registry`; a change to
  stalled, dead or failed writes one event to `heartbeat/events/`, which the hidden hook of one live session of the repo claims
  and wakes it with (no live session: the next one claims it at its start). Measured on the laptop 05/12: a failing run, a
  hung run and a killed wrapper each woke the session within a minute.
- zemory daemon (v9, the person 06/12): an event no live session claims within 90 s (a live hook claims within 5 s) becomes
  one Windows notification; the event still waits for the next session. The System screen of the zemory app has the row
  "Background runs": what the daemon watches now, amber when one is stalled. Measured 06/12: the toast script exits 0; the
  row listed three running runs of three repos, then turned amber on a stalled one.
- zemory daemon (v11, 07/12): a hook claims every event of its repo that waits, so a burst is one wake; news judged more than
  10 min after the run's last beat says when that beat was, and names a later run of the same command that ended ok. Measured
  07/12: the daemon came back after 26 h down and its first pass told eight runs of this repo as new, one wake each - the
  newest 11 h old and already run again.
- SessionStart hook (v7): every `<label>.beat` with no `DONE` whose file has not moved for its `--stall` is named once
  (`<label>.told` keeps which death was told), with its last beat.
- Stop hook (v6): a turn woken only by a watch notice with no news (a beat, or a watch that expired) whose reply writes to the
  chat is blocked once with Do 3; a turn that used the wake for other work passes.
- No flag opens it. Gate examples in `gate.json` replay each case both ways.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_100_NoDeferral` — a long run starts now and is watched · việc dài chạy ngay và được canh
- Related · Liên quan: `Rule_Keys_03_ShowSteps` — the work shows its steps · làm việc phải hiện từng bước
- Related · Liên quan: `Rule_Keys_22_FailLoud` — a failure is never hidden · lỗi không bao giờ bị giấu
- Related · Liên quan: `Rule_Gate_01_DoneMeansRun` — done means it ran · xong nghĩa là đã chạy
