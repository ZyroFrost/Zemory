---
id: Slot_129
aka: 03-129
name: extract
version: 5
path: data/extract/
from: _Store/02_STRUCTURE/_Slot/Data_129_Extract @v5 #060166ae070d
---
# Data_129_Extract extract — raw pulls shared by cases

- Role: A raw PULL SHARED by several cases (SQL dump / rar / pulled from a VM) — heavy, PII, gitignored. The target of the PULL step.
- May hold / may not hold: Not split into the three stages.

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
