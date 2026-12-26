# Traps when editing `.docx` by script — things that HAVE broken real files

Open this file **before** cloning a paragraph/table, touching a field, or writing a check.
Each section below is one real breakage, not an excess of caution.

## 1. Cloning a paragraph CARRIES ITS BOOKMARK along

Clone the `<w:p>` of a heading to make a new heading ⇒ **the bookmark of the old heading comes with it**:
the same `w:name` **and** the same `w:id`. Word reports nothing, but the table-of-contents link of the old
heading jumps to the wrong place (the first place with that bookmark wins).

**Right after cloning, remove** the old `bookmarkStart`/`bookmarkEnd`, and only then attach the new one. The check:

```python
names = re.findall(r'<w:bookmarkStart[^>]*w:name="([^"]+)"', xml)
ids   = re.findall(r'<w:bookmarkStart[^>]*w:id="(\d+)"', xml)
assert not [k for k, v in Counter(names).items() if v > 1], "duplicate bookmark name"
assert not [k for k, v in Counter(ids).items()   if v > 1], "duplicate bookmark id"
assert len(names) == xml.count("<w:bookmarkEnd")           , "start != end"
```

## 2. `replace(x, y, 1)` deletes the WRONG one when two pieces are equal CHARACTER BY CHARACTER

Technical runs are often **identical**, for example two
`<w:r><w:fldChar w:fldCharType="end"/></w:r>` in one paragraph. `re.search` finds the second one
rightly, but `str.replace(..., 1)` deletes **the first** — it matches by CONTENT, not
by the position found.

The real breakage: the `end` closing `PAGEREF` (inside the hyperlink) was deleted instead of the `end` closing the `TOC` field
(outside) ⇒ `fldChar` unbalanced ⇒ **the file no longer opens**, and the reader reports something strange
(`IndexError: pop from empty list`) and does not say "bad field".

**The right way — cut by POSITION, do not replace:**

```python
m = PATTERN.search(para)                      # the position is known
out = para[:m.start()] + para[m.end():]       # cut exactly there
```

## 3. A field over several paragraphs ⇒ check PER PARAGRAPH, not only the total

`begin == separate == end` over the whole file is **not enough**: one `end` missing in this paragraph and one
too many in that one keep the total balanced while the file is broken. For a table of contents the right structure is:

- **every** line: `[begin, separate, end]` **INSIDE** `<w:hyperlink>` (closes `PAGEREF`)
- the **FIRST** line: plus `begin, separate` **outside** the hyperlink (opens the `TOC` field)
- the **LAST** line: plus `end` **outside** (closes the `TOC` field)

Check exactly this shape for each line — that is the check that catches the fault of section 2; the check of
the total does not.

## 4. Never PIN a number in a check — COUNT at start-up

The check `if len(tables) != 8: raise` is right until the document gets a 9th table — then the script
stops itself and says "the number of tables changed", while in truth **your check is the outdated one**. Count when the file is opened
and compare with that:

```python
N_TBL = len(re.findall(r"<w:tbl>", xml_before))   # count, do NOT pin
...
assert len(re.findall(r"<w:tbl>", xml_after)) == N_TBL
```

## 5. Changing the content CHANGES THE PAGES — measure again

One added sentence pushes the whole document down. After **every** change of content: render again and measure
(see `pagination_toc.md`), only then call it "done".

And **the measure must not exempt the last page**: a real measurement showed one configuration with **12 pages and the last page
97% full**, against one with **13 pages that leaves the last page 76% blank**. Exempting the last page hides
the price, so the worse build is chosen. Only the **cover page** is exempt.

## 6. Cloning a TABLE: take the header row + ONE sample row

Do not write `<w:tbl>` from scratch (`tblPr`/`tblGrid` are easily missed ⇒ a table without borders, with wrong widths).
Take a table that exists, keep the **header row** + **one data row as the mould**, then repeat the mould
for each new row and replace the text in each cell.

Replacing the text of a cell: put the content into the **first** `<w:t>` and empty the other `<w:t>` — otherwise
the old text of the cell is left behind it.

## 7. The file is held by an editor

Writing into an open file ⇒ `PermissionError` (Windows). **Do not kill the editor that holds the file** — it
may hold changes not saved yet. Wait until it is released, then apply; the script must **read the file again AT THE MOMENT OF APPLYING**
(it may have been saved again meanwhile), with a check "the structure is intact" before writing.
