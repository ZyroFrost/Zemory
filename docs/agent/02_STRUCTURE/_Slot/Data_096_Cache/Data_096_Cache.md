---
id: Slot_96
aka: 03-96
name: cache
version: 5
path: data/cache/
from: _Store/02_STRUCTURE/_Slot/Data_096_Cache @v5 #6fac1fcdb921
---
# Data_096_Cache cache — file cache runtime

- Role: Runtime cache files — not the app cache layer (`backend/src/cache/`), not the primary DB (`store/`).

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
