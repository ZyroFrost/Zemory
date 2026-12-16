---
id: Slot_24
aka: 03-24
name: tools
version: 5
path: backend/src/tools/
from: _Store/02_STRUCTURE/_Slot/Backend_024_Tools @v5 #444f5dff3135
---
# Backend_024_Tools tools — tool definitions for an LLM to call

- Role:
  - DEFINES the tools an LLM/agent CALLS (tool calling / MCP): schema + binding + result shape. ONLY declaring + wiring.
  - EXECUTION is delegated to existing slots: `search/` · `integrations/` · `store/`.
  - `tools/` ≠ `scripts/` (dev/build/ops) ≠ `util/` (pure helpers) ≠ `plugins/` (third parties).
- May hold / may not hold: Not here: the execution logic.

## Check

- `zemory conform` accepts `backend/src/tools/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
