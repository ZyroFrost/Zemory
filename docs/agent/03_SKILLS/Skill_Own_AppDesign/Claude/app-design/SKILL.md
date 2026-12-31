---
id: Skill_Own_AppDesign
name: app-design
version: 1
type: process
description: Design standard of an APP built by this repo - FE (the surface people use) and BE (processes, resources). Open it when touching any surface of the app, or when adding or changing a background process. Vietnamese triggers - "thiết kế giao diện", "sửa giao diện", "bề mặt app", "tiến trình nền".
---

# app-design — the design standard of an APP (FE + BE)

> **A DESIGN STANDARD, not an article of law.** It describes how the app **should be
> built**; something off the standard is corrected to the standard, it is not "weighed". The laws
> only point here.

## Used for
Applies to the **APP** profile. A NON-APP profile has no UI surface ⇒ read only the BE rules (B1–B7). Opened when touching any
surface of zemory's own app, or when adding or changing a background process.

## Calculates
No figure: the result is a surface and a set of processes that stand on this design standard — every F rule and B rule below
holds, and what is off the standard is corrected to it.

## Where
- The surface: `frontend/` (`frontend/styles/` tokens and CSS, `frontend/config/` defaults that ship, `frontend/test` checks).
- The processes and resources: `backend/src/`, the update code `backend/src/update/`, the scripts `backend/scripts/deploy.*`.
- The user's runtime settings: `data/settings/` (gitignored).
- Where each number lives: `package.json` (the version), `05_CHANGES.md` (release notes).

## How

### FE — the surface people use

#### F0. MINIMAL IS THE FIRST RULE — read BEFORE every other FE rule

**The default of every element on a surface is that it is NOT THERE.** What wants to be there must answer:
*what does the user do with it?* No answer ⇒ **drop it**, never "leave it for completeness".

**This rule stands ABOVE the other F rules.** When an F rule says *"there must be an X"* and nobody uses X, F0
wins: do not add X and then cite the rule. The other F rules say *"if it is there, this is how it has to be"* —
they are not a list of things to build.

**The five things most often added for nothing — measured in this very repo, each one a REAL case:**

| Superfluous thing | Why it is superfluous | Real case |
|---|---|---|
| **a rank label on EVERY item** of a list | repeats the same information N times and clutters the very row people have to choose from | 5 template-set chips, each wearing `gói phát`/`rót được`/`tham chiếu` |
| **a legend** for symbols | takes a title row for ever to explain something people get used to in seconds | `★ = bắt buộc · opt = tạo khi có concern` on the folder-tree card |
| **a count** beside a card title | the list itself already tells how many | `19 file` beside the title of the standard set |
| **a label repeating what is selected** | the lit chip/tab has said it already | `05_app · rót được` beside the file name |
| **a "required"/"default" badge** nobody can press | it is decorative text, not a control | the same case as the legend above |

**The test before adding anything:** ① can something that is there be **removed** · ② can it be **merged** into a place that is
there · ③ **without it, what does the user get wrong**. No answer to ③ ⇒ **DO NOT ADD**.
*(The same three questions as the way into the TODO ledger — there against a swelling LEDGER, here against a swelling
SURFACE. The same disease: piling on to be safe, and then everybody has to read it for ever.)*

**A piece of information appears EXACTLY ONCE on a screen** (an extension of §F6, tighter): F6 forbids one number
living on two SCREENS; F0 forbids it living in two places of the SAME screen. The rank of a template set is told in the description line of the set
that is selected — not stuck on the chips, not repeated beside the title.

⚠ **This is where agents go wrong again and again**, so plainly: the natural pull when building a surface is to *add for
clarity*. It does not make things clearer — it makes the user read more to find the thing they need. **Adding
one element adds one thing everybody has to skip, for ever.**

#### F0b. ONE FUNCTION — ONE FRAME, ONE SET OF CSS

**The same function has the same shape everywhere: same frame, same CSS, same button place,
same label.** No screen does it its own way.

**The real case behind this rule:** two search boxes on the same Recall screen — the search tab had a button
`Tìm ✦` (yellow, text), the sessions tab had a button `↻` (icon, outlined). The user read two different things
while both were *"type to search"*.

