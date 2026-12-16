---
id: Slot_40
aka: 03-40
name: platform
version: 5
path: backend/src/platform/
from: _Store/02_STRUCTURE/_Slot/Backend_040_Platform @v5 #0e2270e5023f
---
# Backend_040_Platform platform — OS integration

- Role:
  - OS INTEGRATION for a background/desktop app: system tray · start with the OS (autostart) · native shell/window. This is the tray/autostart CODE.
  - Icons have 3 roles; the tray/exe icon FILES → `backend/resources/packaging/`.
- May hold / may not hold: Not here: icon files (→ `backend/resources/packaging/`).

## Check

- `zemory conform` accepts `backend/src/platform/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
