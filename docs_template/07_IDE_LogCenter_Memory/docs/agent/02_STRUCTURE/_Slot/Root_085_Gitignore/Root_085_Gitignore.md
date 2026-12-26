---
id: Slot_85
aka: 03-85
name: .gitignore
version: 4
path: .gitignore
from: _Store/02_STRUCTURE/_Slot/Root_085_Gitignore @v4 #c19bc1182ee4
---
# Root_085_Gitignore .gitignore — the ignore list

- Role:
  - Ignore (a manifest the tool forces at the root).
  - Source = INPUT (tracked); output / runtime / secret / heavy real files / PII = OUTPUT (gitignored): `.env` · `data/` · `exports/` · `generated/` · `dist/` · `build/` · `coverage/` · `.venv/` · `node_modules/` · `__pycache__/` · the real copies in `config/` and `*.local.*` · `*.local.json` of the editor/agent.

## Check

- The paths it must keep out are checked by the slots that own them (`ignored` of `Data_094_Data`, `Dist_105_Dist`, `Root_093_Env` and the others, each `slot-gate`).
- Any other line is judged by the owner.
