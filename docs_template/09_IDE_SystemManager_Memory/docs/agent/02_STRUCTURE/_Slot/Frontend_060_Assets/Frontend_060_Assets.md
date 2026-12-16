---
id: Slot_60
aka: 03-60
name: assets
version: 5
path: frontend/assets/
from: _Store/02_STRUCTURE/_Slot/Frontend_060_Assets @v5 #7da84e40a298
---
# Frontend_060_Assets assets — UI media

- Role:
  - UI MEDIA: logos · icons · backgrounds · banners · images · fonts.
  - Icons have 3 roles: only media rendered in a page is here.
  - Single-language UI: UI assets in `backend/<pkg>/assets` or `frontend/assets`, by framework.
- May hold / may not hold: Not here: the exe/tray icon (→ `backend/resources/packaging/`) — it is not rendered in a page.
- Naming: Children by KIND when there are any: `logo/` · `icons/` · `backgrounds/` · `banners/` · `images/` · `fonts/`.

## Check

- `zemory conform` accepts `frontend/assets/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
