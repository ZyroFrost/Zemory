---
id: Rule_59
aka: 02-59
name: read-first
version: 15
kind: action
code: 01_Harness
generated: [guard.cjs, policy.json, precommit-guard.cjs, 02-59_read-first.cjs, act-doors.cjs, session-latch.cjs, layout-door.cjs, reply-door.cjs]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_59_ReadFirst @v15 #ebdb1928a982
---
# Rule_Gate_59_ReadFirst — Read before the first write

## What
Before the first write of a session, the agent reads in full the laws no machine holds, the repo's filled constitution and the
TODO ledger. Reading a little of a file does not count.

## When
- The first Write / Edit / writing command of a session in a repo.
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
- ✗ Wrong: open the template and edit it straight away, without the core laws, the constitution, the ledger and the case spec.
- ✓ Right: read what is required and the case spec, then write; without them the write is blocked and the block lists what is
  still missing.

## Check
- The read-first latch blocks the write until everything required is read, and so a command that reads a file's content (`cat` ·
  `head` · `Get-Content` · `sed -n` · `grep` / `rg` at the head of a command, the Grep tool): only Read counts as reading. git,
  `zemory` (memory search, peers), a listing, Glob and a pipe filter still pass; there is no flag. How it works (line counts,
  compaction, the marker key `readFirst`, fail-open): the guard notes in `02_STRUCTURE/_Host/IDE` (Do 1, 2, 3).
- The latch counts a skill as read only since the last context compaction: a skill read before it is asked for again, and the write its door needs is blocked until it is read (Do 4); test `read-first-compact.test.mjs` of zemory.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_63_SkillTrigger` — opening a skill before the work · mở skill trước khi làm
- Related · Liên quan: `Rule_Gate_86_LawLayersAgree` — the layers read here must agree · các tầng đọc ở đây phải khớp nhau
