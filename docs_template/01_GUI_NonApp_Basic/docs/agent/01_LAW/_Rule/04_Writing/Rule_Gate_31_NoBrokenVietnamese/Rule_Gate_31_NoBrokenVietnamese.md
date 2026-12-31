---
id: Rule_31
aka: 02-31
name: no-broken-vietnamese
version: 20
kind: content
code: 04_Writing
checked: [Rule_Gate_29_CodeLanguage, Rule_Gate_24_EolKeep]
from: _Store/01_LAW/_Rule/04_Writing/Rule_Gate_31_NoBrokenVietnamese @v20 #eb7ba8dca5db
---
# Rule_Gate_31_NoBrokenVietnamese — No Vietnamese without diacritics, no broken encoding

## What
No file holds Vietnamese written without its diacritics, and no file holds broken encoding (mojibake). Write Vietnamese with full
diacritics, or write English.

## When
- Writing any file: docs · plans · comments · test names · machine-generated strings · settings · ledgers · commit messages.

## Do
1. Vietnamese ⇒ full diacritics; cannot type them ⇒ write English.
2. No mojibake (`Ã¡` · `â€` · `ï»¿`). Seen ⇒ read the file again as UTF-8.
3. Exempt: names given by another system (source columns · API fields · source file names), kept character for character.
4. This holds even when a repo relaxes the language articles of its constitution.

## Example
- Situation: a session adds an item to the TODO ledger.
- ✗ Wrong: write "kiem tra lai so lieu thang 9".
- ✓ Right: write "kiểm tra lại số liệu tháng 9"; unable to type diacritics ⇒ write it in English.

## Check
- The guard blocks a new line of Vietnamese without diacritics in `.md` files, code comment lines, commit messages and the
  texts a reader sees: the values of a Vietnamese UI dictionary (`i18n/vi.json` …), JSX text and labels in `.tsx` `.jsx`
  `.vue`, `.txt` and `.html` — written with a file tool or a shell command. A line is
  caught when it has at least one syllable that is surely Vietnamese (`khong` · `duoc` · `nguoi` …) or four function words (`va` ·
  `cua` · `cho` …), so a short phrase of words that are also English, or a proper name, can slip through (Do 1). Within the text it scans, the guard skips what stands between backticks or between double quotes, and a name joined by `_` (`ma_khach_hang`): a name of Do 3 written that way passes unchanged; written any other way it can be blocked.
- Guard hook `hook_mojibake.cjs`: a new line of a Write or Edit holding mojibake (UTF-8 read as a one-byte code page: `Ã¡` ·
  `Ä‘` · `Æ°` · `á»…` · `â€œ` · `ï»¿`) is blocked; lines already in the file are left to the whole-repo scan (Do 2).
- Comments with diacritics in code are blocked by `Rule_Gate_29_CodeLanguage`.
- Whole-repo scan (strings in code and other files included): `node docs/agent/03_SKILLS/Skill_Harness_Audit/scripts/lang_scan.mjs .`.
  How to measure and the false-alarm traps: `docs/agent/03_SKILLS/Skill_Harness_Audit/Skill_Harness_Audit.md` faces 11 · 12.
- Do 3, 4; judgment: names given by another system, and a repo's relaxed language articles, are read from the source and the constitution.
- Do 3, 4; no duty: they say what the law leaves out and that a repo cannot relax it.

## Links
- Implements: `Skill_Harness_Audit` — the language scan
- Related: `Rule_Gate_29_CodeLanguage` — the language of code
