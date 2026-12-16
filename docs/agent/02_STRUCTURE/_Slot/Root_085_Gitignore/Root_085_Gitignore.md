---
id: Slot_85
aka: 03-85
name: .gitignore
version: 3
path: .gitignore
from: _Store/02_STRUCTURE/_Slot/Root_085_Gitignore @v3 #b0ffda700556
---
# Root_085_Gitignore .gitignore — danh sách ignore

- Vai trò:
  - Ignore (manifest do tool ép ở gốc).
  - Nguồn = ĐẦU VÀO (tracked); output / runtime / secret / file thật nặng / PII = ĐẦU RA (gitignore): `.env` · `data/` · `exports/` · `generated/` · `dist/` · `build/` · `coverage/` · `.venv/` · `node_modules/` · `__pycache__/` · `config/` bản thật và `*.local.*` · `*.local.json` của editor/agent.

## Check

- The paths it must keep out are checked by the slots that own them (`ignored` of `Data_094_Data`, `Dist_105_Dist`, `Root_093_Env` and the others, each `slot-gate`).
- Any other line is judged by the owner.
