---
id: Slot_180
name: worktrees
version: 2
path: data/worktrees/
checked: [Claude_088_Claude, Data_094_Data, Data_096_Cache, Data_099_Tmp, Workspaces_169_Workspaces]
from: _Store/02_STRUCTURE/_Slot/Data_180_Worktrees @v2 #141300fbaac1
---
# Data_180_Worktrees worktrees — the checkouts a piece of work is done in, beside the main one

## Role

Whole checkouts of this repo (`git worktree`), each on a branch of its own. A piece of work is made, run and tested there while
the main checkout keeps running what is in force. The tool that needs one makes it, and it goes once its branch is merged or
given up. Gitignored, on the machine that made it.

- Not `Data_094_Data`: that is the parent of every machine-local runtime folder; this child holds checkouts git keeps a list of,
  so git makes and removes them, never a copy or a delete of a folder.
- Not `Data_096_Cache`: a cache is rebuilt on demand; work that is not merged yet stands here and nowhere else.
- Not `Data_099_Tmp`: a temporary file may be deleted at any time; a checkout is looked at first, for it may hold changes nobody
  committed.
- Not `Claude_088_Claude`: that folder is only the copy zemory writes for one host, and nobody puts work there. A checkout a host
  would make there by default is made here instead (`git worktree add`), then entered.
- Not `Workspaces_169_Workspaces`: that folder holds what an app produces for its owner; this one holds the repo itself, and nothing
  is lost with it once the branch is merged.

## Inside

```
data/worktrees/
└── <kind>-<work>/     one whole checkout on the branch <kind>/<work>
```

- Kind of file: whole checkouts of this repo, nothing else.
- A folder is named as its branch, with `/` written `-`: the branch `law/read-structure` stands in `law-read-structure/`.
- A folder is made when a piece of work opens, never before.
- Never inside: a checkout made only to build and gone when the build ends, notes and drafts (→ `Data_099_Tmp`) · logs of a run
  (→ `Data_098_Logs`).

## Rules

- Made by `git worktree add`, through the command of the tool that needs it (`zemory gates open <work>`); never in the system's
  temp folder, where a clean-up takes work nobody committed.
- What was made here reaches the main checkout by a merge of its branch, never by copying files over.
- Removed by `git worktree remove` once the branch is merged or given up. A checkout that still holds changes nobody committed is
  shown to the person first (`Rule_Gate_10_DestructiveOps`).

## Example

`zemory gates open read-structure` makes `data/worktrees/law-read-structure/` on the branch `law/read-structure`. The law is
written, committed and handed in there; the review merges the branch, and the app removes the folder an hour later.

## Check

- `git check-ignore data/worktrees` answers yes: the repo ignores `data/` as a whole (slot `Root_085_Gitignore`).
- `git worktree list` names every folder here; a folder it does not name is a leftover, judged by the owner.
