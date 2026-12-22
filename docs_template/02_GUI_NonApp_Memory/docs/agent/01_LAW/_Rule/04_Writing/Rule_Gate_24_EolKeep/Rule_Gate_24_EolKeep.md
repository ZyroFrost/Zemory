---
id: Rule_24
aka: 02-24
name: eol-keep
version: 17
kind: content
code: 04_Writing
from: _Store/01_LAW/_Rule/04_Writing/Rule_Gate_24_EolKeep @v17 #733b8995dc1f
---
# Rule_Gate_24_EolKeep — Keep the line endings when editing a file

## What
An edited file keeps its line endings (CRLF stays CRLF). Edits are made piece by piece, never by reading the whole file and
writing it all back.

## When
- Editing a file that exists.
- A machine builds a file from other files.
- A file's line endings are found mixed or off.

## Do
1. The repo's line endings are fixed in `.gitattributes` (the root slot of `02_STRUCTURE`).
2. Not fixed there ⇒ an edited file keeps its own line endings, and the edit is made piece by piece.
3. Never read the whole file and write it all back: that changes the whole file (every line in the diff, blame lost) and drops what
   another session just inserted.
4. A file built from another takes the line endings of its source.
5. Endings already off ⇒ convert once, in a separate labelled commit, proved by an empty `git diff --ignore-cr-at-eol`; never
   convert back.
6. Count CRLF by bytes (Python reading the file as bytes), never with `grep -c $'\r$'` in Git Bash, which miscounts on Windows.

## Example
- Situation: two sessions edit the same standard file that uses Windows line endings.
- ✗ Wrong: the second session reads the whole file from an old copy and writes over it; the diff shows the whole file changed and
  three lines the other session just added are gone.
- ✓ Right: edit only the piece that needs it, keeping the existing line endings.

## Check
- The guard blocks a write that turns CRLF into LF (or back), and a shell rewrite that does the same: PowerShell's
  `Set-Content` · `Out-File` · `>` over an LF file on Windows (it writes CRLF; `Get-Content -Raw … | Set-Content -NoNewline`
  passes, and so does a `-NoNewline` write whose `-Value` spells no CR, as it writes the text as given),
  `unix2dos` · `dos2unix` (Do 2, 3, 4).
- Do 1, 5; judgment: whether `.gitattributes` fixes the endings is the repo's choice, and a one-time conversion commit is read from the history.
- Guard hook `hook_crcount.cjs`: a `grep` that counts (`-c`, or piped to `wc -l`) a carriage return is blocked (Do 6).

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_10_DestructiveOps` — overwriting is destroying · ghi đè là phá dữ liệu
