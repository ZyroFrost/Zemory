---
id: Slot_69
aka: 03-69
name: config
version: 5
path: frontend/config/
from: _Store/02_STRUCTURE/_Slot/Frontend_069_Config @v5 #be9b8b9124d9
---
# Frontend_069_Config config — default UI settings that ship

- Role:
  - DEFAULT settings that ship: default layout / theme / profile.
  - Settings people change in the app → `data/settings/`.
- May hold / may not hold: Not here: API URLs / endpoints / secrets — those go through env.

## Check

- `zemory conform` accepts `frontend/config/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
