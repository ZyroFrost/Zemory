---
id: Rule_2
aka: 02-2
name: reader-text
version: 17
kind: action
code: 04_Writing
from: _Store/01_LAW/_Rule/04_Writing/Rule_Gate_02_ReaderText @v17 #0de542d5ae0c
---
# Rule_Gate_02_ReaderText — Text for readers

## What
Reports, e-mails, delivered documents and UI text are written for the person who receives them: plain sentences, business words,
enough to read on their own. Never the harness voice.

## When
- Writing a report · an e-mail · a delivered document · text on a UI or a report page.

## Do
1. Write for the receiver. No harness voice: no commands, no capitals for emphasis, no internal terms.
2. Labels the reader sees (UI · report page · column title · chart caption) use business words, not table · column · internal
   code names. Exception: a place that shows the technical side on purpose (a query viewer · a column description box) may
   show these names as they are, in its labels and in its content; Do 1 does not ban them there.
3. Enough to read: tables have column titles · pictures have captions · each number has its unit and period · one term, one name
   (`Rule_Gate_35_OneHome`).
4. Open the writing-style skill before writing a report, an e-mail or a delivered document (text on a UI needs only steps 1 to 3): `docs/agent/03_SKILLS/Skill_Doc_WriteStyle/Skill_Doc_WriteStyle.md`.

## Example
- Situation: the agent writes the weekly report e-mail to the head of another department, with a table of numbers.
- ✗ Wrong: whole sentences in capitals for emphasis, column titles that are database column names, numbers without unit or period.
- ✓ Right: open the writing-style skill first, write normal sentences, business words for column titles, unit and period on each
  number.

## Check
- A hook reminds to read the skill at the first write of a delivered text in a session, written with a file tool or a shell
  command (`cat > f <<X` · `echo > f` · `Set-Content`).
- The read-first latch asks for the skill before a mail script runs.
- The hook of the first line stops that first write once with the skill's path; the same call retried passes (Do 4).
- Do 1-3; judgment: whether a text speaks to its reader in business words and is enough to read is read from the text.

## Links
- Implements: `Skill_Doc_WriteStyle` — the writing-style rules
- Implements: `Skill_Doc_Diagram` — a diagram handed to a reader
- Related: `Rule_Gate_27_HarnessLanguage` — the harness voice that stays out of reader text
- Related: `Rule_Gate_35_OneHome` — one term, one name
