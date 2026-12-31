---
id: Skill_Machine_Reset
name: machine-reset
version: 6
type: process
machine: true
description: Restart the machine without losing the open Claude Code sessions - save every live session and the place of its Windows Terminal window, have every session pause at a safe point WITHOUT closing, reboot, then resume each session (same conversation) in its own window at the place it had. Machine-level skill, owned by no repo; the session the person talks to runs it. Use when the person wants to reboot or reset the machine while sessions are open. Vietnamese triggers - "reset máy", "khởi động lại máy", "restart máy", "reset máy rồi mở lại", "lưu các phiên rồi mở lại".
---

# machine-reset — reboot without losing the open sessions

A reboot kills every claude.exe. This skill keeps each session's conversation and window: before the reboot it saves them and
pauses every session; after it, it resumes each one where it stood. Every session opens
again exactly as it was when it stopped, since the next request may come at any time; it is closed only when the person says
so.

## Rules that never bend
- **Pause, never close.** Sessions are told to stop at a safe point and commit what is done - NOT to run session-close and NOT
  to end. A session that ran session-close may count as spent, and a `--resume` into a spent session can be blocked. Closing is
  the person's word only.
- **Resume, never new.** Every session comes back with `claude --resume <its sessionId>`: the same conversation, ready for the
  person's next request. A new session beside it is a fault.
- **Snapped for real.** A snapped window comes back SNAPPED the way Windows + arrow does it (it takes one half of the screen,
  as the Windows and arrow keys do), not just moved to the same pixels: `save.ps1` records its snap kind (left · right · max
  ·
  tl · tr · bl · br, judged on the visible DWM frame against its screen's work area), `reopen.ps1` maximises then restores the
  window (Windows remembers a snap, and Windows + Left on a window already left jumps it to the next slot), puts it in the middle
  of its own screen, then presses Windows + arrow. A free window gets its exact rectangle. Esc (to close Snap Assist) is pressed
  ONLY when the snapped window lost the focus: an Esc that lands in a Claude window interrupts that session's running turn
  (measured 17/12: Dashboard and Reconcile interrupted). Windows are placed only after every window is open.
- **Same place.** Each window returns to the rectangle it had - a snapped half-screen stays a half-screen, a minimised window
  comes back minimised. Both scripts run per-monitor DPI aware and speak physical pixels: measured 17/12/2026, without it a
  window on the 125% screen came back 1.25x too big (750x870 → 936x880). A minimised window is shown for a moment while saving,
  so its snapped place is read, not its pre-snap restore rectangle (Purchase came back mid-screen instead of its left half).
- The reboot itself is the person's act; the agent never reboots the machine.

## Step 1 — Save
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\machine-reset\scripts\save.ps1"
```
Writes `~/.zemory/machine-reset/state.json` (zemory's own folder of the machine, never the host's `~/.claude`): repo · title · sessionId · status · window x,y,w,h for every running claude.exe.
Read its list: a session with "no window of its own" is not reopened (an old idle session whose repo has a newer one).

## Step 2 — Pause every session
Send each live session (`zemory peers`) one message, first line naming the work (the send guard needs it), quoting the person:
`Need <repo>: stop at a safe point (finish the step in hand, commit what is done), do NOT run session-close, do NOT close the session, keep the
context; report one line to <this session>: stopped safely + last commit + work in hand. The requester's words: "<their words>". After the restart the
session is reopened with --resume.`
A session older than the repo's newest is refused by the guard - leave it, it is not reopened.
Wait until every session answered; a session in `waiting` status sits on a question in its own window - name it to the person.

## Step 3 — Hand over to the person
Report: every session paused (its last commit, what it resumes), what waits on the person's decision, and the two lines to run
after the reboot - open this session (`claude --resume <its id>` in its repo) and say "mở lại các phiên". Note it in the
repo's `04_TODO` handover so a resumed session knows the next step.

## Step 4 — Reopen (after the reboot)
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\machine-reset\scripts\reopen.ps1" -Skip <this session's title>
```
It opens each session in a new Windows Terminal window (`--resume`, bypass permissions, the window's environment cleaned like a
window the person opens), moves the window back (twice: crossing to a screen of another scale resizes it after the first move),
reads the rectangle again and prints MISMATCH when it differs, then lists every claude.exe with "resumed" or "NEW SESSION".
`-Model <id>` puts every reopened session on that model (a resume keeps its old one); `-Windowless` also opens the sessions
saved with no window of their own (tabs), each in a new window.
Every line must read "resumed" with no MISMATCH; otherwise report it to the person (the `claude --resume <id>` line for a session
to open by hand). A window the person says is off: `reopen.ps1 -PlaceOnly` moves the open windows back without starting anything.
Then send EVERY session that has work it can go on with a one-line `Need <repo>: máy đã khởi động lại xong … làm tiếp <its task>`
(every session with work left is told to go on); a session waiting only on another session or on the person's
decision is left idle.
A letter does not wake a session nobody has typed in since it was resumed. After the letters are sent, wake those sessions:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.claude\skills\machine-reset\scripts\wake.ps1" -Names <title>,<title> -Line "<one line>"
```
The line is in the person's language and says who typed it, that it approves nothing, and to read the unread letters
(`zemory msg read`) and go on with the work in hand. The script types only into a session of `state.json` that is idle with an empty
input box, and prints `typed` or why it did not; `-Look` prints the boxes and types nothing. Name only sessions a letter was sent to.

## Check
- Measured 17/12/2026: 10 sessions saved, paused, rebooted and resumed - all ten "resumed"; three windows came back off (two
  scaled on the 125% screen, one minimised window off its snapped half) - fixed by DPI awareness + reading a minimised window's
  snapped place; then snapping by Windows + arrow (`snap.ps1`): the full `reopen.ps1` measured all nine windows "ok" (seven
  halves, one free rectangle, one reopened session) and every session "resumed".
