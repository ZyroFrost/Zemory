---
id: Rule_29
aka: 02-29
name: code-language
version: 23
kind: judgment
code: 04_Writing
from: _Store/01_LAW/_Rule/04_Writing/Rule_Gate_29_CodeLanguage @v23 #c0623537e1cd
---
# Rule_Gate_29_CodeLanguage — Code and names are written in English

## What
Code, scripts, pipelines and measures are written in English: comments, docstrings, technical logs, CLI output. Identifiers and
names are ASCII English. Text rendered for readers and names given by another system are not translated.

## When
- Writing or editing code · a script · a pipeline · a measure.
- Naming a variable · constant · function · class · type · parameter · config/JSON key · test · file · folder · git branch.

## Do
1. Comments · docstrings · technical logs · output of the CLI and helper scripts ⇒ English. One file, one language: English. Commit
   messages: English, or Vietnamese with full diacritics.
2. Identifiers and names ⇒ ASCII English.
3. Not translated: strings rendered for readers (UI labels · report labels · table/column descriptions generated into docs) · names
   given by another system (source columns · API fields · source file names), kept character for character · domain terms, kept as they are inside English text; a name the agent gives still follows Do 2.
4. Old Vietnamese comments: fix them while touching that file; no mass translation round.

## Example
- Situation: editing a revenue function in a data-load script.
- ✗ Wrong: add the comment "tinh doanh thu theo thang", name a file `thieu-dong-dim.csv`, rename the source column `Ma_KH` to
  `customer_code` because it looks nicer.
- ✓ Right: comment "Compute monthly revenue", file `missing-dim-row.csv`; the column named by the source system stays as is.

## Check
- A hook blocks a new comment line written in Vietnamese (`//` · `/* */` · `#` in .py .ps1 .sh · `--` in .sql), a technical log
  whose text is Vietnamese (`console.*` · `logger.*` · `log.*` · `print` · `Write-Host` …), and a new file name or identifier
  that is not ASCII English; lines a shell command writes are judged the same (Do 1, 2). A comment is in the language of the words
  that join it: an English one that names a label, a dish or a person, or gives an amount in dong, passes; a Vietnamese one full of
  table names does not (Do 3).
- Whole-repo scan: `node docs/agent/03_SKILLS/Skill_Harness_Audit/scripts/lang_scan.mjs .`
- Do 3, 4; judgment: which strings a reader sees, and whether a touched file's old comments were fixed, are read from the code.
- Do 3; no duty: it lists what the law leaves out.

## Links
- Related: `Rule_Gate_31_NoBrokenVietnamese` — Vietnamese, when written, has its diacritics
- Related: `Rule_Gate_27_HarnessLanguage` — the language of harness documents
