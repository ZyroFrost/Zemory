---
id: Slot_26
aka: 03-26
name: search
version: 5
path: backend/src/search/
from: _Store/02_STRUCTURE/_Slot/Backend_026_Search @v5 #7a7a56f9334e
---
# Backend_026_Search search — index & retrieval

- Role:
  - INDEX & retrieval (FTS / vector / Elastic): build index + query / rank / rerank.
  - An app with a search domain of its own → wrapped inside that domain (domain-first).
  - One of the places that EXECUTE what an LLM tool calls.

## Check

- `zemory conform` accepts `backend/src/search/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
