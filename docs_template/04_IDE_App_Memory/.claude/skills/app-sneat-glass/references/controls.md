# app-sneat-glass — 5. Controls and effects

> Part of the skill `app-sneat-glass`, moved here whole; it binds like the skill itself.

## 5. Controls and effects

- **Corners are rounded lightly, as the kit has them:** cards, fields, buttons and menus `.375rem`, dialogs and large frames
  `.5rem`, never more - except a shape round on purpose (a pill, a circle: its radius reaches half its height). [radius-kit]
- **A select opens a glass menu,** never the browser's own list: it springs in, is opaque, marks the chosen item, keeps the
  keyboard (arrows, Enter, Escape) and fires `change`. Inside an open dialog the menu joins the dialog (the top layer).
- **No per-cell hover squares:** in card view a card is one panel; the kit's `table-hover` paints each cell and is turned off
  there. [card-hover]
- **Effect elements carry no browser decoration:** a pill made of a list item has `list-style: none`; close buttons sit inside the
  row they close. An element an effect puts into a control (a ripple ring) is placed out of the flow by the kind's own CSS -
  one effect per control, never a former kind's effect whose CSS is gone (its ring then sat in the flow and grew every button
  it was pressed in). The browser test presses each dialog button with the real pointer and measures it while held (§6).
- **A floating menu over a glass card** (a row's dots menu, a select's menu, a filter's list) is placed on `<body>` (or the open
  dialog): a card with `backdrop-filter` becomes the box a fixed menu is placed in.
- **A menu is as wide as its words:** a menu opened from the page bar or the page tabs takes the width of its longest name
  (10rem at least), never the width of the row it hangs in, and stands whole inside the window. [menu-width]
- **Every effect of the Glass template** keeps its `FX:` marker in the code (`app-glass`); the cards of a page rise in one after
  another when it shows (FX: reveal). (v99, the requester 27/11) **The pointer effects are alive and seen:** the light spot follows the
  pointer in a colour that shows in every tone (`--g-sheen` is never transparent), a `.tilt` panel leans, a `.magnet` button is
  pulled; the probe moves the pointer over each as a person does. (v109, the pointer light is the top layer and does not
  vanish over a gap) **The light is the top layer of the whole page** (frame 1.50.5, `.g-spot`): one
  fixed layer above every card, gap, bar and dialog, taking no pointer, following the pointer over a card and over the gap beside
  it - never drawn inside each card, where its edge cut it. A frame before 1.50.5 is measured on the card's own light. (v110,
  the light had stood off the centre of the pointer) **The light's centre stands under the pointer on screen** at every page
  zoom: the pointer's screen px are turned into the zoomed page's px before they are written; the probe measures the centre on
  screen within 2 px, and once more with the page zoomed to .8 when the screen is not zoomed. (v111) A move and its read count only when the page zoom is the same at both: the frame may put its own zoom back in between. [fx-alive]
- **Scrollbars are the Glass template's** on every scroll box (12 px, a soft rounded track, the accent gradient thumb inset by
  a transparent border), never the browser's default; no rule sets `scrollbar-color` or `scrollbar-width` (Chromium then drops
  the template's parts). [scrollbar]
