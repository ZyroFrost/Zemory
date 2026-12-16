---
id: Slot_31
aka: 03-31
name: auth
version: 5
path: backend/src/auth/
from: _Store/02_STRUCTURE/_Slot/Backend_031_Auth @v5 #89e748c42e7e
---
# Backend_031_Auth auth — authentication + authorization

- Role:
  - Authentication (WHO: login / jwt / oauth / session) + authorization (WHAT IS ALLOWED: roles / permissions / policies).
  - Permissions are a concern of their own: roles/permissions are defined in `auth/` · ENFORCED (guard) in `middleware/` · role data (account→role) in `store/` · policy files the operator edits in `config/`.
  - An app with several accounts / several roles → REQUIRED; a single-person/local app → write down that it has no permissions.
- May hold / may not hold: Not here: the enforcing guard (→ `middleware/`).

## Check

- `zemory conform` accepts `backend/src/auth/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
