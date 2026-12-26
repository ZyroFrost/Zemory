---
id: Cons_117
aka: 01-17
name: one-function-one-command
version: 2
kind: judgment
---
# Cons_Core_117_OneFunctionOneCommand ONE FUNCTION = ONE COMMAND. NEVER two commands that do the same job

**ONE FUNCTION = ONE COMMAND. NEVER two commands that do the same job**, in the whole repo. Every job the person can call has **exactly one way in**. A second way in for a job that already has one is **a design bug**, even when both run right.
    - **It covers EVERY surface, not only the CLI:** command-line verbs · UI buttons · HTTP endpoints · MCP tools · scripts. The same question asked in two places is two duplicate commands, even under different names.
    - **Before adding, the question is NOT *"is this useful"* but *"does some place already answer this"*.** It does ⇒ **EXTEND that place**, open no new one. This is a required test, not advice.
    - **The ONLY exception — a declared MIRROR:** another surface may show the same capability **when it DELEGATES to exactly one implementation** and does not claim to be another feature (MCP `graph_impact` calls the CLI · `memory_scan` calls `scan()`). Two **implementations** of one job are not a mirror, they are two duplicate commands.
    - **The real price is NOT the extra code, it is that the person can no longer speak in short:** they say "run the sync" and two different things may run. Besides, two ways always DRIFT APART — each side right by its own parameters.
    - **Two cases already paid for, measured:** ① `standard diff` was added beside `sync --check`, which ALREADY answered *"where is this repo off the standard"*; it was removed and merged into `sync`. ② the app reported *"2 leftover processes"* while `zemory sweep` said *"nothing"*, only because two age thresholds differed; **each side was right by its own parameters**, and that is the kind of fault hardest to catch.
    - **Related, not a duplicate:** article 4 speaks of *a capability in the registry* (1 slot = 1 provider, an internal matter); this one speaks of **the way in a person calls**. `.claude/skills/app-design §F0b` (one function = one panel) and `§F6` (one number = one home) are its form for the UI; article 17 is the layer above both and covers every surface.

- **No machine check yet:** NO gate yet (a manifest of CLI verbs ↔ endpoints ↔ MCP) — open work
