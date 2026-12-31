# face ⑫ — LANGUAGE OF THE CODE: how to MEASURE it

> **The NORM is in `Rule_Gate_29_CodeLanguage` · `Rule_Gate_31_NoBrokenVietnamese`** (shared laws of every app). Here there is only
> **how to measure** and **the traps of false alarms**. The law says WHAT MUST BE RIGHT; this file says HOW TO MEASURE without a false alarm.
> Run: `node docs/agent/03_SKILLS/Skill_Harness_Audit/scripts/lang_scan.mjs . [--all]` — checks Ⓐ Ⓑ Ⓒ.
> Check Ⓓ (two languages) is measured apart, because it has to follow the place where the repo keeps its dict.

## The four checks

**Ⓐ NAMES OF FILES · FOLDERS — ASCII English only.** Scan every path component of `git ls-files`:
catch characters outside ASCII, and Vietnamese syllables without their marks (`bao_cao.ts` · `du-lieu/`). Names that already follow
the naming standard of `02_STRUCTURE` leave this check silent.

**Ⓑ IDENTIFIERS — ASCII English only.** Variables · constants · functions · classes · types · config keys. **Comments and strings must be
stripped BEFORE the scan**, see trap ①. Two forms are caught: characters outside ASCII (`chặnNhầm`), and
Vietnamese without marks joined together (`THAN_TOI_DA` · `soLuongBanGhi`).

**Ⓒ VIETNAMESE WITHOUT MARKS — forbidden in EVERY file.** Code comments · docstrings · test names · plans · docs ·
generated strings · config JSON. A line is valid only when it is **either** English **or**
Vietnamese WITH its marks. A line that has marks ⇒ skipped at once, not looked at further.

**Ⓓ UI IN TWO LANGUAGES — BOTH ENDS complete.** Four numbers to measure, none stands in for another:
1. **Balanced dict**: the key sets of `vi` and `en` must be EQUAL. A difference = a reader who switches to EN still sees
   Vietnamese and **no error shows** — the function `t()` silently falls back to `vi`.
2. **Keys used but not declared**: every `data-i18n` · `data-i18n-title` · `-ph` · `-hint` in the markup,
   plus every `t('…')` in the script, must be in the dict. Missing ⇒ the UI shows the bare KEY.
3. **Dead keys**: declared in the dict and called by nobody ⇒ remove. Keys **passed through a variable** count
   (`{doc:'f.doc.x'}` then `t(item.doc)`), otherwise there are false alarms by the dozen.
4. **Vietnamese text straight in the markup with NO i18n hook** ⇒ a real fault (changing the language cannot replace it).

## Traps of false alarms — the first measurement was nearly all wrong

· **① Without stripping comments/strings, check Ⓑ gives FALSE ALARMS and MISSES at once.** The first version reported 4 hits — all 4 were
  the word `const` inside a Vietnamese comment (`const —`) — and **missed 9 real identifiers**
  (`chặnNhầm` · `tênFile` · `phảiChặn` · `lọt` in `backend/test/guard-tool-matrix.test.mjs`). Only stripping
  comments + strings first turned both directions around. *This is exactly "the ruler is wrong, not N wrong
  designs" — `Rule_Gate_11_VerifyClaims` ②.*
· **② English–Vietnamese homographs get plain English lines caught.** `do · so · can · ten · ban · van · no ·
  to · in · on` are English words and also Vietnamese syllables without marks. If they are not taken out, a correct English
  sentence alone holds 3 "Vietnamese syllables". Measured: 627 → **616** hits after taking them out.
· **③ One weak syllable is NOT evidence.** Many Vietnamese syllables have no marks by nature (`minh` ·
  `nhanh` · `song` · `cho`). The threshold in use: **1 syllable of tier A** (no valid reading without
  marks) **or 4 syllables of tier B** in the same line.
· **④ The label sits in a CHILD tag of an element that HAS the hook.** Check Ⓓ.4 reported 2 hits, **both false**: `<b>Quét sâu</b>`
  sits inside `<div data-i18n="mem.scanHint">`, and `applyI18n` replaces the whole `innerHTML` of the parent.
  Look at the **ancestors** before concluding that a hook is missing. (Same family as the *caption* trap of face ⑪.)
· **⑤ A regex by LINE undercounts the dict.** The dict of this repo packs dozens of keys into each line; matching
  `^\s*'key':` takes only the FIRST key of a line ⇒ 83 keys counted instead of **638**, and 169 phantom "missing
  keys" were born. Scan the **whole block**, not by line.
· **⑥ The detector misses parameters and destructured variables.** `const [nhãn, command] of …` slips through
  `const\s+<name>`. Knowing this limit beforehand is better than trusting a false 0 — look at parameter names by hand when
  a file is being touched.
