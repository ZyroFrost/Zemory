---
id: Skill_Harness_SessionClose
aka: session-close
name: harness-session-close
version: 42
type: process
checked: [Rule_Gate_106_ResumeUnclosed, Skill_Harness_SessionOpen]
description: Close out a work session correctly - route everything that happened into the right file so the next session can pick up where this one stopped. Use when asked to write things down, log progress, wrap up, when the context is running out or the session is about to switch, and BEFORE a session or a case is closed - by the person or by the session that opened it - even when its work is not finished. Vietnamese triggers - "note lại", "docs lại", "ghi sổ", "chốt phiên", "đóng phiên", "đóng case", "sắp hết context", "đổi session", "mở phiên mới", "tổng kết lại".
from: _Store/03_SKILLS/Skill_Harness_SessionClose @v42 #6ead187a03c7
---

# session-close — closing a session / writing the ledgers

> Trigger (a hard rule, `Rule_Gate_11_VerifyClaims`): a request to "note it down" · "write the docs" · "write the ledger" ·
> "close the session" · "context running out / switching session / opening a new session" — or any wording that means
> **closing this session's books so the next session can read on** — or the Stop hook saying the session reached its close
> point (§ A spent session hands over by itself).

## Before ANY close — the books first, and no close while holding another repo's work

- **Every close, at any point, finished or not** (the requester 25/11): a session about to be closed — its window shut by the
  person, stopped by the session that opened it (skill `session-launch` Step 8), switched — and a case about to be closed
  (skill `task-case`) ⇒ this skill runs FIRST, on the state at that moment. Work not finished goes to `04_TODO` as `[~]`: how far
  it got, the next step, where its files are. Only then is the session stopped or the case closed.
- **Told by another session that it is about to be closed** (a letter from the one that opened it) ⇒ run this skill,
  commit the ledgers, and answer that session with the ledger commit and every piece of work from another repo it still holds.
- **Replaced by a newer session of this repo** (the person opened a new one, or a new session says it takes over) ⇒ run this
  skill on the state at that moment, then stop every loop, monitor, mail waiter and scheduled wake-up of this session, so what
  still runs reports to the new session only; tell the new session what still runs and where each one is watched. The running
  work itself (a job, a unit, a load) is not stopped — only its watch moves (`Skill_Harness_SessionOpen` step 3 item 3).
- **Holding work from another repo** (a task received by letter whose result has not gone back) ⇒ the session
  is NOT closed: send the result, or its state and what is left, to the session that gave it, and say so to whoever asked for
  the close.
