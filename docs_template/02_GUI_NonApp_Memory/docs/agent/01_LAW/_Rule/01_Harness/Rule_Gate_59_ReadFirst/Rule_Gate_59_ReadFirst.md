---
id: Rule_59
aka: 02-59
name: read-first
version: 24
kind: action
code: 01_Harness
checked: [Rule_Gate_63_SkillTrigger, Rule_Gate_106_ResumeUnclosed, Rule_Gate_89_MessageOnlyWithWork, Rule_Gate_86_LawLayersAgree, Skill_Harness_SessionOpen]
generated: [guard.cjs, policy.json, precommit-guard.cjs, 02-59_read-first.cjs, act-doors.cjs, session-latch.cjs, layout-door.cjs, reply-door.cjs]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_59_ReadFirst @v24 #4c9753a70b04
---
# Rule_Gate_59_ReadFirst — Read before the first action

## What
Before anything but a Read in a session — a command, a search, a write, a message, an answer — the agent reads in full the laws no
machine holds, the repo's filled constitution and the TODO ledger. Reading a little of a file does not count. A new session then runs
its opening (`Skill_Harness_SessionOpen`) to its end, the report to the person included, before it starts any work.

## When
- The first tool call of a session in a repo, whatever it does (a Read of any file passes), and the end of its first turn; after that, every call but a Read and every end of a turn, until the reading of Do 1 is done.
- A write that needs its own reading: a case file, a file or a folder made, moved, renamed, copied or deleted, code that does
  so or names a new place, work that matches a skill.
- The first call of a new session that changes something or starts work, whatever its first message asks for (Do 5).
- The first tool call after a context compaction, when the laws and the constitution of Do 1 are too long for the hook to put
  them back.

## Do
1. Read in full: the laws of kind `Core` (no hook holds them) in `01_LAW/_Rule`, every `Cons.md` whose header says `status: written`, and the repo's own
   articles in `01_LAW/_Cons` (files of their own, apart from the `Cons.md` files), and the whole `04_TODO`.
2. Read what the write needs: writing in `tasks/<case>/` ⇒ that case's spec and mail template; anything that touches the
   structure of the repo — making, moving, renaming, copying or deleting a file or a folder, or writing code that does so or
   names a new place ⇒ `02_STRUCTURE/INDEX.md` and the slot with the longest path that holds that place; work matching a skill ⇒ that skill
   (`Rule_Gate_63_SkillTrigger`).
3. `grep`, `head` or skimming is not reading; open the file with Read.
4. After a context compaction a skill and the structure (the index and the slot) are read again before the next write that
   needs them: the summary keeps that they were read, not what they say. The laws and the constitution of Do 1 come back whole
   too: the hook puts them back word for word, or, when they are too long for the host to hand on from a hook, they are read
   again in full before any other call. The ledger and a case's spec and mail template stay read.
5. A new session runs its opening to its end before its first call that changes something or starts work: every step of
   `Skill_Harness_SessionOpen`, and last the report to the person. A first message that hands over a task does not shorten it: that task
   is the item the report names, and work on it starts after the report.

## Example
- Situation: a new session opens a report repo to change the weekly e-mail template.
- ✗ Wrong: run `cat` on the template and `git status`, then answer the turn, without the core laws, the constitution, the ledger
  and the case spec.
- ✓ Right: read what is required with Read first, then the case spec, then work; before that every other call and the answer
  are blocked, and the block lists what is still missing.
- Situation (Do 2, 4): after a compaction the agent writes code that checks a branch out into a folder of the repo.
- ✗ Wrong: take the folder from memory, `join(root, ".claude", "worktrees")`, a place no slot of the structure names.
- ✓ Right: read the index and the slot over that place again, then put the folder where a slot takes it, or propose a slot first.
- Situation (Do 4): a session is compacted in a repo whose laws without a hook and constitution come to 19,000 characters; the
  hook lists their files, for the host hands on less than that from a hook.
