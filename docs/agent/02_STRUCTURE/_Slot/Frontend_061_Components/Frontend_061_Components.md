---
id: Slot_61
aka: 03-61
name: components
version: 6
path: frontend/components/
from: _Store/02_STRUCTURE/_Slot/Frontend_061_Components @v6 #653a9b7754ea
---
# Frontend_061_Components components — reusable UI components

- Role:
  - Reusable components — Dialog + resize handle/seam.
  - Panel resize / drag seam (≥2 adjacent panels ⇒ REQUIRED): the engine lives here — ONE data-driven engine for all; the layout variables are in `frontend/styles/`.
  - Specification: skill `app-base` §F1/§F2 — not copied here.

## Check

- `zemory conform` accepts `frontend/components/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
