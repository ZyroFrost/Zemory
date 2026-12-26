---
id: Struc_Repo_WorkspaceManager
name: repo-workspace-manager
version: 13
profile: non-app
label: WORKSPACE-MANAGER
intro: : the repo that manages a whole cluster — it keeps the shared data (the DW), the values of the cluster, the shared mail set; it decides the frame and the standard of the department repos it manages
ask: ; a repo that keeps the data warehouse and the shared standard the department repos read is WORKSPACE-MANAGER
index-role: the table of contents of the slots, written by the machine at sync, never edited by hand
trigger: creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch
checked: [Struc_Region_Workspace, Struc_Repo_Dept, Struc_Repo_NonApp]
installs: [scripts/region_values.py, bin/_python.cmd, config/runtime.json]
from: _Store/02_STRUCTURE/Struc_Repo_WorkspaceManager @v13 #8b73ee3a5ab0
---
# Struc_Repo_WorkspaceManager

The structure standard of the repo that manages a group: every slot of `Struc_Repo_NonApp` (declares `extends`) plus the slots of the services it
provides to the whole group. This template differs from one owner's group to another; the shared part is the role and the services below.

## Role

- Manages: repos following the template `Struc_Repo_Dept` (the frame, the report standard, the department set).
- Provides to the whole group: `data` (the DW, the data warehouse) · `workspace-values` (the group's values, slot `Data_140_WorkspaceValues`) · `mail`
  (the group's mail book in the machine vault, `ConfigVault_151_ConfigVault` › `mail\configs\`, kept through this repo's session).
- Belongs to no repo (the top level of the group).
- Sits at `_DB_<System>\` when it holds the data warehouse (Db_155), otherwise at `_WorkspaceManager\` (WorkspaceManager_171) — then it
  provides `workspace-values` and `mail`, not `data`.
- **Changing the shared standard is this repo's work.** A rule that applies to every repo of the group (slot · law · skill · machine-written block) ⇒ this repo
  changes it in HS, then runs `zemory sync`; each repo's `conform` catches what is still off. Never message each repo to fix it by hand, never let a repo
  change ahead of the standard. Sync writing into a repo with the `dept` role is the one exception to the measure-only, never-write rule; every other change in
  that repo stays the work of that repo's session.
- **One `zemory sync` in this repo covers every repo it manages.** The machine assembles this repo first, then each repo whose role is in
  `role.manages` of this template (`dept`):
  - a repo whose marker declares `owner` as this repo's name;
  - a repo that has not declared `owner` while this is the only repo in the group managing that role: `owner` is certain, sync writes it into the marker and assembles that repo.
    Two repos managing one role ⇒ the machine does not guess: the undeclared repo is not assembled, and its `conform` asks for `owner`.
  - Each repo is assembled by the set written in its own marker (`kit`), not by this repo's set ⇒ it keeps its own structure; what
    the machine cannot fix by itself goes into that repo's `04_TODO`.
  - `zemory sync --self` assembles only this repo. A repo with an agent session mid-work ⇒ wait for that session to commit before syncing.
- Installs `scripts/region_values.py` like the department template (a byte-for-byte copy of the one in `Struc_Repo_Dept`, a test keeps the two copies
  equal): the tools of the PBI skills and the VM tasks read the group's values through it; run inside this repo, it takes this repo as the manager.
- Installs `bin/_python.cmd` and `config/runtime.json` the same way (byte-for-byte the copies in `Struc_Repo_Dept`): the Python this repo
  runs is the version `runtime.json` declares, under `<data root>\Software\Dev\Python\<version>\App\` (slot `Software_149_Program`); every
  launcher in `bin/` calls the helper and never a bare `python` from PATH.

## How other repos use the services

- A department repo declares `owner` = this repo's name, and `uses` by area (`data` · `mail` …).
- Adding or changing something in a shared service (a mail recipient, a value of the group) ⇒ message this repo's session; another repo never writes it directly
  (`Rule_Gate_44_RepoScope`).
