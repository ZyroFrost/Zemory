---
id: Cons_120
aka: 01-20
name: os-path-separator
version: 2
kind: content
---
# Cons_Core_120_OsPathSeparator The separator of the docs index follows the OS.

**The separator of the docs index follows the OS** (`docs\agent\04_TODO.md` on Windows); every lookup builds its path with `join`, never by gluing
strings with `/`. *(origin: a shared law HS retired and handed to the constitution of the repo that carries the tool)*

- **Machine check:** `docs-index-separator.test`
