---
id: Rule_76
name: deploy-checks-frame
version: 23
kind: action
code: 05_Domain
checked: [Skill_App_ShellUse, Skill_App_SneatGlass, Skill_App_Report, Skill_App_Release, Rule_Keys_90_AppFamilyContract, Skill_Harness_RuleGate]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_76_DeployChecksFrame @v23 #7d7ce9a217bf
---
# Rule_Gate_76_DeployChecksFrame — An app of a family deploys only through the frame's shared checks

## What
An app that wears the family's frame (it pins a build in `frontend/config/shell.json`: `latest` or a number) ships a build only through a browser
check that loads the shared rules of the frame: `RULES` · `PROBES` · `DIALOG_RULES` of `scripts/sneat_glass_check.mjs`, plus
`RULES` of `scripts/report_layout_check.mjs` when the app has a report page (`data-rp-page`). Such an app's check also measures its effects while they run
(`fxLive` of `scripts/fx_live_check.mjs`) on every report page at every required screen (`REQUIRED_SCREENS` of
`scripts/screens.mjs`): no new build skips a screen. No switch of the deploy leaves the check out. Every build ships first and is checked right after,
on the build that shipped; a red is said aloud and fixed at once. The pinned frame build is never below the family's floor; below
the newest build is a warning, not a block: the hook stops the first such deploy of a session once, and the same command run again passes.

## When
- Running the deploy script of an app that pins a frame build (`deploy*.ps1` · `deploy*.sh`), not a dry check (`-Check`) or a rollback (`-Rollback`): those ship nothing new. A deploy with `-Revert <commit>` ships a new build, so it is not a rollback (Do 2).
- Running a browser check of such an app by hand, or asking another session to run one.

## Do
1. The deploy installs first, then runs the browser check on the build that shipped (how: `Skill_App_ShellUse` §6). Red ⇒ the
   deploy reports itself failed, the red is said aloud, fixed and shipped again at once. The person waits on no check to get a
   build. The fast gates of the deploy script itself (seconds: sign-in fail-closed, the account, the frame paths) still run
   before it installs. A deploy never waits for the machine: a check that needs a quiet machine waits after the install, never
   the install itself.
2. `-Revert <commit>` stays accepted: it names the commit whose break the build undoes, for the ledger; the order is the
   same as every deploy.
3. That check loads the shared names, directly or through the family's runner (`Skill_App_ShellUse` §6). An app with a report
   page also loads the report rules, and runs `fxLive` on every report page at each screen of `REQUIRED_SCREENS`.
   It covers every page the app's own menu links to: an own check that walks a list of pages calls `pagesCover` of
   `scripts/pages_cover.mjs` (a menu page missing from the list, or an `--only` that names none, is red); the family's runner
   walks the menu itself.
   The check after the install takes only the pages the build touches, at every screen of `REQUIRED_SCREENS`, light and dark as
   before: a page whose own files changed; for a shared part that changed (the frame, a shared component, shared CSS), one sample
   page of each board stands for all the pages that use it. The list is worked out from the change between the build that ran and
   the one installed, and printed before the check. A page the build did not touch is not checked again. The check of every page
   runs only when the owner asks for it.
4. Never add a switch that skips the check (`-SkipLive`, `-NoCheck` ...), and never run the deploy with one. The check runs
   after the install, never not at all.
5. The pin stays at or above the floor in `shell_floor.json` beside this rule. The system manager raises the floor when a
   build fixes a grave fault of the frame, and writes the newest build there before it publishes one (`Skill_App_Shell`).
6. The check stands on the app's own ports and stops only the processes the deploy started, by id with their tree - never
   whatever listens on a port, which may be another app's check halfway through (`Skill_App_ShellUse` §6).
7. An app takes the frame from the server at every load and never builds it in, so a fix of the frame is published once and
   reaches every app at its next load: for a fix of the frame an app runs no build and no deploy of its own. A React app does it through the frame's build plugin (frame 1.51.0 or newer) with
   `{"version": "latest"}` in `frontend/config/shell.json`; a number there only holds one build for a rollback (how:
   `Skill_App_ShellUse` §2). A deploy stopped by the warning about an older number ⇒ set `latest`, look at the app on the newest frame, then deploy; keep the number only while it holds a build on purpose because the newest frame breaks the app.
8. An app builds its pages with the frame's parts from the first line, not only at the check after the deploy: a page or
   component never hand-draws what the frame or the app's one kit has - a column width of the grid (panels stand in
   `.panel-grid`), a height in `vh`, a table not handed to the frame (`data-resize-id`), a figure card outside the app's card
   component. A part the frame lacks is asked of the system manager (`Skill_App_ShellUse`), never drawn in the app.
9. Before the install, a check by hand measures only what the change touched: the pages changed, at one screen, in one theme. A
   page that is green is not measured again until it changes. Several fixes are gathered and shipped as one build; no install
   waits for a run at every screen, and no session asks another to measure a page the change did not touch.

## Example
- Situation: a report app's deploy script runs its unit tests and the build, then ships.
- ✗ Wrong: deploy; the pages were never drawn against the frame's rules, and a page bar out of size goes live.
- ✓ Right: the deploy installs, then runs `scripts/sneat_check.mjs` on the mock built from the same commit, which imports `RULES`,
  `PROBES`, `DIALOG_RULES` and the report `RULES`; a red reports the deploy failed and is fixed and shipped again at once.
