---
id: Rule_89
name: message-only-with-work
version: 7
kind: action
code: 02_Work
checked: [Rule_Keys_07_ScopeOnly, Rule_Keys_06_HandoffInline, Skill_Harness_Message]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_89_MessageOnlyWithWork @v7 #e40a532a094b
---
# Rule_Gate_89_MessageOnlyWithWork — A message to another repo's session carries work for it, or answers it

## What
The agent of another repo is in the middle of its own task. A message from this session interrupts it, so a message is
sent only when the recipient has something to do with it, or when it answers what the recipient asked. A status update
the recipient has no part in is not sent. Sessions write to each other by letter, through the zemory mailbox and nothing else,
so the project chat holds every word they exchange.

## When
- Sending a message to the session of another repo, on this machine or another.

## Do
1. The recipient must act ⇒ the FIRST line names the work: `Cần <repo>: <việc>` (or `Need <repo>: <task>`), the details
   below it.
2. The recipient asked this session for something ⇒ answer its letter (`zemory msg send --reply <id>`); keep it to
   what it asked: done, blocked and why, or what it must do next.
3. The news concerns the recipient only indirectly (another repo's work, this session's progress, a state it cannot act
   on) ⇒ do not send it; report it in this session.
4. Several repos are involved ⇒ message each one only about its own part.
5. Work shared by two repos under one plan: at each hand-over point (the part the other waits on is done · committed ·
   released) send one or two lines with the hash at once; the sessions split the work between themselves and do not ask the
   person who does what.
6. The channel is `zemory msg send` (`Skill_Harness_Message`). `SendMessage` of Claude Code goes only to a subagent or a teammate
   this session started itself, never to another session.

## Example
- Situation: HS fails a test because of a part one department wrote; two other departments are waiting for their own
  parts to be synced.
- ✗ Wrong: message the two waiting departments that HS is red because of the third one — they can do nothing about it,
  and both are interrupted mid-task.
- ✓ Right: report it in this session; message the department that wrote the part with `Cần <repo>: <what to fix>`; tell the
  two others only when their own parts are synced.

## Check
- The send guard (`zemory hook send-guard`, PreToolUse on `SendMessage`, installed per machine by `zemory hook install`) blocks
  every `SendMessage` to another session, by name, title, session id or `uds:` address, and names the letter command (Do 6).
- `zemory msg send` refuses a letter to a repo of this machine unless: it answers a letter (`--reply <id>`) · its first line
  matches `Cần <repo>: <việc>` / `Need <repo>: <task>` · a session of that repo has written to this session (Do 1, 2).
- Do 3, 4, 5; judgment: whether news concerns the recipient, which part is whose, and when a hand-over point is reached, are read from the work.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_Message` — how a letter is written, waited for and answered · cách viết, chờ và trả lời một lá thư
- Related · Liên quan: `Rule_Keys_07_ScopeOnly` — only the work that was given · chỉ làm đúng việc được giao
- Related · Liên quan: `Rule_Keys_06_HandoffInline` — what a handoff carries · bàn giao mang theo gì
