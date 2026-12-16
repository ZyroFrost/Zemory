---
id: Slot_52
aka: 03-52
name: resources
version: 5
path: backend/resources/
from: _Store/02_STRUCTURE/_Slot/Backend_052_Resources @v5 #1d0d77364b89
---
# Backend_052_Resources resources — tracked packaged resources

- Role: PACKAGED RESOURCES, tracked. One of the 6 kinds of non-code: assets = media · resources = packaged, tracked · config = operator files · data = runtime, gitignored · external = outside code · attic = backup.
- May hold / may not hold:
  - Holds: `prompts/` · `sql/` · `seed/` · `packaging/` · `locales/`.
  - Not here: code · UI media · runtime.

## Check

- `zemory conform` accepts `backend/resources/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
