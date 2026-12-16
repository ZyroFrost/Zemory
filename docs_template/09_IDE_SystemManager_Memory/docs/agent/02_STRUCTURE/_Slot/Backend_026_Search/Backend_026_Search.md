---
id: Slot_26
aka: 03-26
name: search
version: 4
path: backend/src/search/
from: _Store/02_STRUCTURE/_Slot/Backend_026_Search @v4 #4d1066c398f2
---
# Backend_026_Search search — index & retrieval

- Vai trò:
  - INDEX & retrieval (FTS / vector / Elastic): build index + query / rank / rerank.
  - App có domain search riêng → gói trong domain đó (domain-first).
  - Là một nơi THỰC THI cho tool LLM gọi.

## Check

- `zemory conform` accepts `backend/src/search/` in an app repo; a folder of code that no slot takes is red (`off-standard-dir`).
- What goes inside, by the rules above, is judged by the owner.
