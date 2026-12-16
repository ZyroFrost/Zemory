---
id: Slot_13
aka: 03-13
name: commands
version: 5
path: backend/src/commands/
from: _Store/02_STRUCTURE/_Slot/Backend_013_Commands @v5 #250d80d6eb0a
---
# Backend_013_Commands commands — CLI commands

- Role:
  - CLI commands, when the app is a CLI.
  - A thin surface for the CLI: only wires into the domain, holds no business logic.
- May hold / may not hold: Not here: business logic.
- Naming: One file per verb.

## Check

- `zemory conform` accepts `backend/src/commands/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
