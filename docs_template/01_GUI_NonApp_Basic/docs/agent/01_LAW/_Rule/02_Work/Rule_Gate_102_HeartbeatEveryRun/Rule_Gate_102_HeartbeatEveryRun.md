---
id: Rule_102
name: heartbeat-every-run
version: 23
kind: action
code: 02_Work
checked: [Rule_Gate_100_NoDeferral, Rule_Keys_03_ShowSteps, Rule_Keys_22_FailLoud, Rule_Gate_01_DoneMeansRun, Skill_Dev_LongRun]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun @v23 #240a34060bb8
---
# Rule_Gate_102_HeartbeatEveryRun — Work that is done is not run again; no run goes past one hour; every background run beats back to the session

## What
Anything left running — a deploy, a browser check, a build, a measurement, a dev server, a script, a background agent — reports
to the session that started it on a beat set before it starts: still running (with its progress), done (with its exit code),
failing (its first red line, told while it still runs), overdue (far past the time it usually takes), or stalled (no progress
past a threshold). The last three are alarms the agent acts on at once. A hang is never found by the person asking. No
exceptions. The beats go to the beat file; the chat hears only an alarm and the end, never "nothing new". A run's news belongs to
the session that started it, never to another session of the repo. No run goes past one hour, whatever the work: a
run that would is made shorter first. Work that is done is not done again while nothing changed, in a loop as well.

## When
- Before any call with `run_in_background`, any foreground call allowed to wait more than five minutes, any watch longer than
  five minutes.
- Before a session closes while a run it started is still alive.
- Before a test, a build, a check or a script that already ran is started again, and at each round of a loop.
- The law covers the agent's timed runs (a deploy, a build, a measurement, a dev server, a script, a background agent). The mail
  waiter is zemory's hidden hook `zemory hook mail-wake` (wired at SessionStart and Stop, it waits only from Stop; `async` + `asyncRewake`, wired by
  `zemory hook install`): a letter wakes the session by itself and nothing else shows, so the agent starts no waiter. Only on a
  machine without that hook does the agent run `zemory msg wait` in the background, as zemory's standing pipe: never wrapped,
  watched or stopped.

## Do
1. Measure the beat first, from how long the same run took before: `--every` about a tenth of it, between 15 s and 600 s;
   `--stall` at least two beats and at most an hour; `--expect` the time it usually takes, in seconds; what was measured goes in
   `--basis`. Never measured ⇒ time a small part first; a guess is written as a guess.
2. Start the run in the background through the wrapper of this law,
   `docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs`, which names the session that started it
   (its owner) and writes its beats to `docs/.harness-state/heartbeat/<name>.beat`. How: `Skill_Dev_LongRun` §1–§2. A run that needs more than five minutes starts this way too, never as a foreground call.
3. The zemory daemon watches every wrapped run and wakes the owner session, and no other, only when the run stalls, prints
   its first failure, runs past 1.5 times its `--expect`, dies with no `DONE` or ends with a failing exit code; the wake is one `[zemory-watch]` line, acted on at once (Do 4). Where the daemon does
   not run, the agent arms the silent watch itself (`Skill_Dev_LongRun` §3). A beat or an expired watch with no news gets no
   reply in the chat. Global Memory never keeps a watch notice.
4. A `STALL ALARM`, a `RED`, an `OVERDUE`, a dead run or a failing exit code of this session's run ⇒ tell the person at once, find why, fix, run again. A stalled or overdue run is stopped
   with `heartbeat.mjs --stop <name>`, so a stop on purpose is not told as a death; a red one is stopped the same way, unless
   the rest of its output is needed. Never wait for them to notice. A run another session started is never taken up here.
5. The command itself also bounds every outside wait (browser protocol, HTTP, SSH, database) and ends itself, not green, when it
   stops moving.
6. The run, its wrapper and its watch die with the session that started them, so a session is not closed over a run of its own
   that is still alive: each one is waited for to its end, stopped and noted in the ledger, or detached from the session. A run
   longer than a session can be trusted with (hours) is detached from the start (`Skill_Dev_LongRun` §4).
7. A session closed with a run of its own unfinished gets that run's news when it is opened again, with the person's first
   message, and carries its own work on. Nothing wakes a session or runs in it before the person has written in it; a note in its opening context is acted on only with that first message.
8. Never start a run that takes more than one hour, and never start one whose time was not worked out. It would take longer ⇒ make it
   shorter first (only what the change touched, waits cut, work split) and work the time out again. A run that reaches the hour is
   ended, not waited for, and is not started again as it was. Only the person's own words asking for that long run open it.
   A loop the person started is no single run: it goes on until its work is done, each run in it within the hour.
9. Work that ended well is not run again while nothing it depends on changed: use the answer it gave. A long output is kept in a file the
   first time, so that other lines of it are read there. After a change, only what the change touches is run again. Each round of a loop
   takes only what is left, and the loop ends when nothing is left. Something the files do not show is different ⇒ say it in the
   command: `# again: "<what is different now>"`.

## Example
- Situation: a deploy whose browser gate took 40 to 55 minutes before.
- ✗ Wrong: start the deploy with `run_in_background` and wait for its end notice; the gate hangs on a wedged browser and three
  hours later the person asks why nothing moved.
