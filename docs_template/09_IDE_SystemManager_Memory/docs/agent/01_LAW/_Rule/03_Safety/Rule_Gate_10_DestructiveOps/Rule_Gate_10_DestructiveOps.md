---
id: Rule_10
aka: 02-10
name: destructive-ops
version: 17
kind: action
code: 03_Safety
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_10_DestructiveOps @v17 #0d9b2cdcfd7b
---
# Rule_Gate_10_DestructiveOps — Destroying anything needs approval; original inputs are read-only

## What
Deleting or overwriting is treated as something that cannot be undone: the agent names the target and the reason, and waits for
approval before doing it. Original inputs received from outside are only read, never changed.

## When
- About to delete a file · code · a function · a command · a feature · a delivered product (deliverable · measure) · a script ·
  docs content · a folder.
- About to overwrite something that exists.
- Working with an original input (a file someone sent · a pull from a source).
- Retiring a law.

## Do
1. Overwriting is deleting too: adding a feature ⇒ extend the old one, do not replace it; replace only when the request says so.
2. Before deleting or overwriting ⇒ name the target and the reason, wait for approval, then do it; never do it and report after.
3. Something unused or redundant ⇒ propose it; never delete it on your own. Adding · extending needs no approval; deleting ·
   narrowing always does. Files the agent made to work (scratch, `Rule_Gate_04_ScratchFiles`) are not that: it deletes them itself.
4. An original input ⇒ read-only: no editing, overwriting or deleting; clean a copy instead. A lost input is gone for good and has
   to be asked for again. Where originals and intermediate copies live: the slots of `02_STRUCTURE`.
5. Retiring a law ⇒ keep its number and mark it *retired*.

## Example
- Situation: the sales team sends the month's sales Excel with a few badly formatted columns; the folder also holds three old
  files that look unused.
- ✗ Wrong: fix the original file and save over it, delete the three old files and write "cleaned up spare files"; one of them is
  a copy another department opens every week.
- ✓ Right: copy the original to the working place to clean it, keep the original as is; list the three old files with reasons and
  wait for approval of each before deleting.

## Check
- The guard blocks a delete command in the repo (`rm` · `del` · `Remove-Item` · `git rm` · a delete inside a script) and an edit
  that removes a law number, until the flag `.allow-delete` exists. Exempt with no flag: the agent's own scratch - the session's
  scratch folder and any path with a `_scratch_*` segment, recursive and globs too - and other targets in a temp folder. The
  target is read the way the shell reads it: a `cd` before it, quotes glued to a word, `$TEMP` / `$env:TEMP`, a variable set in
  the command, a `Get-ChildItem -Filter` piped into `Remove-Item $_`. A target that is not scratch on the same line still asks.
- A script FILE is read before it runs (v12, 07/12): the one an interpreter names, every file `node --test` names, every script
  under a folder it names (v16, 07/12: `node --test suite/` ran them unread; `node_modules` and hidden folders are not), and the
  command after the heartbeat wrapper's `--`. A script the repo tracks in git is a known tool and is not read; with no git, every
  script is read. A syntax check runs nothing and is not read (v17, 08/12: `node --check x.mjs` and `bash -n x.sh` were blocked).
- A JS script is read as code (v17, 08/12: 12 of the 71 test files that delete were blocked, for a delete aimed at their own
  temp folder through a helper or an object member, or for a string that only names a delete). Each delete call must aim at a
  temp folder the script made itself (`mkdtempSync` · `tempDir(` · `tmpdir()` · a `_scratch_` name), followed through any
  number of joins, local helpers and the arguments they are called with, object members and destructuring; a target holding
  `..` anywhere never counts (v16 read a target only to its first comma, so `rmSync(join(d, "..", ".."))` passed). Its strings
  and comments are read only when the file can run a string (`execSync` · `exec` · `eval` · a spawn through a shell), and a
  spawned delete program (`rm` · `git` · `find`) is read as its command line. Any other script is read as text: `xargs … rm` is
  a sweep only within one command; a whole-line comment is not read (v13, 07/12: a test was blocked for two comment lines that
  quote a delete); a comment after code on the same line still is.
- A command after a shell keyword (`do` · `then` · `else` · `if` · `while` · `!`) or inside `( … )` · `{ … }` · `$( … )` is read
  like any other (v14, 07/12: `for d in data; do rm -rf "$d"; done` passed, its command word was `do`; v15: so did a
  PowerShell `if (Test-Path data) { Remove-Item data -Recurse }`). A script named at run time is made
  the way the shell would before it is read: a variable set in the command, a `for … in` list, an environment variable, a
  glob in the file name (`node --test test/kit*.test.mjs`); a name that still cannot be made (`$(…)`, a variable set nowhere)
  asks.
- Original inputs: the marker key `protected` (globs, for example `data/*/01_raw`).
- A Basic set (no guard): the host's own permissions from `gate.json › native` ask before `rm -r` · `Remove-Item` ·
  `git reset --hard` · `git clean` · `git checkout --`; a delete hidden in a script is not seen there, the text decides.

## Links · Liên kết
- Repo declares · Repo khai: `Cons_Gate_10_ReadOnlySources` — the repo declares its read-only sources · repo khai nguồn chỉ đọc
- Related · Liên quan: `Rule_Gate_61_HookSafetyNet` — a flag lets one approved action through · cờ cho qua đúng một việc đã duyệt
