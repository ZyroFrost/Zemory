---
id: Rule_80
name: shared-change-impact
version: 8
kind: judgment
code: 02_Work
from: _Store/01_LAW/_Rule/02_Work/Rule_Keys_80_SharedChangeImpact @v8 #38f484706407
---
# Rule_Keys_80_SharedChangeImpact — Changing something shared: name and handle every place that uses it

## What
Before changing something shared, the agent lists every place that uses it and what the change does to each one, and handles all
of them. Fixing one place that uses a source and leaving the others is a fault.

## When
- About to change something shared: a data source, a table, a query, a function, a UI component, a setting, a template.
- One source feeds several branches (files, tables, models).

## Do
1. List every place that uses the thing and the effect on each, before the change. The proposal carries that list. For a code
   file the list starts from the code graph, one call instead of rounds of grep: `graph_impact` (zemory MCP, answered from the
   saved graph) or `zemory graph impact <file>` - importers, transitive importers, hub or not.
2. Handle every place on the list. A source that feeds several branches: one branch written while another is still not fed ⇒
   the work is not done, even if the written branch is right.
3. Several places use one file: one fix of the file is enough, but each dataset / model still needs its own refresh.
4. The list cannot be completed ⇒ say which part could not be traced, before the change.
5. After fixing a broken mechanism, read every caller of the same layer and ask whether it has the same failing condition;
   stopping at the place that just burned leaves the same defect on the path beside it.
6. Rewriting a surface ⇒ re-point its tests in the same change. For each test ask what makes it red; a test that cannot go red
   is rewritten with a fixture that forces it.

## Example
- Situation: one source table feeds three reports; the agent is asked to change how one column is calculated for report A.
- ✗ Wrong: change the column in the source table to suit report A; the other two reports quietly change their numbers.
- ✓ Right: list the three reports that use the column and how each number would change, show it, then change; if only A needs the
  new calculation, give A its own column.

## Check
- Keyword reminder: a request to change a shared column, table, query or component shows this law. Judgment; where zemory is present, `graph_impact` / `zemory graph impact` finds the code that uses a file. A harness part has its own list: `zemory impact <part>`
  (`Rule_Gate_83_HarnessFromStore`).
- Do 1-6; judgment: whether the list of places is whole and each was handled is read from the change; `graph_impact` gives the list where zemory is present.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_83_HarnessFromStore` — impact of a harness part across repos · tác động của một phần harness lên các repo
- Related · Liên quan: `Rule_Gate_35_OneHome` — one source, many places that use it · một nguồn, nhiều nơi dùng
