---
id: Rule_4
aka: 02-4
name: scratch-files
version: 22
kind: judgment
code: 03_Safety
checked: [Rule_Gate_10_DestructiveOps, Rule_Gate_01_DoneMeansRun]
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_04_ScratchFiles @v22 #e7d38814a2b6
---
# Rule_Gate_04_ScratchFiles — A scratch file has a way out

## What
Anything made to do the work but not delivered (a probe script · measurement data · intermediate data · a downloaded model · a
screenshot · a draft · a trial copy · a copy kept to compare) lives in the session's scratch folder outside the repo, and is
deleted once used. A session keeps at most 5 scratch files at a time.

## When
- About to create a file that is not part of what the repo delivers.
- Writing code (test · script · tool) that creates a temporary folder.

## Do
1. Put the file in the session's scratch folder (the folder the host names for the session), outside the repo.
2. A tool forces it inside the repo (it insists on a path · the script needs that working folder) ⇒ name it `_scratch_*` and delete
   it in the same turn; deleting a `_scratch_*` path needs no flag (`Rule_Gate_10_DestructiveOps`).
3. A tool that breaks on long paths (the Windows path-length limit cuts files silently) ⇒ the copy may sit in a short folder at
   the drive root outside every repo; ask first (`Rule_Gate_44_RepoScope`) and delete it when done.
4. Done with a scratch file ⇒ delete it now. About to pass 5 ⇒ delete an old one before creating a new one. Only a file still needed is kept; it must be
   small and say why it is kept.
5. Adding a pattern to `.gitignore` is not cleaning: the file is still on disk and still grows.
6. Code that creates a temporary folder names it `_scratch_<name>-` and deletes it in `finally` / `after`, also on error or cancel. The test runner gathers the
   temporary folders of every child process under one parent folder per run and deletes it at the end.
7. The session's own scratch files are deleted without asking, by absolute path: the person is never asked whether to. Its own = this session made
   it (a call of this session shows it). Not known who made it ⇒ it is not its own, `Rule_Gate_10_DestructiveOps` holds.
8. A trial run that writes outward (a file uploaded to SharePoint, a copy on the VM, a sample mail, a state file) is cleaned in the same turn wherever it wrote; list the places again to prove them clean.

## Example
- Situation: a session tries out a model: downloads it, takes screenshots, exports a few measurement tables to compare.
- ✗ Wrong: leave everything "in case", or add the folder to `.gitignore` so `git status` looks clean; weeks later the disk is full
  and nobody knows where the files came from.
- ✓ Right: every scratch file sits in the session's scratch folder, each is deleted as soon as it is used, never more than five
  at once.

## Check
- A hook blocks a new file in the session's scratch folder once it already holds 5 files (no flag): a write, a redirect, a
  copy or move target, a download (`-OutFile`, or `-o` of a program that writes a file: `curl` · `wget` …), a path named later on the line (`-Path`) (Do 4).
- The pre-commit check blocks `_scratch_*` (Do 2).
- The number of folders in the system temp folder is the same before and after a test run.
- Guard hook `hook_tmp.cjs`: a new line of a code file (`.js` `.ts` `.mjs` `.cjs` `.py` …) that creates a temporary folder
  (`mkdtemp(` · `mkdtempSync(` · `tempfile.mkdtemp(` · `TemporaryDirectory(`) with a prefix lacking `_scratch_` is blocked; a
  comment is not judged (Do 6).
- Do 1, 3, 5; judgment: whether a file is delivered or scratch, whether a tool forces a path, and why a pattern was added to `.gitignore`, are read from the purpose of the work, not from a tool call.
- Reply door: a line of the agent's own text that asks whether to delete a scratch file (it names a temporary file, `_scratch_` or the
  scratch folder, a delete and an ask) is blocked at the next tool call, and at the end of the turn by the Stop hook, once, with this law. A line
  that says someone else made it, or that who made it is not known, passes. The guard of `Rule_Gate_10_DestructiveOps` lets the deletes of
  the session's scratch folder and of `_scratch_*` paths through (Do 7).
- Do 8; judgment: whether a trial run that wrote outward was cleaned everywhere it wrote is read from those places, listed again.
- Do 5; no duty: it says what is not cleaning.

## Links
- Related: `Rule_Gate_10_DestructiveOps` — deleting goes through approval; the session's own scratch files need none (Do 2, 7)
- Related: `Rule_Gate_44_RepoScope` — a folder outside the repo
- Related: `Skill_PBI_Pbip` — the long-path case of report files
