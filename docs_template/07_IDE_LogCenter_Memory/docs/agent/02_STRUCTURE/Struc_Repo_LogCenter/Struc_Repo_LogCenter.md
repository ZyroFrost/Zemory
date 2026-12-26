---
id: Struc_Repo_LogCenter
name: repo-log-center
version: 6
profile: non-app
label: LOG-CENTER
intro: : the repo that keeps the run logs shared by the whole cluster — the log format, where to write, how to look up
ask: ; the repo every task and app of the cluster writes its logs to is LOG-CENTER
index-role: the table of contents of the slots, written by the machine at sync, never edited by hand
trigger: creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch
checked: [Struc_Region_Workspace, Struc_Repo_Dept, Struc_Repo_NonApp]
installs: [bin/_python.cmd, config/runtime.json]
from: _Store/02_STRUCTURE/Struc_Repo_LogCenter @v6 #2b02d4b536fe
---
# Struc_Repo_LogCenter

The structure standard of the shared log repo: every slot of `Struc_Repo_NonApp` (declares `extends`). Its own slots are measured when the first repo is assembled.

## Role

- Provides: `log` for every repo of the group; within logging (format, where to write) this repo decides.
- Manages no repo and belongs to none.

## Python

- `config/runtime.json` declares the ONE Python version the repo runs (`{"python": "3.12.10"}`); `bin/_python.cmd` resolves
  `<data root>\Software\Dev\Python\<version>\App\python.exe` on the drive holding `_ConfigVault` (slot `Software_149_Program`).
  Both are installed by this template, byte-equal to the copy every other repo template installs.
- Every launcher and script runs Python through it — `call "%~dp0_python.cmd" || exit /b 3` then `"%PY%"`, or
  `bin\_python.cmd scripts\x.py` — never a bare `python` from PATH, never `py`, never `.venv\Scripts\python.exe`.
- `.venv/` (slot `Venv_108_Venv`) is the reserve of a repo cut off from the system, never used by a repo that runs inside it.
- A repo that needs another version changes the number in its own `runtime.json`; sync keeps that edit and reports it.
