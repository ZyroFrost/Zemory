---
id: Skill_Doc_Diagram
aka: diagram
name: doc-diagram
version: 1
type: process
checked: [Skill_Doc_WriteStyle, Rule_Gate_02_ReaderText, Rule_Gate_101_SmallCodeNoRepeat, Rule_Gate_01_DoneMeansRun]
description: Draw a diagram for people to look at - architecture, data flow, a warehouse load, ER or table schema, swimlane, sequence, state, timeline - as one self-contained HTML file with inline SVG, in one editorial style, placed in docs_visual/ with the markdown file that owns it, and checked for overlaps and clipping before it is handed over. Mermaid inside the markdown stays the default; draw HTML only when words and Mermaid cannot carry it. Not for charts of numbers (bar, line, scatter): those follow the data-visualization skill. Vietnamese triggers - "vẽ sơ đồ", "sơ đồ kiến trúc", "sơ đồ luồng", "luồng dữ liệu", "sơ đồ bảng", "diagram", "docs_visual".
from: _Store/03_SKILLS/Skill_Doc_Diagram @v1 #4c681b8c79ad
---

# doc-diagram — a diagram people look at, as one HTML file

> Method distilled from `cathrynlavery/diagram-design` (MIT). Its templates, per-type references and check scripts are read from
> a clone of that repository, never copied into the harness (`Rule_Gate_101_SmallCodeNoRepeat`: its scripts are over 1,000 lines
> each).

## 1. Draw or not

- Mermaid inside the owning `.md` is the default: it diffs and it renders where the markdown renders. Draw an HTML file only
  when Mermaid cannot carry the idea (many zones, an exact layout, a published picture) — slot `DocsVisual_073_DocsVisual`.
- A list of things is a table. A before/after of attributes is a table. One box with a label is a sentence.
- A chart of numbers (bar, line, scatter, heatmap of values) is not this skill: it follows the data-visualization skill.
- Ask first: would the reader learn more from this than from a short paragraph? No ⇒ do not draw.

## 2. The reference clone

- Clone once into the repo's `external/diagram-design` (slot `External_077_External`, gitignored, never edited):
  `git clone https://github.com/cathrynlavery/diagram-design external/diagram-design`. Record the commit it sits at in the owning
  `.md` the first time.
- Read from it: `skills/diagram-design/references/type-<type>.md` for the chosen type, `references/primitives-core.md` for
  connectors, `assets/template.html` as the starting file. Never install it as a plugin or skill of the host.
- No clone and no network ⇒ draw from sections 3-5 alone and say in the report that the reference checks did not run.

## 3. Choose the type, state the plan

| The reader asks | Type |
|---|---|
| What parts, how connected | Architecture |
| Where data moves, who does each step | Data flow · Process |
| How a warehouse is layered (raw, clean, serve) | Medallion · Layer stack |
| What tables and keys | ER · Database schema |
| Who hands what to whom | Swimlane · Sequence |
| What states, what moves between them | State machine |
| When things happen | Timeline · Gantt |
| What depends on what | Dependency graph · Tree |
| Where software runs | Deployment |

- Before drawing, say in one line: the type, the size (`doc-inline` by default) and what the budget forces out.
- Budget per diagram: at most 9 nodes, 12 arrows, 2 accent elements. Over it ⇒ two diagrams, an overview and a detail.

## 4. The style

- One accent colour on the 1-2 things the reader must see first; everything else ink and muted greys.
- 1 px hairlines, no shadows, corner radius 6 px or none, every coordinate on a 4 px grid.
- Connectors are right-angle elbows, never diagonal; every arrow label sits on an opaque mask with a 6-10 px gap from its line;
  parallel routes 12 px apart; no line passes behind a box it does not attach to; arrows drawn before boxes.
- Mono type only for technical text (ports, paths, commands); names in a sans face.
- Labels in the reader's language; names of tables, columns and commands stay as they are.

## 5. The file

- One `.html` file with inline CSS and inline SVG; **no CDN, no external font, no script** unless the reader asked for motion
  or exploration. The reference templates link Google Fonts: remove that link and use system fonts.
- The SVG carries `role="img"`, `aria-labelledby` to a `<title>` (first child, 60 characters or fewer) and a `<desc>` of one
  sentence; IDs are `<slug>-title` and `<slug>-desc`.
- The SVG sits in a wrapper with `overflow-x: auto` and `min-width` equal to the viewBox width, so a phone scrolls the diagram,
  not the page.
- It lives in `docs_visual/<slug>.html`. One `.md` owns it: a markdown link plus a 1-3 line summary. The `.md` wins on facts.
- A diagram generated from data: the script in `scripts/`, the render in `exports/`, never committed.

## 6. Check before handing over

1. From the clone: `python external/diagram-design/skills/diagram-design/scripts/self_check.py docs_visual/<slug>.html` and
   `python external/diagram-design/skills/diagram-design/scripts/verify_geometry.py docs_visual/<slug>.html` (`python`, not
   `python3`, on Windows). Fix each finding as written, run both again until they report nothing.
2. Search the file for `http` and `<script`: none, unless motion was asked for.
3. Open it in a browser at its real size and name at least one defect or say why each one is absent: clipped or overlapping
   text, a label away from its line, a line ending in empty space, uneven gaps, content cut at the edge.
4. Report what ran: the two checks and their result, or "reference checks not run" with the reason.

## Implements · Thi hành luật
- `Rule_Gate_02_ReaderText` — a picture handed to a reader: business labels, a title and a one-line description, enough to read
  on its own · hình đưa người đọc: nhãn nghiệp vụ, có tiêu đề và một câu mô tả, tự đọc được
