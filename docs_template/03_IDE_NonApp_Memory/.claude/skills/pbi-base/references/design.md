# Design of a Power BI report — colour, interaction, layout

> Part of `Skill_PBI_Base`. Applies in full to `Red` and `White`; `Classic` keeps the old design (a spot off the standard is REPORTED, not reshaped);
> `Legacy` is not touched. The rules here speak by ROLE; the real values (colour codes · frame figures · measures of the original page · logo) are kept by the
> steward: the table of design values (key `design_values`), the theme (`theme_file`), the icon library (`icons_dir`), the original template
> (`template_report`) in the values of the cluster. Working on the JSON: skill `pbi-pbip`. Machine check: the gates of `pbi_gate.py` named in each section.

## 1. Colour

### 1.1 The palette is a closed list

- Two tables, two roles: the colours of the FRAME and of STATES (accent · text · background · lines · up/down) and the DATA colour range (`dataColors` of the theme).
  An accent of the frame is never the colour of a data series.
- Roles in the frame table: main accent (titles, borders of blocks, the button strip; also the colour of DOWN) · dark accent · level 2 of the row hierarchy ·
  hover · UP (the text version on white + the light version for a % label over a dark column) · TEXT on a light background · three greys (lines,
  secondary background, borders — never for text) · page background · white block background.
- A colour outside both tables is needed ⇒ ask, never mix one. A colour added by oneself lives on in one file and nobody knows whether it was meant or a slip.
- Load the theme, never type colour codes into single visuals. Deliberate exceptions: system colours (text, grey, up/down, matrix header) are written as codes;
  to give this chart another colour than that chart ⇒ write it in `objects.dataPoint` of the visual (the theme assigns by series order, so every chart takes slot 1)
  and note why.
- Checked by machine: every colour code in `<Name>.Report/definition` belongs to the two tables (except the theme file itself); gates `theme-standard` ·
  `chart-palette`.

### 1.2 The data colour range is written as theme references

- `ThemeDataColor` with `ColorId` = 2 + slot position (`0` = background · `1` = foreground · `2` = `dataColors[0]` …) and `Percent` = 0.
  A `Percent` other than 0 makes a colour outside the palette in BOTH directions; the negative one (darker) is the worse, for it still looks "in tone".
- A visual lifted from a demo template often carries a `ColorId` pointing past a shorter palette plus a `Percent` other than 0 ⇒ washed-out grey text while the JSON is still valid.
- Checked by machine: `grep -ro '"ColorId": [0-9]*'` ⇒ only `0..1` or a data slot that exists; `grep -ro '"Percent": [-0-9.]*'` ⇒ only `0`.
- Order of use: card *i* of a card row → slot *i* (going round); chart: the main series take the slots in order, the next chart in the same tab goes on from there
  (two charts side by side never share one); a comparison period (LY · LM · LMTD · LW · Target) in the comparison grey, a second comparison period in a darker grey; a chart split by
  a fixed group assigns colours by the fixed value list of the group, not by order of appearance (when a filter removes a series the others
  keep their colours); `(Blank)` in the comparison grey.
- A chart with ONE series: the colour sits in the `dataPoint` entry WITHOUT a selector — with `selector.metadata` Desktop ignores it and draws slot 1.
- A combo chart cannot colour single columns (`showAllDataPoints` has no effect) ⇒ to give each column its colour use a plain `columnChart`.
- Done by: `mix_palette.py` (skill `pbi-white`); checked by: `chart-palette` · `chart-fill-shape` · `compare-grey`.

### 1.3 Text colour — two choices, no grey

- Light background ⇒ the TEXT colour of the table; dark background ⇒ white. The three greys are for lines, borders, backgrounds — as text they sink. The main accent
  may be used for titles.
- Applies wherever there is text: value and label of a card · row/column headers of a table · axis labels · legend · text boxes.
- Text is written with the colour code; where `ThemeDataColor` is forced, `ColorId` is inside the palette and `Percent` = 0.
- In the theme: `foreground` · `foregroundNeutralSecondary` · `neutral` · `textClasses.label.color` carry the text colour;
  `foregroundNeutralTertiary` stays grey because Power BI uses it for grid lines.

### 1.4 Up / down

