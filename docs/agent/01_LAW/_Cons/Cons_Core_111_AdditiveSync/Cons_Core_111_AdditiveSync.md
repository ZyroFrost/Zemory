---
id: Cons_111
aka: 01-11
name: additive-sync
version: 2
kind: content
---
# Cons_Core_111_AdditiveSync Sync across machines = ADDITIVE, provenance NEVER MIXED.

**Sync across machines = ADDITIVE, provenance NEVER MIXED.** A merge only adds, never overwrites; each session keeps its original `host`/`origin`/`source` — the scope picker only *filters*, it does NOT change or merge sources and does NOT delete (deleting goes through an explicit `forget` with a dry run + backup). The live DB is never placed in a cloud-sync folder (WAL corruption). *(origin: plan 08 §1 §5, plan 02 §0, relocate design)*

- **Machine check:** `cloudguard.test` · the `sync-*`/`vector-ship` group
