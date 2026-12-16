---
id: Slot_3
aka: 03-3
name: frontend
version: 9
path: frontend/
from: _Store/02_STRUCTURE/_Slot/Frontend_003_Frontend @v9 #fa511e7261f2
---
# Frontend_003_Frontend frontend — the interface people use

- Role:
  - ★ UI — every app has a UI, even a tool with little UI; required when the app has a UI. Every child slot is `[opt]`.
  - Tests/e2e/stories: co-located or `frontend/test` — not forced; running the app is the test.
  - The design specification of a surface: skill `app-base` (the base every kind follows) and the skill of the kind the repo declares in `frontend/config/ui.json` (`app-glass`). The child slots, `Frontend_060_Assets` … `Frontend_072_Public`, say what each folder holds; the real token values live in `frontend/styles`.
  - No-build UI (static): the app serves its UI as static files (FastAPI StaticFiles · express.static · nginx), no bundler (webpack/vite): one big HTML file MUST be splittable into files by concern (`styles/*.css` · logic as several `<script src>` · state · api client) — modular without a build. The safe order: `<script src>` keeping the global scope first → remove inline `onclick=` → move to ES modules last (module scope loses global functions ⇒ handlers break). Not an embedded UI (single binary): there splitting is forbidden; here splitting is right.
  - The single-language UI exception (server-side rendering): no `frontend/`, this role lives in the backend — see `backend/`.
  - A NON-APP repo has no `frontend/`; 0 UI rules.
- May hold / may not hold: Holds: `assets/` · `components/` · `styles/` · `pages/` · `layouts/` · `state/` · `hooks/` · `client/` · `locales/` · `config/` · `util/` · `types/` · `public/` · `shell/` (only a system-manager repo: the frame every app of its system wears, `Frontend_173_Shell`) · `mobile/` (the native phone shell, one folder per platform, `Frontend_176_Mobile`).

## Check

- `zemory conform` accepts `frontend/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
