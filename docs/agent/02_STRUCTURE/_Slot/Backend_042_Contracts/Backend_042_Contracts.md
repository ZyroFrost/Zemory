---
id: Slot_42
aka: 03-42
name: contracts
version: 5
path: backend/src/contracts/
from: _Store/02_STRUCTURE/_Slot/Backend_042_Contracts @v5 #b21ccdaa7258
---
# Backend_042_Contracts contracts — API contract spec files

- Role:
  - API contract SPEC FILES: OpenAPI / proto / GraphQL-SDL / AsyncAPI (contract-first).
  - Generated code → `generated/` (gitignored).
  - Not `shared/` (TS code that runs). Several clients/SDKs → use `contracts/` at the root instead of this place.
- May hold / may not hold: Not here: generated code (→ `generated/`).

## Check

- `zemory conform` accepts `backend/src/contracts/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
