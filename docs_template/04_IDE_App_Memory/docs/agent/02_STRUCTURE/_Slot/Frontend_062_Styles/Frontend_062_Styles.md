---
id: Slot_62
aka: 03-62
name: styles
version: 5
path: frontend/styles/
from: _Store/02_STRUCTURE/_Slot/Frontend_062_Styles @v5 #6dfa15523652
---
# Frontend_062_Styles styles — tokens + CSS/theme

- Role:
  - TOKENS: dialog sizes, colours, spacing + shared CSS/theme + resize layout variables (`--rail-w`…). The 3 sizes are defined here.
  - The repo's REAL token/palette values live here (the design slot dictionary only names the slot).
  - No-build UI: CSS split by concern into `styles/*.css`.

## Check

- `zemory conform` accepts `frontend/styles/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