- ✗ Wrong: go on from the summary and from the first lines of those laws the host still showed.
- ✓ Right: read every file the hook lists again with Read, then go on; until then every other call and the answer are blocked.
- Situation (Do 5): the first message of a new session says to add a revenue column to the sales report.
- ✗ Wrong: read the laws and the ledger, then change the report at once. Nobody looked at the letters, at what the session before
  left or at who else works in the repo, and the person got no report.
- ✓ Right: run the opening whole and end it with one block that names the column as the item, then change the report.

## Check
- The read-first latch holds every tool call but Read until everything required is read: every command (a look too: `cat`,
  `git status`, `zemory peers`), Grep, Glob, a subagent, a message to another session, a web fetch, an MCP tool. The Stop hook
  holds the end of a turn the same way, but blocks only once in a turn: a second stop in the same turn passes the hook. The reading is still due before the answer. Only Read counts as reading; a Read of any file passes. Once read, a
  command that acts still needs its own files (Do 2). There is no flag. How it works (line counts, compaction, the marker key
  `readFirst`, fail-open): the guard notes in `02_STRUCTURE/_Host/IDE` (Do 1, 2, 3); tests `read-first.test.mjs` of zemory.
- What a write needs (Do 2) is asked for whoever does the writing, a file tool or a shell command, and for a file of another repo
  too: the skill asked for is the one the file's own repo names; test `read-first-host.test.mjs` of zemory.
- The structure (Do 2) is asked for by what a call does, through a file tool, a shell command or the code it runs: a file or a
  folder made, moved, renamed, copied, unpacked, cloned, checked out or deleted; in new code, a place the repo does not have, and
  in code that makes or deletes, each place no slot names. The latch asks for the index and the slot with the longest path over
  that place, the slot of the root when none has it. A place it cannot read off (a name built in a loop) ⇒ the index alone. A path
  outside the repo, a file that stands and is only changed, the text of a test, a flag of the guard ⇒ nothing. A path of another
  repo ⇒ that repo's structure. What a tool makes by itself (a build, an install) is not seen. Test `read-first-folder.test.mjs`
  of zemory.
- The latch counts a skill, the index and a slot as read only since the last context compaction: one read before it is asked for
  again, and the write that needs it is blocked until it is read (Do 4); tests `read-first-compact.test.mjs` and
  `read-first-folder.test.mjs` of zemory.
- After a context compaction the `SessionStart` hook puts the laws and the constitution of Do 1 back word for word while their
  files together are within what the host hands on from one hook (the limit: the guard notes in `02_STRUCTURE/_Host/IDE`).
  Longer ⇒ the hook names the files instead, and the latch counts them as read only since that compaction: every call but Read
  and the end of the turn are held until they are read again (Do 4); tests `read-first-compact.test.mjs` and
  `rule-core.test.mjs` of zemory.
- The hook `hook_opening.cjs` holds the first call of a new session that works until the transcript shows the opening whole: the
  skill read (its own file in `docs/agent/03_SKILLS`, or loaded by the host; a Read of the copy a host reads by default in
  `.claude` is none), the title measured, who else works in the repo, the letters, the last replies of the session before, a search
  of the memory, then a report of 300 characters or more. Of a long text written between two calls the host may keep only its own summary
  (a `thinking` part that holds words): that summary counts as the report when the signature beside it is as long as a report's; the
  summary of a line of progress, and a real thought, never do. The block names what is missing; there is no flag. Work is a file of a repo
  written, moved or deleted, a commit, a merge, a build, a deploy, a job, a subagent, a change on another machine. Reading, searching,
  a script that only measures, tests, a wait, a letter and a probe in the scratch folder are not held. A call the guard cannot
  judge passes, and the next plain one is held. Not asked: a repo without that skill's own file, a run nobody sits at, a session that has
  worked already or is resumed (Do 5); test `read-first-open.test.mjs` of zemory.

## Links
- Related: `Skill_Harness_SessionOpen` — the steps of the opening (Do 5)
- Related: `Rule_Gate_63_SkillTrigger` — opening a skill before the work
- Related: `Rule_Gate_86_LawLayersAgree` — the layers read here must agree
- Related: `Rule_Gate_106_ResumeUnclosed` — the session before was never closed: that is said first
