---
frame: Cons_Gate_12_SourceOfTruth
status: written
---
# The source of truth

## Origin
- Curated docs (laws · plans · the work ledger · changelog): the `.md` file (article 3).
- Memory by session: the host's original transcript; inside GM, the tables `sessions`/`messages` (article 3).
- The shared parts of the harness: HS (`docs_template/_Store`); the copy in each repo is assembled from HS.

## When they disagree
- The `.md` file wins over the doc index in GM, because the index can be rebuilt from the file (article 3).
- Each machine's local GM wins over the shared channel folder, because the channel is only a meeting place (article 16).
- HS wins over the copy assembled in a repo, except the parts the repo declares its own (`Rule_Gate_83_HarnessFromStore`).

## Derived (never edited by hand)
FTS · vectors · digests · doc index · graph · `02_STRUCTURE/INDEX.md` — rebuilt with `zemory reindex` · `zemory memory embed --all` ·
`zemory sync`; the graph rebuilds itself from the files every time `zemory graph` is called.

## Must match
The number of sessions and messages in the GM of two paired machines, compared by message uuid (the drill in `plan/24 §6 ⑦`).

## Definitions

| Term | Meaning | Identifier |
|---|---|---|
| GM (Global Memory) | the shared memory of every agent on every machine | the file `global_memory.db` |
| HS (harness store) | the store of standard harness parts every repo is assembled from | `docs_template/_Store` |
| Block | the encrypted package that carries GM between two machines | `p2pdb` buildOutgoing · inboxPut |
| Shared channel | the Drive folder where the machines meet | `G:/My Drive/Global Memory` (setting `driveDir`) |
