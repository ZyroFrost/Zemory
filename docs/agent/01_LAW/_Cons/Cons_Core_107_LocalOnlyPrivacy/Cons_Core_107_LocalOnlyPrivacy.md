---
id: Cons_107
aka: 01-7
name: local-only-privacy
version: 2
kind: content
---
# Cons_Core_107_LocalOnlyPrivacy Local-only + private by default.

**Local-only + private by default.** All data stays on the person's machine; nothing is transmitted anywhere except the **encrypted** bundle the person syncs on purpose. Credential-shaped content is redacted AT ingest (every way in: file, web). Passwords/2FA of a web platform are **never typed into zemory** (sign in on the real page, zemory only borrows the session). **Real data/PII is NEVER committed to git** — only code + docs; a sync bundle must be `.enc`. *(origin: plan 07 §4 §13 §14, plan 08, share.ts design)*

- **Machine check:** `no-data-in-git` · `git-history-secrets` · `memory-privacy` · precommit-guard
