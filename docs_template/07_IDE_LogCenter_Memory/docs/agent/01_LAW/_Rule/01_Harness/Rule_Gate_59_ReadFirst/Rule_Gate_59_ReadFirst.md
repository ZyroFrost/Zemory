---
id: Rule_59
aka: 02-59
name: read-first
version: 17
kind: action
code: 01_Harness
generated: [guard.cjs, policy.json, precommit-guard.cjs, 02-59_read-first.cjs, act-doors.cjs, session-latch.cjs, layout-door.cjs, reply-door.cjs]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_59_ReadFirst @v17 #28e10932c840
---
# Rule_Gate_59_ReadFirst — Read before the first action

## What
Before anything else in a session — a command, a search, a write, a message, an answer — the agent reads in full the laws no
machine holds, the repo's filled constitution and the TODO ledger. Reading a little of a file does not count.

## When
- The first tool call of a session in a repo, whatever it does, and the end of its first turn.
- A write that needs its own reading: a case file, a new folder, work that matches a skill.

## Do
1. Read in full: the laws of kind `Core` (no hook holds them) in `01_LAW/_Rule`, every filled `Cons.md` and the repo's own
   articles in `01_LAW/_Cons`, and the whole `04_TODO`.
2. Read what the write needs: writing in `tasks/<case>/` ⇒ that case's spec and mail template; creating a folder ⇒ the repo's
   assembled structure (`02_STRUCTURE/INDEX.md`, then the slot); work matching a skill ⇒ that skill (`Rule_Gate_63_SkillTrigger`).
3. `grep`, `head` or skimming is not reading; open the file with Read.
4. After a context compaction a skill is read again before the next write its area needs: the summary keeps that the skill
   was read, not its rules. The laws, the constitution, the ledger and a case's spec stay read.

## Example
- Situation: a new session opens a report repo to change the weekly e-mail template.
- ✗ Wrong: run `cat` on the template and `git status`, then answer the turn, without the core laws, the constitution, the ledger
  and the case spec.
- ✓ Right: read what is required with Read first, then the case spec, then work; before that every other call and the answer
  are blocked, and the block lists what is still missing.

## Check
- The read-first latch holds every tool call but Read until everything required is read: every command (a look too: `cat`,
  `git status`, `zemory peers`), Grep, Glob, a subagent, a message to another session, a web fetch, an MCP tool. The Stop hook
  holds the end of a turn the same way, once per turn. Only Read counts as reading; a Read of any file passes. Once read, a
  command that acts still needs its own files (Do 2). There is no flag. How it works (line counts, compaction, the marker key
  `readFirst`, fail-open): the guard notes in `02_STRUCTURE/_Host/IDE` (Do 1, 2, 3); tests `read-first.test.mjs` of zemory.
- What a write needs (Do 2) is asked for whoever does the writing, a file tool or a shell command, and for a file of another repo
  too: the skill asked for is the one the file's own repo names; test `read-first-host.test.mjs` of zemory.
- The latch counts a skill as read only since the last context compaction: a skill read before it is asked for again, and the write its door needs is blocked until it is read (Do 4); test `read-first-compact.test.mjs` of zemory.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_63_SkillTrigger` — opening a skill before the work · mở skill trước khi làm
- Related · Liên quan: `Rule_Gate_86_LawLayersAgree` — the layers read here must agree · các tầng đọc ở đây phải khớp nhau
