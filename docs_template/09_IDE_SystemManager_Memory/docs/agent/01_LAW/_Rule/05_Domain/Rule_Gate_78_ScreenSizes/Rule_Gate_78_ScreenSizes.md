---
id: Rule_78
name: screen-sizes
version: 15
kind: content
code: 05_Domain
checked: [Skill_App_Screens, Skill_App_Base, Skill_App_ShellUse, Rule_Gate_76_DeployChecksFrame]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_78_ScreenSizes @v15 #6ba73d004d68
---
# Rule_Gate_78_ScreenSizes — Every app is built for one list of screens and checked on it

## What
The apps of a system share one list of screens (skill app-screens, `scripts/screens.mjs`): 24 screens from a 21:9 monitor and a 4:3
monitor to a foldable phone and a phone on its side, each with its size, its ratio and the page area a browser leaves. A page holds
on every screen of the list; HOW it is laid out for a window belongs to the kind of its surface (the Sneat frame: the 1920 × 1080
canvas zoomed to the window, skill app-sneat §7). A browser check measures the required screens - every ratio of the list on its
side and upright (v13, the person 16/12: "tính theo tỉ lệ màn hình rồi xoay ngang dọc chứ đâu có ai tính từng độ phân giải"), 16
screens - and may add the others. A check never measures a
list of sizes of its own: such lists drift from app to app, and the screen nobody listed is the one that breaks.

## When
- Writing or changing code that sets the size of a browser page (`setDeviceMetricsOverride`, a viewport, `--widths`).
- Running the deploy of an app that wears the frame.
- Building a layout that depends on the window: a scale, a breakpoint, a full-screen page.

## Do
1. Take the sizes from the list: `import {REQUIRED_SCREENS, metricsOf} from './screens.mjs'`, each screen's page area as the page
   size, `mobile` for a phone. A check with time to spare takes all of `SCREENS`.
2. A size the list lacks ⇒ add it to the list on HS (skill app-screens, version + 1), so every app takes it - as an optional
   screen unless every app must be measured on it; the required screens change only by a decision for every app.
3. Lay a page out by the rule of its kind (the Sneat frame: `layoutOf`, skill app-sneat §7) and hold skill app-screens §3 on every screen: nothing cut, nothing
   over another part, no sideways scroll, text at least 12 px as it reaches the screen.

## Example
- Situation: a sales app's browser check draws its pages at 1440 × 900 and 390 × 844 only.
- ✗ Wrong: keep the two sizes; a store manager's 1366 × 768 laptop cuts the filter bar, a 21:9 monitor stretches the cards, and
  no check ever saw either.
- ✓ Right: the check imports `REQUIRED_SCREENS` and draws every page on the 16 required screens; the cut bar shows red at D10 before the
  build is called good.

## Check
- The hook blocks a Write or Edit in an app repo (one with `frontend/config/shell.json`, or the frame's `frontend/shell/`) that
  adds, in code (comments do not count), a line setting a browser page's size with a number - `setDeviceMetricsOverride`,
  `setViewport`, `--window-size`, `defaultViewport`, `--widths`, `widths: [...]`, `set_window_size`, `resizeTo` - or sizes kept
  apart from such a setter in the same file (`[[1440, 900], …]`, `width: 1440`, `1440x900`) - to a file that does not take the list
  (`screens.mjs`, `REQUIRED_SCREENS`, `SCREENS`). The shared scripts (`screens`, `sneat_glass_check`, `report_layout_check`,
  `ui_check`) and the harness folders are not read (Do 1).
- Running the deploy of an app whose browser check (what the deploy script runs, three levels down, read through to the family's
  shared runner in the frame's `frontend/test/` beside the repo) does not take the list, or
  that passes `--widths`, is blocked once per session as a warning; the retry passes while the apps move to the list.
  `zemory conform` (`rule-conform`, advisory) names every such deploy script as the repo stands (Do 1).
- The hook failing lets the call through.
- At a commit the hook is asked again about every source file it changes, whoever wrote the lines - a shell command, a script, a
  session of another repo, a person - and what it finds is said as a reminder: the commit goes on. A file only moved, or laid by HS,
  is not judged.
- Do 2, 3; judgment: a size added to the list on HS is a change of a skill, and laying a page out by its kind is measured by the kind's own browser probes in each app; the hook sees only a page size set with a number.

## Links · Liên kết
- Implements · Thi hành: `Skill_App_Screens` — the list of screens and the browser check · danh sách cỡ màn và bộ kiểm trình duyệt
- Implements · Thi hành: `Skill_App_Sneat` — the layout of the Sneat frame for a window (§7) · bố cục của khung Sneat theo cửa sổ (§7)
- Related · Liên quan: `Rule_Gate_76_DeployChecksFrame` — the deploy runs the frame's browser check · deploy chạy bộ kiểm của khung
- Related · Liên quan: `Skill_App_Base` — the phone layer and the checker · lớp điện thoại và bộ đo
