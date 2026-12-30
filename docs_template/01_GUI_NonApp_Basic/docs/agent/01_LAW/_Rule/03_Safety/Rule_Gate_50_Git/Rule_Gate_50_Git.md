---
id: Rule_50
aka: 02-50
name: git
version: 27
kind: action
code: 03_Safety
checked: [Rule_Gate_44_RepoScope, Rule_Gate_21_WhatEntersGit, Rule_Gate_10_DestructiveOps]
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_50_Git @v27 #0475df48ca5f
---
# Rule_Gate_50_Git — Commit freely, push on command, never break history

## What
A local commit can be undone, so the agent commits without asking. A push cannot be undone, so it happens only on the requester's
command. History is never rewritten or destroyed without asking first.

## When
- Work is finished and ready to commit.
- About to push, force-push, rewrite history, delete a remote tag or branch, or discard uncommitted work.

## Do
1. Commit locally in the repo's commit style; no need to ask, and never leave finished work waiting for a question: what needs asking is the acts of Do 4 and deleting (`Rule_Gate_10_DestructiveOps`).
2. Push only when the request contains a push command. Work done ⇒ run the check, report, stop. One push command covers the whole
   batch in progress: a later fix the requester asks for in the same batch is pushed without asking again. A fault the agent finds by itself after a push is fixed and committed locally, and waits for a new push command.
3. Writing the changelog · committing · "it's done" is not a push command. Pushing is not how a fix takes effect on the running
   machine: a rebuild is enough.
4. Without asking first ⇒ no force-push · no rewriting pushed history · no deleting remote tags or branches · no `reset --hard` or
   `clean` over uncommitted work.
5. In another repo, commit only the paths this session wrote (`git commit --only <paths>`); what that repo's own session is
   editing stays for it.
6. One batch of work = one version number, given in the batch's last commit once the batch is checked; a fix in the middle of a batch gets no version number of its own.
   A deploy sends a build out as a push does ⇒ code that changed since the number was last set goes out under a new number, never the old one, and the reply names the number that runs.
7. A repo with no git remote (department repos are local by standard) ⇒ never mention push in a report and never ask about it; backup goes through zemory, not git.

## Example
- Situation: the agent fixed a total in a report, the tests are green, the requester says write the ledger and commit.
- ✗ Wrong: commit, then push to the remote because "done means push".
- ✓ Right: write the ledger, commit locally, report, stop; push only on a push command.

## Check
- The guard blocks `git push` without a command (flag `push`) and the history-breaking commands (flag `discard`); a push that is
  forced, mirrored or deletes a branch or tag on the remote needs `discard` as well as `push` (Do 2, 3, 4).
- A Basic set (no guard): the host's own permissions from `gate.json › native` — `git push` asks, a force-push is denied.
- The end-of-turn hook commits the session's own files locally whenever they differ from HEAD, however small (only the files the
  session wrote, plus the set copies of a store part it wrote, through the pre-commit check, never pushed), and says so in one
  line. A part of
  the HS store the session wrote brings its copies in every set (`docs/agent/…` · `.claude/skills/<name>` · its `installs`):
  assembling writes them through a shell, so the transcript never names them.
- Reply door: a line of the agent's own text that asks whether to commit (a question naming a commit, with no push, no
  delete and no commit hash on the line) is blocked at the next tool call, and at the end of the turn by the Stop hook, with
  this law, also when another law already blocked the end of that turn once. A line asking about a push or a delete passes:
  those do ask (Do 1).
- Guard hook `hook.cjs`: a `git commit` with `-a` (alone or bundled, `-am`) or `--all`, in this repo or another, is blocked:
  it sweeps in what another session is editing; `git commit --only <paths>` passes (Do 5). The guard's block of `git add -A`
  with no path named, of `git add .` and of a commit in another repo without `.allow-outside` holds the same step from the other side.
- Guard hook `hook_number.cjs`: a deploy script is blocked while code that ships changed after the commit that last set the number - run straight, under a wrapper,
  inside a scratch script or on another repo. A dry run, a check, a step back to an older build and a repo that holds no number pass. A push that carries
  code under the number its upstream has is refused by the same reading. The number stands in the version file (`package.json` · `pyproject.toml` · `Cargo.toml` · `build.gradle`,
  at the root or under `backend/` · `frontend/`) or in `__version__` of the Python package; a file `versionFile` of the committed `docs/.harness.json` names counts
  beside them, never in their place (Do 6).
- Stop hook: a turn that ran a deploy and ends with a reply that names no version number is blocked once with this law (Do 6).
- Stop hook: in a repo with no git remote, a reply that speaks of a push is blocked once with this law, unless the person's own
  words of the turn named a push (Do 7).

## Links
- Related: `Rule_Gate_10_DestructiveOps` — discarding work is destroying
- Implements: `Skill_App_Release` — version numbers and release
