---
id: Rule_89
name: message-only-with-work
version: 10
kind: action
code: 02_Work
checked: [Rule_Keys_07_ScopeOnly, Rule_Keys_06_HandoffInline, Skill_Harness_Message]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_89_MessageOnlyWithWork @v10 #a2930b2af034
---
# Rule_Gate_89_MessageOnlyWithWork — A message to another repo's session carries work for it, or answers it

## What
The agent of another repo is in the middle of its own task. A message from this session interrupts it, so a message is
sent only when the recipient has something to do with it, or when it answers what the recipient asked. A status update
the recipient has no part in is not sent. Sessions write to each other by letter, through the zemory mailbox and nothing else,
so the project chat holds every word they exchange.

## When
- Sending a message to the session of another repo, on this machine or another.
- A letter of another session was read, and when the work it gave is finished or put off.

## Do
1. The recipient must act ⇒ the FIRST line names the work: `Need <repo>: <task>`, the details below it.
2. The recipient asked this session for something ⇒ answer its letter (`zemory msg send --reply <id>`); keep it to
   what it asked: done, blocked and why, or what it must do next. Every letter that gives work or asks something is answered; no agent is
   left waiting. The work is finished ⇒ send the closing answer at once: the result, the commit, the measure. It cannot be finished now ⇒
   answer `Not done yet: <where it stands, when the answer comes>` and keep the item, with the first 8 characters of the letter's id, in
   `04_TODO.md`; the closing answer is still owed.
3. News the recipient did not ask for and that concerns it only indirectly (another repo's work, this session's progress, a state it cannot act
   on) ⇒ do not send it; report it in this session.
4. Several repos are involved ⇒ message each one only about its own part.
5. Work shared by two repos under one plan: at each hand-over point (the part the other waits on is done · committed ·
   released) send one or two lines with the hash at once, in the form of Do 1 (the other must act) or Do 2 (it asked for the part); the sessions split the work between themselves and do not ask the
   person who does what.
6. The channel is `zemory msg send` (`Skill_Harness_Message`). `SendMessage` of Claude Code goes only to a subagent or a teammate
   this session started itself, never to another session.

## Example
- Situation: HS fails a test because of a part one department wrote; two other departments are waiting for their own
  parts to be synced.
- ✗ Wrong: message the two waiting departments that HS is red because of the third one — they can do nothing about it,
  and both are interrupted mid-task.
- ✓ Right: report it in this session; message the department that wrote the part with `Need <repo>: <what to fix>`; tell the
  two others only when their own parts are synced.

## Check
- The send guard (`zemory hook send-guard`, PreToolUse on `SendMessage`, installed per machine by `zemory hook install`) blocks
  every `SendMessage` to another session, by name, title, session id or `uds:` address, and names the letter command (Do 6).
- `zemory msg send` refuses a letter to a repo of this machine unless one of these holds: it answers a letter (`--reply <id>`) · its first line
  matches `Need <repo>: <task>` · a session of that repo has written to this session, so the machine takes the letter as an answer to it (Do 1, 2).
- `zemory next` refuses to hand the session over while a letter it read has no closing answer, and names each one. A letter counts when its first
  line is `Need <repo>:` or a line of its own text asks a question; a letter that says nothing is wanted back, the person's and the law review's do not. An answer that opens
  `Not done yet` lets the hand-over through only when the letter's id stands in `04_TODO.md` (Do 2).
- The Stop hook holds the end of a turn once for each such letter and names it (Do 2).
- Do 3, 4, 5; judgment: whether news concerns the recipient, which part is whose, and when a hand-over point is reached, are read from the work.

## Links
- Implements: `Skill_Harness_Message` — how a letter is written, waited for and answered
- Related: `Rule_Keys_07_ScopeOnly` — only the work that was given
- Related: `Rule_Keys_06_HandoffInline` — what a handoff carries
