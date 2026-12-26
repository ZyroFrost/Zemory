---
frame: Cons_Gate_13_Architecture
status: written
---
# Architecture

## Layers
Capture (`memory/adapters`, hooks) → GM (`memory/db.ts` through the write queue) → derived layers (FTS · vectors · graph · digests) → surfaces
(CLI · HTTP daemon · MCP · UI)

## Not to be crossed
- The capture layer calls no model, embeds no vector, makes no network call (article 10, `rule-gates ⑪`).
- No layer of `backend/src` calls a model endpoint (article 6, `rule-gates ⑩`).
- A surface never writes straight into GM: every write goes through the write queue (article 18).
- A derived layer never becomes a source: it does not write back into `messages`/`sessions` (article 3, `rule-gates ①`).
