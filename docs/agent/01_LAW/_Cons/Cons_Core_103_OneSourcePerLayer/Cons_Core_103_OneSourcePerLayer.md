---
id: Cons_103
aka: 01-3
name: one-source-per-layer
version: 2
kind: content
---
# Cons_Core_103_OneSourcePerLayer Each layer of data has EXACTLY ONE source; every index is a DERIVED lens.

**Each layer of data has EXACTLY ONE source; every index is a DERIVED lens.** Curated docs (rules/plan/TODO/changelog): **the `.md` FILE is the SOURCE** — agents write and edit freely, FOLLOWING the harness standard; the doc/section/changelog tables of the DB are only a **derived INDEX** for search and can be rebuilt from the file (**file wins**). Episodic: the host's original transcript is the source; `sessions/messages` + FTS + vectors + digests are derived — **they can be thrown away and rebuilt at any time**. The consequence never moves: **optimising or intervening happens ONLY in the derived layers — the original `sessions`/`messages` are NEVER deleted or edited**; no second store is created, no auto-summary becomes a second source. *(AMENDED, the person's decision — the old clause "the DB is the source of curated docs, the .md is a mirror" is repealed: zemory fixes only the folder STRUCTURE + the shared RULES + the HARNESS SET; the agent writes docs by the standard. Origin: build plan §2.3 §5, plan 02 §0 — the curated part is superseded; see the changelog.)*

- **Machine check:** `rule-gates ①` (a ratchet on the places that DELETE/UPDATE messages/sessions)