- **A different BEHAVIOUR is no reason for a different SHAPE.** One box runs on a press, one runs while typing —
  that is a detail underneath; the surface must still be the same frame. A difference must exist because **the
  user needs to tell them apart**, not because the code is easier.
- **What is NOT the same function does NOT go into the same frame.** The button `↻` (rescan session names from disk) is
  an action entirely DIFFERENT from searching — it sat in the search box only because there was room. Take it out.
- **How: one shared CSS class + one markup pattern**, declared once. A third search box reuses
  that pattern, it is NOT copied and edited — copying is how two versions start drifting.
- **Check:** count the markup/CSS variants of one function. `> 1` is off, unless a reason
  can be given why the user has to tell them apart.

#### F0c. ALL CONTROLS ON ONE ROW HAVE THE SAME HEIGHT

**Buttons · chips · selects · search boxes on one row are equally high — no exceptions.** When one of them
cannot go below some height, **all the others take that height as the standard**; it is not left to stick
out.

🔴 **Fix the HEIGHT, not padding + font.** This is what everybody gets wrong the first time:
`<select>` is a control of the **operating system**, and with the same `padding` and the same `font-size` it still gets another height than a
`<div>`. Measured in this repo with all three sharing padding/font: chip **28.7px** ·
select **26.0px** — still off. The only sure way is to declare `height` + `box-sizing:border-box`
straight from **one shared variable**.

- **One variable, every control.** `--ctl-h` (and `--ctl-fs` · `--ctl-px` · `--ctl-r`) is declared in one place; buttons,
  chips, selects and search boxes all take it from there. One change moves the whole row — there is no way for them
  to drift again.
- **A new kind of control is hooked into that list**, it gets no padding of its own.
- **Measure by MACHINE, and measure the RIGHT THING.** `getBoundingClientRect().height` on **the frame element itself**,
  not on the `<input>` inside it — measuring the wrong thing gave 18.7px and led to a wrong conclusion (it happened).
  Check: max − min on each row ≤ 0.6px.

#### F1. Adjacent panels MUST be draggable
**EVERY area with ≥2 adjacent panels MUST have a resize handle that changes their size — NO exceptions.** Conditions: **① REALLY free** — a seam must drive a REAL layout variable (dragging changes it); a "decorative" seam is forbidden (hard `2fr`/`1fr` columns = dragging changes nothing = WRONG). **② A 2D layout drags both ways** (2 panels side by side = a VERTICAL seam changing width; 2 panels stacked = a HORIZONTAL seam changing height; a 2×2 grid = both). Never only one way. **③ ONE shared engine** — every seam goes through the SAME mechanism (1 init function + 1 kind of handle + data-driven variable/clamp), NOT a hard-coded `if(type===…)` branch per place (that is where "patch here, leak there" comes from). A new seam = a declaration of data, NOT copied logic. **④ Saved + restored** exactly across sessions (server config, like dialogs). **⑤ Reset (double-click) to the default.** The min/max thresholds follow the minimum content of each panel, NOT magic numbers scattered around.

**⑥ THE DIVIDER RUNS THE FULL HEIGHT OF THE AREA — the default, not an option.** Two panels are almost never equally high, so a divider with only `align-self:stretch` stops at the bottom of the SHORTER panel and looks like a line broken off in the middle of the page. The divider is the **boundary of the AREA**, not the border of a panel — it runs the whole area however long either side is.
· How: force the grid row to the height of the grid (`grid-template-rows:minmax(0,1fr)` on the draggable grid class) and **keep** `align-items:start` so panels stay as high as their content — the line gets longer, the panels do not.
· **Put it in the SHARED class, do not patch screen by screen**: the same lesson as "sections must have a divider" — patch only the frame that was criticised and the fault comes back in the next one.
· Accept it by EYE, not by the gate: the gate can read a class but cannot see how long the line is.

