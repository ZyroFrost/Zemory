---
id: Slot_98
aka: 03-98
name: logs
version: 5
path: data/logs/
from: _Store/02_STRUCTURE/_Slot/Data_098_Logs @v5 #ee79a04b9d28
---
# Data_098_Logs logs — log file

- Role: Log FILES; the logger code is in `backend/src/logging/`. Debug logs — not the audit trail.

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
