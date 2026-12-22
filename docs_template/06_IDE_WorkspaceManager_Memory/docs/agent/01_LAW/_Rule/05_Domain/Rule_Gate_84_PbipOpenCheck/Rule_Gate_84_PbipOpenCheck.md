---
id: Rule_84
name: pbip-open-check
version: 10
kind: action
code: 05_Domain
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_84_PbipOpenCheck @v10 #e34dbfa15607
---
# Rule_Gate_84_PbipOpenCheck — Open a .pbip only when nothing in it breaks the file

## What
Before a `.pbip` file is opened, its open check runs. Errors that break the file (Desktop refuses to open it, or opens it with
"issues") block the opening until they are fixed.

## When
- A command opens a `.pbip` file (`Start-Process` · `Invoke-Item` · `start` · `& "…"`).

## Do
1. Run `scripts/pbi_gate.py <report> --open-check` before opening, with the Python the repo declares in `config/runtime.json`
   (`<data root>\Software\Dev\Python\<version>\App\python.exe`, slot `Software_149_Program`) — never a bare `python` from PATH.
2. Errors that break the file ⇒ do not open; fix them all, then open again.
3. Design errors and DW errors do not block the opening: they are printed as to-check, and the full gate runs again once the file
   is open.
4. `config/pbi-gate.json` › `strict_page` chooses the page checked strictly, per report.

## Example
- Situation: the model of a report was just edited and the agent wants to open Desktop to look.
- ✗ Wrong: open the file straight away while the model still declares one measure twice — Desktop refuses, one opening wasted.
- ✓ Right: the open command is blocked with the list of errors; fix the duplicate measure, run again, then open.

## Check
- The guard runs `--open-check` for every command that opens a `.pbip` or its `definition.pbir` (`Start-Process` · `saps` ·
  `Invoke-Item` · `ii` · `start` · `explorer` · `PBIDesktop` · `& "…"`) and blocks when the gate exits 1 AND prints its
  file-breaking lines (`  X …`). It runs only the declared Python (never `py`, never PATH); a repo with no `config/runtime.json`
  is not checked, and an exit code with no such line (no interpreter, a crash) never blocks (Do 1, 2).
- The gate cannot run, takes over 40 seconds, or finds no file-breaking error (exit 0 · 2 · 3) ⇒ pass. The 40-second cap keeps the
  guard under the host's time limit: a guard that is cut off loses every other check of that command too.
- Do 3, 4; judgment: Do 3 bounds what blocks the opening, and the strict page is a setting of the repo; nothing to block.
- Do 3, 4; no duty: they describe how the check itself behaves.

## Links · Liên kết
- Implements · Thi hành: `Skill_PBI_Pbip` — the report gate and how to fix what it finds · cổng báo cáo và cách sửa lỗi nó tìm ra