- **Asked to write the docs ⇒ finish the work in hand, then the books, then tell the person to close** (the requester 05/12:
  "t kiu docs nhièu lần rồi nhưng có việc m đéo biết tự ngưng tự nhắc t đóng ses nên quên quài" · "t kp kiu dừng khi docs, phải
  làm cho xong nốt việc rồi nhắc t"). The work already in hand is carried to its end (measured), no new work is opened beside
  it; then the books are written and committed; then the report ENDS with one line telling the person the session can be
  closed now, and what still runs that the close would stop. Never stop half-way on the word "docs", and never go on to other
  work after the books without saying that line.
- **Every write of the books sweeps the whole session and closes what it finished.** A session close, the books of a case, a
  ledger entry written in the middle of a session: each one re-reads the session from its first message (the transcript, or
  `zemory memory digest`), lists every piece of work the session FINISHED, and for each one finds the `04_TODO` items it
  settles — in every block, the handover blocks of earlier sessions too — and closes them in the same turn (`[x]`; a block
  whose items are all done becomes `## [x]`), then runs `zemory archive`. A `05_CHANGES` entry for work that settles a TODO
  item still marked `[ ]` or `[~]` is a fault of that close; the next session never inherits it.
- *Measured: a handover block still listed plan work and a measurement step as open two sessions after the changelog entries
  that had done both; the two sessions in between wrote entries of their own and never re-read the block.*
- **A session you opened is closed only when it is measured closed** (the requester 05/12: "t nói thì kiểm từ đầu đi"): its
  process tree, its mail waiter AND its terminal window. A kill leaves the window open on `[process exited with code 1]`;
  close that window by its title and list every window again — one still carrying the session's title means it is NOT closed.
  When the person says something is still open, measure every window and process first, before any answer.
- *Measured 04/12: the system-manager session killed `Infrastructure_Claude_5-12-2026` and `Reconcile_Claude_5-12-2026` and
  called them closed; their two windows stood on `process exited` from the afternoon past midnight, until the person had said
  it four or five times.*
- *Measured 25/11: the system-manager session stopped the three sessions it had opened (CRM · Infrastructure · Harvest) as soon as their work was
  committed; none had written its `05_CHANGES` entry, and their transcripts were not on disk (each folder held only a hook's
  output), so the next session of those repos had nothing to read but `git log`.*

**NEVER write docs from a summarised memory.** Writing from a summary = losing detail, and what is lost is always
what the next session needs most.

**Global Memory is the session's REAL SOURCE — the memory in context is NOT.** When the context is summarised/
trimmed, the session's details are still WHOLE in episodic memory (the DB); what you "remember" in context has been
cut. This is the ROOT of "switching sessions loses/skews things". So **every time you write docs / audit / report — above
all when SWITCHING SESSION — you MUST search Global Memory + compare with the REAL code / deliverable / pipeline / files
to verify BEFORE asserting anything.**

> **No `zemory` CLI** (no Global Memory): re-reading the current session is the only source — all the more reason to
> write early, do not let it drift. The `zemory …` steps below are done by hand following the rule that comes with them.
- Before the books, answer every question of the person still open and report what is done and what is left.

## Step 0 — SEARCH GLOBAL MEMORY + VERIFY (required, NOT skipped, done BEFORE Step 1)

0. **`zemory memory scan` BEFORE `digest`** — the RUNNING session is not in GM until it is scanned;
   skipping this makes `digest` return partial/empty and the start of the session already compressed out of context is lost for good.
   Scanned and GM still lacks it ⇒ read the session's original transcript directly (Claude Code:
   `~/.claude/projects/<repo>/<session>.jsonl`). *Measured: skipping this step, a decision settled mid-session
   fell out, the ledger kept only words from a few minutes earlier — words that very decision had replaced.*
1. `zemory memory digest <session> --facts` + `zemory memory search "<session topic>" [--all]` → rebuild the FULL
   work/changes/decisions/errors of the session, including the parts that drifted out of context. The facts sheet lists, each
   with the transcript line it stands on, the person's words word for word, the letters, the commits, the files written, the
   skills and the background runs; the transcript is opened only at the lines it names, never whole.
2. **Verify each item about to go into docs against the REAL SOURCE** = GM (what was really done/said/decided) +
   the REAL code / deliverable / measure / pipeline / files (re-read the relevant lines/places). Only items that SURVIVE
   verification get written; an unverified claim = NOT written.