· **⑦ Ⓒ reads only the COMMENTS of code files, not the strings.** On purpose (strings are often data), but it
  is a real hole: a string that generates `policy.json` in Vietnamese without marks is **not caught at the source** —
  it shows only in the generated JSON. When touching a file that generates code, read its strings by hand.
· **⑧ The threshold misses lines with few keywords.** Of two neighbouring comment lines one may be caught and
  the other slip through (only 2–3 keywords). Once a file is to be cleaned, **read the whole block**, do not fix only the
  lines the machine points at.
· **⑨ A WRAPPED line of a paragraph with marks is a false alarm.** `hai kho.` is the tail of a Vietnamese sentence with marks
  on the line above. Look at the whole paragraph before judging a stub.
· **⑩ Base64 spells out Vietnamese syllables.** The icon embedded in `tray.ts` took 5 "hits" — exempted in the detector
  by the rule *a base64 string of ≥60 characters is skipped*.
· **⑪ ONE weak syllable REPEATED many times is not evidence.** A table row with `cho qua` four times
  passes the threshold "4 syllables of tier B" with just **one** word. The detector now counts **DISTINCT syllables**.
· **⑫ The detector reads only the files of `git ls-files` — a file NOT yet added is invisible.** As intended (temporary junk is not read),
  but remember: after making a new file without `git add`, a clean scan **says nothing about it**.

## Archive — may be corrected, but only by ADDING MARKS

`docs/archive/` **is scanned**. `Docs_005_Agent` forbids editing or deleting an old entry, but **putting the marks
back neither adds nor removes information** — the same sentence, only readable.
Changing the *content* of an entry stays forbidden. One pass restored **39 lines** (36 in `05_CHANGES` · 3 in
`04_TODO`), the number of lines unchanged, and rebuilt the separators broken by an old mojibake (`???`→`—` ·
`??`→`·` or `§` by context).

## Rescuing text that was encoded twice

Read again as UTF-8 and the text is still broken (`Rule_Gate_31_NoBrokenVietnamese` Do 2) ⇒ rescue it character by character: encode each character with cp1252,
the five codes cp1252 does not have (0x81 0x8D 0x8F 0x90 0x9D) go straight to bytes, then decode the bytes as UTF-8.

## When FIXING in bulk — three traps paid for in one clean-up

· **`$&` in the REPLACEMENT string of `String.replace` EXPANDS into the matched text.** A translation holding
  `$&` duplicated a title by itself and broke the syntax of the file. Use a **replacement function** (`replace(from, () => to)`).
  *Ironically the broken file was the very test that teaches that `$&` must not expand.*
