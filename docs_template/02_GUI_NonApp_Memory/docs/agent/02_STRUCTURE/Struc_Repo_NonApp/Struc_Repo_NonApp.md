---
id: Struc_Repo_NonApp
name: repo-nonapp
version: 13
profile: non-app
label: NON-APP
intro: : a product / asset — the agent reads · looks up · pulls · fills in · exports FILES (BI/report · data · docs-only · design), develops no app; it has no UI laws
ask: ; opening a `.pbix` to look into it or filling numbers into a template is NON-APP
index-role: the table of contents of the slots, written by the machine at sync, never edited by hand
trigger: creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch
installs: [bin/_python.cmd, config/runtime.json]
from: _Store/02_STRUCTURE/Struc_Repo_NonApp @v13 #7b09280d3175
---
# Struc_Repo_NonApp

The structure standard of a NON-APP repo: a product or an asset; the agent reads · searches · pulls · fills · exports files and
develops no app. This structure is how the slots are put together in `structure.json`; the slots live in `_Slot/` and belong to
no kind.

## Python

- `config/runtime.json` declares the ONE Python version the repo runs (`{"python": "3.12.10"}`); `bin/_python.cmd` resolves
  `<data root>\Software\Dev\Python\<version>\App\python.exe` on the drive holding `_ConfigVault` (slot `Software_149_Program`).
  Both are installed by this template, byte-equal to the copy every other repo template installs.
- Every launcher and script runs Python through it — `call "%~dp0_python.cmd" || exit /b 3` then `"%PY%"`, or
  `bin\_python.cmd scripts\x.py` — never a bare `python` from PATH, never `py`, never `.venv\Scripts\python.exe`.
- `.venv/` (slot `Venv_108_Venv`) is the reserve of a repo cut off from the system, never used by a repo that runs inside it.
- A repo that needs another version changes the number in its own `runtime.json`; sync keeps that edit and reports it.
