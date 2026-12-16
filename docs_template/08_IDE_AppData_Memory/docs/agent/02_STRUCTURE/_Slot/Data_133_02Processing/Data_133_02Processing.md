---
id: Slot_133
aka: 03-133
name: 02_processing
version: 5
path: data/<case>/02_processing/
from: _Store/02_STRUCTURE/_Slot/Data_133_02Processing @v5 #bbe8d131810e
---
# Data_133_02Processing 02_processing — pipeline intermediates

- Role: Intermediates a pipeline produces (`.csv` extract · drafts · `_state.json`) — deleted and run again, they must be rebuilt; nobody outside sees them.
- Naming: Intermediate files keep the stage number prefix (`01_pull_*.csv`).

## Check

- Lives under `data/`: `Data_094_Data` keeps every file of `data/` out of git (`slot-gate`).
- What goes inside, by the rules above, is judged by the owner.
