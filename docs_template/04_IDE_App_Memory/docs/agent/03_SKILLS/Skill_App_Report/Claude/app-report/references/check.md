# app-report — 10. Check

> Part of the skill `app-report`, moved here whole; it binds like the skill itself.

## 10. Check

- The repo's browser test imports `scripts/report_layout_check.mjs` and evaluates every `RULES` entry on every report page
  (every view and tab), at a desktop and a phone width and in both themes. It runs `SELF_TEST` first: the good page passes
  every rule and the faulty page fails each, so every rule is proven red. A rule added here adds its entry there in the same
  change.
- `SORT_PROBE` (v16, async) is run by the same test on each report page at a desktop width: it clicks the header of a figure
  column three times (asc, desc, none) and fails when the column did not sort or a panel grew wider. It is proven red on the
  two faults it was made for (no sort value; a width ratchet) by running it on the page with each fault put back.
- `HEIGHTS_PROBE` (v97, async) is run by the same test on each report page whose heights are fixed in code (`data-rp-fixed`) at a
  desktop width: it clicks the first mark of a chart to cross-filter the page, then presses Escape, and fails when a fixed line
  changed its height by more than 2 px. It is proven red on a page whose click adds rows to a panel that grows with them.
- `FOCUS_PROBE` (v29, async) is run by the same test on each report page at a desktop width: it presses every enlarge
  button in turn, runs [rp-focus-whole] on the visual in focus and, once its marks stand, [rp-focus-figures] (v80), and presses
  it again. The seven rules of v28 have their gates
  since v29: [rp-cards] (a page of charts with no card row, a card of only "—"), [rp-axis-labels] (`data-rp-tick`; since v107 also a name past an edge of its panel),
  [rp-bar-gap], [rp-bar-values-apart], [rp-focus-whole], [rp-title-legend] (v30-32: the room is the head's line, short of the
  enlarge button's column on whatever line it stands and 8 px before it), [rp-abbr-caps] (the trade's codes, plus the terms of
  3 to 5 capitals in the page's glossary, checked on words that start with a capital); the shapes of slanted text are
  compared as turned.
- (v108) [rp-topn-overview-only] reads where the page stands - a root marked `data-rp-overview`, or the current crumb or chosen tab
  reading `Tổng quan` / `Overview` alone - and fails a Top N visual, a Top / Bottom N title or a see-all toggle anywhere else.
  [rp-one-home] keeps each table of every page root per board for the run (sessionStorage, as [rp-period-pages]), so the browser
  test must open the pages and parts of one board in one tab, and fails a table met again on another page or part.
- **Effects** (v50: every board carries the full effects of the original Glass kit, and a gate
  names every board that lacks one; every repo of the family): [fx-charts] every chart mark shown enters with the template
  effect - the frame's effects.css (shell 1.53.0) gives it to every mark the report kit draws (bars grow, a line draws itself,
  dots fade in, a donut sweeps); [fx-cards] every figure card has the frame's sheen and tilt and a figure that counts up when it
  shows (`data-fx="count"` on the number, the kit's count-up), every boxed panel its sheen. Both stand aside with the effects
  turned off (`fx-off`) and on a page the frame's effects are not loaded on. (v56, Dashboard 05/12) A test browser that reports
  reduced motion (Edge headless does) turns all three fx rules red, since they would judge nothing: the browser test emulates
  `FX_MEDIA` (`Emulation.setEmulatedMedia`, `prefers-reduced-motion: no-preference`) before it runs the rules.
- **v53, every repo of the family** - four faults found on one board, now gates for all:
  - [rp-title-legend-apart] a chart's title and its legend never touch, not by one pixel: on one line the first chip stands
    8 px or more after the title's last letter (measured on the letters, after the web font has loaded); when they would meet
    the legend goes to a line of its own, starting under the title's first letter, and the other panels of the row grow with it.
  - [rp-pct-sane] a ratio whose denominator covers only part of its scope (a target set for some stores) writes "no
    <denominator> yet" in words, never a number; a % of 1,000 or more on a report page is read as that fault, unless the
    figure declares `data-rp-pct-wide` (a growth on a tiny base).
  - [rp-figure-contrast] every figure of a table and of a figure card stands out from what is behind it, 3:1 at least, in both
    themes: a colour of meaning copied from a source report takes the theme token of that meaning (`--rp-bad`, `--rp-good`),
    a colour without hue the table's own text colour - never a fixed value that stays dark on a dark panel.
  - [fx-tables] every report table brings its rows in with the template effect (the frame's rows fade in one after the other,
    shell 1.55.0); a page drawing tables without the frame's effects loaded is red, its build carries a frame too old. (v61) The
    figures of each row come in too, column after column: a figure cell carries its own `rp-fx-*`, and the row's effect never
    moves the row (no transform), so a pinned column stays pinned.
- **v57, every repo of the family (the requester 06/12 through Dashboard): the effects measured while they run, at every
  required screen.** The browser test calls `fxLive` of `scripts/fx_live_check.mjs` on every report page at each screen of
  `REQUIRED_SCREENS` (`scripts/screens.mjs`), the deploy blocked otherwise (`Rule_Gate_76` v10): [fx-on-view] no panel starts
  its entry while out of the window, and one scrolled to plays it · [fx-card-rise] every card rises as it comes into view ·
  [fx-focus-replay] the enlarged view plays the entry when it opens and when it closes, each within 1 s (desktop) ·
  [fx-update-replay] a cross-filter pick replays every visual whose figures changed, within 4 s (desktop) · [fx-bar-redraw]
  a horizontal bar redrawn in place grows again (desktop, v61) · [rp-steady-panels] [fx-every-action] a click inside a panel
  moves no panel and plays an effect (desktop, v62) · [fx-chart-marks]
  every column, bar, point and donut part carries `data-rp-mark`. How the app code holds it (Dashboard `useFxOnView`):
  - an entry waits until its panel is in view (`data-rp-fx="wait"`); new content arriving while the panel is out of view waits
    too;
  - "the figures changed" is read from the MutationRecord itself, never by scanning the panel again (a rescan stalled a heavy
    page: 232 steps over 60 s);
  - one layout read per frame, batched;
  - a held animation (paused) still fires `animationstart` at its time 0: count only one that runs.
- **v58 (the check ran far too long): the check waits for the effects, not for the clock.** Each
  wait of `fxLive` ends once no effect runs (a looping one aside), at least 0.5 s, at most the fixed wait it replaced; a caller
  that measures nothing more on the page after `fxLive` passes `restore: false` and the page is not loaded a second time.
  Three pages at D1 (Dashboard): 9 min 48 s before, 6 min 29 s after, the five fx checks green. (v63) `fxLive` removes its
  watcher whether `cmd` answers with the whole DevTools reply or with its `result` alone: a watcher left installed declared
  `fxCardOf` again on every later load (an audit repo: 52 errors "Identifier fxCardOf has already been declared" a run, 0 after).
- **v59 (it goes into the skill, and scratch data clears itself when full): a browser check never
  fills the disk.** Every browser check of the repo makes its browser profile with `makeProfile(prefix)` of
  `scripts/browser_temp.mjs`: the folder is named with the check's process id and removed when the check exits; at its start
  every profile of the same prefix whose process has ended (a lane a deploy stopped, a session that ended) is removed, and a
  disk still under 3 GB free stops the check with that reason, never a run that fills it. Measured 06/12 (Dashboard): a probe
  that kept one profile a page left 821 profiles, 60 GB, and the deploy's gate died with ENOSPC; `scripts/browser_temp.mjs`
  removed a dead run's profile and an old one, kept a live one, and its proof went red with the removal taken out.
- **v60 (Dashboard 06/12): a figure that counts up carries `data-fx-counting` while it counts, and every check reading figures
  skips it.** A count-up (FX: reveal) writes passing values from 0; a check that reads one mid-count reports a figure that is
  not there. The app sets `data-fx-counting` on the figure from the start of the count to its end (and ends the count by a
  timer when frames do not run, so a background tab never keeps a 0); `rp-figure-scale` skips it. Measured 06/12 (Dashboard
  1.55.20 deploy gate): "0,0 k" · "0 tr" · "0,00 tỷ" on 20 pages of a loaded machine, read right after `num-format-works`
  changed the unit and the count restarted; none on the same pages at rest.
- **v70 (Dashboard 14/12, BIZ_01): a figure that counts and stands off the screen is not judged by `rp-figure-scale`.** A
  count-up that starts when its card comes into view keeps "0 tr" while the card is below the fold (franchise "DT cửa hàng
  NQ", raw 24,377,175). A figure inside `[data-fx="count"]`, whose `data-rp-raw` is not 0, outside the window is skipped; the
  same "0 tr" on the screen still fails. Measured in Edge headless: off screen passes, on screen and a figure with no count
  stay red.
- **v61 (Dashboard 09/12, every repo of the family): table rows and figures in turn, horizontal bars grow again when
  redrawn.**
  - A table's rows fade in one after the other, about 60 ms a row (opacity only: the row never moves, a sticky column stays
    pinned); then the figures of the row come in column after column, about 40 ms a column (opacity and a 4 px rise inside the
    cell). Dashboard `board.css`: `rp-fx-row-in` on the row, `rp-fx-cell-in` on every cell but the first. [fx-tables]
  - A ranked bar and a stacked bar play their horizontal growth again whenever they are redrawn in place (a new length, a new
    value label), not only when first put on the page: the marks and their value labels (`[data-rp-mark]`, `[data-rp-label]`)
    are figures, and a style change counts on a mark only (Dashboard `useFxOnView`). [fx-bar-redraw] of `fxLive` (desktop)
    halves one horizontal bar in view and expects its `rp-fx-grow-x` to run again within 1.5 s; [fx-update-replay] counts a
    mark's length and its value label as a changed figure, and leaves out a panel under 5 % in view that holds its effects after the pick. Measured 09/12 (Dashboard, IC_02 Stores and Violations): bars
    replaying after an in-place change 0/3 before, 3/3 after.
- **v62 (a department repo 10/12, every repo of the family): a click inside a panel moves no panel, and plays an effect.**
  - A control inside a panel - a row folded or opened, a period or grain switch, show all, a sort - changes the size or the
    place of no panel of the page. A table or matrix frame keeps its height; rows past it scroll inside the frame, the frame
    never grows. [rp-steady-panels]
  - Every such click plays an effect in its panel: a row opens growing and folds shrinking (about 0.3 s: the kit's collapse,
    Bootstrap `.collapsing` on height, or opacity; never a transform on the row), a visual redrawn by a switch plays its entry
    again. Only `fx-off` stands outside; reduced motion does not (skill app-glass). [fx-every-action]
  - `PANEL_ACTIONS` of `scripts/panel_action_check.mjs`, run by `fxLive` on desktop, clicks every control of every
    `.rp-panel` (buttons, `role=button`, in-page links; a cross-filter point, the enlarged view, a dialog, a download, a link
    leaving the page left out) after scrolling it to the middle; a row opened is folded again and measured too, a switch gives
    the choice back. Red: the top or the height of any `.rp-panel` moved more than 1 px once the page is still (the panel, the
    control and the px named), or no animation on an element of that panel within 500 ms. `PANEL_ACTION_SELF_TEST` proves
    both: the good page opens rows inside a frame of fixed height and redraws its bars with their entry; the faulty matrix
    grows with its rows (+144 px on the two panels under it) and its switch redraws with no effect. Measured 10/12 (a department
    repo, its overview board): opening a row pushed four panels 108 px before the fix, 0 px after, 6 to 301 animations on every click.
- **A board is not done until this check is green on its pages** (v15, `Rule_Gate_01_DoneMeansRun`): a count of the visuals
  drawn is not the check. The repo's test runs one board alone (`--only <path prefix>`) while it is being built.
- Not measured by the machine yet (judged when the page is shown): chart width by groups, a tab
  added only for load, colours by meaning.
