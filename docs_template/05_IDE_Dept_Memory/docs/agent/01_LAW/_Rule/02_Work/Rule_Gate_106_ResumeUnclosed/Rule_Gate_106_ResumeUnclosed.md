---
id: Rule_106
name: resume-unclosed
version: 9
kind: action
code: 02_Work
checked: [Rule_Gate_89_MessageOnlyWithWork, Rule_Gate_102_HeartbeatEveryRun, Rule_Gate_105_HandoffDown, Skill_Harness_SessionOpen, Skill_Harness_SessionClose]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_106_ResumeUnclosed @v9 #0e159b8561b0
---
# Rule_Gate_106_ResumeUnclosed — A session that stopped without a close is opened again; no new session starts beside it

## What
A session is closed when `Skill_Harness_SessionClose` ran in it and no file was changed for a request after that. A window shut, a
reboot, a crash or `/clear` closes nothing. While the last session of a repo is not closed, the repo has no new session in any
form: that session is resumed, with its whole conversation. A new session opened all the same warns the person at once.
Only work done since 2026-12-22 17:30 (UTC+7) counts: a session whose last file change is older is treated as closed, and nobody
reopens it just to close it.

## When
- An agent is about to open or call a session of a repo: a launch line, a handoff, a restart of the machine.
- The person opens a session in a repo by hand (`claude`, `/clear`, a new tab).

## Do
1. Before a session of a repo is opened, find that repo's last session: the one the agent answered in last, passing over a run with no person in it (`claude -p`) and a session that changed nothing, never the one whose
   file was written last (retitling touches every file). Not closed ⇒ resume it (`claude --resume <id>`), whoever
   asks. Still running ⇒ send it the work there; nothing is opened.
2. Not closed and its context full ⇒ resume it all the same, only to run `Skill_Harness_SessionClose` in it; the new session comes
   after that close.
3. A new session that finds the last one not closed says so in its first reply, before anything else: the name of that session,
   when it was last written, and the line that opens it again. It starts no work until the person's answer lets it go on (Do 4).
4. Only the person's own word, given after that warning, lets the new session go on. An agent never gives that word.
5. A new session is opened only when the last one is closed.

## Example
- Situation: the session `Shop_Claude_3-5-2026` changed 40 files, then the machine was restarted. In the evening a session of
  another repo has work for Shop.
- ✗ Wrong: `claude --name Shop_Claude_3-5-2026_2 "…"`, because no Shop session is running: two half-finished sessions now hold one repo.
- ✓ Right: `claude --resume <id of Shop_Claude_3-5-2026>` with the new work as its message.

## Check
- Guard (`session-latch.cjs`): a command that launches a named session of a repo whose last session is not closed is blocked, with
  no flag; the block names that session and its `claude --resume <id>` line. Resuming it passes, full or not (Do 1, 2, 5).
- SessionStart hook: a session that is not a resume, in a repo whose last session is not closed, shows the person a warning line
  before the first message and hands the agent Do 3.
- `zemory agent` runs in a window resume the unclosed session of the receiving repo, or fail with its name while it is running (Do 1).
- What counts, after the last close and since the start time in What, by the time on each transcript line: a file edit by Edit,
  Write, MultiEdit or NotebookEdit, and a commit made through the shell. Not counted: the agent's own scratch (a temp folder, a
  `_scratch_` path) and a commit of harness copies. The ledger (`05_CHANGES.md`) edited, or committed through the shell, ends the count; so does
  `zemory next` (`--check` or the hand-over) once it measured the close complete. While a close is under way, the books it writes (`04_TODO.md` ·
  `docs/plan/` · `docs/archive/` · a case's `spec.md`) are part of it even when the person typed in the middle, however the session then ends; once the
  close is measured complete, or anything else is changed after the person typed, a book written is counted again. The
  warning line of the SessionStart hook names the last three changes. A run with no person in it (`claude -p`) and a session that changed nothing are no
  session to go back to.
- Do 4; judgment: whether the person's answer lets the new session go on is read from their words after the warning.
- Guard hook `hook_unclosed.cjs`: in a session the SessionStart hook warned, every file edit is blocked, with no flag, until the
  agent's text has named the old session (its title or id) and the person has written after that, whatever they wrote: whether those words let the session go on stays with Do 4. What they
  wrote to this session on the Chat page of the app or on their phone counts as written here, by the receipt the mailbox kept of it. Reading passes (Do 3, 4).

## Links
- Implements: `Skill_Harness_SessionOpen` — what a session does when it opens
- Implements: `Skill_Harness_SessionClose` — what makes a session closed
- Related: `Rule_Gate_89_MessageOnlyWithWork` — work goes to the running session by message
- Related: `Rule_Gate_105_HandoffDown` — a handoff opens a session in the repo below
