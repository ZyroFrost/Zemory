---
id: Slot_21
aka: 03-21
name: services
version: 5
path: backend/src/services/
from: _Store/02_STRUCTURE/_Slot/Backend_021_Services @v5 #710e0f60918a
---
# Backend_021_Services services — core business logic

- Role: Business logic — the core of the business. Domain-first: the business logic sits in `src/<domain>/services`.
- May hold / may not hold: Not here: wiring/DI (→ `core/`) · pure helpers (→ `util/`).

## Check

- `zemory conform` accepts `backend/src/services/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
