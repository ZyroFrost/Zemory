---
id: Rule_59
aka: 02-59
name: read-first
version: 25
kind: action
code: 01_Harness
checked: [Rule_Gate_63_SkillTrigger, Rule_Gate_106_ResumeUnclosed, Rule_Gate_89_MessageOnlyWithWork, Rule_Gate_86_LawLayersAgree, Rule_Gate_61_HookSafetyNet, Rule_Gate_103_LawSpecFirst, Rule_Gate_73_GateEveryRule, Rule_Keys_107_LawsGuideHooksCatch, Skill_Harness_SessionOpen]
generated: [guard.cjs, policy.json, precommit-guard.cjs, 02-59_read-first.cjs, act-doors.cjs, session-latch.cjs, layout-door.cjs, reply-door.cjs]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_59_ReadFirst @v25 #c78460e477c5
---
# Rule_Gate_59_ReadFirst — Read before the first action

## What
Before anything but a Read in a session — a command, a search, a write, a message, an answer — the agent reads in full the laws no
machine holds, the repo's filled constitution and the TODO ledger. Reading a little of a file does not count. A new session then runs
its opening (`Skill_Harness_SessionOpen`) to its end, the report to the person included, before it starts any work. Before a change,
anywhere on the machine, it reads the laws of that change and the structure over the place, and shows it understood the structure.

## When
- The first tool call of a session in a repo, whatever it does (a Read of any file passes), and the end of its first turn; after that, every call but a Read and every end of a turn, until the reading of Do 1 is done.
- A write that needs its own reading: a case file, work that matches a skill.
- A law is named to the agent, or a law or another part of the harness is about to change (Do 6).
- A call that changes something, in a repo or anywhere else on the machine: code, a part of the harness, a file or a folder made,
  moved, renamed, copied or deleted, a program installed, updated or removed (Do 7).
- The first call of a new session that changes something or starts work, whatever its first message asks for (Do 5).
- The first tool call after a context compaction, when the laws and the constitution of Do 1 are too long for the hook to put
  them back.

## Do
1. Read in full: the laws of kind `Core` (no hook holds them) in `01_LAW/_Rule`, every `Cons.md` whose header says `status: written`, and the repo's own
   articles in `01_LAW/_Cons` (files of their own, apart from the `Cons.md` files), and the whole `04_TODO`.
2. Read what the write needs: writing in `tasks/<case>/` ⇒ that case's spec and mail template; work matching a skill ⇒ that skill
   (`Rule_Gate_63_SkillTrigger`); the laws of the change ⇒ Do 6; the structure over the place ⇒ Do 7.
3. `grep`, `head` or skimming is not reading; open the file with Read.
4. After a context compaction the laws of a change, a skill and the structure (the index and the slot) are read again before the next
   write that needs them: the summary keeps that they were read, not what they say. The laws and the constitution of Do 1 come back whole
   too: the hook puts them back word for word, or, when they are too long for the host to hand on from a hook, they are read
   again in full before any other call. The ledger and a case's spec and mail template stay read.
5. A new session runs its opening to its end before its first call that changes something or starts work: every step of
   `Skill_Harness_SessionOpen`, and last the report to the person. A first message that hands over a task does not shorten it: that task
   is the item the report names, and work on it starts after the report.
6. A law named to the agent is read whole before the next call that changes something, the very call it is named on included: a law a
   block points at, a law whose work that call does, a law a reminder shows for the person's message. Before a part of the harness
   changes (a law, an article, a slot, a skill), every law that part names under `checked:`, `## Links` or `## Implements` is read
   whole; before a law or an article, its hook or its gate changes, the laws on writing laws too (`Rule_Gate_103_LawSpecFirst`,
   `Rule_Gate_86_LawLayersAgree`, `Rule_Gate_73_GateEveryRule`, for a hook or a gate `Rule_Keys_107_LawsGuideHooksCatch`). A law is
   vital to the whole system: what prints a law not read yet says so, and no agent passes over it or acts against it. A reminder
   names only the law of the work in hand, never one a stray word brings up, and a law read since the last compaction by its name alone.
7. Before a call that changes something, the structure over that place is read whole and shown as understood. In a repo that is
   `02_STRUCTURE/INDEX.md` and the slot with the longest path over the place; outside every repo, and for a program wherever the
   command runs, the disk standard on HS (`Struc_Disk_Data`) and the slot of its tree over the place. The agent finds the slot itself
   and prints one line, `Structure: <place> -> <slot>`, which the machine compares with the structure; once for a slot until the next
   compaction. A document that stands and only gets new words (the ledger, a plan) needs none of it.

## Example
- Situation: a new session opens a report repo to change the weekly e-mail template.
- ✗ Wrong: run `cat` on the template and `git status`, then answer the turn, without the core laws, the constitution, the ledger
  and the case spec.