- Up · down · neutral are three colours of the table; down reuses the main accent, no fourth red is added.
- `good`/`bad`/`neutral` of the theme do not colour text. A card showing a measure that returns a STRING (`"+2.30% ↑"`) must wire `value.fontColor`:
  ```
  ① a measure returns the colour code (preferred — it reads the very string shown, so the colour never disagrees with the sign):
       measure '<name> Color' = VAR t = [<shown measure>]
           RETURN IF(ISBLANK(t), <text>, IF(LEFT(t,1) = "-", <down>, <up>))
       wired into value.fontColor -> solid.color.expr.Measure
  ② Conditional Cases on a NUMERIC measure: value.fontColor -> solid.color.expr.Conditional.Cases[] (when more than two levels are needed)
  ```
  Pattern ① compares `LEFT(t,1) = "-"` ⇒ the shown measure adds the `+` for positive numbers itself.
- Checked by: `pct-color`.

### 1.5 Three layers of background

```
button strip (navigation column)            dark accent — so the white icons stand out
the button's own tile + content background  the SAME code (border grey)
content block                               white, border in the main accent
```
"The button background" is the light tile of the button, not the dark strip behind it; the page background keeps the colour of the strip. Do not trust the name of a shape (`WhiteBG…` may not be white)
— open it and measure.

### 1.6 Highlight by purpose, never copy the colours of the old report

1. Trace why the old report coloured it: driven by a STATIC data column ⇒ the purpose is structure (row level, group); driven by a threshold or a comparison
   ⇒ the purpose is performance. Trace it in the data (the colour column is usually a DAX column computed from a static flag column), do not guess.
2. Structure ⇒ level 1 the main accent, level 2 the colour "level 2 of the row hierarchy" of the table; performance ⇒ the up/down pair.
3. Never copy the old colour codes: the old report chose them for its own background.

- A matrix cannot be bold by condition — only text and background colour ⇒ a row hierarchy has to be shown by colour. Colouring by row: `values.fontColor`
  → a measure returning the colour code, selector `{"data":[{"dataViewWildcard":{"matchingOption":1}}],"metadata":"<queryRef of the numeric column>"}`, one entry
  for EACH numeric column. Colouring the BACKGROUND by condition has no precedent yet — not done before it has been tried.

### 1.7 Matrix — one style for every table

Column header on the matrix-header background, white bold text `10D` · row-name column in the text colour on white · alternating rows in two backgrounds (a heat map `FillRule`
is kept) · total/subtotal bold on a pale background · a % column by the measure's FORMAT, coloured up/down by that measure itself (a measure declared
`pct_neutral` is not) · horizontal lines only · title like a chart's: shown, left, Segoe UI Semibold `12D`, text colour, no background; no
technical name `Table_…` shown. Done by: `mix_palette.py --matrices`; checked by: `matrix-style` · `title-style`. Detail: skill `pbi-white` §4l.

### 1.8 Icon on a KPI card

Square, anchored to the top right corner, 5 px from the top and right edge of the card background, side = 60 % of (card height − 10) rounded down to the 5 grid; the number box stops
5 px before the icon; colour = the theme slot of the number on the card; icons come from the library of the cluster; one icon stands for exactly one metric. Done by:
`card_icons.py render | place`; checked by: `card-icon`. Detail: skill `pbi-white` §4m.

## 2. Visuals and interaction

### 2.1 Text in a shape — two places

`objects.text` (text in the body of the shape) and `visualContainerObjects.title` (the title strip of the container) are two different objects. The title
route must turn on `background` and colour it, otherwise the text stands on a transparent strip. When changing a shape, open it and see which route it uses.

### 2.2 A button that can be pressed

- `visualLink` lives in `visual.visualContainerObjects.visualLink`; placed in `visual.visualLink`, Power BI still opens the file and says nothing, and
  the press does nothing. `shape` and `image` both carry `visualLink` in the right place.
- Every `visualLink` of type `Bookmark` points at a bookmark that exists. Decorative bars and borders have a lower `z` than the button layer.
- Checked by: `visual-link` (blocks opening Desktop too).

### 2.3 A bookmark captures the whole page

