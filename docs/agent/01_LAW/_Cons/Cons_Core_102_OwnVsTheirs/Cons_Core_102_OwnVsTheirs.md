---
id: Cons_102
aka: 01-2
name: own-vs-theirs
version: 2
kind: content
---
# Cons_Core_102_OwnVsTheirs The border between "ours" and "theirs".

**The border between "ours" and "theirs".** `backend/src/` = 100% our own code, one voice. A public engine/lib/model = called through a dependency or adapter (`external/` when a repo is cloned) — **other people's source is NEVER pasted into the backend**. Model weights are **downloaded/cached at run time, NEVER committed to the repo**; a new dependency or model has its licence checked (compatible with Apache-2.0) before it is added. *(origin: build plan §2.2, §7)*

- **Machine check:** `license-gate.test` · `no-data-in-git.test`
