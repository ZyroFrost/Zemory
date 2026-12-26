---
frame: Cons_Gate_14_Access
status: written
---
# Access and security

## Who uses it
One person, the owner of the machine — full rights on their own GM. The agents on the machine — read through the CLI and MCP; write into the harness as the guard allows.

## Guarded at
The host's PreToolUse guard (`Rule_Gate_55_ZemoryHookGuard`) and pre-commit · blocks by default for `protected`, the secret files in the table below
and delete commands.

## Secrets (names)

| Name | File | Use |
|---|---|---|
| share.key | `share.key` | the key that encrypts and decrypts the GM blocks sent between machines; in the machine's `data/` (or `share/`), never in git |
| Encrypted blocks | `*.enc` | encrypted GM on its way and in the shared channel folder |
| GM | `global_memory*.db` | Global Memory, holding the content of every chat session |
| ZEMORY_SHARE_KEY | — (an environment variable of the machine) | stands in for the file share.key when there is no file |
| Agent account tokens | `_ConfigVault/zemory/credentials/accounts/*/*` | the sign-in of each Claude Code · Codex · Z.AI account (`plan/42`); never in git, GM, the shared channel or another machine |

## Personal data
The content of chat sessions — encrypted with AES-256-GCM when it leaves the machine — the key is share.key in the machine's `data/`. Anything shaped like a password or token is redacted
at the moment of capture (article 7).

## Network scope
This machine only: the daemon and MCP listen on `127.0.0.1`. What goes out: the link between paired machines (encrypted data) · the global
discovery servers (addresses only) · the shared channel folder on Drive (encrypted blocks) · the usage and OAuth endpoints of the agent services (Anthropic
`/api/oauth/usage` · `/api/oauth/profile` · token refresh; OpenAI for Codex `chatgpt.com/backend-api/wham/usage`; Z.AI
`/api/monitor/usage/*`) — only with that account's own token,
at a capped rate (`plan/42`). Never a MODEL endpoint (article 6).