3. **CHECKING `04_TODO` = MEASURING AGAIN, NOT reading and copying** (`Rule_Gate_11_VerifyClaims`, a rule applying **AT ALL TIMES** —
   closing a session is only one case; it fires too when mid-session someone says *"check the todo"* · *"what is still not
   done"*): each item is **A CLAIM ABOUT STATE**, and a claim must trace back to a checkable source
   — the `.md` file is the source of the CONTENT, **not the source of the truth**. **THREE SOURCES, run ALL
   THREE for EVERY item measured — at a close, each item this session touched or settled and each item of the newest handover
   block (3b); asked to check the todo, each item asked about — never pick the source by the kind of item**:
   ① **code / source** (grep/count · open the file/figures and count) ·
   ② **Global Memory / decision history** (`memory search --all`, filter messages in the `user` role — decisions
   often sit in another session, even **another repo**; with no CLI read `archive/`) ·
   ③ **a real run** (call the endpoint · query the live source · open the app and look · read the log of the running process ·
   open the handed-out copy itself and look with your own eyes · refresh the data and compare figures).
   Conclude only when **all three agree**; they differ ⇒ **the newer one wins** (a decision HAS AN EXPIRY, it can be
   superseded by the work done after it). A source that cannot be reached ⇒ write "not verifiable" with the sources
   tried, do NOT default to "not done", do NOT take the other 2 sources as enough. **An item untouched for more than 7 days
   = SUSPECT.** **Asking again about something settled is an ERROR**, not caution. *Measured: checking 58 items found
   11 wrong (~19%)* — items already built still carrying `[ ]`, items the agent made up after seeing a symptom and declaring a cause.
3b. **CLOSE WHAT THE SESSION FINISHED IN EVERY BLOCK, NOT ONLY THE NEWEST ONE.** Each piece of work on the facts sheet is
   matched to the items it settles wherever they stand — the handover blocks of earlier sessions ("▶ NEXT SESSION READ
   FIRST…") and blocks weeks old too (`05_CHANGES` + `archive/05_CHANGES` through `zemory changelog search`, GM through
   `zemory memory search --all`, filter messages in the `user` role). Done ⇒ **mark it in EXACTLY the form the machine picks
   up** (Step 3); the whole block done ⇒ change its title to `## [x] …`. A handover block of an earlier session: the session
   RECEIVING it closes it once checked — still-open items move to the NEW handover block, the old block becomes `## [x]` (by
   hand: move it into the archive) — handover blocks never pile on each other. Every item of the whole ledger is measured
   again only when the person asks for it or in an audit (`Skill_Harness_Audit`). *Measured: one ledger of 1,328 lines
   carried more than 10 handover blocks nobody had closed; a close that measured every item of a long ledger again took most
   of an hour.*
4. **Apply it ALSO to audits / bug reports:** every finding must be compared with the REAL code/files + GM before being called
   "a real bug" — most false positives come from reading code without context or not knowing a historical
   decision. A typical trap: an old file name in an OLD changelog entry is **A HISTORICAL RECORD**, NOT a
   broken link to fix (fixing it = breaking the supersede rule); an English string (the original language) can be **a technical
   term KEPT AS IS**, NOT an i18n leak; figures in an old report can be a snapshot
   right at that moment. Do NOT trust a subagent's result you have not checked again yourself.

## Step 1 — RE-READ ALL the sources BEFORE writing

1. **The FULL current session** — from the START of the conversation, including the parts summarised/drifted out of context:
   the facts sheet (`zemory memory digest <session> --facts`) and the transcript lines it names, never the whole transcript;
   `memory search` for what the sheet does not carry. Extract: what was DONE · what was CHANGED · what was DECIDED · what is
   still UNFINISHED · which BUGS were found and not fixed.
2. **The FULL `docs/plan/*`** — every file, to know whether the work just done touched/drifted from any spec (metric
   definitions: look at the HP frame `Cons_Gate_12_SourceOfTruth`, section Definitions).
3. **The FULL `docs/agent/*`** — `01_LAW/_Cons` · `01_LAW/_Rule` · `02_STRUCTURE` · `03_SKILLS` ·
   `04_TODO` · `05_CHANGES`, to know which places must be updated and not write what already exists twice.
4. **The FULL spec of EVERY case/task touched in the session** (e.g. `tasks/<case>/spec.md`) — both the body and the declaration
   block at the top of the file (`status` · `updated` · `evidence` · `run_at`…). A case's own decisions
   live there, NOT in `docs/plan`. *Measured: skipping this file ⇒ the spec still said "pipeline not built" after
   the pipeline had run, kept a cancelled schedule table, named the wrong machine.*

## Step 2 — route each thing to the right file, MISSING NOTHING

| Arising in the session | Written to |
|---|---|
| Work done / code changed / product (deliverable · measure · pipeline) changed | `05_CHANGES.md` (after approval) **and removed from** `04_TODO.md` |
| Unfinished work (IN PROGRESS, already reported) | `04_TODO.md` — marked `[~]`, **how far it got, what the next step is** |
| Work ARISING / ideas for the next session | **REPORT it in the session, ask before writing** — the door is `Rule_Gate_38_TodoDoor`. No nod ⇒ no line |
| Design / decision changed (including metric definitions) | `docs/plan/NN_*.md` · metric definitions → HP frame `Cons_Gate_12_SourceOfTruth` section Definitions, how to compute → a skill of its own `Skill_Own_<Name>` (+ supersede in the changelog when reversing an old decision) |
| A decision / state of ONE case | that case's spec (e.g. `tasks/<case>/spec.md`) — body + declaration block (`updated` changes in the same turn); an old sentence replaced gets edited/struck, NEVER two contradicting sentences alive together |
| A law / own invariant arising | **ASK at once in the session**, a nod ⇒ write it straight into the right home (`01`/`02`) — do NOT edit `01_LAW/_Cons/` yourself, and do NOT park it in `04_TODO` awaiting approval |

**The "miss nothing" standard:** every piece of work DONE in the session must be findable in `05_CHANGES` **or**
`04_TODO` — no work lives only in a head and dies with the session. Wrong diagnoses · dead ends · things
tried and not finished **must be written too** (so the next session does not crash into the same place): merged into **the CHANGES entry of
that very work** (a line or two "ruled out X because Y"), NOT a separate `04_TODO` item. *"Miss nothing" is about
work DONE — it is NOT a licence to write everything thought of into the ledger; the ledger's door is
`Rule_Gate_38_TodoDoor`.*

## Step 2b — changelog format

- Newest at **the top**, right after the header. Format: `## [YYYY-MM-DD] — title`.
- **Reversing an old decision?** The entry opens with
  `> 🔄 **Supersede:** thay [YYYY-MM-DDx] — "[heading]" — [reason].`
  That clause must name **EXACTLY the date key of the entry replaced** (date + suffix letter, just as in its
  heading) — the machine links only with that key, and once linked whoever lands on the OLD entry sees the label
  “⚠ ĐÃ BỊ THAY”. Written without a date ⇒ a dead decision still shows as alive (`Docs_005_Agent`).
  A bare date when that day has several entries ⇒ **ignored**, not guessed. **Never edit/delete an old entry.**
- **A SHORT entry — a cap of ~30 lines (a rule, not a suggestion).** An entry needs only three things: **what changed · why ·
  the measurement**. Design details → `docs/plan/`; a narrative of the process → drop it. *The reason is arithmetic: the
  active area is only ~180 lines, four 50-line entries take it all, so long writing makes the archive mechanism itself
  meaningless.*

## Step 3 — TIDY the two ledger files YOURSELF (required, do not wait for someone to remember the command)

The two ledger files **grow forever**, and the standard requires reading `04_TODO` at the start of every session. Untidied, every
session must load the whole history again — the longer in use, the more it costs, until there is no room left for real work.

Run `zemory archive` right after writing. It does two DIFFERENT things, matching each file's nature — do not
apply one threshold to both:

- **`04_TODO.md` — NO threshold.** Every finished item — mark `[x]` **or** `✅`, `archive` accepts both
  (a version knowing only `[x]` once made the command **never pick up a single item** in a repo writing `✅`, while
  the ledger swelled to 2,327 lines and the command reported *"nothing to do"* every time) — moves to
  `docs/archive/04_TODO.md` at once, because a finished item is **misplaced from the second it is finished** —
  nothing to do with the file being long or short. (Measured: guarding by a size threshold is why 107 finished items stayed
  behind taking **46%** of a file loaded in EVERY session.) Open items `[ ]`/`[~]` stay in full.
  **The mark forms the machine moves (zemory ≥ 3.6.0):** lines `- [x]` · `- ✅` · `N. [x]`, and blocks titled `## [x]`
  (moving the WHOLE block up to the next title of the same level). `✅` on a numbered item / title, and a closed block still
  holding `[ ]`/`[~]` inside, the machine ONLY REPORTS (the *"NOT moved"* list), never moves — `✅` is often used to
  decorate a block still owing work. Read each reported line: really done ⇒ change it to `[x]` and run again. "Done" written
  another way (struck `~~…~~`, the word DONE in a paragraph) the machine does NOT see. **Reconciliation:** the number of items
  just closed in Step 0.3b must equal the number `archive` reports moved; the report list must come to 0 and the number of
  handover blocks `archive` counts must come to 1 (only this session's block) — off ⇒ fix the marks/close the blocks and run
  again; NEVER treat "nothing to do" as clean.
- **`05_CHANGES.md` — capped.** The **oldest** entries move to `archive/05_CHANGES.md`, keeping the newest
  in place. The threshold is declared in `docs/.harness.json` (`thresholds.changes_lines`/`changes_keep`).

**Copy WORD FOR WORD, NEVER summarise** — the archive layer is for LOOKING UP AGAIN, not for compressing; both layers are
reindexed so an item just moved can be found at once (`zemory changelog search` · `zemory memory search`).

**Cannot run `zemory`?** Do it by hand following the two rules above, target `docs/archive/<file name>.md`
(created when missing), then report how many items were moved:

- `04_TODO.md` — NO threshold to wait for. Finished items move WORD FOR WORD to the archive at once; tidy also items **cancelled
  / postponed indefinitely** + old notes; open items stay **in full**. The file still big because too much work is open
  ⇒ **REPORT it to cut scope**, do NOT delete work yourself.
- `05_CHANGES.md` — capped by **SIZE, not line count.** Count with `wc -c`; past **40,000
  characters** (~10k tokens) move the **oldest** entries out, keeping about **25,000 characters** of the newest. *Why
  not count lines: ledger lines vary a lot in density (measured 20–34 tokens/line) so "300 lines" can be
  6k or 10k tokens — counting lines measures the wrong thing.*

## Step 3b — SWEEP WHAT THE SESSION LEFT BEHIND (required; the `01_LAW/_Rule` rule *".gitignore HIDES, it does not TIDY"*)

Closing a session is the ONLY place sure to run at the end of a session, so the sweep sits here. An agent leaves litter far
beyond the repo: scripts in its scratch folder, temp folders it made on the data drive, backups it took before an edit, approval
flags, processes it started, edits it made in other repos. *Measured 28/10 in one session: a temp folder at the workspace level, a
compose override and two session backups outside the repo, a scratch folder at its cap twice, two used flags left in another
repo, a gate run retrying in the background, 44 uncommitted edits in 17 other repos — the old three-check sweep saw none of them.*

**Run `zemory tidy` first.** It measures all 14 rows below (① to ⑫ from the session's transcript, ⑬ ⑭ from disk) and prints a
number for each;
`zemory tidy --apply` removes what is safe by construction — the session's scratch folder, this repo's approval flags, locks
older than 15 minutes, and litter the session itself made inside the repo (`_scratch_*` · `.tmp*` · `*.bak` · `*.orig` ·
`*.rej`). Every other row is yours to act on as the table says. The table is also the manual way, when `zemory` is absent.

**How to know what is the session's:** the session's own record, not a guess from a file name. List the paths the session wrote
or created: its transcript (`~/.claude/projects/<repo>/<session>.jsonl`: every Write · Edit · `New-Item` · `mkdir` · `Copy-Item`
· `tar`/`cp` target, and every `run_in_background` task) or `zemory memory digest <session>`. A path the session created is
the session's to remove; anything else that looks stray is REPORTED, never deleted on a guess.

Run every row, print its number — **0 is a result, silence is not**:

| # | What | How to measure | Then |
|---|---|---|---|
| ① | stray files in the repo | untracked files outside the valid gitignored paths (`data/` · `exports/` · the secret safe); every `_scratch_*` · `.tmp*` · `*.bak` · `*.orig` · `*.rej` anywhere | the session's ⇒ delete; looks like a product ⇒ ask |
| ② | the session's scratch folder | `<tmp>/claude/<repo>/<session>/scratchpad`: count and list | delete everything used up; a file kept says in one line why (`Rule_Gate_04_ScratchFiles`) |
| ③ | what the session made OUTSIDE the repo | the paths from the transcript that lie outside the repo (temp folders · compose overrides · copies · downloads) and still exist | delete; one that holds a backup the acceptance still needs (a reopened session, a compared copy) is kept and named in the report with the condition to delete it |
| ④ | backups taken before an edit | `*.tar` · `*.zip` · `*.bak` copies the session made (session-file backups of a repo move, a file copied before a patch) | the acceptance passed ⇒ delete; not yet ⇒ keep and name |
| ⑤ | approval flags | `docs/.harness-state/.allow-*` in this repo and in every repo the session wrote into | delete every used or expired flag (`conform` lists them as `dead-flag`) |
| ⑥ | processes and background tasks | every `run_in_background` task and monitor the session started · dev servers · test runs · one-off containers (`docker ps -a`) · sessions it opened in other repos (skill `session-launch`) | stop what is done; one still needed is named with what it waits for; a session it opened is closed only after it wrote its books (section *Before ANY close*) |
| ⑦ | edits left in other repos | `git status --short` in every repo the session wrote into | the session's own files ⇒ commit them there with `--only <paths>` after checking each diff holds only its edit; mixed with that repo's own work ⇒ report to that repo's session |
| ⑧ | git litter | branches · stashes · worktrees the session created (`git branch` · `git stash list` · `git worktree list`) | merged or abandoned ⇒ remove; with work on it ⇒ name it |
| ⑨ | stale locks | `.harness-state/*.lock` (sync · assemble) whose process is gone | delete (a lock of a live process stays) |
| ⑩ | writes to a forbidden drive | the transcript's paths on a drive the machine's rules forbid (e.g. `C:` when only the data drive may be written) | move or delete; report each one |
| ⑪ | gitignored folders swelling | the size of each data folder; past the threshold the repo set itself (suggested **2 GB**) | REPORT with the 3 biggest subfolders — *measured: 3 GB (a venv of 13,830 files + a 1.34 GB `.rar` duplicating the folder beside it) under a gitignored path, seen by no gate* |
| ⑫ | executables at the repo root | `.cmd` · `.sh` · `.bat` at the root | off-standard ⇒ into `bin/` (`02_STRUCTURE` section *Clean repo root*) — *measured: a launcher mechanism left 5 empty 0-byte files at the root, 2 in git* |
| ⑬ | tool scratch in the system temp folder | `_scratch_*` folders in the temp folder older than a day: no transcript names them, so ② ③ never see them | `--apply` removes them — *measured 13/11 on a work PC: 1,538 of them, 59 GB, C: under 1% free while every row read 0* |
| ⑭ | a VM task's data left on the work PC | `zemory conform` › `vm-task-local-data`: `data/<task>/01_raw` · `03_output` hold more than `_SharePoint*.url` and `reference/`, or `02_processing` holds anything (`Skill_Task_VmAutomation`) | move the results where the skill puts them (SharePoint, the VM) and delete a trial's drafts; `--apply` never removes them — *measured 07/12, a department repo: two VM tasks run by hand left their results and inputs on the PC, validate was green and the session closed as clean* |

Never delete: data the requester made or downloaded · a repo's own uncommitted work · anything the session did not create — those
are reported. A delete outside the repo still needs the approval flags of `Rule_Gate_44_RepoScope`.

Suggested commands (Windows PowerShell — adapt to the repo):
```
git status --porcelain | Select-String '^\?\?'                                   # ① stray files
Get-ChildItem -Recurse -File -Include '_scratch_*','.tmp*','*.bak','*.orig','*.rej' # ① leftovers
Get-ChildItem "$env:TEMP\claude\<repo>\<session>\scratchpad"                      # ② scratch folder
Get-ChildItem -Recurse -Force -Filter '.allow-*' docs                             # ⑤ flags
docker ps -a --filter "status=exited"                                             # ⑥ one-off containers
git branch; git stash list; git worktree list                                     # ⑧ git litter
Get-ChildItem data -Directory | ForEach-Object { '{0,8:N0} MB  {1}' -f ((Get-ChildItem $_ -Recurse -File | Measure-Object Length -Sum).Sum/1MB), $_.Name }  # ⑪
Get-ChildItem -File | Where-Object Extension -in '.cmd','.bat','.sh'              # ⑫ root
```
The report names each row with its number and what was done: `② scratch 5 → 0 · ③ outside 2 deleted, 1 kept (backup until the
session is reopened) · ⑦ 17 repos committed (--only) · …`.

## Last step

**The working tree ends clean, without asking** — the order to close the session is the approval:
- commit this session's work; commit the harness files `zemory sync` left uncommitted in a commit of their own;
- delete the junk: theme files Power BI Desktop adds on Save (new files under `StaticResources/SharedResources/BaseThemes/`,
  `BuiltInThemes/`) that no `report.json` references (grep first), used flags, the session's own temp files;
- before adding an untracked file, check it holds no secret.

Then `zemory validate` (reads the files directly — only green counts as closed; it never reads `data/`, so row ⑭ of
`zemory tidy` must read 0 too) → REPORT. **Never `git push` on your own**
(`Rule_Gate_50_Git`). The report lists what still runs, each with where it is watched (unit · job · log · session it opened):
the next session takes them over from that list (`Skill_Harness_SessionOpen` step 3 item 3).

## A spent session hands over by itself (`zemory next`)

The person never opens or closes a session by hand: a spent session clears itself in its own window and starts again on
the handover.
- The machine steps of this skill (Step 0 scan, Step 3 archive and its commit, Step 3b tidy, the last step's validate and clean
  tree) are listed in `flow.json` beside it; `zemory next` runs exactly those, the same as a run by hand. The skill is edited
  together with `flow.json`: a `zemory` command the text names that the flow neither runs nor leaves to the agent, or a step
  the text does not name, makes `zemory next` refuse with the difference.
- Past its close point — the threshold setting's share of where its model compacts, keeping 80k tokens for the close — the
  Stop hook tells the session to close: finish the work in hand, run this skill, then `zemory next`. It says so once per stop
  chain and again after 20 minutes while the close is owed (also when a compaction came first), never to a turn that ends with
  a question to the person; the person's word stops it.
- Never cutting work: the work in hand is carried to its end and measured before the books, and no new work is opened beside
  it; a run of its own still alive is waited for. Only work that waits on something outside the session (the person, another
  repo, a scheduled run) is written as `[~]` with what it waits for and the next step. `zemory next` refuses while a wrapped
  run of this session is still alive.
- After the report, run `zemory next --check`. It says whether this session is spent (compacted and closed since, or its
  context at its close point), whether the close is complete (this skill run since the last compaction, the tree clean) and
  whether another session lives in the repo.
- Spent and complete ⇒ run `zemory next --next "<the first open item>"` at once, without asking, then end the turn with one
  line and no other tool call. It leaves a hidden one-shot task that waits for the turn to end, types `/clear` into this
  session's own input box and then the first message ("làm tiếp …" pointing at the handover block): the same window in the
  same place, a new conversation that runs `harness-session-open`. The result is logged in `docs/.harness-state/next.log`.
- A task another repo handed over (skill `session-launch`) is written into `04_TODO.md` before the close, so the cleared
  session builds it; the report names the address the result goes back to.
- It refuses ⇒ do what it names (finish the close, commit) and run it again. Another live session in the repo ⇒ never a
  second one: the work goes to that session by letter (`Skill_Harness_Message`).
- Not spent ⇒ the session goes on working.

## The documents that go with a change (`Rule_Gate_34_DocsFollowChange`)

| Changed | Must be edited in the same change |
|---|---|
| work in the ledger | `04_TODO`: close or add items by `Rule_Gate_38_TodoDoor` |
| anything confirmed | `05_CHANGES`: one entry, the mould in slot `Docs_005_Agent` |
| structure (slots) | proposed to HS (`Rule_Gate_83_HarnessFromStore` · `Rule_Gate_85_ProposeChecked`); `02_STRUCTURE/INDEX.md` is regenerated by the machine on sync |
| business definitions | HP frame `Cons_Gate_12_SourceOfTruth` (section Definitions) · how to compute: a skill of its own `Skill_Own_<Name>` |
| skills (added · removed) | shared skill: proposed to HS · own skill: folder `03_SKILLS/Skill_Own_<Name>/`; `03_SKILLS/INDEX.md` is regenerated by the machine on sync |
| design | the spec in `docs/plan` (edited in place to the new direction) |
| a feature with a guide inside the product | the product's guide page |

After editing an `.md`, for `plan search` · `changelog search` to see it at once ⇒ `zemory reindex` (rebuilds the index from the
files, never writes back to the files).

## Implements · Thi hành luật
- `Rule_Gate_106_ResumeUnclosed` — the close that lets a new session open · lần chốt cho phép mở phiên mới
- `Rule_Gate_34_DocsFollowChange` — the documents brought up to date before the session ends · tài liệu được cập nhật trước khi hết phiên
- `Rule_Gate_38_TodoDoor` — closing finished items and archiving the ledger · đóng mục đã xong và dời sổ