#### F2. Dialog / modal
ONLY 3 sizes S/M/L, all 3 in THE SAME SCREEN RATIO **16:9** (a balanced landscape frame like the screen, NOT a long hanging upright box). **Each size = a % of the APP FRAME in BOTH DIRECTIONS** (16:9), formula `width: min(Pvw, calc(Pvh*16/9))` + `aspect-ratio:16/9` ⇒ exactly P% on a 16:9 screen, smaller (no overflow) on a screen of another ratio: **S 40% · M 60% · L 90%** (Settings = L). 3 sizes = 3 SCALES of the same ratio; S not enough → take M/L, **still exactly 16:9, NEVER distorted**. **THE FRAME NEVER JUMPS with its content** (changing a tab in Settings makes the frame swell/shrink = WRONG); overflow → scroll INSIDE the dialog (`overflow:auto` on the body; a body that is a grid/flex child needs `min-height:0` to scroll). NO fixed Nvh (it makes tall distorted boxes), NO random/dynamic size or wild reflow. Layout state the user set (resize/position/size) is SAVED + restored exactly. Tokens/sizes live in frontend/styles/. **ESC ALWAYS closes the top dialog** (every overlay/popup registers with 1 global keydown; ESC closes ONE layer at a time, the visually topmost first) + pressing the backdrop closes too — EXCEPT a dialog running work that cannot be cancelled (e.g. a sync under way): it blocks both ESC and the backdrop until done.

#### F3. A surface dies with its background process
**Every surface that depends on a background process (app window · tab · panel · a waiting CLI) MUST notice that the process died and DIE WITH IT — or show an error that can be SEEN. NEVER leave an empty shell that looks alive.** The real case: the daemon died and the window stayed open; every button sent requests into nothing, the spinner "đang sync…" turned FOR EVER, the user read it as "stuck" and waited for hours while NOTHING was running. An empty shell is the WORST kind of failure — it reports no error, it LIES, and the user has no way to tell it from really running. How: a periodic heartbeat to the background; deliberate tolerance (count only AFTER the background has been seen alive at least once, and conclude only after N beats missed IN A ROW — busy for one beat ≠ dead); after N beats close or report. The mirror of the fail-open rule (constitution article 9): when an auxiliary layer breaks, fall back to the layer below **and say so**, never pretend it still runs.

#### F4. The text users read
- **TECHNICAL prose, not spoken language.** A label is one short sentence that names the behaviour. No storytelling, no emphasis
  by CAPITALS, no exclamations.
- **NO internal notes on the interface**: the day of a measurement, the version of a fix, variable names, technical
  reasons. *(It really slipped through: a label once told the day of a measurement on two real networks.)*
- **NO internal terms** where the user has to decide (`WAL`, `.bak`, `watermark`) — unless
  the user needs the term to choose.
- **A cap of ~120 characters** per descriptive label. Longer means it explains instead of labelling.
- **Two languages, BOTH ENDS complete**, text standing straight in the markup included (`title`/`placeholder`/text node).
- **② A COMPLETE label a machine can read.** Every interactive element (button · input · select · link) has a label that **a tool can read**: its text, or `aria-label`/`title`/`placeholder`; an image has `alt`. A bare icon button without a label is **incomplete**, not "neat".
- **③ Two languages, BOTH ENDS complete.** "0 hard-coded strings" applies to **text standing straight in the HTML/markup too**, not only to strings in code: text nodes and `title`/`placeholder`/hint need their i18n hook, and every key exists in **both** dicts. Text in one language inside the markup without a hook = the user changes the language and **still sees the old one**, and no error shows.

#### F5. Moving a surface means checking BOTH ENDS again
A surface always carries assumptions about the frame that holds it. Moving it into another frame without checking them is a fault that repeated
**four times in one session**:

| Old assumption | How it breaks after the move |
|---|---|
| `min-width:auto` of flex/grid | a long string pushes the panel into **horizontal overflow** |
| a flex child may shrink | long content is **squeezed, text on top of text** |
| `gap` was the parent grid's work | inside a tab everything **sticks into one block** |
| `flex:1` on a button (narrow column) | on a wide screen the button is **as long as the page** |