- **A pinned header row or column is the card's glass, clear through:** with glass on it paints nothing of its own - no fill,
  no blur layer (a layer inside a glass card only blurs the card's white: a white band; a table cell cannot carry a
  `backdrop-filter` anyway). The rows that scroll under a pinned header are CUT at its lower edge instead: the table body is
  clipped from the scroll offset (`clip-path: inset(var(--st) 0 0 0)`, `--st` set from the scroll box's `scrollTop`), so
  nothing reads through its titles. A pinned FIRST COLUMN is cut the same way sideways: each other cell clips what lies under
  the column (`clip-path: inset(0 0 0 max(0px, --sl + --fw - --x))` from the box's sideways offset, the column's width and the
  cell's left). With glass off a pinned cell carries the solid fill. [pin-cover]
- **The vertical scrollbar starts under the pinned header:** the scroll box carries the header's height (`--th`) as its
  scrollbar track's top margin, so neither the thumb nor the rows reach up beside the titles. (Probe of the browser test, §6.)
- **The glass switch sits in the account menu** beside light / dark, on while glass is on. [bar-switches]
- **What a page card holds keeps the kit inset:** the first inner card (a record card of its grid view, a tile; a panel or a
  figure card never stands in a page card, v149 [card-nested]) starts at least 1rem inside the page card body - below its top
  edge and within its sides - never flush; a table stands in its framed box, inset the same room (v78). [card-inset]
- **Only the kit's controls, one font:** every control is `form-control` · `form-select` · `form-check-input`, every dialog label
  `form-label` · `form-check-label`, forms on the kit's grid (`row g-*` · `col-*`), the token font everywhere - svg text and numbers too - and
  that font really LOADED: the app ships the font file itself (a font only named falls back to the system font unseen); no class
  of a former kind survives a port. A switch keeps a gap to its label. [kit-controls] [switch-gap]
- **The sign-in page keeps its own look but the app's font and reading size:** the token font, labels and fields 16 px (a
  field under 16 px makes a phone zoom the page on focus), notes 14 px or more. Sizes are measured as shown: a page drawn on a
  fixed canvas and zoomed to fit sets every size as a floor on screen (size × 1/zoom, never below the written size); the check
  multiplies the font size by `currentCSSZoom`.
- **A scrolling list never squeezes its rows** (a dropdown, a dialog list): the rows of a height-limited flex column keep
  their height (`flex-shrink: 0`), none overlaps the next; the list keeps a scrollbar gutter. [list-rows]
- **The folded menu is centred:** the badge, its brand row and every icon on the rail's centre line, within 1 px; the brand row
  is the rail's width while folded, never the kit's own (v43: the badge stood 6 px right of the icons); the brand
  word leaves no room behind. Each folded row is a square, so the lit pill on it is a square too (v44). [folded-centre]
- **The folded rail is slim and its badge whole** (v41; v43): 64 px (4rem), not the kit's 84; the badge 28 px at least, inside the rail, uncut, in its own shape - never
  squeezed or stretched. [rail-slim]
- **No fake button:** every button does something - a link styled as a button never points at the page already open; an
  item that would (a notification about the home page) gets the action it means (open that app, turn that card) or none.
  [real-actions]
- **Every data table keeps column resize,** both ways: a visible `col-resize` handle per header cell in list view; the widths
  are a UI setting of the person. A resizable table lays out by its set widths (`table-layout: fixed`), so a column narrows as
  well as it widens: a hand pushes it in down to 48 px, under its longest word, and its words then wrap - inside a word where one is
  longer than the column, a figure kept on one line too - never cut (v159, shell 1.85.9: `data-tight` on the table names such a
  column); the widths a person set stay as set, longer rows, a larger text and a wider frame never take them back; the press
  that ends a drag never sorts. The automatic layout keeps every word whole: a column as wide as its longest line. Widths no one set follow the content: headers and short words whole on one line, the longest
  text takes the room left. A dragged edge moves room between its two sides only: pulled right, the columns after it give the
  room they do not use first, then narrow; pulled left, the column after it takes the room; no other column grows, and with
  nothing left to give the table scrolls sideways (v144, shell 1.78.0). Widths are measured on the layout (`offsetWidth`), never the painted page (a page rising in is scaled);
  a drag starts from the width drawn now and is followed on the window until the button is up (a handle drawn anew mid-drag
  must not end it); the handles carry no listeners of their own - one listener on the document takes every handle and each
  table keeps its widths on itself (a handle left from an earlier install, its listeners removed, never started a drag), and a press is taken by where
  it is - within 8 px of the right edge of a header cell - not by its target (another element may hold the pointer);
  header cells drawn anew get their handles back. A port carries the handles' CSS too. [resize] (The drag
  itself is a probe of the browser test, §6.)
- **Every chart shows its numbers,** as a report does: a value on each bar, data labels on a line (every point when they fit,
  else the highest, the lowest and the last), the share of each donut part beside its value. [chart-labels]
- **A touch screen changes the theme at once:** the theme-reveal circle (a view transition) runs only for a fine pointer;
  on a coarse pointer the page repaints directly, since phone browsers can keep the old snapshot on screen while the
  setting is saved. The phone's browser bar (`theme-color`) follows the theme.
- **The page declares its colour scheme** (`<meta name="color-scheme" content="light dark">`, `html { color-scheme }` = the
  theme), so the forced dark mode of a phone browser leaves the person's theme alone. [color-scheme]
- **The kit's icons:** ship only the icons the code names (a generated subset of the kit's icon CSS, checked by the build), not the
  whole set. Every icon of the shell - top bar, menu, command palette, page bar, menus - comes from the kit's icon set
  (`bx-…`), the page's icon the same in the menu and the palette; no emoji or typed sign stands in for one. [kit-icons]
