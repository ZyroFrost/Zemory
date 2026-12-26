# Measurements & traps already paid for — the `White` build

> Split from `SKILL.md` so the body of the skill stays under its cap of 120 lines. Every figure here was **measured**, not guessed.

## 1. `cardVisual` — the full pattern

🔴 **The icon is a `ResourcePackageItem` pointing at a local PNG, NOT a measure.**
*(corrected 2026-09-22: the old notes said `imageUrl` points at a measure of the family `~URL_*`; measured on the original
template itself (`template_report`) that is wrong — following the notes gives birth to 6 useless measures.)*

```json
"image": [{ "properties": {
  "show":      { "expr": { "Literal": { "Value": "true" }}},
  "image":     { "image": {
      "name": { "expr": { "Literal": { "Value": "'revenue.png'" }}},
      "url":  { "expr": { "ResourcePackageItem": {
                  "PackageName": "RegisteredResources",
                  "PackageType": 1, "ItemName": "revenue.png" }}}}},
  "padding":   { "expr": { "Literal": { "Value": "10L" }}},
  "size":      { "expr": { "Literal": { "Value": "40L" }}},
  "position":  { "expr": { "Literal": { "Value": "'Right'" }}},
  "imageType": { "expr": { "Literal": { "Value": "'imageUrl'" }}}}}]
```

- Original template: `size 57 · padding 15` for a card of `265x120`. A smaller card scales down in proportion —
  a card of `150x90` → `size 40 · padding 10`.
- The icon **may be empty**: the original template has cards with `name`/`url` = `''`.

🔴 **The old `card` and `cardVisual` have DIFFERENT query schemas — this is where the file breaks:**

```
card        visual.query.queryState.Values.projections[]
cardVisual  visual.query.queryState.Data.projections[]
```

⚠ **Never lay a loose image over an old `card`** to fake an icon: the image comes out small and off, and the label has to be built from a loose
shape, because the old `card` draws *number above — label below*. Users have rejected it twice.

📌 **Where to get a PBIR pattern:** find a `cardVisual` that **renders today** in the estate and copy it — the `Red` build
of `ABC_IncomeStatement` has one. **Do not translate from `.pbix`** (see §3).

## 2. Desktop changes the file by itself on Save — check three things after EVERY Save

Really measured on one Save of one page:

| What it does | Measured | Consequence |
|---|---|---|
| Writes the **state being viewed** as the page default | **16 visuals** changed hidden/shown on 1 page alone | a pie and a KPI card vanished; 6 labels meant to be hidden appeared |
| **Clears resources nobody refers to** | `tab_transparent_hit_area.png` lost | every transparent button can no longer be pressed |
| Keeps the filter card but **deletes its VALUE** | `Dim_Store.BusinessUnit` lost `'Southern'` | **the figures of the whole report change**, nobody is told |

**The right way to check:** compare each file with `git show HEAD:<path>` and compare **SETS**, do not read `git diff`
line by line — Desktop **re-sorts** the `resourcePackages` list when it writes, so the diff looks like a mass
deletion while exactly one entry was lost. Reading it line by line once nearly led to the wrong conclusion that
the theme of the cluster (`theme_file`) had been removed.

⚠ `glob` on Windows returns paths with **backslashes**; `git show HEAD:<path>` needs **forward slashes**.
Forget to convert and every `git show` misses, and the comparison says "81 new visuals" — an entirely wrong conclusion.

## 3. Other technical traps

- 🔴 **PBIR and the `Report/Layout` of a `.pbix` are TWO different schemas.** `.pbix` uses
  `config.singleVisual` + `vcObjects`; PBIR uses `visual.visualType` + `visualContainerObjects`.
  Moving things by hand between the two breaks the file.
- 🔴 **`$schema` must equal the version the files already declare**, never one of your choice. Count before writing — one real
  file uses `visualContainer/2.10.0` (524 files) and `bookmark/2.1.0` (22 files); writing
  `bookmark/1.1.0` into it puts the whole file out of line.
- 🔴 **Desktop saying *"Unable to open document — Power BI Desktop ran out of memory loading the data
  model"* is NOT a fault of the file.** Measure RAM before concluding: in one real case `0.5 GB / 15.7 GB` was left because
  VS Code held `5.6 GB` over **40 processes** and two other Desktop sessions were open. Close some and open
  again — do not go and fix a file that is right.
  *How to read the dialog when the window title is empty:* `EnumWindows` filtered by PID, then `GetWindowText`; capture
  the HWND of the dialog alone with `PrintWindow`, flag `2`. UIA cannot read this dialog.
- ~~A `shape` with a `visualLink` CANNOT be pressed — cover it with a transparent PNG~~ 🔴 **WRONG, dropped 2026-09-24** (body of the
  skill, §5): a `shape` with a `visualLink` can be pressed normally, measured on `Red` (`BG_UserGuide`). A silent button comes
  from a link in the WRONG PLACE (`visual.visualLink` instead of `visual.visualContainerObjects.visualLink`). A leftover transparent
  PNG is the very "purple square" on a button — delete it on sight.
- ⚠ **Check dead links:** every `visualLink` of type `Bookmark` must point at a bookmark file that **exists**.
  A real case: a shape pointed at `Bookmark4d6d02e51a4ace4c9e61` — that bookmark did not exist.
- ⚠ **Write files with the EOL they have on disk** (`Rule_Gate_24_EolKeep`). PBIR written by Desktop is **CRLF**,
  although the repo stores LF through `.gitattributes`.

## 4. Formula for splitting into tabs

```
content area = 720 - 50 (header) - 5 - 30 (tab strip) - 5 - height of the card row
card row 90  =>  530 left
tabs of one page = ceil((current page height - 50) / 660)
```

Measured on one real AM report: 9 pages `1085`–`3295` high ⇒ **≈26 tabs**. Do not estimate by feeling.
