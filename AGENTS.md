# Zemory

> ⛔ **Is this repo open to WORK in, or only to LOOK SOMETHING UP?** The repo you are working for is another one ⇒ READ
> ONLY: edit, create, delete no file here; run no `zemory` command with its cwd here (commands that write, such as `init` ·
> `sync` · `reindex` · `archive` · `memory scan` · `hook`, write into this repo and into Global Memory). Another agent session
> may be at work in this repo. To borrow something ⇒ read it, then apply it in your own repo. A write here is really needed ⇒
> ask first.

This repo uses the zemory harness, system **APP** (it has running code: UI · server · CLI). Its laws · constitution · structure · procedures
are in `docs/agent/`, one folder per law and per slot; this file only shows the way.

**Language:** everything written for agents is English; answers to the person are in the person's language.

## Start of work
1. **No `docs/.harness.json` yet?** ⇒ ask first: is the project APP or NON-APP (never guess). APP ⇒
   `zemory init --kit 04`;
   then `zemory doctor` green. No `zemory` command ⇒ install it with one PowerShell command:
   `irm https://raw.githubusercontent.com/ZyroFrost/Zemory/main/backend/scripts/install.ps1 | iex` (set `$env:ZEMORY_DIR` before it — ask when the install folder is not
   known; Global Memory does not live in the install folder). The Code tab of Claude Desktop does not read the PowerShell
   profile ⇒ reopen the app after the install.
   - After init ⇒ write the constitution: every frame in `docs/agent/01_LAW/_Cons/` has a template `Cons.md`; rewrite it for
     this product (`status: written`) or set `status: n/a` with the reason. `zemory conform` stays red until all are written.
   - Then list once every law of `docs/agent/01_LAW/_Rule/Rule_*/` (full names) and ask: keep · change · drop. Dropping a law =
     `retired: true` in the header of its file, the folder and the number stay (`Rule_Gate_10_DestructiveOps`). No answer yet ⇒
     the defaults stay.
2. **The laws come to you, each kind its own way:**
   - the repo's written constitution and every law that no hook, gate or keyword reminder holds (`Core`): a new session reads
     them before anything else (the read-first guard names the exact list and blocks every call but Read, the closing answer of
     the turn included, until all are read); after every compaction they are put back word for word, or read again the same
     way when they are too long to be put back. The list stays short: a
     law leaves it once it has a hook, and `zemory conform` names it when it grows past its cap (`core-size`);
   - `Keys` (laws of judgement) remind with one line when a typed sentence holds the law's words;
   - `Gate` blocks at the moment the wrong thing is about to happen — the block carries the law's full name and path; read that
     law, then go on.
3. **Read `docs/agent/04_TODO.md`** and every written `Cons.md` before working.
4. **Look up when needed, not all of it:** laws `docs/agent/01_LAW/_Rule/` · constitution `docs/agent/01_LAW/_Cons/` ·
   structure `docs/agent/02_STRUCTURE/` (`INDEX.md`: the table of contents of the slots, written by the machine at sync, never edited by hand; slots in `_Slot/`) · history `zemory changelog search`
   (covers `docs/archive/` too) · design `zemory plan search "<area>"` before proposing or changing the design of an area. A
   thing that is not in `04_TODO`/`05_CHANGES` may still have existed — look in the archive before concluding.
5. The shared laws (`01_LAW/_Rule/`) are the floor of every repo; the repo's constitution (`01_LAW/_Cons/`) only tightens them,
   never loosens them.

## Open on a trigger — no trigger, do not open
Opening a skill = reading that whole file. The host loads skills by their `description`; this table is the fallback.