And **the GIVING side is cleaned too**: taking a column out of a grid without changing `grid-template-columns` leaves
an empty column + an orphaned handle. Check: **number of tracks = 2 × (number of handles) + 1**.

#### F6. One piece of content, ONE HOME on the surface
One setting never has two places to change it; one number is never shown on two screens. Two
copies always drift apart, and the user does not know which is right.

#### F7. The UI must MATCH THE CODE — checked by the graph, not by eye
What the surface calls must exist, and the other way round: the `api` seam edges of the graph hold the routes the FE calls against the real BE routes ⇒ ① the FE calls a route that does not exist = broken UI · ② an endpoint nobody calls = a dead surface. This is a check A MACHINE CAN DO, so there is no reason for it to live only in somebody's head.

#### F8. Where UI settings live
defaults that ship → frontend/config/ (tracked); what the user changed at runtime → data/settings/ (gitignored).

#### F9. Sections must be VISIBLE — divider + spacing
Several sections one after another with only a small title line read as **one block of text**; the user
does not see that these are several groups. Every section has a **divider** and **room to breathe**, in the same
pattern as the existing settings rows (each row with a bottom line).

- The FIRST section has no line above — it sits against the panel title, and another line would put two lines together.
- This fault **repeats**: every new panel forgets it while the old panel does it right.
  Building a new panel, COPY the pattern of a panel that works, do not type it anew.
- **Write the rule for EVERY frame that holds sections, not for one panel.** Patching only the place that was criticised brings the fault
  back in the next panel. Measured: after one panel was patched, a scan found **4 other frames**
  with ≥2 sections and no line at all.

#### F10. Pressing a CARD SELECTS it, it does not OPEN it
Opening at once on a press is read by the user as *"I was thrown onto another screen"* — they only meant to select, not
to leave the list. A card in a list: a press = marks it as selected (this must be VISIBLE); the detail
opens through **a button of its own** on the card.

⚠ And when the user says *"pressing X jumps to Y"*, measure FIRST whether the screen really changes: there may be
no call that changes the screen at all, only a detail frame that looks like screen Y. Changing the NAME when the root is
the BEHAVIOUR never ends it, however often it is reported (three rounds were lost that way).

