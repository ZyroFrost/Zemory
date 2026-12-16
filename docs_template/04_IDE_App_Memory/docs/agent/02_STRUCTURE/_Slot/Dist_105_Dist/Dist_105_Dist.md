---
id: Slot_105
aka: 03-105
name: dist
version: 6
path: dist/
checked: [Root_085_Gitignore, Data_094_Data, Rule_Gate_73_GateEveryRule]
from: _Store/02_STRUCTURE/_Slot/Dist_105_Dist @v6 #bebc1c3bc6b2
---
# Dist_105_Dist dist — build output

- Role:
  - Generated build output — gitignored.
  - Receives the new copy for `update/`, the build for a manual deploy, the packaged exe/installer output; `bin/<name>` points at `dist/cli.js`.

## Check

- `zemory conform` (`slot-gate`, `gate.json › conform › ignored`): a file under `dist/` tracked by git is red.
- How the build fills it is judged by the owner.
