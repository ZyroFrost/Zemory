---
id: Slot_79
aka: 03-79
name: attic
version: 4
path: attic/
from: _Store/02_STRUCTURE/_Slot/Attic_079_Attic @v4 #1e97587dd29f
---
# Attic_079_Attic attic — backup / rollback

- Role:
  - Backup: old sources / removed code + a SNAPSHOT of the good copy BEFORE a deploy / self-update (rollback). NON-APP repo: old copies of a deliverable / a snapshot BEFORE publishing. Tracked.
  - Manual deploy: back the old copy on the target machine up here before overwriting it. `update/` works with this slot.
  - One of the 6 kinds of non-code (attic = backup).

## Check

- Nothing is checked inside: `attic/` keeps rollback copies and frozen snapshots as they were.
- What is kept and for how long is judged by the owner.
