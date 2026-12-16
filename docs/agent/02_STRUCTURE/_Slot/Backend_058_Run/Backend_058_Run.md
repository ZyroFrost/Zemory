---
id: Slot_58
aka: 03-58
name: run
version: 5
path: backend/run.*
from: _Store/02_STRUCTURE/_Slot/Backend_058_Run @v5 #02f91ee29e5c
---
# Backend_058_Run run — the app's run entry

- Role:
  - ★ The app's run entry — OR a manifest declaring `bin`/`main` instead of this file.
  - Node CLI: `bin` in the root `package.json` is ENOUGH and valid; no `backend/run.*` is needed, and ★ is still met.

## Check

- `zemory conform` accepts `backend/run.*` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
