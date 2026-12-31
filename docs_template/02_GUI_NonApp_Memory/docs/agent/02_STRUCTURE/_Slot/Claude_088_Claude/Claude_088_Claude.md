---
id: Slot_88
aka: 03-88
name: .claude
version: 5
path: .claude/
from: _Store/02_STRUCTURE/_Slot/Claude_088_Claude @v5 #7e5cd3e42b47
---
# Claude_088_Claude .claude — the copy zemory writes for one host

- Role: the folder one host (Claude Code) reads by default, left at the root. It is only a copy zemory writes from the repo's own
  sources: the host's settings with zemory's checks wired in, the host build of each skill (`skills/`), the agents built from
  their templates. It is never the main version of anything, and nobody writes it by hand, in the repo that keeps HS too
  (`Rule_Gate_83_HarnessFromStore` Do 10). A skill is written at its source in `03_SKILLS`; a checkout beside the main one goes
  in `Data_180_Worktrees`. `*.local.json` → gitignore.

## Check

- `zemory gates` reds a `.claude/settings.json` that does not wire zemory's checks, and `zemory conform` reds a host copy of a skill edited here (`harness-edited-here`).
- The guard blocks every Write, Edit and shell write inside the repo's `.claude` (`Rule_Gate_83_HarnessFromStore`).
