---
id: Slot_33
aka: 03-33
name: config
version: 5
path: backend/src/config/
from: _Store/02_STRUCTURE/_Slot/Backend_033_Config @v5 #bf608c636660
---
# Backend_033_Config config — config code + feature flags

- Role:
  - Config CODE: reads `.env` → settings / constants / enums, + feature flags.
  - Cross-cutting: always at the root level of `src/`.
- May hold / may not hold: Not here: secrets · config files the operator edits (→ `config/` at the root).

## Check

- `zemory conform` accepts `backend/src/config/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
