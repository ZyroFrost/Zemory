---
id: Slot_36
aka: 03-36
name: errors
version: 5
path: backend/src/errors/
from: _Store/02_STRUCTURE/_Slot/Backend_036_Errors @v5 #cb1fac4b8ae0
---
# Backend_036_Errors errors — error types + the central handler

- Role: Error types + ONE central handler/boundary.
- May hold / may not hold: No try/catch that swallows errors scattered everywhere.

## Check

- `zemory conform` accepts `backend/src/errors/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
