---
id: Slot_34
aka: 03-34
name: logging
version: 5
path: backend/src/logging/
from: _Store/02_STRUCTURE/_Slot/Backend_034_Logging @v5 #86cab1a82f6a
---
# Backend_034_Logging logging — logger + observability

- Role:
  - LOGGER (level / format / sink) + observability (metrics / trace). For debugging/operations — not the audit trail.
  - Log file → `data/logs/` · APM/Sentry/Datadog → `integrations/`.
- May hold / may not hold: Not here: log files · APM clients · the audit trail (→ `audit/`).

## Check

- `zemory conform` accepts `backend/src/logging/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
