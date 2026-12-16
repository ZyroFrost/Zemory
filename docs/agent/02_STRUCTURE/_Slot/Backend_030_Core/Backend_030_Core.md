---
id: Slot_30
aka: 03-30
name: core
version: 5
path: backend/src/core/
from: _Store/02_STRUCTURE/_Slot/Backend_030_Core @v5 #c6ca611042e6
---
# Backend_030_Core core — the composition root

- Role:
  - The COMPOSITION ROOT: DI / registry / router / runtime / lifecycle wiring the modules together.
  - Cross-cutting: always at the root level of `src/`.
- May hold / may not hold: Not here: business logic — core must not become a dumping ground.

## Check

- `zemory conform` accepts `backend/src/core/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
