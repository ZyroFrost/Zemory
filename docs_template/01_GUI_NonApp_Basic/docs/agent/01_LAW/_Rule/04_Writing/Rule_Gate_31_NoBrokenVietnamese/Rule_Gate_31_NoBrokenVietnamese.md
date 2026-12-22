---
id: Rule_31
aka: 02-31
name: no-broken-vietnamese
version: 16
kind: content
code: 04_Writing
checked: [Rule_Gate_29_CodeLanguage, Rule_Gate_24_EolKeep]
from: _Store/01_LAW/_Rule/04_Writing/Rule_Gate_31_NoBrokenVietnamese @v16 #fa621d74d73e
---
# Rule_Gate_31_NoBrokenVietnamese — No Vietnamese without diacritics, no broken encoding

## What
No file holds Vietnamese written without its diacritics, and no file holds broken encoding (mojibake). Write Vietnamese with full
diacritics, or write English.

## When
- Writing any file: docs · plans · comments · test names · machine-generated strings · settings · ledgers · commit messages.

## Do
1. Vietnamese ⇒ full diacritics; cannot type them ⇒ write English.
2. No mojibake (`Ã¡` · `â€` · `ï»¿`). Seen ⇒ read the file again as UTF-8. Text saved
   already double-encoded ⇒ repair it character by character: encode each character as cp1252, the five code points cp1252 lacks
   (0x81 0x8D 0x8F 0x90 0x9D) go straight to their byte, then decode the bytes as UTF-8.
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
  `cua` · `cho` …), so a short phrase of words that are also English, or a proper name, can slip through (Do 1).
- Guard hook `hook_mojibake.cjs`: a new line of a Write or Edit holding mojibake (UTF-8 read as a one-byte code page: `Ã¡` ·
  `Ä‘` · `Æ°` · `á»…` · `â€œ` · `ï»¿`) is blocked; lines already in the file are left to the whole-repo scan (Do 2).
- Comments with diacritics in code are blocked by `Rule_Gate_29_CodeLanguage`.
- Whole-repo scan (strings in code and other files included): `node .claude/skills/harness-audit/scripts/lang_scan.mjs .`. How to
  measure and the false-alarm traps: `.claude/skills/harness-audit/SKILL.md` faces 11 · 12.
- Do 3, 4; judgment: names given by another system, and a repo's relaxed language articles, are read from the source and the constitution.
- Do 3, 4; no duty: they say what the law leaves out and that a repo cannot relax it.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_Audit` — the language scan · máy soi ngôn ngữ
- Related · Liên quan: `Rule_Gate_29_CodeLanguage` — the language of code · ngôn ngữ của mã