- ✓ Right: start it through the wrapper with `--every 300 --stall 900 --expect 3000 --basis "the last two gates ran 40-55 min"`; at minute 15
  of silence the session gets `STALL ALARM`, says so, stops the run and fixes the cause.

- Situation: the browser check after a small fix is worked out at 82 pages, 9 passes, 105 seconds a page: about 21 hours.
- ✗ Wrong: start it because it stays under the 24-hour cut of the script.
- ✓ Right: check the two pages the fix touched, four minutes, and stop there.

- Situation: a loop fixes 12 pages; in round 3 nine are green and three are red.
- ✗ Wrong: check all 12 again in every round, or run the same green test once more to read another part of its output.
- ✓ Right: fix the three, check those three, and end the loop when none is red.

## Check
- Guard hook on Bash · PowerShell: a call with `run_in_background` that is not the wrapper with `--every`, `--stall`, `--expect`,
  `--label` and a `--basis` is blocked; so is a beat out of range, and a foreground `timeout` over 300000 ms (Do 1, 2).
- The same hook, on the next other call of the session: a run started through the wrapper whose watch is not armed yet
  (its `<name>.watched` is missing or empty: the wrapper fills it once the run is listed for the daemon, `--watch` once the agent arms the watch) gets one reminder, shown once (retry passes). Never a lock: the arming Monitor call
  always passes. `hook_test.cjs` replays that flow and fails on any lock.
- On Monitor (once the host's guard matcher names it): a watch longer than five minutes that does not run the wrapper is blocked;
  so is a watch that reads a `.beat` file directly, and the wrapper's watch filtered for `HEARTBEAT` without `--beats`.
- Guard hook: `zemory msg wait` started by the agent on a machine whose settings carry `zemory hook mail-wake` is blocked.
- heartbeat.mjs: the owner session (`CLAUDE_CODE_SESSION_ID`) is written in the `START` line (`session=<id>`) and in the run's
  entry of `<tmp>/zemory-heartbeat/registry`.
- zemory daemon: every 30 s it judges each listed run; a change to stalled, dead or failed, and each new `RED` or `OVERDUE` line, writes one event to
  `heartbeat/events/` carrying the owner. Only the hidden hook of that session claims it: the mail waiter wakes the session
  while it is open; closed, the event waits and the prompt hook hands it over with the person's first message once that session
  is opened again. Another session of the repo never claims it. A run with no owner on record is told by a Windows notification
  only, and no session gets it. Measured: a killed wrapper's event carried the owner and woke that session within a minute.
- zemory daemon: an event its owner does not claim within 90 s becomes one Windows notification; the event still waits for its
  owner. The System screen of the zemory app has the row "Background runs": what the daemon watches now, amber when one is
  stalled.
- zemory daemon: a hook claims every event of its own session that waits, so a burst is one wake; news judged more than 10 min
  after the run's last beat says when that beat was, and names a later run of the same command that ended ok.
- SessionStart hook: the mail waiter does nothing at SessionStart, so a session nobody has typed into is never woken. Every
  `<label>.beat` of this session with no `DONE` whose file has not moved for its `--stall` is named once (`<label>.told` keeps
  which death was told), with its last beat; a beat file of another session is never named.
- Stop hook: a turn woken only by a watch notice with no news (a beat, or a watch that expired) whose reply writes to the
  chat is blocked once with Do 3; a turn that used the wake for other work passes.
- Stop hook (Do 6): the host has no event that can hold a session open, so at every turn end of a session with a live run of
  its own (running or stalled in the registry, this session as owner) a reply that does not name each such run is blocked once,
  with the names. Measured: a live wrapped run unnamed was blocked, the same reply naming it passed.
- The same hook blocks a wrapped run whose `--expect` is over 3600 s, unless `--asked "<words>"` holds words the person typed in
  this session: they are looked up in its transcript. heartbeat.mjs ends a run a session started when it reaches one hour without
  `--asked`, with its tree (`DONE exit=over-an-hour`); a run no session owns, as a scheduled task of a repo, is not ended (Do 8).
- Guard hook `hook_repeat.cjs` on Bash · PowerShell (Do 9): a call is blocked when every program it runs ended well before and no file of
  its folder's repo changed since. It knows the runs through the wrapper of the last 24 hours, of any session of the repo, and the calls
  of this session that took a minute or more; the ledgers count as no change. `# again: "<reason>"` opens it. What it cannot tell passes.
- Do 9; judgment: whether a round of a loop takes only what is left, when the command differs from the last one, is read from the work.
- No flag opens it. Gate examples in `gate.json` replay each case both ways.
- Do 4, 7; judgment: telling the person and fixing after an alarm is read from the reply and the work; Do 7 is an act of zemory's hooks and daemon, not of the agent.
- Do 5; judgment: whether every outside wait of a command has a bound is a property of its control flow; a pattern over its text cannot tell a bounded wait from an unbounded one, and the wrapper's stall alarm catches the hang that slips.

## Links
- Implements: `Skill_Dev_LongRun` — measuring the beat, the wrapper, the watch, detaching
- Related: `Rule_Gate_100_NoDeferral` — a long run starts now and is watched
- Related: `Rule_Keys_03_ShowSteps` — the work shows its steps
- Related: `Rule_Keys_22_FailLoud` — a failure is never hidden
- Related: `Rule_Gate_01_DoneMeansRun` — done means it ran
