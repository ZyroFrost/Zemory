---
id: Cons_114
aka: 01-14
name: secrets-in-tree
version: 2
kind: content
---
# Cons_Core_114_SecretsInTree Secrets live INSIDE the repo tree — "outside git" is NOT "outside the repo".

**Secrets live INSIDE the repo tree — "outside git" is NOT "outside the repo".** The key (`share.key`) · `.env` · the vault · registers · browser profiles are in `<repo>/data/` (the folder of THIS MACHINE, it goes nowhere; the standard slot for secrets: `data/secrets/`); the **memory** (`global_memory.db` + `channel/` + `files/`) is in `<repo>/global-memory/` (what travels to the other machine through the channel — `plan/25 §1`). Neither is **scattered over the system drive**; the ONLY exception is `~/.zemory/location.json` — the pointer that says where the memory is (kept beside the memory it would be a circle), and it holds NO secret. Inside the repo does NOT mean it may travel with the repo: forbidden are **① git** (`.gitignore` + the gate `no-data-in-git` watch) · **② every online/cloud source** — including the *machine backup* channel of a sync program, not only the channels we start ourselves (measured: a computer-backup feature of a cloud drive swept both `global_memory.db` and `share.key` into the cloud in the CLEAR) · **③ pushing to a VM/target machine** at deploy (carry CODE; a person carries the key by hand). — *What decides safety is **gitignore + the sync scope**, NOT where the folder is. Reading "keep it out of git" as "keep it out of the repo" creates secret folders lost outside the standard, while leaving the memory inside a synced area really corrupts it. Shipped as a suggested article in the templates.*

- **Machine check:** the secret branch of the guard · precommit · `doctor` › home (`~/.zemory` holds only `location.json`)
