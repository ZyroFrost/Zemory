---
id: Slot_96
aka: 03-96
name: cache
version: 4
path: data/cache/
from: _Store/02_STRUCTURE/_Slot/Data_096_Cache @v4 #dff3583c205a
---
# Data_096_Cache cache — file cache runtime

- Vai trò: File cache runtime — khác lớp cache app (`backend/src/cache/`) và primary DB (`store/`).

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
