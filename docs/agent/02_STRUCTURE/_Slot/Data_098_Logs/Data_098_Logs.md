---
id: Slot_98
aka: 03-98
name: logs
version: 4
path: data/logs/
from: _Store/02_STRUCTURE/_Slot/Data_098_Logs @v4 #23974e0a04aa
---
# Data_098_Logs logs — log file

- Vai trò: Log FILE; code logger ở `backend/src/logging/`. Là log debug — khác audit trail.

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
