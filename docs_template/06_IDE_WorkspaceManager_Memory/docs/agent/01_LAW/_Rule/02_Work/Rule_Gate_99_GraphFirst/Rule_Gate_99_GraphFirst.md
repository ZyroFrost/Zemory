---
id: Rule_99
name: graph-first
version: 12
kind: action
code: 02_Work
checked: [Rule_Keys_80_SharedChangeImpact, Rule_Keys_81_FollowExistingPattern, Rule_Gate_59_ReadFirst]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_99_GraphFirst @v12 #67d4bd102ba1
---
# Rule_Gate_99_GraphFirst — Ask the code graph before grepping the code or changing a file

## What
Where zemory is present, the code graph answers who uses a file, what it imports and how far a change reaches, in one call. The
agent asks it before changing an existing source file and before searching the code for its dependencies. Rounds of grep and
file reads for a question the graph answers are a fault.

## When
- About to change an existing source file (`.ts .tsx .js .jsx .mjs .cjs .py .sh .bash .java .go .rs .cs .sql`) that is not a test, nor build output (`dist/` · `build/` · `out/` · a hidden folder · a `_scratch_*` folder), nor the agent's own scratch file (`_scratch_*`, no graph holds one).
- About to search the code for who calls, imports or depends on something.

## Do
1. Before changing a source file, call `graph_impact` with that file (zemory MCP, answered at once from the saved graph) or run
   `zemory graph impact <file>` (it builds the graph again, slower). Read the importers, the transitive importers and whether
   the file is a hub. For a `.sql` file the importers are the files that read, write or call an object it creates.
2. Handle every importer the graph lists (`Rule_Keys_80_SharedChangeImpact`).
3. To walk the structure, use `graph_neighbors` one hop at a time instead of opening several files.
4. Keep grep for text that is not a dependency: a message, a string, a setting, a log line.
5. The graph has no answer (a file type it does not read, a repo without code) ⇒ say so and use grep.

## Example
- Situation: the agent is asked to change the signature of a function in `src/db/queries.ts`.
- ✗ Wrong: run `grep -rn "queries" src/` three times, open five files, change the function, miss an importer in another folder.
- ✓ Right: `graph_impact {"file": "src/db/queries.ts"}`, read the importers it lists, change the function and every importer.

## Check
- Hook: a change of an existing source file is blocked until the session has asked the graph about that file — `graph_impact`
  or `graph_neighbors` with its path or a suffix of it, or the CLI with the path as an argument; the calls of the session's
  subagents count, and so does the record zemory writes as it answers (`.seen-graph.json` in the guard's state folder: a
  call answered seconds before may not be in the transcript yet). An entry carries the asking session and counts for
  that session only, for 2 hours; an entry with no session counts for 2 minutes. Another session's question does not pass. Retrying does not pass, and neither
  does a call about another file. A host whose transcript the hook cannot read is let through. A change made by a shell
  command (`sed -i` · `-replace … | Set-Content` · a redirect over the file) counts as a change (Do 1). The hook opens after `graph_neighbors` too, but Do 1 still asks for `graph_impact` or `zemory graph impact`: only that call lists the transitive importers.
- Hook: a recursive grep over the code of a repo with code (a shell grep, or the Grep tool over a folder) is blocked once per session with the graph call to run (its path left as `<path>`); the same
  call retried passes, and a graph call already in the session lets it through (Do 3, 4). The block is a reminder: a search for text (Do 4) is retried as it is, and passing on a retry does not make a grep for dependencies right (What).
- Keyword reminder: a request to change, refactor or trace code shows this law.
- Do 2, 5; judgment: whether every importer was handled, and whether the graph had no answer, are read from the change and the graph's reply.

## Links
- Related: `Rule_Keys_80_SharedChangeImpact` — the list of places a change reaches
- Related: `Rule_Keys_81_FollowExistingPattern` — read how the code is used before adding to it
