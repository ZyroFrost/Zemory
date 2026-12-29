---
frame: Cons_Gate_11_WriteBoundary
status: written
---
# The write boundary

## May write to
- `global-memory/global_memory.db` — adding sessions and messages, rebuilding the derived layers; every write goes through the write queue (`jobs/writeturn.ts`,
  article 18).
- The machine's `data/` — automatic backups, model cache, logs, channel state (article 14).
- `~/.zemory/location.json` — only the pointer that says where GM is (article 14).
- The shared channel folder on Drive — appending encrypted blocks (article 16); unreadable bytes after the last block are copied to the machine's
  `channel-quarantine/` before they are cut (`memory/channel-tail.ts`).
- `data/state/accounts/` — the register of agent accounts and the usage log (append-only); `_ConfigVault/zemory/credentials/accounts/` —
  the token of each account (`plan/42`).
- `Workspace\Personal\<group>\<repo>` of a personal repo that is not on GitHub: files received from the person's other machine, over the
  zemory channel (`plan/24` §9.12).

## Structure changes only through
The migration functions of `backend/src/memory/db.ts`, run when GM is opened; tables are never changed by hand.

## Runs only on command
`zemory memory forget` · `zemory memory redact` · `zemory memory sync --compact` · `zemory memory sync --prune-host --apply` ·
`zemory init` and `zemory sync --standard --apply` on a repo · every delete that has the flag `.allow-delete`.
