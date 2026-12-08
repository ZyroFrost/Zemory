---
id: Rule_44
aka: 02-44
name: repo-scope
version: 15
kind: action
code: 03_Safety
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_44_RepoScope @v15 #d8a2838ff257
---
# Rule_Gate_44_RepoScope — Write only inside the open project

## What
Writing, editing and commands that write touch only the folder of the project that is open. Other projects can be read; writing
to them is forbidden unless the requester approved it in this session.

## When
- About to write, edit or run a writing command.
- Standing in a repo that is only being read for reference.
- About to do work for another repo.

## Do
1. Stay inside the open project's folder.
2. Another project: reading for reference is fine; every write is forbidden by default. Need to touch it ⇒ stop and ask first,
   saying what · where · why; act only once approved in this session. Another session may be working there.
3. The ban holds even when the intent is to help, to rescue data, or to fix something on the way.
4. In a reference repo ⇒ do not run commands that write to the working folder (`zemory init` · `sync` · `reindex` · `archive` ·
   `memory scan`). Want its standard ⇒ read `docs_template/`, then run the command in your own repo.
5. Work done for another repo (fixing code, running a job), once approved, never touches that repo's harness
   (`Rule_Gate_83_HarnessFromStore`).
6. Leaving the project also covers: writing to an absolute path outside the repo · SQL that makes the server write files or change
   its settings · a command that creates · deletes · changes on another machine. Read-only commands pass.
7. Work across repos that the person assigned is the permission: state the plan once (what · which repos · reversible or
   not), then do it without asking again at each step; commit only the paths this session wrote. The guard is opened once
   for the whole job: write the line `scope: <that repo's folder>` into `.allow-outside`; it covers every write under that
   folder while it is used at least once an hour. Another machine, SQL on a server or a folder outside the scope still asks
   per action.
8. Before calling a repo clean, run `git status` without hiding its error output: exit code 128 means it is not a repository.
9. A place outside the repo is chosen by the disk standard (`Struc_Disk_Data` and its region levels), never invented: a program
   goes to `Software/<Group>/<App>/{Setup,App,Data}`, code to `Workspace/`. Approval to do the work does not choose the place;
   a path the standard has no slot for is placed where the standard puts its kind, or a slot is proposed to HS.
10. A HOST repo may give guest repos a place of their own in it (v15, the person 08/12: "dashboard như tổng quản full module
    dashboard, nó làm phần nào cũng dc, còn mấy dept khác có thể phụ nhưng đúng chỗ nó dc cấp"). The host is the manager of the
    whole product: it may work anywhere in it, and it alone keeps the shared parts, the build, the tests, the release and the
    grants. A guest helps only where it was granted:
    a. The host's session writes the grant into its own `docs/.harness.json`, on the person's word, naming the guest by its
       folder name: `"grants": [{"repo": "Dept_ABC", "paths": ["backend/app/abc/", "docs/plan/17_abc_*.md"], "by": "<the
       person's words, date>"}]`. A path ending in `/` grants the folder; `*` stands for any name inside one folder. A guest
       never writes or widens a grant.
    b. The guest writes inside its granted paths with no flag. Every other path of the host is outside, as in Do 2: a shared
       file it needs changed (a common component, a language file, a route list) is asked of the host session, never edited.
    c. No grant ever covers the host's harness and git: `docs/agent/` · `docs/hooks/` · `docs/.harness.json` ·
       `docs/.harness-state/` · `.claude/` · `.git/` · `.github/`. A grant naming one of them opens nothing there.
    d. The host commits and releases. The guest leaves its edit uncommitted, runs the host's own check for what it touched
       when it can, and messages the host session the paths it changed and what it measured (`Rule_Gate_89_MessageOnlyWithWork`);
       the host reviews, runs its gate, commits those paths (`--only`) and deploys. Two guests never share a path.

## Example
- Situation: working in one repo, the agent sees the repo next door has its ledgers off-standard.
- ✗ Wrong: run the standard sync or edit files in the next repo "while at it".
- ✓ Right: act only in the open project; report what was seen in the other repo; without permission, write nothing there.
- Situation (Do 10): a webapp repo holds the boards of several departments; the sales department's session must fix its own board.
- ✗ Wrong: the department session edits the shared table component as well "since it is there", and commits in the webapp repo.
- ✓ Right: the webapp's `docs/.harness.json` grants `Dept_ABC` the folders of its board; the department session edits only
  those, asks the webapp session for the change to the shared component, and messages it the paths to commit and deploy.

## Check
- The guard blocks the four kinds above (flag `.allow-outside`: one action, or with a `scope:` line every write under that
  folder - Do 7) and `zemory` commands that write from another working folder.
- Do 9: before the flag is looked at, the guard's layout door (`layout-door.cjs`) judges every write target under the machine's
  declared tree root against the disk standard; off the standard ⇒ blocked, and no flag opens it. A machine with no declared
  root (`zemory conform --layout --set-root`) has the door off. The daemon's repo sweep measures the whole tree every 6 hours,
  and every session start names what it found.
- Do 10: before the flag is looked at, the guard reads the marker of the repo that holds the target (the nearest
  `docs/.harness.json` above it, never this repo's own): a target inside a path granted to this repo's folder name passes
  with no flag spent; the harness and git paths of Do 10c stay blocked whatever the grant says; any other target of the host
  is judged as before. Test `backend/test/guard-grant.test.mjs` of zemory: granted folder, pattern and shell write pass; a
  shared folder, another department, a look-alike prefix, the marker, the harness, the flags and git stay blocked; a grant
  naming the harness opens nothing; a repo not named and a host with no grants get the old block.
- The guard cannot see paths built at run time or hidden in a script ⇒ the text of this law decides. Mechanism and exempt list:
  the guard notes in `02_STRUCTURE/_Host/IDE`.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_RepoMove` — moving a repo writes outside the working repo · dời repo là ghi ngoài repo đang làm
- Related · Liên quan: `Rule_Gate_83_HarnessFromStore` — a repo's harness changes only through HS · harness của repo chỉ đổi qua HS
- Related · Liên quan: `Rule_Gate_61_HookSafetyNet` — what the guard cannot see · thứ guard không thấy
