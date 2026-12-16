---
id: Slot_56
aka: 03-56
name: packaging
version: 5
path: backend/resources/packaging/
from: _Store/02_STRUCTURE/_Slot/Backend_056_Packaging @v5 #041abe77bc29
---
# Backend_056_Packaging packaging — packaging resources for the exe / tray

- Role:
  - The icon of the `.exe`/binary (read by the packager's `.spec`) + the tray/desktop window icon (read by the native backend).
  - Icons have 3 roles: UI media (logo / button icons / backgrounds) → `frontend/assets/` · the exe/binary icon → here · the tray/window icon → here.
  - Packaging an exe/installer = `.spec` (root) + `backend/resources/packaging/` (icons) + `dist/` (output) + Releases — existing slots, no new group.
- May hold / may not hold: Not here: media rendered in a page (→ `frontend/assets/`).

## Check

- `zemory conform` accepts `backend/resources/packaging/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