· **Escapes lose one layer on the way through JSON/heredoc.** `LocalCache\\Roaming` in JSON arrives with a single
  `\` ⇒ eslint `no-useless-escape`. Write translations to a **TSV with the Write tool**, do not push them through the shell.
· **Renaming tests is safe because `run-tests.mjs` reads the names LIVE from the file** — but it wants names **unique
  within one file** and in the form `test("…")`; otherwise it falls back to running the whole file in one process.

## THE DETECTOR USED TO LIE. Four holes, all patched, all with negative cases

The table "after the clean-up = 0" below **was already wrong** when it was written. Not because the repo was clean, but because
the measurement was broken. This is the dearest lesson of face ⑫: **a green gate is only as trustworthy as its negative case.**

| Hole | Symptom | Patch |
|---|---|---|
| ① The **identifier** check borrowed the `EN` set of prose | `EN` was made to stop false alarms on English sentences, so it exempts `danh` · `sach` · `tong` · `ngay` · `gio` · `dong` · `loi` — and exempted them for variable names too. `danhDauTrich` · `tongCa` · `cauHoi` · `dapAn` · nearly all of `popover.js` slipped through. Reported **37**, the truth **~350**. | The identifier check (and file names) has sets of its own, `A_ID` / `EN_ID`. |
| ② A whole **line** was exempted because ONE word had marks | `if (DIACRITIC.test(text)) return`. So `"MOT BEN chiu trach nhiem khoang cach — khoi ĐI SAU"` stayed invisible through a whole clean-up, only because of the word `ĐI`. | Take out only the WORDS that have marks, then score what remains. On a mixed line **only tier A counts** — correctly spelled Vietnamese still holds `cho` · `khi` · `chi` · `ra` without marks, so counting tier B there means nothing. |
| ③ Only the line that OPENS a block was read | The body of a multi-line docstring and the body of `/* */` were not read. `build_access_xlsx.py:7` sat four lines inside a docstring, invisible. One repo alone showed ~40 more lines. | Carry the state `inBlock` down through the lines. |
| ④ Tier A held four words **that are not tier A** | `giai` · `toan` · `hoan` · `khoan` are ALL valid syllables without marks (`giai đoạn` · `khoan thai` · `hoan nghênh`). Harmless while hole ② was open; once ② was patched they gave false alarms on the negative case itself. | Moved down to tier B. |

**The order of the steps is part of the measurement.** The first patch of ② filtered the words with marks **before** stripping
the data ⇒ the word `Mì`, which carried the opening backtick of `` `[Mì tr?n dac biet]` ``, was thrown away, the inside came out
and was scored as careless prose. **Strip the data first, filter the marks after.**

**The mandatory negative case:** run the identifier check on a code tree that is surely English (`backend/src`). The first time
it gave 22 hits, **21 of them the word `doc`** — `doc` (`đọc`) had been added to the word set without thinking of `doc`
as "document", which is all over code. `doc` removed ⇒ exactly 1 hit left, and that one was a REAL breach (`coNoiDung`).
Without this negative case the new word set would have gone out to 20 repos with 21 false alarms per scan.

## Baseline of 17 REPOS — AFTER the detector was patched (compare with this next time)

These are the trustworthy numbers, measured with the detector that went through the four patches above. The old table
below says "0" in every cell — it is wrong, and wrong in the comfortable direction.

| Check | Hits while the detector was broken | The truth once the detector was patched | Left after the clean-up |
|---|---|---|---|
| Ⓐ file names | 0 | **22** | **0** |
| Ⓑ identifiers | 0 | **302** (two repos: 260 · 38) | **3** |
| Ⓒ without marks | 0 | **197 lines** | **22 lines** |

13/17 repos are fully clean on all three checks. The rest are exemptions with a reason, written in §Exemptions:
the English `bang` in one repo (3) · the Excel sheet name `QUYEN` and one test string in one repo (4) ·
a glossary that strikes out wrong spellings + a watchdog log quoted verbatim (6) · two places where
another agent session held the files, deliberately not touched (two repos: 9 · 3).

**The biggest lesson of this pass:** the generated `guard.cjs` once made up 72% of the lines without marks, and one fix in one
place cleaned 9 repos — yet what took the most work was the **~350 identifiers the detector did not see**. When
the gate and a human eye differ by an order of magnitude, trust the eye first, then go and fix the gate.

## Baseline of one repo (the OLD table, kept for comparison)

| Check | Scanned | Hits at first | After the clean-up |
|---|---|---|---|
| Ⓐ file names | 834 path components | 0 | **0** |
| Ⓑ identifiers | 13,625 declarations / 446 code files | 9 (one test file) | **0** |
| Ⓒ without marks | 145,683 lines / 789 files | 616 (28 files) | **0** |
| Ⓓ two languages | 638 keys × 2 dicts · 201 markup keys · 332 `t()` keys | 2 (both false) | **0** |
| Vietnamese test names | 1,199 names / 165 files | 962 | **0** |

**Read the table rightly:** 72% of Ⓒ was once gathered in **one place** — the generated `guard.cjs`, written in ASCII on purpose for
fear of the console encoding. That way out has been abolished: afraid of the encoding ⇒ write **English**. Fixing
`guard-gen.ts` and running `zemory hook guard` cleans all three files (the embedded source · the generated build · the build shipped to cowork)
— but `backend/test/template-parity.test.mjs` compares **EVERY BYTE**, so it must be generated again **and copied to
cowork in the SAME pass**, and `BOOTSTRAP.md` pins the NUMBER OF LINES, so its manifest is updated too.

## Exemptions — NOT counted as faults

· **Names given by others** stay character for character: Excel columns · API fields · names of source files
  (`"Kich thuoc khu dat"`). Changed, the loader finds nothing. This is DATA, not an identifier.
· **Technical terms** stay (`Recall` · `FTS5` · `vector` · `embed` · `token`).
· **Strings rendered into documents / UI labels** follow the law of docs/UI, not the law of code.
· `skills/write-docx/references/*` (at any level) — Python samples written in ASCII on purpose (already exempt in the detector).
· **`attic/` and delivered builds** — frozen snapshots; the file name IS the record of what was delivered.
· **English–Vietnamese homographs are judged by MEANING, not by their letters.** One repo has both in the same
  code: `.rc-bang` / `.upd-bang` / `_setBang` is the ENGLISH `bang` (the marks `!`, `⚠`) — keep; while
  `dwOpenBang` / `dwBackBang` is `bảng` — change, and the evidence is right there: the button label says
  `_L("Bảng", "Table")`. The detector cannot tell them apart; a reader has to read the code and decide.
· **Verbatim quotes** of someone else's words or of a machine log — adding marks changes what somebody else said.
