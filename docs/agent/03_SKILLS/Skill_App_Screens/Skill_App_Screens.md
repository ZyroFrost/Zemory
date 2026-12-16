---
id: Skill_App_Screens
name: app-screens
version: 8
type: process
checked: [Skill_App_Base, Skill_App_ShellUse, Skill_App_SneatGlass, Skill_App_Report]
installs: [scripts/screens.mjs]
description: The screens every app of a system is built for and checked on - one list of 24 screens (monitors, laptops, tablets, phones, foldable phones) with their size, ratio and the page area a browser leaves, and the 16 screens every browser check measures - each ratio on its side and upright. How a page is laid out for a window belongs to the kind of its surface (the Sneat frame: skill app-sneat). Use when building or checking a page for screen sizes, a scale to the window, a phone or tablet layout, a full-screen page, or the page size of a browser check. Vietnamese triggers - "tỉ lệ màn hình", "cỡ màn hình", "kích thước màn hình", "tự scale", "co giãn theo màn", "màn dọc", "màn siêu rộng", "responsive".
from: _Store/03_SKILLS/Skill_App_Screens @v8 #1e324df68318
---

# app-screens — one list of screens for every app

> Carries out `Rule_Gate_78_ScreenSizes`. The list itself is `scripts/screens.mjs`, installed in every app repo; this page says
> it in words. A screen a page needs that the list lacks is added to the list on HS (version + 1), so every app takes it -
> never written in one app or one check.

## 1. The screens

| Id | Screen | Screen (CSS px) | Ratio | Page area (view) | Required |
|---|---|---|---|---|---|
| D1 | FHD monitor at 100 % | 1920 × 1080 | 16:9 | 1920 × 950 | |
| D2 | FHD laptop at 125 % (the most common office laptop) | 1536 × 864 | 16:9 | 1536 × 730 | ✓ |
| D3 | FHD laptop at 150 % | 1280 × 720 | 16:9 | 1280 × 590 | |
| D4 | HD laptop | 1366 × 768 | 16:9 | 1366 × 640 | |
| D5 | 16:10 laptop | 1440 × 900 | 16:10 | 1440 × 770 | ✓ |
| D6 | 14-inch MacBook | 1512 × 982 | 3:2 | 1512 × 900 | ✓ |
| D7 | QHD monitor at 100 % | 2560 × 1440 | 16:9 | 2560 × 1310 | |
| D8 | Ultrawide FHD monitor | 2560 × 1080 | 21:9 | 2560 × 950 | |
| D9 | Ultrawide QHD monitor | 3440 × 1440 | 21:9 | 3440 × 1310 | ✓ |
| D10 | 4:3 monitor | 1024 × 768 | 4:3 | 1024 × 640 | ✓ |
| D11 | 4:3 monitor (1600 × 1200 at 125 %) | 1280 × 960 | 4:3 | 1280 × 830 | |
| D2r | 16:9 screen upright | 864 × 1536 | 9:16 | 864 × 1406 | ✓ |
| D5r | 16:10 screen upright | 900 × 1440 | 10:16 | 900 × 1310 | ✓ |
| D6r | 3:2 screen upright | 982 × 1512 | 2:3 | 982 × 1430 | ✓ |
| D9r | 21:9 screen upright | 1440 × 3440 | 9:21 | 1440 × 3310 | ✓ |
| D10r | 4:3 screen upright | 768 × 1024 | 3:4 | 768 × 894 | ✓ |
| T1 | Tablet, landscape | 1180 × 820 | 10:7 | 1180 × 760 | ✓ |
| T2 | Tablet, portrait | 820 × 1180 | 7:10 | 820 × 1110 | ✓ |
| P1 | Phone (iPhone 12-16) | 390 × 844 | 9:19.5 | 390 × 664 | ✓ |
| P2 | Phone (common Android) | 360 × 800 | 9:20 | 360 × 690 | |
| P3 | Large phone | 430 × 932 | 9:19.5 | 430 × 750 | |
| P4 | Phone on its side | 844 × 390 | 19.5:9 | 844 × 340 | ✓ |
| F1 | Foldable phone, open | 884 × 1104 | 4:5 | 884 × 975 | ✓ |
| F2 | Foldable phone, open, on its side | 1104 × 884 | 5:4 | 1104 × 755 | ✓ |

- **Screen** is the screen in CSS px at the scaling the system sets: a 1920 × 1080 laptop at 125 % is 1536 × 864.
- **Page area** is what CSS sees in a full-screen browser window: the screen less the browser's bars (about 130 px on a
  computer, 80 px in Safari on a Mac, 180 px on a phone with its bars shown). A check sets the page area, never the screen.
- **Required** are the 16 screens every browser check of an app measures before a build is called good: one screen per ratio
  (16:9 · 16:10 · 3:2 · 21:9 · 4:3 · 10:7 tablet · 19.5:9 phone · 5:4 foldable), on its side and upright (v7, the person 16/12:
  "tính theo tỉ lệ màn hình rồi xoay ngang dọc chứ đâu có ai tính từng độ phân giải"). The frame zooms one canvas, so within a
  ratio only the zoom changes; the two things the real size decides stay inside the set - the phone layout (P1 · P4 · D10r) and
  the zoom clamp (D10 at the low end, D9 at the top). A screen the list lacks the other way round is the listed one turned:
  width and height swapped, the browser bars kept on the height. A check with time to spare measures all 24; an app adds
  another screen of the list by its id, the required 16 stay the floor.

## 2. The layout a window gets

The layout is not part of the list: it belongs to the kind of the surface, since two kinds arrange a page differently.
- The Sneat frame (Sneat, SneatGlass): the 1920 × 1080 canvas zoomed to the window, the phone layer, one column for a full-screen
  scene - skill app-sneat §7. `layoutOf` · `zoomOf` · `textUpOf` in `scripts/screens.mjs` compute that rule for the checks
  that import them.
- Another kind writes its own rule where its surface is kept, and holds §3 on every screen of the list.

## 3. What a page holds on every screen

- Nothing cut, nothing drawn over another part, no sideways scroll of the page itself (a wide table scrolls inside its frame).
- Text never below 12 px as it reaches the screen (zoom included); a control never below 32 px tall on a computer, 44 px on a
  phone.

## 4. The browser check

```js
import {REQUIRED_SCREENS, metricsOf} from './screens.mjs';
for (const s of REQUIRED_SCREENS) {
  await cmd('Emulation.setDeviceMetricsOverride', metricsOf(s));   // the page area, mobile for a phone
  // draw every page, both themes; a finding names the screen: s.id + ' ' + s.view.join('x')
}
```

- Never a list of sizes of the check's own, never `--widths`: a size missing from the list is added to the list.
- Another screen an app is used on: `SCREENS.filter(s => ['D1', 'D4'].includes(s.id))` beside `REQUIRED_SCREENS`.
- `node scripts/screens.mjs --list` prints the table with the layout each screen gets; `--required` the 16 page areas;
  `--json` everything.
- `scripts/ui_check.mjs` (skill app-base) measures the required screens unless its config names widths.

## Implements · Thi hành luật
- `Rule_Gate_78_ScreenSizes` — the list, the layout rule and the screens a check measures · danh sách, luật chọn bố cục và các cỡ bộ kiểm phải đo
