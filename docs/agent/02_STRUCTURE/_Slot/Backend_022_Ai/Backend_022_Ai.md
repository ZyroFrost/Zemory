---
id: Slot_22
aka: 03-22
name: ai
version: 5
path: backend/src/ai/
from: _Store/02_STRUCTURE/_Slot/Backend_022_Ai @v5 #69410bc869cd
---
# Backend_022_Ai ai — the AI layer: providers + adapters

- Role:
  - The AI layer: provider interface + adapters (local model / OpenAI / Anthropic). This is where the LLM client lives.
  - An AI model = `ai/` + weights in `data/models/` + prompts in `backend/resources/prompts/`.
- May hold / may not hold: Not here: the agent loop (→ `agents/`) · prompts (→ `resources/prompts/`) · weights (→ `data/models/`).

## Check

- `zemory conform` accepts `backend/src/ai/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
