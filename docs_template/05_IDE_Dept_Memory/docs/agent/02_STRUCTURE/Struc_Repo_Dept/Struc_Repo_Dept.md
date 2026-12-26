---
id: Struc_Repo_Dept
name: repo-dept
version: 17
profile: non-app
label: DEPT
intro: : the repo of one department inside an area that has a workspace manager — work by case (pull · process · hand over a report), BI reports, scheduled tasks on the server; it develops no app
ask: ; a department repo that takes its data from the workspace manager's DW and hands reports to their readers is DEPT
index-role: the table of contents of the slots, written by the machine at sync, never edited by hand
trigger: creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch
installs: [scripts/region_values.py, bin/_python.cmd, config/runtime.json]
from: _Store/02_STRUCTURE/Struc_Repo_Dept @v17 #0589c10524cd
---
# Struc_Repo_Dept

The structure standard of a department repo: every slot of `Struc_Repo_NonApp` (declares `extends`, never copied) plus the department's own
slots. A department differs from a plain NON-APP repo in its naming and in belonging to a region: case names and file names follow the region's
pattern, and the real values (servers · shared libraries · mailboxes · department codes) live in the region's manager repo, not in the
department repo. The slots live in `_Slot/` and belong to no kind.

## Belongs to a group

- Role `dept` (the `role` block in `structure.json`): belongs to a repo following `Struc_Repo_WorkspaceManager`; declaring `owner` is
  required. The relations and boundaries between the repos of a group: `Struc_Region_Workspace`.
- The group's real values (servers · shared libraries · mailboxes · department codes) live in the manager (slot `Data_140_WorkspaceValues`).
  `scripts/region_values.py` (installed into the repo by this template) finds the manager through `owner` in the marker; tools and skills name only the KEY.
- Python: `config/runtime.json` declares the version the repo runs (`{"python": "3.12.10"}`); `bin/_python.cmd` (both installed
  by this template, byte-equal to the manager's copy) resolves `<data root>\Software\Dev\Python\<version>\App\python.exe` on the
  drive holding `_ConfigVault` (slot `Software_149_Program`). Every launcher in `bin/` calls it — `call "%~dp0_python.cmd" || exit /b 3`
  then `"%PY%"` — and never a bare `python` from PATH. A repo that needs another version changes the number in its own
  `runtime.json`; sync keeps that edit and reports it.
- Mail: recipients, senders and sending keys live in the machine vault's mail book (`ConfigVault_151_ConfigVault` › `mail\configs\`); a department repo keeps no contact list.
- Git is a BACKUP ON THE MACHINE (`role.git: local`): commit often, no remote, no push. Other machines get the repo through
  zemory's backup and Syncthing, never through git. Never report "no remote yet / not pushed". Machine check: the guard blocks `git push` ·
  `git remote add` · `git remote set-url` (no flag); `conform` › `git-remote-on-backup-repo` reds when the repo has a remote.

## Opening a new department repo

1. The name `Dept_<CODE>`: the code belongs to the group's closed set (key `dept_codes`); a new code is decided by the owner in the manager's session. The folder name
   is the repo's identity in the shared memory ⇒ settled once; changing it later means moving `project_root`, done in the manager's session.
2. Assemble the harness from the department set: `zemory init --kit <set no>`; declare the marker's `owner` = the manager repo and `uses` by the areas needed
   (`data` · `workspace-values` · `mail`); `zemory conform` green.
3. Fill in the constitution frames (`Cons.md`) for the department's own product — never copy another department's articles; the group's shared invariants live in
   the manager's constitution.
4. Git is required, local only: `.gitignore` blocks `data/` · `exports/` · secrets FIRST → `git init -b main` · `core.autocrlf false`
   · LFS for heavy binaries (`*.pbix` · `*.xlsx`) · the harness pre-commit hook → read the staging list, 0 secrets → the first commit. No
   remote, no push until the owner decides the target (`Rule_Gate_50_Git`).
5. No empty slots: a folder exists only when it holds a real file — at every level, `data/<case>/` stages included (`Struc_Disk_Data` §Rules).
