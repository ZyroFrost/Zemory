---
id: Slot_34
aka: 03-34
name: logging
version: 4
path: backend/src/logging/
---
# Backend_034_Logging logging — logger + observability

- Vai trò:
  - LOGGER (level / format / sink) + observability (metrics / trace). Là debug/vận hành — khác audit trail.
  - Log file → `data/logs/` · APM/Sentry/Datadog → `integrations/`.
- Được chứa / không chứa: Không chứa: log file · client APM · audit trail (→ `audit/`).

## Check

- `zemory conform` accepts `backend/src/logging/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
