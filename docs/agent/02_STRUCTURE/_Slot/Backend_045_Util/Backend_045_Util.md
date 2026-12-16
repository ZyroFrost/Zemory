---
id: Slot_45
aka: 03-45
name: util
version: 5
path: backend/src/util/
from: _Store/02_STRUCTURE/_Slot/Backend_045_Util @v5 #1af7462e4848
---
# Backend_045_Util util — pure helpers (backend)

- Role: ONLY pure helpers (format / date / string). Mirrors `frontend/util`.
- May hold / may not hold: Not here: business logic · repositories · framework adapters — it must not become a dumping ground.

## Check

- `zemory conform` accepts `backend/src/util/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
