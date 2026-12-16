---
id: Slot_134
aka: 03-134
name: 03_output
version: 8
path: data/<case>/03_output/
from: _Store/02_STRUCTURE/_Slot/Data_134_03Output @v8 #6cca3f401db6
---
# Data_134_03Output 03_output — what is handed over

- Role: WHAT IS HANDED OVER (mail · pushed to SharePoint / BI).
- Sent out (mailed · pushed to its target) = `03_output`, no exception, whoever built it and whether it can be rebuilt or not; `01_raw` only keeps
  files RECEIVED from outside that the repo has not sent back.
- Naming: BUSINESS names (e.g. `YYYYMMDD_..._REPORT.xlsx`), NO number prefix — they are files that are handed in. Follow the naming of the party that
  sent the original; a full-period copy has a plain name, a part-period copy carries its date range — two different deliverables never share a name
  (`Skill_Task_Case` `references/naming.md` §5). The deliverables of every period sit together here.

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
