---
id: Rule_81
name: follow-existing-pattern
version: 10
kind: judgment
code: 02_Work
from: _Store/01_LAW/_Rule/02_Work/Rule_Keys_81_FollowExistingPattern @v10 #f5240ad5e9bb
---
# Rule_Keys_81_FollowExistingPattern — Adding to something that exists: follow its pattern

## What
Adding to a file, table, folder or series that already exists, the agent copies the shape of the items already there: names,
order, format, way of writing. No new shape beside the old one.

## When
- Adding an item to a file, table, folder or series that already has items.
- The person asks for a copy of an existing thing ("copy the original", "the same as X"): Do 4.

## Do
1. Read the existing items first, enough of them to see the shape they share.
2. Copy their shape exactly: naming, order, format, way of writing; then fill in the new content.
3. The old shape looks wrong ⇒ say so; do not change it on your own (`Rule_Keys_07_ScopeOnly`).
4. The person asks for a copy of an original ⇒ the copy keeps every interaction the original has: list each interaction of the original and tick them off one to one on the copy before calling it done.

## Example
- Situation: the agent adds a new report case to a folder that already holds five cases.
- ✗ Wrong: name the folder and files its own way, with a spec built differently from the other five.
- ✓ Right: open an existing case, copy its naming, spec layout and mail template, then fill in the new content.

## Check
- Keyword reminder: a request to add an item to an existing series shows this law; the rest is judgment.
- Do 1-3; judgment: the shape of the existing items, and whether it looks wrong, are read from those items.
- Do 4; judgment: whether every interaction of the original was listed and ticked off is read from the copy and the original.

## Links
- Related: `Rule_Keys_07_ScopeOnly` — raise a problem, do not fix it out of scope
