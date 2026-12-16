---
id: Slot_111
aka: 03-111
name: reports
version: 5
path: reports/
from: _Store/02_STRUCTURE/_Slot/Reports_111_Reports @v5 #9381a8b6d396
---
# Reports_111_Reports reports — BI deliverable

- Role:
  - ◆ BI: report files `.pbix` / `.pbip` / `.twb` — the main copy that is handed over. LFS for heavy binaries.
  - Deliverable ◆ — a NON-APP repo needs at least one deliverable folder among `reports/` | `models/` | `content/` | `design/`, chosen by the kind of project.
  - FILL exports the deliverable here.
- Naming: Names a vendor/tool forces (`.pbix` · `.Report/` · `.SemanticModel/`) are kept as they are.

## Check

- A report folder in `reports/` with no line in `reports/README.md` is red (`reports-index`).
- The report itself is judged by the owner.
