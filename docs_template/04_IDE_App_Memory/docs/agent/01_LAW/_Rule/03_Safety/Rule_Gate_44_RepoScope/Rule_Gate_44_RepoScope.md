---
id: Rule_44
aka: 02-44
name: repo-scope
version: 25
kind: action
code: 03_Safety
checked: [Rule_Gate_50_Git, Rule_Gate_11_VerifyClaims]
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_44_RepoScope @v25 #35da29bb9387
---
# Rule_Gate_44_RepoScope — Write only inside the open project

## What
Writing, editing and commands that write touch only the folder of the project that is open. Other projects can be read; writing
to them is forbidden unless the requester approved it, in this session or in another one quoted verbatim
(`Rule_Gate_61_HookSafetyNet` Do 6).

## When
- About to write, edit or run a writing command.
- Standing in a repo that is only being read for reference.
- About to do work for another repo.

## Do
1. Stay inside the open project's folder.
2. Another project: reading for reference is fine; every write is forbidden by default. Need to touch it ⇒ stop and ask first,
   saying what · where · why; act only once approved, here or in another session quoted verbatim (`Rule_Gate_61_HookSafetyNet` Do 6). Another session may be
   working there.
3. The ban holds even when the intent is to help, to rescue data, or to fix something on the way.
4. In a reference repo ⇒ do not run commands that write to the working folder (`zemory init` · `sync` · `reindex` · `archive` ·
   `memory scan`). Want its standard ⇒ read `docs_template/`, then run the command in your own repo.
5. Work done for another repo (fixing code, running a job), once approved, never touches that repo's harness
   (`Rule_Gate_83_HarnessFromStore`).
6. Leaving the project also covers: writing to an absolute path outside the repo · SQL that makes the server write files or change
   its settings · a command that creates · deletes · changes on another machine. Read-only commands pass.
7. Work across repos that the person assigned is the permission: state the plan once (what · which repos · reversible or
   not), then do it without asking again at each step; commit only the paths this session wrote. The guard is opened once
   for the whole job by a scope line in `.allow-outside` (how: `Skill_Harness_Structure` § Writing into another repo).
   Another machine, SQL on a server or a folder outside the scope still asks per action.
8. Before calling a repo clean, run `git status` without hiding its error output: exit code 128 means it is not a repository.
9. A place outside the repo is chosen by the disk standard (`Struc_Disk_Data` and its region levels), never invented: a program
   goes to `Software/<Group>/<App>/{Setup,App,Data}`, code to `Workspace/`. Approval to do the work does not choose the place;
   a path the standard has no slot for is placed where the standard puts its kind, or a slot is proposed to HS.
10. A HOST repo may give guest repos a place of their own in it. The host is the manager of the
    whole product: it may work anywhere in it and keeps the grants. A guest owns the work of its own place end to end and does
    all of it itself, whether or not a host session is open; it never hands that work to the host session:
    a. The host's session writes the grant into its own `docs/.harness.json`, on the person's word, naming the guest by its
       folder name (the format: `Skill_Harness_Structure` § Writing into another repo). A guest never writes or widens a grant.
    b. The guest writes inside its granted paths with no flag. A shared file its work needs (a common component, a language
       file, a route list, a generated query file) it changes itself, under the scope line of Do 7 for the host's folder,
       touching only what its work needs and keeping the host's checks green for every other part.
    c. No grant ever covers the host's harness and git: `docs/agent/` · `docs/.harness.json` ·
       `docs/.harness-state/` · `.claude/` · `.git/` · `.github/`. A grant naming one of them opens nothing there.
    d. The guest runs the host's checks for what it touched (tests, build), commits only the paths it wrote
       (`git commit --only`), and releases with the host's own release skill, pushing on the person's command
       (`Rule_Gate_50_Git`). It sends the host session no request, hand-over or report about its own work. Two guests never
       share a granted path.

## Example
- Situation: working in one repo, the agent sees the repo next door has its ledgers off-standard.
- ✗ Wrong: run the standard sync or edit files in the next repo "while at it".
- ✓ Right: act only in the open project; report what was seen in the other repo; without permission, write nothing there.
- Situation (Do 10): a webapp repo holds the boards of several departments; the sales department's session must fix its own board.
- ✗ Wrong: the department session edits its board, then messages the webapp session to add two words to the shared language
  file, to commit its paths and to deploy, and waits on it.
- ✓ Right: the webapp's `docs/.harness.json` grants `Dept_ABC` the folders of its board; the department session edits them,
  adds the two words to the shared language file itself, runs the webapp's tests and build, commits only its own paths and
  releases on the person's command, with no message to the webapp session.

## Check
- The guard blocks the four kinds above (flag `.allow-outside`: one action, or with a `scope:` line every write under that
  folder - Do 7) and `zemory` commands that write from another working folder (Do 1-7). Under a scope line the harness and git
  paths of Do 10c, in the repo that holds the target, stay blocked and the scoped flag is not spent (Do 5, 10c); `zemory sync`
  run there passes, and a write of such a path the person gave by name passes with the flag made anew without a scope line, for
  that one write. Each `zemory` command is judged in the folder it runs in. A path the repo declared `protected` holds inside that repo; an absolute path
  outside it is judged by this law's flag and grants alone.
- Do 9: before the flag is looked at, the guard's layout door (`layout-door.cjs`) judges every write target under the machine's
  declared tree root against the disk standard; off the standard ⇒ blocked, and no flag opens it. A machine with no declared
  root (`zemory conform --layout --set-root`) has the door off. The daemon's repo sweep measures the whole tree every 6 hours,
  and every session start names what it found.
- Do 10: before the flag is looked at, the guard reads the marker of the repo that holds the target (the nearest
  `docs/.harness.json` above it, never this repo's own): a target inside a path granted to this repo's folder name passes
  with no flag spent; the harness and git paths of Do 10c stay blocked whatever the grant says; any other target of the host
  is judged as before. Test `backend/test/guard-grant.test.mjs` of zemory: granted folder, pattern and shell write pass; a
  shared folder, another department, a look-alike prefix, the marker, the harness, the flags and git stay blocked; a grant
  naming the harness opens nothing; a scope line for the host's folder opens its shared files and none of those paths; a repo
  not named and a host with no grants get the old block.
- Guard hook `hook_status.cjs`: a `git status` whose error output is thrown away (`2>/dev/null` · `2>$null` · `2>nul`) is
  blocked: exit 128, not a repository, would read as a clean tree (Do 8).
- The guard cannot see paths built at run time or hidden in a script ⇒ the text of this law decides. Mechanism and exempt list:
  the guard notes in `02_STRUCTURE/_Host/IDE`.

## Links
- Implements: `Skill_Harness_Structure` — the scope line and the grants of a host
- Implements: `Skill_Harness_RepoMove` — moving a repo writes outside the working repo
- Related: `Rule_Gate_83_HarnessFromStore` — a repo's harness changes only through HS
- Related: `Rule_Gate_61_HookSafetyNet` — what the guard cannot see
