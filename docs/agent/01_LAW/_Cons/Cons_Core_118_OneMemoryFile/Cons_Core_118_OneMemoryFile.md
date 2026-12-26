---
id: Cons_118
aka: 01-18
name: one-memory-file
version: 2
kind: content
---
# Cons_Core_118_OneMemoryFile GM = EXACTLY ONE FILE `global_memory.db`.

**GM = EXACTLY ONE FILE `global_memory.db`.** The GM folder (`global-memory/`) holds only `global_memory.db` and the two side files SQLite makes for it (`-wal` · `-shm`).
    - **Nothing else lies in the GM folder:** no sub-folder · no channel copy/encrypted blocks (`channel/`) · no loose attachments (`files/`) · no backup · no index or state file kept apart. Every layer of the RAG set (original messages · vectors · FTS · digests · attachments) lives INSIDE the db file.
    - **Sync between machines = writing STRAIGHT into that db file through the write queue** (FIFO: the machine that sent first writes first, `jobs/writeturn.ts`). The encrypted blocks on the wire are a TRANSPORT form — made from the db, appended into the db once received, then dropped; never kept as a second copy beside GM. The shared channel (the Drive folder) is a meeting place, not a part of GM.
    - **The machine's data** (backups · models · logs · channel state) belongs to the machine's `data/`, not to the GM folder; in the Docker install all of it lies on the host's drive, never copied a second time.
    - **The check:** list the GM folder ⇒ only `global_memory.db` (+ `-wal`/`-shm`). Any other entry ⇒ a breach.
    - It replaces the clause "`global_memory.db` + `channel/` + `files/`" of article 14 and the clause "sequence of segments" of article 16 where they speak of what the GM folder holds; the original idea of article 16 (one logical GM · carries the whole RAG set · writing is appending · a queue) stands.

- **Machine check:** guard: `global-memory` in `protected` (an agent writes or copies nothing into the GM folder) · `rule-gates ⑬` (a ratchet on the places in code that put a path into the GM folder besides the db: `channel/` · `files/` → 0 as in `plan/24 §13`)
