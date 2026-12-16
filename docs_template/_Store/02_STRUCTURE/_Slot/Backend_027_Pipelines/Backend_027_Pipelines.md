---
id: Slot_27
aka: 03-27
name: pipelines
version: 5
path: backend/src/pipelines/
---
# Backend_027_Pipelines pipelines — multi-step ETL / ingest / batch

- Role:
  - MULTI-STEP ETL / ingest / batch — the data pipeline.
  - Not `jobs/` (on a schedule) nor `events/` (reacting to an event); not `agents/` (model-driven): pipelines are deterministic.
- May hold / may not hold: Not here: the schedule (→ `jobs/`) · event consumers (→ `events/`).

## Check

- `zemory conform` accepts `backend/src/pipelines/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
