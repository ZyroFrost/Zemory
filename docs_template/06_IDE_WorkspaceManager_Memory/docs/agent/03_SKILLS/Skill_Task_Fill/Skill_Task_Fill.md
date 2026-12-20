---
id: Skill_Task_Fill
aka: fill
name: task-fill
version: 15
type: process
description: Fill a blank template with real numbers and export the finished deliverable (report, sheet, document). Use when a template exists and the data is ready, or when asked to produce, generate, or make a report from existing figures. Vietnamese triggers - "làm báo cáo", "điền số vào mẫu", "xuất báo cáo", "đổ số liệu", "lên report", "ra file cuối".
from: _Store/03_SKILLS/Skill_Task_Fill @v15 #51ed5c3b4740
---

# fill — fill a template, export the deliverable

> Trigger: an empty template exists + the figures are ready → export the deliverable/exports. Slots: `02_STRUCTURE`.

## Procedure

1. **Take the template from `templates/`** (the EMPTY copy). **NEVER edit the original template** — work on a copy.
2. **Pour in the figures** from `data/` · `measures/` · `queries/` into the right cells/sheets, by the **definitions in the constitution frame
   `Cons_Gate_12_SourceOfTruth`** (section Definitions) and the computation in the repo's own skill (`Skill_Own_<Name>`) — that is the
   **source of truth** for a metric, so it is not filled a different way each time.
3. **Export:**
   - the main copy to hand over → the deliverable folder (`reports/` · `models/` · `content/`)
   - a copy that can be rendered again → `exports/` (gitignored)
   Keep the task's naming convention: `YYYYMMDD_..._REPORT.xlsx` — **a business name, NO stage number
   prefix**.
4. **Check before reporting done:** open the exported file, check a few anchor cells against the source. A measurement
   not cross-checked is not a fact yet (`Rule_Gate_11_VerifyClaims`).
- "Tách theo X" from this person means one file with one sheet per X, unless they say "file"; a monthly output is one file per month. Before a long run or an upload, restate the exact shape in one line.
- A case built from a department's spec or brief rebuilds exactly what it asks (every column: name, order, type, allowed values) and reports gaps column by column (have / missing / whose); no explanation of business purpose, no audit or filter change of the agent's own.

## The important boundary

| Work | Done on your own? |
|---|---|
| Filling figures into an existing template | ✅ go ahead |
| Adding/removing columns · changing a chart · changing the layout · changing the theme | ❌ **PROPOSE FOR APPROVAL FIRST** (`Rule_Keys_62_DesignChangeApproval`) |

Changing the **shape/layout** of a deliverable is a PRESENTATION decision, not a technical one — the people
receiving the report are used to the old layout. Need a chart idea → look for references, then **propose**, never apply it on your own.

## The file is the original with new data

- A file the pipeline writes or overwrites is identical to the original except for the data: names, columns, widths, hidden
  columns, merges, row heights, styles and the set of parts inside the package.
- A library that rebuilds the workbook from its own object model drops what it does not model, silently (column widths left
  behind by an inserted column, `customXml` parts and their content types). A file that opens in Excel can still be refused by
  Power BI. So the fill script ends with a gate that compares structure and parts against the template and exits non-zero on
  any difference.
- A point the person settles while comparing goes into the delivered file in the same turn: rebuild it, and before sending compare it with the reference again until only the agreed differences are left.

## Forbidden

- Overwriting the original template file.
- Changing a metric's formula away from its definition (`Cons_Gate_12_SourceOfTruth`) because it "seems more reasonable".
- Reporting "done" before opening the file and looking at it.
