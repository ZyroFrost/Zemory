---
id: Slot_122
aka: 03-122
name: queries
version: 5
path: queries/
from: _Store/02_STRUCTURE/_Slot/Queries_122_Queries @v5 #2fb7498c170c
---
# Queries_122_Queries queries — shared named SQL/DAX/M

- Role:
  - Named SQL / DAX / M, called by name — never scattered inline (mirrors `store/queries.*` of an APP repo).
  - A check query SEVERAL cases share → `queries/check_*.sql` (the exception to one case, one folder).
  - Must compute exactly as the data dictionary says; a difference found ⇒ REPORT it, never fix it on your own.
- May hold / may not hold: Not here: a query only one case uses (→ `tasks/<case>/check_*.sql`).

## Check

- A query in `queries/` that only one case uses is red (`shared-slot-case-file`); it goes to `tasks/<case>/check_*.sql`.
- That a query computes what the data dictionary says is judged by the owner.
