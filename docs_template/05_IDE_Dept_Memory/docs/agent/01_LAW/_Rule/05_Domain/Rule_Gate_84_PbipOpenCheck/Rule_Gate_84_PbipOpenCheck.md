---
id: Rule_84
name: pbip-open-check
version: 14
kind: action
code: 05_Domain
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_84_PbipOpenCheck @v14 #753516614203
---
# Rule_Gate_84_PbipOpenCheck — Open a report in its own folder, and a .pbip only when nothing in it breaks the file

## What
Before a `.pbip` file is opened, its open check runs. Errors that break the file (Desktop refuses to open it, or opens it with
"issues") block the opening until they are fixed. A report file (`.pbix` · `.pbip`) is opened only where it lives: its own folder
of the repo.

## When
- A command opens a `.pbix` or `.pbip` file or a report's `definition.pbir` (`Start-Process` · `Invoke-Item` · `start` · `& "…"`).

## Do
1. Before opening a `.pbip` or a `definition.pbir` (the gate cannot read a `.pbix`), run
   `scripts/pbi_gate.py <report> --open-check` with the Python the repo declares in `config/runtime.json`
   (`<data root>\Software\Dev\Python\<version>\App\python.exe`, slot `Software_149_Program`) — never a bare `python` from PATH.
2. Errors that break the file (the gate prints them as `  X …` lines) ⇒ do not open; fix them all, then open again.
3. Design errors and DW (data warehouse) errors do not block the opening: they are printed as to-check, and the full gate runs again once the file
   is open.
4. `config/pbi-gate.json` › `strict_page` chooses the page checked strictly, per report.
5. A report file is opened, converted and saved in its own folder of the repo, never in Downloads, OneDrive, a temp folder or a
   scratch folder. A file that is not in the repo yet is moved in first (`Skill_PBI_Legacy` §3); a file on OneDrive is copied in instead, and its original stays there (§1).

## Example
- Situation: the model of a report was just edited and the agent wants to open Desktop to look.
- ✗ Wrong: open the file straight away while the model still declares one measure twice — Desktop refuses, one opening wasted.
- ✓ Right: the open command is blocked with the list of errors; fix the duplicate measure, run again, then open.
- Situation: a `.pbix` received in Downloads has to become a `.pbip`.
- ✗ Wrong: copy it into the scratch folder, open it there and Save As — the report is unpacked outside the repo, and the file
  received still lies in Downloads.
- ✓ Right: move it into `reports/XY_05_SALES_IP_Legacy/`, open it there, Save As into that same folder.

## Check
- The guard runs `--open-check` for every command that opens a `.pbip` or its `definition.pbir` (`Start-Process` · `saps` ·
  `Invoke-Item` · `ii` · `start` · `explorer` · `PBIDesktop` · `& "…"`) and blocks when the gate exits 1 AND prints its
  file-breaking lines (`  X …`). It runs only the declared Python (never `py`, never PATH); a repo with no `config/runtime.json`
  is not checked, and an exit code with no such line (no interpreter, a crash) never blocks (Do 1, 2).
- The gate finds no file-breaking error (exit 0 · 2 · 3) ⇒ pass. What the hook cannot stop: an opening whose check gave no result
  (the gate cannot run, crashes, or takes over 40 seconds) goes through, but a check with no result does not count as run under
  Do 1. The 40-second cap keeps the guard under the host's time limit: a guard that is cut off loses every other check of that
  command too.
- The guard blocks a command that opens a `.pbix` · `.pbip` · `.pbir` standing in Downloads, OneDrive, a temp folder or a scratch
  folder. It follows the command's own `cd` and plain assignments, so a command that moves the file into the repo and opens it
  there passes; a short folder at the drive root (`Skill_PBI_Pbip`) passes too (Do 5).
- Do 3, 4; judgment: Do 3 bounds what blocks the opening, and the strict page is a setting of the repo; nothing to block.
- Do 3, 4; no duty: they describe how the check itself behaves.

## Links
- Implements: `Skill_PBI_Pbip` — the report gate and how to fix what it finds
- Implements: `Skill_PBI_Legacy` — where a report file lives and how it is converted there
