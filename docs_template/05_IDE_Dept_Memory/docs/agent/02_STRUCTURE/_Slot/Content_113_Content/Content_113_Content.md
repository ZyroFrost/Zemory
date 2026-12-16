---
id: Slot_113
aka: 03-113
name: content
version: 5
path: content/
from: _Store/02_STRUCTURE/_Slot/Content_113_Content @v5 #31ea74c388c2
---
# Content_113_Content content — docs-only deliverable

- Role:
  - ◆ Docs-only: `.md`/`.mdx` content is the main product.
  - Deliverable ◆ — a NON-APP repo needs at least one deliverable folder among `reports/` | `models/` | `content/` | `design/`, chosen by the kind of project.
  - An INVESTIGATION-heavy repo (the deliverable is the case files): the findings live in `tasks/<case>/`; `content/` keeps exactly `README.md` = the case INDEX (a lookup table: case · state · topic) — the quick place to see which cases exist.
- May hold / may not hold: Not here: the findings of a case (→ `tasks/<case>/`).

## Check

- `content/README.md` that does not match `tasks/` (a case missing, a row with no case, a status the spec contradicts) is red (`case-index`).
- The content itself is judged by the owner.