- ✓ Right: read what is required with Read first, then the case spec, then work; before that every other call and the answer
  are blocked, and the block lists what is still missing.
- Situation (Do 4, 7): after a compaction the agent writes code that checks a branch out into a folder of the repo.
- ✗ Wrong: take the folder from memory, `join(root, ".claude", "worktrees")`, a place no slot of the structure names.
- ✓ Right: read the index and the slot over that place again and show it, then put the folder where a slot takes it, or propose a slot first.
- Situation (Do 6): the agent writes an article of the repo's constitution with its hook; the article is tied to the law on code
  language, and the law on git is named to it on the way.
- ✗ Wrong: write on past both names, then change the skill and the view that follow from the article; neither law was read.
- ✓ Right: read both and the laws on writing laws first, whole, then write.
- Situation (Do 7): the program `jq` is to be installed on a machine whose data tree starts at `D:\`.
- ✗ Wrong: run `winget install --id jqlang.jq`, which puts it on the system drive, or ask the person which slot it is.
- ✓ Right: read the disk standard, find the slot in it, read that too, print `Structure: jq in D:\Software\Dev\jq -> Software_149_Program`,
  then install it with `--location "D:\Software\Dev\jq\App"`.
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
- The laws of a change (Do 6) stand in the same block, in one list: those the part names in its header and its links, those on
  writing laws, a law whose own action door (`gate.json › prompt.act`) takes the call, a law a reminder named. A law a block points at
  holds every call but its Read (`Rule_Gate_61_HookSafetyNet` Do 8). A message names a law by the model trained for that law or, for a
  law no gate holds, by its keywords; the keywords are never matched against a call. A look, a search, a test and a measure ask for no
  law. There is no flag. Test `read-first-laws.test.mjs` of zemory.
- The structure (Do 7) is asked for by what a call does, through a file tool, a shell command or the code it runs: a file or a
  folder made, moved, renamed, copied, unpacked, cloned, checked out or deleted; a file that stands and is changed; in new code, a
  place the repo does not have, and in code that makes or deletes, each place no slot names. The block names the place and where to
  look, and gives each line ready to print with a blank for the slot, never the slot. A line counts when the agent printed it with a command or wrote it itself since the last compaction and it names
  the slot with the longest path over that place, the slot of the root when none has it; of several lines on one place only the last
  counts, so slots named one after the other show nothing. A place the latch cannot read off (a name built in a loop) ⇒ the index
  alone. A place the text of a test names, a flag of the guard ⇒ nothing. A path of another repo ⇒ that repo's structure. What a tool
  makes by itself (a build) is not seen. There is no flag. Tests `read-first-folder.test.mjs` and `read-first-proof.test.mjs` of zemory.
- Outside every repo and for a program (Do 7) the line names a place of the disk standard. A program's line names the program and the
  folder it goes to (left out: the one the command itself gives), in the tree's `Software` or where the standard itself names the system
  drive; another folder of the system drive is refused, and a command of `winget` or `msiexec` that installs has to carry the folder. A session no guard holds (opened in a folder
  that is no repo, or in a repo whose guard is older) is held the same way by the hook every session of the machine runs,
  `zemory hook memory-guard`. Not asked: the temp folder, a machine that declared no tree. What a person installs by hand is not
  seen. There is no flag. Test `read-first-machine.test.mjs` of zemory.
- The latch counts a law of a change, a skill, the index and a slot as read only since the last context compaction: one read before it
  is asked for again, and the write that needs it is blocked until it is read (Do 4); tests `read-first-compact.test.mjs` and
  `read-first-laws.test.mjs` of zemory.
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
  summary of a line of progress usually does not, and a real thought never does. The block names what is missing; there is no flag. Work is a file of a repo
  written, moved or deleted, a commit, a merge, a build, a deploy, a job, a subagent, a change on another machine. Reading, searching,
  a script that only measures, tests, a wait, a letter and a probe in the scratch folder are not held. A call the guard cannot
  judge passes, and the next plain one is held. Not asked: a repo without that skill's own file, a run nobody sits at, a session that has
  worked already or is resumed (Do 5); test `read-first-open.test.mjs` of zemory.

## Links
- Related: `Skill_Harness_SessionOpen` — the steps of the opening (Do 5)
- Related: `Rule_Gate_63_SkillTrigger` — opening a skill before the work
- Related: `Rule_Gate_86_LawLayersAgree` — the layers read here must agree
- Related: `Rule_Gate_61_HookSafetyNet` — a block names its law, and that law is read (Do 6)
- Related: `Rule_Gate_103_LawSpecFirst` — the law spec is read before a law is touched
- Related: `Rule_Gate_106_ResumeUnclosed` — the session before was never closed: that is said first
