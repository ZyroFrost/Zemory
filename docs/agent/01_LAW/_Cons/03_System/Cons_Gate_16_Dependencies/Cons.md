---
frame: Cons_Gate_16_Dependencies
status: written
---
# Dependencies and environment

## Required
- Node.js `>=20.11 <25` — `engines` in `package.json`.
- SQLite through `better-sqlite3` + `sqlite-vec` — GM is one SQLite file (article 18).
- The embedding model EmbeddingGemma through `@huggingface/transformers`, run locally — without it recall falls back to FTS (article 9).
- Windows is the main platform; the Docker build on WSL is the second way to install (skill `install-switch`).

## No source code
Google Drive for desktop (the shared channel folder) — when it breaks, the machines still reach each other over P2P; Drive is only the fallback.

## Shared environment
Two paired machines (laptop · PC) — measure the daemon version (`/ping`) and the connection state before measuring sync; the two clocks must agree
(`w32tm /stripchart`) before times are compared.

## Old system
The file harness (six numbered files in `docs/agent/`) — read only, for comparison, in `docs/archive/file-harness-2026-11-22/`; kept until
every repo has moved to the folder harness.
