---
id: Slot_14
aka: 03-14
name: middleware
version: 5
path: backend/src/middleware/
from: _Store/02_STRUCTURE/_Slot/Backend_014_Middleware @v5 #997a333aa2c5
---
# Backend_014_Middleware middleware — the request pipeline

- Role:
  - The request pipeline: guard / cors / log / rate-limit.
  - Where permissions are ENFORCED (guard); roles/permissions are defined in `auth/`. Keep the two clearly apart.
- May hold / may not hold: Not here: definitions of roles/permissions (→ `auth/`).

## Check

- `zemory conform` accepts `backend/src/middleware/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
