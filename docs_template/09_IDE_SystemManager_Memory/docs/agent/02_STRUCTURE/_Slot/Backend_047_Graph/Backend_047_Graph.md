---
id: Slot_47
aka: 03-47
name: graph
version: 5
path: backend/src/<domain>/graph/
from: _Store/02_STRUCTURE/_Slot/Backend_047_Graph @v5 #a7cdc66eeb9d
---
# Backend_047_Graph graph — the derived graph engine

- Role:
  - The derived graph engine: import graph · symbols · docs graph · touches.
  - NESTED inside a domain (`backend/src/<domain>/`), not a fifth slot (per the constitution article on the graph slot, where the project declares one).
  - Outside consumers read it through a versioned `graph export`.

## Check

- `zemory conform` accepts `backend/src/<domain>/graph/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
