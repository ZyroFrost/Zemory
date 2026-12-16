---
id: Slot_95
aka: 03-95
name: state
version: 5
path: data/state/
from: _Store/02_STRUCTURE/_Slot/Data_095_State @v5 #c6841722f0f4
---
# Data_095_State state — runtime state

- Role: Runtime state; the runtime blobs of the agent's memory live here.

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