- **Every figure card shows a percentage:** the change against the period before - WoW / MoM / QoQ by the range chosen, red
  when it falls - or the share the figure holds (people who signed in of the open person accounts, the top app's share of
  sign-ins); one second line may hold one more fact (agents apart from people). [kpi-pct]
- **The four Insights figures are distinct:** the account figure splits its main line into two halves, person accounts and
  agent accounts, each with its count and, on the percentage line under it, its share of their combined active total (the two
  shares add to 100%); the fourth figure reports apps used, its share of enabled apps and the enabled-app total, never repeats
  the sign-in comparison. [insights-kpis]
- **Every Insights figure has four typography roles in this order:** card title, main content, percentage, secondary content.
  Main content is larger than the title; percentage is stronger and differently coloured than secondary content. In the
  account figure each count is main content and the account-kind label beside it takes the secondary role, so a half never
  outgrows a narrow card. [kpi-type]
- **Figure cards on one row keep their lines level:** main line, percentage line and secondary line start at the same height
  in every card of the row, measured on the layout (a card rising in or leaning under the pointer does not count), and no
  line is wider than its card. [kpi-align]
- **The pointer effects can be turned off:** Settings › Appearance switches the light spot, sheen, tilt and ripple off for the
  person (UI setting `fx`, kept with their other UI settings; `html.fx-off`); the glass panels stay. The light spot under the
  pointer also has a switch of its own (UI setting `spot`, `html.spot-off`): off, the cards still lean.
- **Filters are report slicers, for fields of few values only:** a pick list (multi-pick with select all and clear, or a single
  pick) holds 10 values at most - status, kind, app, role, level, action; a column of dates gets a date range (from - to). The
  main records of a page (people, addresses, departments, heads) are found with the search box, never listed in a filter. A
  filter that is set is marked (`.filter-field.on`, its APPLIED value). A filter's list hangs on `<body>` under its control,
  like every menu over a glass card. [filter-set] An ordered time axis (the months of a year, quarters) is no list of records:
  it keeps all its values and is declared so (`data-filter-kind="period"`); a period the page always holds (from - to, never
  empty) is never marked set (`.on`) and is never cleared by Clear.
