---
frame: Cons_Gate_10_ReadOnlySources
status: written
---
# Outside sources are read-only

## Sources

| Source | Kind | Server | Allowed way of reading |
|---|---|---|---|
| Transcripts of the hosts (Claude Code · Codex · Continue · LM Studio · Copilot · Gemini) | folder | — | read files only, incrementally (article 10); never edit or delete a host's file |
| Web chat (ChatGPT · Claude web · Copilot) | API | — | GET only, with the session the person signed in to in a separate browser window; no password is typed in (article 7) |
| Docs and code of the registered repos | folder | — | read only, to build the index and the graph (article 3, article 13) |
| The shared channel folder on Drive | folder | — | read other machines' blocks to append them to GM (article 16) |
| The global discovery servers (Syncthing protocol) | API | — | only publish and look up machine addresses; not one byte of data is sent (article 7) |

## Write exceptions
- The shared channel folder on Drive: only APPEND this machine's own encrypted blocks to the last segment (article 16). Owner: the person.
- A registered repo: `zemory init` · `zemory sync --standard` write the harness (`docs/agent/`, `AGENTS.md`, the hooks in `.claude/settings.json`)
  only when the person orders it for that very repo. Owner: the person who owns the repo.
- The agents' sign-in files (`~/.claude/.credentials.json`, the key `oauthAccount` of `~/.claude.json`, `~/.codex/auth.json`): written only
  when the person orders an account switch or has turned automatic switching on (`plan/42`); backed up first, written atomically, every
  other key kept. The hosts' transcripts stay read-only. Owner: the person.