#### F11. One visual channel = ONE class of information
**Border · background · weight are separate CHANNELS; each has only one class of information as its owner.** When two states of different classes claim one channel, **the one declared later wins and the other disappears with no gate saying so** — and when the two colours are close (a measured case: `--primary` #FFD166 vs `--warn` #FBBF24, both as border of a project card), even without overlapping the eye reads THE SAME meaning ⇒ the user counts 6 "pinned" cards while the system pinned 2. How: **count how many states claim one channel, then divide them again** — exactly one owner per channel, the third one speaks through a text badge. In force on the project card: **pinned = BORDER** (it keeps the channel it always had — do not change the reading habits of the user), **selected = BACKGROUND**, **off standard = text badge** (it stopped claiming the border). ⚠ When fixing this kind of fault, **do not push the victim to another channel and call it done**: clear out the state that pushed in and leave the old channel to its old owner. Accept it by NUMBERS on the real DOM (`getComputedStyle`), do not trust a screenshot.
· Same family: **a state switch is ALWAYS visible, only actions may be hidden until hover**. Hiding a whole group of buttons with `opacity:0` on the container is a trap — with a transparent parent the children are invisible too, `opacity:1` on a child does NOT save it; hide button by button.

#### F12. NEVER a HORIZONTAL scroll bar
**When it gets narrow the content WRAPS, it does not push sideways.** Three traps measured in this repo, all of them "half declared, and the browser fills in the other half":
· **`overflow-y:auto` alone TURNS ON horizontal scrolling too** — CSS forces the other direction from `visible` to `auto`. One child that is too wide and a horizontal bar grows that nobody declared. A scroll area is written in **both directions**: `overflow-y:auto;overflow-x:hidden`.
· **`repeat(N,1fr)` is a HARD number of columns** — cells do not shrink below their minimum content ⇒ the grid gets wider than its frame. Use `repeat(auto-fit,minmax(<floor>,1fr))`: wide enough it is still N columns, narrow it drops columns by itself.
· **A `1fr` track is still pushed wide by content** — `1fr` really is `minmax(auto,1fr)` and `auto` measures by the min-content of the cell. A grid cell needs `min-width:0` to shrink.
· The ONLY exception: a block of **source code** (`pre.code`, `.fpre`) — wrapping lines of code changes their meaning, so it keeps its horizontal scroll.
· Measure by machine, do not look at an image: scan `scrollWidth - clientWidth > 0` on EVERY screen × EVERY sub-tab at a few frame widths (1100 · 900). Tell **`overflow:hidden` + ellipsis** (cuts text, makes NO scroll bar — valid) from an area that really scrolls.

#### F13. Card: fixed ANCHORS, related things STAND TOGETHER
**The group of buttons is anchored to the top right corner; badges are gathered into one group.** A card has three classes of content, and each is ONE ROW of its own, never mixed:

| row | holds | rule |
|---|---|---|
| 1 | identity (icon · name) + **the group of action buttons** | `flex-wrap:nowrap` — this row NEVER wraps. Buttons anchored right (`margin-left:auto`, `flex:0 0 auto`); what shrinks is the **name** (`min-width:0` + ellipsis) |
| 2 | **state badges** — all gathered in one group, even `gap`, `:empty{display:none}` | may wrap; empty it disappears and leaves no ghost space |
| 3 | secondary figures | — |

· **Why anchor:** with badges and buttons in one wrapping row, a shrinking card lets the badges push the buttons down until they land **in the middle of the card** — the user reads "broken", and it is broken: a control without a fixed place lies somewhere else at every screen size. Anchor first, shrink after.
· **One source of spacing only:** a group that has `gap` gets no `margin-right` on single badges — two sources setting one distance, and the group is no longer even.
· **A button LOCKED for good** (e.g. the app's own root repo) is `disabled` + its `title` tells the reason, and it is **blocked in the BACKEND** too — a disabled button is only a reminder, any surface can call the endpoint. Do not dim it: dimmed means "not usable for the moment", and this is permanent by design.

#### F14. A scroll area MAKES ROOM for its scroll bar
**Every scroll area declares `scrollbar-gutter:stable`.** The scroll bar
grows at the right edge and **eats into the text** — the last number of a row is cut, and the reader does not know it was cut.
· **Why `scrollbar-gutter` and not only `padding`:** with room made by padding there is a spare
  gap while nothing overflows, and it is right only once it does — two states, two looks. `stable` keeps the room BEFOREHAND, so the content
  **does not jump sideways** at the moment it gets one line longer.
· **Plus some breathing room** (`padding-right`): text that stops right at the scroll bar still reads as cut.
· **Put it in the SHARED class**, listing every scroll area once. Patch only the panel that was criticised and the next panel
  has it again — the same lesson as §F9 and §F1⑥.
· Measure by machine: for every area with `overflow-y:auto|scroll`, `getComputedStyle` must give
  `scrollbar-gutter: stable`. A headless screenshot **cannot measure** this (`--hide-scrollbars`),
  so look at the computed CSS, do not trust the eye on an image.

#### F15. FREEZE what is off, do not hide it — and leave the way to turn it on again
**A feature/channel that is OFF is fully grey and cannot be pressed; it does NOT disappear.** Hiding it leaves an
unexplained gap: the user does not know what was there, nor why it is gone.
· The recipe: lower `opacity` **+ `filter:grayscale(1)` + `pointer-events:none`**. It must be FULLY grey —
  with only lower opacity a yellow/green chart still reads as alive.
· ⚠ **Always leave the way to turn it on again.** Greying the very setting needed to turn it on is **locking oneself out** (a real
  case: the box for the shared folder was greyed too, so after the Drive channel was turned off there was nowhere left to type the path).
  List plainly what is exempt, and have a gate keep exactly that point.
· ⚠ **A switch never uses the CONFIGURATION itself as its state.** A real case: turning the Drive channel off called
  `/set-drive?path=` — that is, it DELETED the path from the config. Turning a feature off must never lose
  its configuration; keep a flag `<feature>On` of its own.
· A surface drawn on **several routes** (at load · at refresh) needs the on/off flag on **every** route,
  otherwise it hides and shows depending on which route came last. And the setter clears the cache of the control panel,
  otherwise the switch "moves and nothing changes".

### BE — processes & resources

#### B1. EVERY process of the app gathers in ONE group — none left out

- An app may start several processes (daemon, window, background job, a library's helper). In the process table of the
  OS, **all of them belong to one group that carries the app's name** — no process stands alone under
  the name of the library that made it.
- **There is a register**: every process the app starts is declared on one line (the name shown · who starts it ·
  how long it lives). A new process that is not in the register = **incomplete**, even when it runs well.
- Applies to **old and new processes alike** — a prebuilt helper of a dependency is renamed/repacked too.
- *A real case: `tray_windows_release.exe` (the Go helper of `systray2`) stood alone for almost two months, while
  `node.exe` had been renamed `zemory.exe` from the start. Renaming half is worse than not
  renaming: the reader thinks everything is gathered.*

#### B2. A background process never opens a console window
Every way of starting it (shortcut · autostart · restart by itself after an update · start from the UI) is hidden.
A black window is a technical surface leaking to the user, and **closing it by mistake kills the process**.
Hiding the console **requires** a way to see the log inside the app — otherwise the diagnosis
of *"why does it not run"* is blocked entirely.

#### B3. One writer per store; several DESTINATIONS, one ledger each
Writing into two different stores is valid. What must be apart is the **ledger of progress**: with one key shared
by all destinations, the one that writes first swallows the part of the next, silently and for good.

#### B4. Two kinds of version-up
① AUTOMATIC (the app checks + downloads + applies by itself) → backend/src/update/ (together with attic/ + dist/ + migrations/). ② BY HAND (settle build X, bring it to the target machine/VM) → git tag → dist/ build → backend/scripts/deploy.* → back up the running build into attic/ BEFORE overwriting → roll back when it breaks. Use what exists, NO new concern.

#### B5. Deploying goes BOTH WAYS
NOT only a one-way push. The target machine has the backup of the last time → verify that it equals the local attic/ BEFORE overwriting (a difference = somebody edited by hand outside the flow, find out first); after deploying, pull the build just replaced back into the local attic/. The same principle as the additive merge of memory sync/share.ts.

#### B6. Tests — running the app is the main test
NOT mandatory — running the app itself = the test; a test folder only for core logic that can silently go wrong (search/migration/privacy). FE: e2e/story co-located or frontend/test.

#### B7. Version numbers
git = source (tag/branch) · dist + Releases = builds · data/snapshots = data · migrations = schema · 05_CHANGES = log. NO `versions/` folder copied by hand. **RELEASE-BASED bump: the version rises only when a build is RELEASED/deployed, NOT per commit/per feature; the USER decides the number (semver M.m.p — minor = feature, patch = deploy fix); all work between 2 releases GATHERS in the next version; source of the number = `package.json` (Node)/`__version__` (Py) — 1 place; release notes = `05_CHANGES`.**

## How to check
- By machine, on the real DOM (`getComputedStyle`, `getBoundingClientRect`, `scrollWidth - clientWidth`), not by eye on an image: control heights per row (F0c, max − min ≤ 0.6px), horizontal scroll on every screen at 1100 and 900 (F12), `scrollbar-gutter: stable` on every scroll area (F14), the colour channel of each state (F11), number of grid tracks = 2 × handles + 1 (F5).
- By the graph: the `api` seam edges, FE calls against real BE routes (F7).
- By count: the markup/CSS variants of one function, `> 1` is off (F0b).
- By eye, where the gate cannot see: how far a divider runs (F1⑥).
- BE: the process table of the OS shows every process of the app under one group and one name, each declared in the register (B1); no console window opens on any way of starting (B2).

## Implements
- Constitution article 9 (fail-open) — F3, a surface dies with its background process and says so.
- Constitution article 17 (one function, one command) — F0b and F6, one function one frame, one piece of content one home.
