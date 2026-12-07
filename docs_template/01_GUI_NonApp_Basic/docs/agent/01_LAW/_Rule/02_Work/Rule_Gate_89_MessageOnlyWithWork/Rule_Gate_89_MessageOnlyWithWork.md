---
id: Rule_89
name: message-only-with-work
version: 4
kind: action
code: 02_Work
checked: [Rule_Keys_07_ScopeOnly, Rule_Keys_06_HandoffInline, Rule_Gate_82_MailGate]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_89_MessageOnlyWithWork @v4 #2ec876e17be4
---
# Rule_Gate_89_MessageOnlyWithWork — A message to another repo's session carries work for it, or answers it

## What
The agent of another repo is in the middle of its own task. A message from this session interrupts it, so a message is
sent only when the recipient has something to do with it, or when it answers what the recipient asked. A status update
the recipient has no part in is not sent. A letter to another machine starts work over there, so a new one goes only when
the person asked for work on that machine.

## When
- Sending a message to the session of another repo (`SendMessage` to a local peer session).
- Sending a letter to another machine (`zemory msg send`).

## Do
1. The recipient must act ⇒ the FIRST line names the work: `Cần <repo>: <việc>` (or `Need <repo>: <task>`), the details
   below it.
2. The recipient asked this session for something ⇒ answer it (reply by the `from` address of its message, or by its
   name); keep it to what it asked: done, blocked and why, or what it must do next.
3. The news concerns the recipient only indirectly (another repo's work, this session's progress, a state it cannot act
   on) ⇒ do not send it; report it in this session.
4. Several repos are involved ⇒ message each one only about its own part.
5. Work shared by two repos under one plan: at each hand-over point (the part the other waits on is done · committed ·
   released) send one or two lines with the hash at once; the sessions split the work between themselves and do not ask the
   person who does what.
6. A NEW letter to another machine (not an answer to one of its letters) goes only when the person's own words in this
   session name that machine: its name, pc, laptop, the home machine, the other machine. A gap found while measuring, a
   ledger item waiting on that machine or a letter from it is not the person asking: report it in this session and stop
   (`Rule_Keys_07_ScopeOnly`). An answer (`--reply <id>`) always goes.

## Example
- Situation: HS fails a test because of a part one department wrote; two other departments are waiting for their own
  parts to be synced.
- ✗ Wrong: message the two waiting departments that HS is red because of the third one — they can do nothing about it,
  and both are interrupted mid-task.
- ✓ Right: report it in this session; message the department that wrote the part with `Cần <repo>: <what to fix>`; tell the
  two others only when their own parts are synced.
- Situation: the person asks only what is left to do; the ledger holds three items waiting on the other machine.
- ✗ Wrong: send that machine a letter to measure the three items; its answer shows a gap, the gap becomes a backfill of
  946 MB, and an evening goes on work nobody gave.
- ✓ Right: list the three items in the answer and stop; the letter goes once the person names the other machine.

## Check
- The send guard (`zemory hook send-guard`, PreToolUse on `SendMessage`, installed per machine by `zemory hook install`)
  blocks a message to a local peer session unless: it replies by a `uds:` address · the recipient has messaged this
  session (its name appears as the sender of a cross-session message in this session's transcript) · the first line
  matches `Cần <repo>: <việc>` / `Need <repo>: <task>` · it carries no text (an idle subscription).
- The letter hook (`hook.cjs`, run by the guard on Bash and PowerShell) blocks `zemory msg send` without `--reply` to a
  machine other than this one when no words of the person in this session name it: turns they typed and messages they
  queued mid-turn count; a tool result, a compaction summary, another session's relayed message or a woken letter does
  not. The block carries the text of `Rule_Keys_07_ScopeOnly`.

## Links · Liên kết
- Related · Liên quan: `Rule_Keys_07_ScopeOnly` — only the work that was given · chỉ làm đúng việc được giao
- Related · Liên quan: `Rule_Keys_06_HandoffInline` — what a handoff carries · bàn giao mang theo gì