- A visual not named in a bookmark keeps the state it has ⇒ one left out lives on through every change of tab.
- Declare every leaf visual (`visualContainers`) and every group (`visualContainerGroups`, parent-child tree); declaring a group does not replace declaring its leaves.
- The filter panel and the slicers inside it are in the capture too (usually closed).
- Build it from ALL visuals of the page (default state from their `isHidden` plus every parent group), then override the few exceptions of the tab.
- Checked by machine: number of `visualContainers` entries = number of leaf visuals of the page; every group present. Procedure and the gates `bm-*`: skill `pbi-pbip` §3.

### 2.4 Slicer

- `objects.header.show = false` is declared explicitly (undeclared means ON), and `visualContainerObjects.title.show = false`; the label of a filter is a
  separate text box. Checked by: `slicer-style`.
- No slicer shows `(Blank)`: filter by a flag the dim already has (e.g. the display-row flag) on EXACTLY the slicers that need it — do not deselect
  `(Blank)` (one press of Clear brings it back), do not put the flag at report level (it empties other visuals). The check on the DW for every column that feeds a slicer:
  `SUM(CASE WHEN <column> IS NULL OR LTRIM(RTRIM(<column>))='' THEN 1 ELSE 0 END)` = 0 after the report-level filter. Checked by: `slicer-blank`.

### 2.5 Labels of a time axis, and key columns

- A period axis shows `MM/YYYY`, never the period code (`202601`). The label column lives in the date dim, sorted by the code column:
  `PeriodLabel = Text.PadStart(Text.From([Month]),2,"0") & "/" & Text.From([Year])`, `sortByColumn: YearMonth` (without it the axis sorts
  as text: `01/2026` before `12/2025`).
- A key column is never a label for readers in `Category` · `Rows` · `Columns` · `Series` · `Legend`: `YearMonth` · `DateKey` · row code
  · store code/ID · unit code · derived key · order column. `displayName` carries no code either (`Kỳ`, not `Kỳ (YYYYMM)`).
- Import model: a new column needs a data reload; until then a chart on the new column is empty — the right state of the step in between.
- A fix scans the WHOLE report, not only the open page. Check: `grep -c '"queryRef": "<date dim>.YearMonth"'` over every
  `visual.json` ⇒ 0, the same for every key column above. A week axis declares `sortDefinition` on the week column: gate `axis-sort`.

### 2.6 The icon library

- One FLAT folder at the steward's (`icons_dir`); origin is written in the `README.md` of the library (table icon → original set), never by folders.
  A report copies the icons it uses into its own `StaticResources`; the library is the original, a report never points straight into it.
- Name `<name>[_<number>][_red|_white].png`: lower-case ASCII, words joined by `-`, a numbered variant joined by `_`, the colour is the last suffix.
- Adding an icon: ① look in the library first · ② name it by content, not by the downloaded name · ③ another drawing = a new number, never overwrite the content of
  an existing name (a report that declares it would silently change its picture) · ④ all three colour versions (black original · `_red` accent · `_white`), a missing one
  is made from an existing one by replacing the RGB channels and keeping alpha; accept when all three have the same number of opaque pixels.
- Even stroke width ≈ 17 px on a 512 image, measured as `2 × (opaque px) / (border px)`. Recommended source: an outline set under the MIT licence with no duty of
  attribution (e.g. Tabler) — lower `stroke-width` and measure again (the default 2/24 gives ≈ 43 px). Render on a transparent background with a headless browser.
- Never put in: colours outside the palette · duplicates (compare the PICTURE: alpha channel, scaled to 128×128, binarised, hashed) · names with spaces, brackets or
  capitals. An icon from a set whose licence is not verified ⇒ ask before it goes into a build handed out.
- An image used in a report must have a real file and be declared in `report.json › resourcePackages`: gate `images`.

### 2.7 Icon colour follows the background it stands on

- A button that is not active stands on the dark strip ⇒ icon `_white`; the active button turns its tile light ⇒ the black original icon. `_red` is never used on the dark strip.
- The mark of "open now" has two layers: the icon and the light patch under it — changing page changes both. Check: each page shows exactly one patch,
  at the same `y` as the tile with the black icon; `BT_Page_*_Off` uses a `_white` image, `BT_Page_*_On` uses neither `_white` nor `_red`. The gate `on-off-pair` keeps each `_On`/`_Off` pair:
  exactly one shown, same coordinates, `_On` on top.

## 3. Layout

### 3.1 The 5 grid