| Open when | Read |
|---|---|
| creating · renaming · moving a folder · adding a slot · `conform` reports a mismatch | `docs/agent/02_STRUCTURE/INDEX.md` + the slots concerned |
| asked which procedures the repo has · adding or removing a skill | `docs/agent/03_SKILLS/INDEX.md` |
| taking or updating logos, icons, shared interface assets | `.claude/skills/app-assets-pull/SKILL.md` |
| touching any surface of the app · adding or changing a background process | `.claude/skills/app-base/SKILL.md` |
| cross-filtering · a click on a chart filters the others · charts linked together · filtering as in PBI | `.claude/skills/app-cross-filter/SKILL.md` |
| exporting CSV or Excel · exporting a file · downloading a list | `.claude/skills/app-export/SKILL.md` |
| the Glass kind · frosted panels · theme colours · effects · shadows · blur | `.claude/skills/app-glass/SKILL.md` |
| about to push or package a build · picking the version number | `.claude/skills/app-release/SKILL.md` |
| a report page · a dashboard board · rebuilding a PBI report · the PBI White standard for an app · KPI cards · matrix tables · chart layout · a glossary table | `.claude/skills/app-report/SKILL.md` |
| putting on the frame · using the shared frame · moving to a newer frame · pinning the frame · the page area · a frame fault | `.claude/skills/app-shell-use/SKILL.md` |
| the Sneat kind · the Sneat frame · the Sneat template · a menu per app · the launcher home page | `.claude/skills/app-sneat/SKILL.md` |
| the Sneat-Glass kind · the filter bar · page filters · the frame that stays put · dialog sizes · wide layout · compact layout | `.claude/skills/app-sneat-glass/SKILL.md` |
| creating or changing a table, column, key or view of a database | `.claude/skills/db-base/SKILL.md` |
| READING `.xlsx .xls .docx .pptx .pdf` | `.claude/skills/doc-read-office/SKILL.md` |
| EDITING / CREATING a Word file `.docx` | `.claude/skills/doc-write-docx/SKILL.md` |
| WRITING text a person will read (report · email · content · a document handed over) | `.claude/skills/doc-write-style/SKILL.md` |
| a full audit is asked for ("audit everything", "check it all") | `.claude/skills/harness-audit/SKILL.md` |
| measuring how closely the repo follows the standard | `.claude/skills/harness-conform/SKILL.md` |
| a request is not clear enough to be done right | `.claude/skills/harness-grill/SKILL.md` |
| `zemory validate` says a plan is over its cap · asked to trim a plan | `.claude/skills/harness-plan-trim/SKILL.md` |
| the repo is off the standard and has to be brought back | `.claude/skills/harness-reconcile/SKILL.md` |
| renaming a repo · moving a repo folder somewhere else · zemory project move | `.claude/skills/harness-repo-move/SKILL.md` |
| reshaping a repo onto a standard set · applying the standard · moving a repo to a set · sync --standard | `.claude/skills/harness-reshape/SKILL.md` |
| an approved change of a law, a constitution frame or a machine check | `.claude/skills/harness-rule-gate/SKILL.md` |
| asked to write things down · writing the ledgers · closing the session · about to change session | `.claude/skills/harness-session-close/SKILL.md` |
| the first message of a session (the hook reminds by itself) · asked to continue · to read the docs · to get to work | `.claude/skills/harness-session-open/SKILL.md` |
| about to call something DONE · adding a storage, index or secret layer · handing over to another machine | `.claude/skills/harness-sync-path/SKILL.md` |

## The repo's own triggers

| Open when | Read |
|---|---|
| **touching any surface of zemory's own app · adding or changing a background process** | `.claude/skills/app-design/SKILL.md` |
| moving a machine between native and Docker · reinstalling zemory · a shortcut or command that opens the old install | `.claude/skills/install-switch/SKILL.md` |
| screen ratio · screen size · scaling to the screen · upright screens · ultra-wide screens · responsive | `.claude/skills/app-screens/SKILL.md` |
| a phone app · Android · iOS · APK · Capacitor · packaging an APK | `.claude/skills/app-mobile/SKILL.md` |
| finding a fault · fixing a fault · debugging · a wrong result · something does not run · a red test | `.claude/skills/dev-debug/SKILL.md` |
| a background run · a long run · a heartbeat · a run that hangs · a run over night · detaching a run from the session | `.claude/skills/dev-long-run/SKILL.md` |
| drawing a diagram for people (architecture · data flow · table diagram · docs_visual) | `.claude/skills/doc-diagram/SKILL.md` |
| about to send a message to another session · writing to another repo · a letter arrived · answering a letter · zemory msg | `.claude/skills/harness-message/SKILL.md` |
