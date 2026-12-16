---
id: Slot_28
aka: 03-28
name: jobs
version: 5
path: backend/src/jobs/
from: _Store/02_STRUCTURE/_Slot/Backend_028_Jobs @v5 #72a09bf3324e
---
# Backend_028_Jobs jobs — background jobs / cron / queue

- Role:
  - Background jobs / cron / queue / scheduled tasks.
  - The write-gate / advisory lock that stops the daemon and the CLI writing the DB at once lives here — the write coordination goes with the scheduler.

## Check

- `zemory conform` accepts `backend/src/jobs/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
