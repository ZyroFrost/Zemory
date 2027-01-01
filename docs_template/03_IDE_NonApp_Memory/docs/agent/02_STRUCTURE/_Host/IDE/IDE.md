---
id: Host_IDE
name: host-ide
version: 24
kind: host
from: _Store/02_STRUCTURE/_Host/IDE @v24 #479ca7beb973
---
# IDE The IDE host — the agent inside a code editor

- Scope: the agent runs in a panel of a code editor (an extension), opened on the folder open in the editor.
- Opening a project: open the project folder in the editor → open the agent panel → paste the set's bootstrap line (a Memory set: `zemory init --kit <no>`).
- Sets that can be assembled: Basic and Memory sets.
- Environment check (doctor):
  - Node ≥ 20 and Git on PATH (the guard hook is a Node hook; Git for exit code 2 and the commit gate);
  - Memory set: the `zemory` command on PATH, `zemory doctor` green in the project folder;
  - the hook command is anchored on `CLAUDE_PROJECT_DIR`, not on the session's working folder.

## The machine gates (guard)

- `zemory hook guard` generates the gates from the marker `.harness.json` (keys `protected` · `secretNames` · `allowedRoots` · `allowedSqlServers` · `repoGates` · `readFirst`): `policy.json` (the compiled laws) · `guard.cjs` (the `PreToolUse` hook, blocking before an action touches the disk or the network) · `precommit-guard.cjs` (blocks secrets from entering staging, commits made by a person included).
- The guard is the standard, not an option: the command plugs the guard into `.claude/settings.json` › `PreToolUse` with a matcher covering `Write|Edit|MultiEdit|NotebookEdit|Read|Bash|PowerShell|Agent|Task|Workflow|Grep|Glob|SendMessage|Monitor|WebFetch|WebSearch|mcp__.*`, keeping every other hook of the repo. Pre-commit is plugged in when the repo has none; a repo with its own pre-commit ⇒ reported, the line calling the guard is added by hand.
- Each law with a hook carries `hook*.cjs` in its folder; the guard calls each file in turn.
- Check: `zemory doctor` reds when the guard is not plugged in or the matcher misses a tool; `zemory gates --all` measures whether every repo really runs the guard · pre-commit.

## One-use flags

- A `.allow-*` flag (in `docs/.harness-state/`) lets exactly one approved action through; the agent creates a flag only after clear approval in the session (`Rule_Gate_61_HookSafetyNet`).
- The guard lets it through, then stamps `ZEMORY-USED <command fingerprint> <time>` into the flag file itself, without deleting it at once: for 90 seconds exactly that command may be tried again; asking for another action or running out of time ⇒ the flag is revoked. The secrets group has no flag.

## Write-protected paths (`protected`)

- A repo's write-protected paths are declared in the marker's `protected` key; the harness is protected in every repo whether declared or not (`Rule_Gate_79_HarnessEdit`).
- `protected` takes globs, not only prefixes: `data/*/01_raw` covers the original input of every case, cases not yet made included.
- Declare only read-only things (original inputs · the secrets vault). Never the product the repo is building: a gate that cries on every everyday edit gets ignored; mistaken edits to the product are guarded by git.

## Work outside the project (`Rule_Gate_44_RepoScope`)

- The guard blocks four groups, with one shared flag `.allow-outside`:
  1. writing to an absolute path outside the repo (Write/Edit · `>`/`>>` · `cp`/`mv`/`robocopy` · `mkdir`/`New-Item`/`Set-Content`/`Out-File`/`tee`/`touch` · an interpreter running a writing command); exempt: the system temp folder · the host's plans folder `~/.claude/plans` (the rest of `~/.claude` is the copy zemory writes for the host) · `/dev/null` · `NUL` · paths declared in `allowedRoots`;
  2. SQL making the server write a file (`BACKUP … TO DISK` · `RESTORE … FROM DISK` · `CREATE DATABASE … FILENAME`);
  3. SQL changing the server configuration (`sp_configure` · linked servers · `CREATE/DROP/ALTER DATABASE`); a marker declaring `allowedSqlServers` ⇒ servers outside the list are blocked too;
  4. commands run on another machine (`ssh` · `Invoke-Command` · `Enter-PSSession` · `psexec` · `winrs`) whose payload creates · deletes · changes something; copying up to another machine with `scp`/`rsync`. Read-only commands pass.
- Limits: the guard does not see paths or SQL built at run time, held in a variable or inside a script file, nor relative paths after a `cd` outside; the text of the law is the deciding layer.

## Read before writing (`Rule_Gate_59_ReadFirst`)