- **The filter button always opens its popover;** the person pins each filter on the bar or keeps it there. The popover's
  head is ONE line (v41: a tick per filter ate the popover's room): the pinned filters as chips (x unpins one), Pin
  all and Unpin all as two icons at its end; each filter in the popover carries its pin on its own label line, adding no
  height [pins-slim]; then every filter not pinned; it keeps one fixed width
  (22rem) whatever is pinned. The pins are the person's UI setting `filter_pins` (a JSON map page path → filter ids), so they
  hold in every app; a page with no pins of its own follows the UI setting `filters` (`bar` pins all, `popover` none). A
  phone keeps every filter in the popover. A pinned or unpinned filter FLIES from where it stood to its new place (FX: flip:
  its start noted before the pin, kept until it has moved - the bar's row comes one render after the first pin). Pinned
  filters stand against the filter button on the bar's one line, each one control carrying its label ("Role: All") at its
  standard width (12rem) at most, shrinking together, never pushed out, never a second line. [filter-row] [bar-anchor]
- **The popover fits the window and runs on Apply:** it never runs off the screen - its pins and filters scroll inside it
  (a body with its own scrollbar, its height set from where it opens), and its foot stays in sight at its bottom with Clear
  filters beside Apply. A filter changed in the popover is a DRAFT (`.filter-field.pending`): the rows do not move until
  Apply runs every draft at once (its count on the button: "Apply (2)"); closing the popover drops the draft. A pinned filter
  on the bar filters at once. [filter-pop] [filter-count]
- **The filter count and the X:** the filter button counts the filters that are set (applied, not drafts); while one is set
  the bar shows the X that clears them, beside the filter button - with filters pinned or all in the popover. [filter-count]
  A value the page always holds (the period of a report: a from and a to date that are never empty) is never counted as a set
  filter and Clear leaves it: a page just opened, nothing applied, shows no count and no X; pressing the X sets the count to 0,
  takes the X away and changes what the page shows - an X that changes nothing is a fake button (the probes of §6).
- **Every filter is cut where the rows are limited:** a list the server sends with a row limit (the newest N rows of a log)
  is filtered by the server's query, BEFORE the limit - each filter (period, app, level, account kind, actions, day range,
  text) goes to the query; cut in the browser over the newest rows, a filter of earlier days or a rare value finds nothing.
- **Every date follows the person's date format:** a date the surface shows or takes (a cell, a filter, a calendar) follows
  the family setting `date_format` (`vn` dd/mm/yyyy, `us` mm/dd/yyyy) and the app's language - the app's own date field and
  calendar (week from Monday), never the browser's date input, which follows the browser's locale. [date-format]
- **A date range offers its relative periods, as Power BI's relative date filter** (v51; six buttons from v154): beside its two
  dates every range has, in row 1, the four kinds of period Week · Month · Quarter · Year and, in row 2, the pair of the kind
  that is open - the one before, then this one (Last week · This week, Last month · This month, Last quarter · This quarter,
  Last year · This year). The value is the TOKEN, not two dead dates (`week`, `lastWeek`, `month`, `lastMonth`, `quarter`,
  `lastQuarter`, `year`, `lastYear`): "this month" is the month of the last day the data has (today when the page has no such
  day); a week runs Monday to Sunday, a month and a quarter are whole calendar ones, a year Jan 1 to Dec 31; the control names
  it ("Tháng này (11/2026)", "Quý trước (Q3/2026)"); the app keeps the token in the person's settings, so the page opens on the
  newest period the next time; a newer last day moves the period with it. An app that keeps the token accepts all eight, on its
  backend too. A range of another shape is typed as two dates. [date-relative] The pair of quick picks is one group of the
  frame's switch (v56) - grey glass framed at rest, the chosen one in the accent fill with the sheen, as the view switch, never
  the outlined accent button - spanning the row of the two dates in equal parts. [date-quick-even]
- **Row 1 of a period filter is the four kinds of period, in one order** (v152; on every page from v154): week · month ·
  quarter · year (values `week`, `month`, `quarter`, `year`), in that order, all four on every page - a page that cuts its
  numbers by none of them too, since a kind left out would take its pair of quick periods with it. They stand inside the one
  period filter (filter-kind) above row 2, one group of the frame's switch as wide as row 2 in equal parts. Exactly one kind is
  open (`aria-expanded="true"`) and row 2 holds its pair and nothing else (ids `-rel-last<Kind>` then `-rel-<kind>`). Pressing a
  kind opens its pair and, where the page cuts its numbers by it, sets the cut; the chosen cut is lit as a chosen quick period
  is, and an open kind that is not the cut wears the accent ring. A kind the page cannot cut by - not handed in `grains`, or
  handed `Option.disabled` - is dimmed (`data-cut="off"`) with its reason on hover (`Option.tip`, else the frame's own words),
  never hidden, and a press on it still opens its pair, the cut staying where it was. The frame draws all of it (shell 1.85.0
  `DateRange` `grains`); an app hands the values and their names, and never draws a cut control of its own. [date-grain-four]
- **A person reads names, never codes:** a pick list, a filter, a badge or an action name shows the name of a value from the
  dictionaries, never its stored code (`data_query`, `login_ok`); a code outside the list reads as "Other action". The action
  codes are the family's closed list (the app contract of the family database): the app keeps that list with a name for each code in every
  language, and a static test checks the list covers the contract when the contract is on the machine. [no-raw-code] (v87, the
  requester 25/11: a Group filter listed `data` and `ops`) a bare lowercase word is a code too, and so is a table column whose every
  cell is one (a column named `Mã` / `Code` / `ID` shows codes on purpose). (v98, Audit 27/11 through the system-manager repo) A
  table of raw evidence - the rows of a log shown exactly as stored, marked `data-raw-evidence` on the table or a box around
  it - keeps its codes in its columns: they are data; a badge, a filter or a pick list is read as before, also inside it. A pick list drawn only while open is opened as a person
  opens it - each filter on the page, on row 2 and in the filter popover - and no option may read as a code. [names-in-lists]
  Any list built from stored values names each value: `optionsOf(values, v => name(v))`, never `optionsOf(values)` alone.
- **The page speaks the language chosen** (v88, the requester 25/11: the two dictionaries were only compared key for key, and no
  check ever looked at a page in English): switched to English by the language buttons of the account menu, no word of the
  frame or of the app shows Vietnamese - buttons, labels, column headers, headings, tabs, dialog titles, box hints, the
  tooltips of controls. Data keeps its own words (table rows, pick-list options, report content, the person's name); a name
  that is data but stands where a word would is marked `translate="no"`. The probe switches the page back as it was, once per
  page and browser. [lang-both]
- **The status dot is whole:** an online avatar's dot sits on its edge, and no box around it - a button or a menu row that
  clips for its ripple - cuts it. A count on a button (the bell's unread, `.badge-notifications` or `data-count-badge`) stands
  whole out of it the same way (v33: the count was cut inside the bell's round button). [dot-whole]
- **An avatar stands inside the box that holds it:** a box never smaller than its avatar - a fixed 100 px box held a 120 px
  profile avatar, which ran over the gap into the name (v35). An avatar stack, overlapping on purpose, is left out.
  [box-holds]
- **A chosen tab is a filled pill, as in Sneat:** a row of tabs (`.nav-pills`, a tablist) shows its chosen tab with its own fill
  or the sliding pill under it - never bare words standing loose on the page (v35). The family frame fills a `.nav-pills` row with no pill of its own. [tab-pill]
- **Every page has its row-2 panel** - the page's own bar (`page-toolbar`) under the top bar: row 2 of the compact frame
  (`#page-bar`), or the page's first card in the classic frame. A page that is not one page card fills it with the frame's
  `PageToolbar({start, tools})` - its tabs or its main action from the left, its seek tools from the right; row 2 is never
  left empty (v36). [page-bar]
- **A row of tabs never stands loose in the page:** it is in the page bar (row 2), in a card or in a dialog (v36:
  the profile settings tabs stood loose under the bar). [tabs-in-panel]
- **Help opens from one place:** the frame's Help page (the menu's Help) of two tabs - General, the frame's own (an AI helper comes
  there later), and the app's own guide, named after the app, given in `config.help` (sections with the pages they explain; the
  section of the page in view is chosen). The page bar carries no help or guide button of its own; a link inside a page may open
  a section with `openHelp` / `sasinShell.openHelp` (v39; shell 1.10.0). [help-in-menu]
- **The controls of one row stand on one line:** every button, field, pick list, tab and search box side by side in one row -
  the page bar, a card or panel head, any row of the page, a dialog - shares its vertical centre (within 3 px); a row is the
  outermost flex row the controls sit in, so a group of fields and a group of buttons in one head are one row (v38, Reconcile
  07/11: the fault sat in a panel head inside the page, outside the bar). An app's own old CSS (a `.card button` rule of a former sign-in card,
  heavier than `.btn`) must not push one down - keep such CSS in a lower `@layer` (v37, Reconcile 07/11: the bar's buttons
  stood 16 px low and the check read green). [bar-aligned]
- **An avatar keeps its square:** in any row - a page, the top bar, the menu, a dropdown - a kit avatar stands `flex-shrink-0`
  beside text that may be long, and the text block shrinks and ends in "…"; a long name never squeezes the avatar. [avatar-square]
- **The look is the person's across the family:** the UI settings that shape the shared surface - theme, language, date
  format, glass and blur, the pointer effects and light, the filter layout and pins, content width and menu - are kept once,
  as the person's settings of the system-manager in the family database, and every app of the family reads and writes them
  there, so a choice made in one app holds in all of them.
- **Every control names itself on hover:** a control that shows no text of its own (an icon button, a switch, an avatar)
  carries its name (`data-tip`, else `aria-label` or `title`); pointing at it or reaching it with the keyboard shows that name
  in one tip on `<body>`, under the control and inside the window - a tip drawn inside the control is clipped by it. A
  shortened text shows its whole text the same way. [control-name]
- **The top bar's menus open whole:** no part of the bar clips its overflow while its menus can open (language, app switcher,
  bell, account); a bar that folds away clips only while folded.
- **A new build is announced:** the app reads the server's version with its health probe; a version other than the one the
  tab loaded shows a banner with a reload button (unsaved changes asked about first), so no one keeps working on an old bundle.
- **An account list shows the account kind** (person · agent) as its own column with its own filter, and the account editor
  sets it; the sessions and the log filter by it too; figures about people count people only. A profile is a person's page:
  it shows no account kind.
- **The person's pages, after the kit:** My profile (the kit's user-profile page: a header card with a banner, the avatar
  rising into it and apart from the name, the name and its facts under the banner, an edit button on one line; an About card
  and an activity timeline at the same height, the apps named, never their codes) and Profile settings (the kit's
  account-settings page: tabs Account and Security; the person edits name and email, the sign-in name is the admin's; the
  password change). The avatar and banner pictures are files kept outside the code, the family database holding only what
  points to them.
