# <PROJECT>

> ⛔ **Is this repo open to WORK in, or only to LOOK SOMETHING UP?** The repo you are working for is another one ⇒ READ
> ONLY: edit, create, delete no file here, run no command that writes with its cwd here. Another agent session may be at work
> in this repo. To borrow something ⇒ read it, then apply it in your own repo. A write here is really needed ⇒ ask first.

This repo uses the zemory harness at tier **Basic** (zemory is not installed), system **NON-APP**: a product / asset — the agent reads · looks up · pulls · fills in · exports FILES (BI/report · data · docs-only · design), develops no app; it has no UI laws. Its
laws · constitution · structure · procedures are in `docs/agent/`, one folder per law and per slot; this file only shows the way.

**Language:** everything written for agents is English; answers to the person are in the person's language.

## Start of work
1. **Read before the first write of the session, and again after every compaction** — at tier Basic nothing puts the laws into
   the session by itself:
   - every law file `docs/agent/01_LAW/_Rule/*/Rule_*/Rule_*.md` (the English one; skip `.vi.md`) — `Keys` are laws of
     judgement, most `Gate` laws have no machine check at this tier;
   - `docs/agent/04_TODO.md` and every written `docs/agent/01_LAW/_Cons/*/*/Cons.md`.
2. **The safety net of tier Basic** — runs on bare Windows, no Node, Git or zemory needed:
   - the host's own permissions in `.claude/settings.json` (`permissions.ask` · `deny`): `git push` asks · force-push is
     blocked · recursive delete, `Remove-Item`, `git reset --hard`, `git clean` ask;
   - `.claude/hooks/guard.ps1` (Windows PowerShell 5.1): writing a file outside the project ⇒ the host asks the person
     (`Rule_Gate_44_RepoScope`) · writing a secret value into a code file git tracks ⇒ blocked (`Rule_Gate_21_WhatEntersGit`).
   - The net only catches what slips; the words of the law decide (`Rule_Gate_61_HookSafetyNet`). The permission lines are the
     repo's: add · remove · turn `ask` ↔ `deny`. After editing `.claude/settings.json` ⇒ reopen the session so the host loads it.
3. **`zemory` commands named in laws and skills** (`conform` · `validate` · `memory search` · `changelog search` · `plan search` ·
   `tidy` · `sync` …) run only at tier Memory. At tier Basic, a step that needs one ⇒ skip it and say in the answer which step was
   skipped; measure by reading the files instead. The structure check in place of `zemory conform`:
   `python .claude/skills/harness-structure/scripts/check_structure.py`.
4. **Setting the repo up the first time:**
   - write the constitution: every frame in `docs/agent/01_LAW/_Cons/` has a template `Cons.md`; rewrite it for this product
     (`status: written`) or set `status: n/a` with the reason;
   - list once every law of `docs/agent/01_LAW/_Rule/Rule_*/` (full names) and ask: keep · change · drop. Dropping a law =
     `retired: true` in the header of its file, the folder and the number stay (`Rule_Gate_10_DestructiveOps`). No answer yet ⇒
     the defaults stay.
5. **Look up when needed, not all of it:** structure `docs/agent/02_STRUCTURE/` (`INDEX.md`: the table of contents of the slots, written by the machine at sync, never edited by hand; slots in
   `_Slot/`) · design `docs/plan/` · history `docs/agent/05_CHANGES.md` and `docs/archive/`. A thing that is not in
   `04_TODO`/`05_CHANGES` may still have existed — look in the archive before concluding.
6. The shared laws (`01_LAW/_Rule/`) are the floor of every repo; the repo's constitution (`01_LAW/_Cons/`) only tightens them,
   never loosens them.
7. **Moving up to tier Memory** (Global Memory + the whole guard, the laws put into the session by themselves): install zemory
   with one PowerShell command `irm https://raw.githubusercontent.com/ZyroFrost/Zemory/main/backend/scripts/install.ps1 | iex` (set `$env:ZEMORY_DIR` before it), then
   `zemory init --kit 02` or `zemory init --kit 03`. The tree `docs/agent/` stays as it is.

## Open on a trigger — no trigger, do not open
Opening a skill = reading that whole file. The host loads skills by their `description`; this table is the fallback.

| Open when | Read |
|---|---|
| creating · renaming · moving a folder · asked "where does this go" · `conform` reports a mismatch | `docs/agent/02_STRUCTURE/INDEX.md` + the slots concerned |
| asked which procedures the repo has · adding or removing a skill | `docs/agent/03_SKILLS/INDEX.md` |
| building · fixing a report, dashboard, measure, visual | `.claude/skills/pbi-base/SKILL.md` |
| READING `.xlsx .xls .docx .pptx .pdf` | `.claude/skills/doc-read-office/SKILL.md` |
| EDITING / CREATING a Word file `.docx` | `.claude/skills/doc-write-docx/SKILL.md` |
| WRITING text a person will read (report · email · content · a document handed over) | `.claude/skills/doc-write-style/SKILL.md` |
| a full audit is asked for ("audit everything", "check it all") | `.claude/skills/harness-audit/SKILL.md` |
| measuring how closely the repo follows the standard | `.claude/skills/harness-conform/SKILL.md` |
| a request is not clear enough to be done right | `.claude/skills/harness-grill/SKILL.md` |
| `zemory validate` says a plan is over its cap · asked to trim a plan | `.claude/skills/harness-plan-trim/SKILL.md` |
| the repo is off the standard and has to be brought back | `.claude/skills/harness-reconcile/SKILL.md` |
| asked to write things down · writing the ledgers · closing the session · about to change session | `.claude/skills/harness-session-close/SKILL.md` |
| placing · creating · moving a file · asked "where does it go" | `.claude/skills/harness-structure/SKILL.md` |
| about to call something DONE · adding a storage, index or secret layer · handing over to another machine | `.claude/skills/harness-sync-path/SKILL.md` |
| filling numbers into a template → exporting the deliverable | `.claude/skills/task-fill/SKILL.md` |
| pulling data from its source | `.claude/skills/task-pull/SKILL.md` |
| sending a deliverable to its destination (BI · Drive · SharePoint) | `.claude/skills/task-upload/SKILL.md` |
| renaming a repo · moving a repo folder somewhere else · zemory project move | `.claude/skills/harness-repo-move/SKILL.md` |
| the first message of a session (the hook reminds by itself) · asked to continue · to read the docs · to get to work | `.claude/skills/harness-session-open/SKILL.md` |
| drawing a diagram for people (architecture · data flow · table diagram · docs_visual) | `.claude/skills/doc-diagram/SKILL.md` |
| about to send a message to another session · writing to another repo · a letter arrived · answering a letter · zemory msg | `.claude/skills/harness-message/SKILL.md` |