- Situation: one filter of one report page was fixed.
- ✗ Wrong: measure every page of two boards, light and dark, then the 7 screens, before the build ships.
- ✓ Right: `node test/report_check.mjs --only ops01/all/guests --screens D1 --themes dark`, green ⇒ install; the deploy then
  measures the pages the build touched at the 7 screens.

## Check
- The hook blocks the run of a deploy script in a repo with `frontend/config/shell.json` when: what the script runs (the `.mjs`
  and `.py` files it names, `npm run` scripts, and what those run or import, three levels down; comments do not count) does not
  load the shared names · an own check (not the family's runner) does not load `pagesCover` of `pages_cover.mjs` · the app has a `data-rp-page` and the report rules, `fxLive` or `REQUIRED_SCREENS` are not loaded · the command carries a switch that
  skips a check (`-Skip…` · `-No…` incl. `-SkipVerify`, also inside `powershell -Command "& …"`) or an environment variable that
  does (`$env:SKIP_LIVE='1'`, `SKIP_LIVE=1 …`) · `-Revert` names no commit, or names one that is not a commit of the repo · the pin is below `floor`. A
  revert naming its commit is let through when the script still runs the check (it runs after). A pin below `latest` is
  blocked once per session as a warning; the retry passes. In the system manager (`frontend/shell/package.json`) the run of
  a deploy script is blocked while that frame version stands above `latest`.
  A Write or Edit that gives an app's deploy script such a switch (`[switch]$SkipLive`, `--skip-browser`, `$SKIP_LIVE`) is blocked.
  The deploy of a React app whose `frontend/vite.config` lacks the frame's build plugin is blocked.
  Passed: a dry check (`-Check`) or a rollback (`-Rollback`) · a repo that pins no frame · a command that only names the script. The hook
  failing lets the call through (Do 1-5).
- `zemory conform` (`rule-conform`, advisory) runs the same loading check on every `deploy*` script of an app that pins a frame,
  as the repo stands: the hook exports `conform(root)`. It also names the line of the deploy script, or of the check it runs,
  that stops a port's owner (`Get-NetTCPConnection … | Stop-Process`, `… .OwningProcess`, `netstat … | taskkill`,
  `fuser -k`, `lsof -t -i … | kill`, `kill-port`; comments do not count).
- Guard hook `hook_kill.cjs`: a new line of a script in an app repo that kills by name or by port (`Stop-Process -Name` ·
  `taskkill /IM` · `pkill` · `killall` · `kill-port` · `fuser -k` · `lsof -ti … | xargs kill` · a port lookup piped into
  `Stop-Process`) is blocked; stopping a saved id with its tree passes (Do 6).
- What the hook cannot see (the check run but its result ignored) is the deploy script's own gate, judged by the owner.
- Do 3, the pages the build touches; judgment: the list the deploy prints is read against the change it names.
- The same hook blocks, once per session, a deploy whose frame pin is a number below `latest`, so an app goes back to taking the frame from the server (Do 7).

- Guard hook `hook_build.cjs`: a new line of a page or component of an app (`frontend/src/**.tsx|jsx`, a repo with
  `frontend/config/shell.json`) that writes `col-sm|md|lg|xl|xxl-N`, a height in `vh`, a `<table>` without `data-resize-id`, or
  `kpi-card` in a file that defines no card component is blocked; comments are not judged (Do 8).
- At a commit `hook_build.cjs` is asked again about every source file it changes, whoever wrote the lines - a shell command, a script, a
  session of another repo, a person - and what it finds is said as a reminder: the commit goes on. A file only moved, or laid by HS,
  is not judged.
- Guard hook `hook_run.cjs`: a command that runs `report_check.mjs` or `sneat_check.mjs` by hand is blocked when it names no page
  (`--only`, `--page`), not exactly one screen (`--screens`, `--screen`) or, for `report_check.mjs`, not exactly one theme
  (`--themes`). Passed: `--changed-since <commit>` · the run a deploy script starts itself · a wider run the requester asked for,
  whose command ends with `# asked: "<their words>"` · a command that only reads or names the check: its file given to another
  script to read, its name in a search, a commit message, a letter or a note written to a document. A text that holds the run is
  judged as a run as soon as anything in the command could run it: an interpreter it is given to (`python -`, `bash`), a pipe into
  one, a file that is no document, or a document that a command doing more than storing or sending then uses. So is code handed to
  node (`-e`, `-p`, its input) that names the check, however it starts it (an import, `fork`, `spawn`, a worker), unless all it does
  is read or write files or hand them to a program that is not node; so are a runner (`nodemon`, `c8`), a wrapper that is given the
  check with the check's own options, and a script of the repo that is given the check's file when the code of that script starts
  node or loads a file by a path it works out (Do 9).
- Do 9, gathering fixes and what another session is asked to measure; judgment: read from the letters and the ledger.

## Links
- Implements: `Skill_App_ShellUse` — an app wears the frame and runs its check
- Related: `Skill_App_SneatGlass` — the shared rules of the frame
- Related: `Skill_App_Report` — the report rules
- Related: `Rule_Keys_90_AppFamilyContract` — an app wears the build it pins
