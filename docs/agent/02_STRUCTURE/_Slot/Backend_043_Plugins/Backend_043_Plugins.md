---
id: Slot_43
aka: 03-43
name: plugins
version: 5
path: backend/src/plugins/
from: _Store/02_STRUCTURE/_Slot/Backend_043_Plugins @v5 #aff83c1b46a4
---
# Backend_043_Plugins plugins — extension points for third parties

- Role: Extension points for THIRD PARTIES (the host loads them in). Not `modules/` (our own features).
- May hold / may not hold: Not here: our own features (→ `modules/`).

## Check

- `zemory conform` accepts `backend/src/plugins/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