- The read-first gate compares line by line: a line already seen (through Read, or written by the agent with Edit/Write) need not be read again; a file changed outside Edit/Write ⇒ only the changed lines are asked for.
- A context compaction does not force reading the ledger or a spec again. The core and the constitution (policy `read_first.core`) come back through the `SessionStart` hook, verbatim, while their files together are at most `read_first.core_fit` bytes (7,000): Claude Code hands on 10,000 characters of one hook's output, saves a longer one to a file and shows only its first 2,000. A longer core ⇒ the hook lists its files instead, and the latch counts them only since the last compaction (the transcript's `compact_boundary` record): every call but Read is held until they are read again. A skill is counted the same way: only a Read of it (or its load by name) after the last compaction counts, so the first write of its area after a compaction asks for it again.
- Until the required list is read, every call but Read is held, a look too (`cat` · `git status` · `zemory memory …` · `peers`), and so is the end of the turn: `zemory hook stop` calls the latch's `readFirstAtStop` and holds the answer once per turn (the second stop, `stop_hook_active`, passes). Once read, a command that only looks passes; one that acts may still need its own files.
- The opening of a session (Do 5): `hook_opening.cjs` in that law's folder reads the transcript from its start up to the first call that worked, 4 MB first and more only while a step is still missing. What works is the guard's own test (`guard-src-15.ts`): a file written outside the scratch and the temp folder, a commit, a build, a deploy, a job, a subagent, code that writes into a repo, a change over `ssh`. A call a hook held did not work. Once one call has, the session is never asked again.
- The laws of a change (Do 6) and the structure (Do 7) count from the last compaction, like a skill. Which call changes something is the same test of the guard (`guard-src-15.ts`); a law's own action door also takes a command that does more than look, a statement sent over `ssh` among them. The laws a message brought up lie in `<temp>/zemory-law-read/<session>.named`, one line each with its time, written by the prompt hook; a compaction voids what stands there.
- The line `Structure: <place> -> <slot>` is read in the session's own transcript and those of its subagents: in a command the agent ran (`echo "Structure: …"`) or in its own text. Of a text longer than some 170 bytes written between two calls Claude Code keeps only its own summary, so the line goes into a command.
- The disk standard lies on HS. The guard of a repo finds HS and the tree of the machine by the keys `hsDir` (written by the daemon as it starts) and `treeRoot` of `~/.zemory/config.json`; one of them missing ⇒ nothing is asked outside a repo. A session opened where no guard asks is held by the machine-wide `zemory hook memory-guard`, which runs the same latch.
- More files to read first: the marker key `readFirst`. A host that writes no transcript ⇒ let through (fail-open).

## Sessions and messages between sessions

- Session titles follow `<Repo>_<Brand>_<d-m-yyyy>` (`<Repo>` = the repo folder name, exact case, with every `_` turned into `-` and a leading `_` dropped - `_` separates the parts, `-` joins the words inside one part, like the date: `Shop_Admin` → `Shop-Admin_Claude_21-12-2026`, `_Core` → `Core_…`, `Dept_XY` → `Dept-XY_…`; the folder keeps its name, and a title still carrying the folder name is read as that repo's; `<Brand>` = the agent's maker or platform - `Claude`, `Codex`, `Gemini` - never a model name such as `Opus`; the date without leading zeros); no topic word: nothing stands between the brand and the date, and a title with one is off the pattern; after the date stands only the day's counter: the first session of a repo on a day has none, and each next session of that repo on that day takes the smallest free number, `_2`, `_3` …. Only a web chat stored in Global Memory (`zemory memory retitle`) keeps a topic word before the date. How sessions are named is the person's decision alone: no hook and no agent renames a session that has a title, right or wrong, without the person's word for that session; a wrong one is reported in one line. Only a session with no title gets one, once, at its first message: the prompt hook (`zemory hook prompt`, skill `Skill_Harness_SessionOpen`) hands the host the title (`sessionTitle` of `UserPromptSubmit`) and the host sets the title and the messaging name together, as `/rename` does. It is built from the repo and the day the session first opened; a day other sessions of the repo already hold gives that day's next free counter. A conversation that `/clear` started (typed by hand or by `zemory next`) is a new session: the title `/clear` carried over is the old conversation's, so it gets its own title at its first message. `zemory peers --all --check` scores every session; `--fix` without `--session` prints a plan for every session, `--apply` runs only when asked.
- Messaging an agent in another session or repo: by letter only, `zemory msg send --to <repo>` (`Skill_Harness_Message`). The letter goes
  to the repo, so no address is looked up; `zemory peers` marks with ★ the session that takes it, and with no session open it waits.
- Check: the machine-wide hook `zemory hook send-guard` blocks `SendMessage` to any other session (`Rule_Gate_89_MessageOnlyWithWork`).
- A session has two names: the messaging name (what the host's own list shows) and the title in the session list (the last
  `custom-title` line of the session's transcript). The host changes both at once, from `/rename` or from a title a hook
  hands it. A `custom-title` line appended to the transcript of a running session does not hold: the host writes the title
  it keeps back over it, and the messaging name does not follow it.
- Both names follow the title rule, and no two sessions of a repo share a messaging name. A session can open already
  carrying the messaging name of an older session (the host takes the name of the session it was launched from). That is
  reported to the person, never changed by a hook or an agent.
- A session the host moved to a new id (the old transcript ends with a `continued-in` line) is the same session: it keeps
  the title of the day it first opened, never the day of the new id.

## The machine the editor runs on

- Freeing memory or CPU means making room FOR the code editor the person works in; never propose closing it.
- An antivirus alert naming a hidden PowerShell command line started by the agent's host (Windows Defender
  `PowhidSubExec`) flags the command line, not a file: a known false positive, nothing to remove.

## Traps of the agent's own tools
- A shell line with `$(...)` or backticks sent from PowerShell through `wsl` / `docker exec` / `sh -c` is re-parsed by each
  layer; what reaches `sh` is not what was typed, and a mangled `$(find …)` runs data as code. Anything beyond a plain
  command goes into a script file that is run as `sh <file>`.
- A multi-line patch (a regex with `\r\n`, a template literal, backticks) is written to a script file with the file tool and
  run as `node <file>`, never passed inline through `node -e` or a heredoc, which eat one level of backslashes.
- A heredoc that appends to a file never follows `&&`: when the command before fails, the heredoc is skipped without a word.
  After adding tests, count the cases that ran against the number expected.
- An escape typed into the edit tool can land as the real character (`\0` became a NUL byte). When a source file reads as
  binary, search it for control bytes before calling it a false alarm.
- Count CRLF by bytes (Python reading the file as bytes), never with `grep -c $'\r$'` in Git Bash, which miscounts on Windows.
