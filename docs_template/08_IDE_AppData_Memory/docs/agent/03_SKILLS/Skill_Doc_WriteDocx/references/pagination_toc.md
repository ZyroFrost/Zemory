# Page breaks and an automatic table of contents — the full recipe

Read this file when you must **control the pages** or **build / repair a table of contents** in a `.docx`.
The summary is in `SKILL.md`; this is the detailed procedure.

## 1. Page breaks — three properties, inserted in the right place

Inside `<w:pPr>` the schema order is **mandatory**: `pStyle` → `keepNext` → `keepLines` → `pageBreakBefore`.
Inserted in the wrong order, Word may ignore them or report a structure error.

| Property | Applied to | What it gives |
|---|---|---|
| `<w:pageBreakBefore/>` | every **Heading 1** | a main section always starts at the top of a new page |
| `<w:keepNext/>` | Heading 2 · the paragraph **right above** an image/table | a heading never stands alone at the bottom of a page; an image never leaves its block |
| `<w:keepLines/>` | the paragraphs of an image block | a paragraph is not torn between two pages |

```python
# insert RIGHT AFTER <w:pStyle .../> when there is one, not at the end of <w:pPr>
ms = re.match(r"(<w:pStyle[^>]*/>)", ppr_inner)
ppr_inner = (ms.group(1) + need + ppr_inner[ms.end():]) if ms else (need + ppr_inner)
```

For an image: go back over the **2 paragraphs with text** above the image paragraph (heading + lead-in) and give them
`keepNext` + `keepLines` — the whole block heading · lead-in · image then moves to the next page together.

## 1b. DO NOT force a page break on every section — MEASURE

"Every section starts at the top of a page" and "no more than 1/3 of a page left blank" **conflict** when a section is shorter than
a page: forcing the break leaves the rest of the page white. Really measured on a document of 11 sections: all forced
⇒ **15 pages, 7 of them more than 1/3 blank**, one page **94% white** just to hold the last line of the section before.

So **measure, then choose**, never guess. It can be rendered without Word/LibreOffice:

```
# ONLYOFFICE ships a converter: <ProgramFiles>/ONLYOFFICE/DesktopEditors/converter/x2t.exe
# Call it with a params XML: m_sFileFrom / m_sFileTo / m_nFormatTo=513 (PDF)
#   + m_sAllFontsPath = <LocalAppData>/ONLYOFFICE/DesktopEditors/data/fonts/AllFonts.js
#   + m_sFontDir      = that folder        (without fonts x2t reports a JS error and makes no PDF)
# Then measure with pdfminer: the lowest y0 of BODY text (leave the footer area out!) against the bottom margin.
```

How to choose:

1. Force the break on **every** Heading 1 → render → measure the blank part at the bottom of each page.
2. A page still blank by > 1/3 ⇒ **drop the break** of the section that causes it, the one that helps most first → render again.
3. No breach left ⇒ run a pass that **adds back**: try the break on each section that lost it, accept it when
   no new breach appears ⇒ the **largest** number of sections stays at the top of a page.
4. **Only the cover page is exempt.** The last page STILL counts: the content may well end in the middle of it, but with it exempt
   the measurement does not see the price and picks the worse build (`edit_traps.md` §5).

The real result of this procedure on that document: **15 → 11 pages**, 0 breaches inside the body,
3/11 sections at the top of a page (tried exhaustively: adding any other section makes a breach). That 3 is the **real ceiling**,
not careless work — and it has to be said that way instead of promising "every section on its own page".

## 2. Spacing of headings — check the paragraphs that declare NOTHING too

A paragraph with an empty `<w:spacing />` **sticks** to the one above and looks run together. Check **every**
heading, not only the ones with figures. Bring them to one value, for example
`<w:spacing w:after="100" w:before="280" />` (twip).

## 3. An automatic table of contents — two things, one missing and it is blank

### 3a. Turn on updating of fields at opening

```xml
<!-- word/settings.xml — insert BEFORE <w:footnotePr> to keep the order of CT_Settings -->
<w:updateFields w:val="true"/>
```

Without this line the reader **has to press `F9` by hand** and sees a blank table of contents on opening.

### 3b. Write the entries beforehand, one paragraph per entry with an anchor

A `TOC` field with only `begin → separate → end` and **no content** ⇒ opens blank.
The content has to be built:

1. Put a bookmark on **every Heading 1** — `<w:bookmarkStart w:id="N" w:name="_TocNNN"/>` right
   after `</w:pPr>`, `<w:bookmarkEnd w:id="N"/>` right before `</w:p>`.
2. One paragraph of style `toc 1` per entry, with a right tab + dot leader at **exactly the text width** (twip):

```xml
<w:p><w:pPr><w:pStyle w:val="<id toc 1>"/>
    <w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9026"/></w:tabs></w:pPr>
  <!-- FIRST paragraph ONLY: open the TOC field -->
  <w:r><w:fldChar w:fldCharType="begin"/></w:r>
  <w:r><w:instrText xml:space="preserve">TOC \h \o "1-1"</w:instrText></w:r>
  <w:r><w:fldChar w:fldCharType="separate"/></w:r>
  <w:hyperlink w:anchor="_Toc001" w:history="1">
    <w:r><w:rPr><w:rStyle w:val="<id Hyperlink>"/></w:rPr><w:t>1. Section name</w:t></w:r>
    <w:r><w:tab/></w:r>
    <w:r><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:instrText xml:space="preserve"> PAGEREF _Toc001 \h </w:instrText></w:r>
    <w:r><w:fldChar w:fldCharType="separate"/></w:r>
    <w:r><w:fldChar w:fldCharType="end"/></w:r>   <!-- the result is EMPTY, see below -->
  </w:hyperlink>
  <!-- LAST paragraph ONLY: close the TOC field --> <w:r><w:fldChar w:fldCharType="end"/></w:r>
</w:p>
```

**Page numbers: leave them EMPTY, write no number.** Without rendering the real number is unknown; a guessed one is
made up, and if the viewer does not update, that wrong number stays for ever. Empty + `updateFields`
⇒ the viewer fills in the right one at opening. The section names are there already, so the table of contents is never blank.

## 4. TRAP: one field spread over SEVERAL paragraphs

`begin` + `separate` may be in this paragraph and `end` in **another**. Replace just one paragraph ⇒ an orphaned
`end` is left ⇒ `fldChar` is unbalanced ⇒ **the file no longer opens** (the converter reports something strange, it does not
say "bad field").

The mandatory check after touching a field:

```python
c = Counter(re.findall(r'<w:fldChar w:fldCharType="(\w+)"', xml))
assert c["begin"] == c["separate"] == c["end"], c    # unbalanced = STOP at once
```

And check as well: every `w:anchor` + every `PAGEREF` must point at a `bookmarkStart` that exists;
number of `bookmarkStart` == number of `bookmarkEnd`.