```
MARGIN TO THE BORDER   5   a visual from the edge of the background or frame that holds it
GAP BETWEEN TWO BLOCKS 5
OVER THE BORDER        0   never
ADJACENT BUTTONS      60   leading edge → leading edge (a 50×50 button ⇒ a gap of 10)
GRID                   5   every x · y · width · height of every object is divisible by 5
SPLITTING ONE ROW          width of a cell = (width of the content area − 5 × (N − 1)) / N
```
- Over the border ⇒ lower the block by 5 AND cut its height by 5 (the bottom edge stays); only pushing it down lands on the next block.
- The margin of 5 is kept by the GROUP: children fill the parent group (their `position` is relative and starts at 0) — a child indented 5 more shows the reader 10.
- Margin or gap changed ⇒ split the widths again, do not only move positions; the right edge of a row of cells equals the right edge of the block below.
- Dragging by hand in Desktop leaves decimals ⇒ bring them to whole numbers divisible by 5. A frame copied from the template is brought to the grid too.
- Deliberate exceptions of the template (e.g. the underline of a tab) are written in the table of design values; leave them as they are.
- Checked by: `grid5` · `equal-split` · `bg-inset` · `page-margin`.

### 3.2 White frames

- No visual stands bare on the page background: each visual is on a white frame with rounded corners; several small related visuals share one
  large frame with a name of its own. The figures of the frame (corner radius, border width and colour) come from the table of design values, never chosen freely.
- Equal margins on every side and every frame; frames are aligned: left edges in one column share `x`, top edges in one row share `y`. Check: the number of distinct
  `x`/`y` values equals the real number of columns/rows.

### 3.3 Buttons and the navigation column

- Every row of buttons is spaced 60 from leading edge to leading edge: tile *i* at `i × 60`; a group of *n* buttons is `(n − 1) × 60 + 50` long. Check: the differences of `y`
  between neighbouring buttons in a group (patches left out) are all 60.
- The navigation column has exactly as many buttons as there are real pages, by `pageOrder`, from the first tile; a page removed moves the remaining buttons up.
- The places of the fixed button groups of the frame (top right corner, the pair of function buttons at the bottom) come from the original page of the template — diff with that page,
  do not compare with a figure copied into a document.

### 3.4 Pages and the title strip

- A delivered file holds only real pages: the sample pages of the template connect to the demo model and report field errors for ever. To see a sample, open the original template.
- Deleting a page ⇒ in the same pass: remove its button · point the remaining buttons at real pages · the button of the page in view shows the state "selected" · delete
  the bookmarks of the page and unregister them in `bookmarks.json`. Copying a page ⇒ duplicate its bookmarks (otherwise the buttons jump back to the original page).
- Two title areas: title 1 (beside the logo) = the function of the report, owner code removed, words separated, in CAPITALS, the same on every page; title 2
  (on the right) = `displayName` of the page, written as a caption. The font sizes of the template do not change; a long name is cut ⇒ REPORT it, no smaller font, no wider box.
- The title strip is copied WHOLE from the original page of the template, `padding` included (it is not in `position`, so the grid gate does not see it). Check: flatten
  the two title shapes and compare every key between pages — the ONLY key allowed to differ is `text` of title 2. Checked by: `header-text` ·
  `title-padding`.

### 3.5 Building on an existing frame — only the data is replaced

| May change | May not change |
|---|---|
| the measure/field wired into a visual | `position` — x · y · width · height |
| `displayName` of a projection | `fontSize`, font style, colours typed in the visual |
| a string of text that was asked to change | spacing · order · z layer · groups |
| | adding `visualStyles` to the theme |

- An element that looks "wrong" is often deliberate (a card meant to touch the next area, a title size set beforehand). Text cut off or a component that does not fit ⇒ REPORT it;
  changing its shape is a presentation decision, shown first (`Rule_Keys_62_DesignChangeApproval`).
- Measure before changing: note the original `position` of every visual about to be touched, so it can be undone.

### 3.6 Accept by eye, settle figures on the real build

- Lifting a visual from the template inherits every default of the template, also those with no line in the JSON ⇒ open Desktop and look, do not
  accept by reading JSON.
- Layout figures are settled on the real build: a request of the form "at least N apart" ⇒ build it for the requester to see before N goes into the standard. A figure written into
  the table of design values comes with the original page it was measured on.
