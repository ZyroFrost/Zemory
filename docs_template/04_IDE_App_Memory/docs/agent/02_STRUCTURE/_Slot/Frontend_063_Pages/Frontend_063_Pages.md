---
id: Slot_63
aka: 03-63
name: pages
version: 5
path: frontend/pages/
from: _Store/02_STRUCTURE/_Slot/Frontend_063_Pages @v5 #93b8786c1842
---
# Frontend_063_Pages pages — pages / screens / routes

- Role:
  - UI pages / screens / routes.
  - Single-language UI: pages/views sit in the backend (`backend/<pkg>/pages`).
- Naming: The name is `pages/` — not `views` or `screens`, unless the framework forces it (Next `pages/`, or the `views/` of a server-side framework).

## Check

- `zemory conform` accepts `frontend/pages/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
