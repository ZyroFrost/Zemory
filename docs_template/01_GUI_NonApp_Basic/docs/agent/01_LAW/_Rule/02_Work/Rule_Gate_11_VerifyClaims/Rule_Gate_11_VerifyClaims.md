---
id: Rule_11
aka: 02-11
name: verify-claims
version: 24
kind: judgment
code: 02_Work
checked: [Rule_Gate_01_DoneMeansRun, Rule_Gate_100_NoDeferral, Rule_Gate_96_ReplyLanguage, Skill_Harness_Audit, Rule_Gate_73_GateEveryRule]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_11_VerifyClaims @v24 #8a8719b6872e
---
# Rule_Gate_11_VerifyClaims — Not verified is not a fact

## What
Every claim (a number · a state · a cause · whether something was done) traces back to a source that can be checked: reading a
file · running a command · calling the real surface · looking up an outside document. What cannot be traced is said to be
unverified, never filled in by guessing.

## When
- About to state a number, a conclusion, a cause, or that something was done.
- About to say data is complete, loaded, enough or right.
- About to delete something.
- About to list, report or ask about an item in a ledger (`04_TODO` · plan · changelog).

## Do
1. Trace each claim to a source that can be checked. Not found ⇒ say "not verified" with the ways already tried.
2. Before reporting a number or a state, or deleting ⇒ measure again by a second way with a different mechanism (another tool ·
   counting the other way · the real surface), and with a measure that is itself checked (the traps: `Skill_Harness_Audit`). A cause
   needs no second way: once the steps for a cause hold (Do 7, 9 and 10), it is said.
3. Work · faults · decisions from another session ⇒ search the decision history for the exact question before claiming. Never
   write or claim from a summary or an unchecked subagent result. A number or a date found in the decision history is a snapshot of when it
   was written: give it with its date, as the value of that day (no new measure needed), or measure it again now as Do 2 says.
4. A ledger item is a claim of state. Before listing, reporting or asking about one ⇒ measure it again with all three sources:
   code/files · decision history · a real run, at all times, not only at session close. Three agree ⇒ conclude; they differ ⇒
   the newer wins; one source out of reach ⇒ write "not verified", never assume "not done". Asking again about something
   already settled is a fault.
5. Checking a file, a deliverable or a table ⇒ read EVERY cell, row and column of the range concerned by machine, never a
   sample. A statement sent out of the repo (a mail, a report) is copied from the scan output and names the column and row; a
   sentence that does not trace to a line of that output is not written.
6. A sentence that bans something on a technical claim carries its measurement, or says "not measured" and how to measure it;
   a bare claim is read later as a decided law.
7. Before attributing a process (a console, a git, a child) to another program, read its parent process.
8. Diagnosing, or asking a design question ⇒ search the shared memory first and cite what was settled. Nothing found ⇒ search
   the repos in use for a similar case before designing a new one.
9. Find the root by measuring; never patch a guessed symptom. A named system to learn from is studied whole before any of its
   pieces is dropped, and a piece is dropped only for being unneeded.
10. A finding about data is stated only after the checks for data findings (`Skill_Harness_Audit` § Findings about data); a
    plausible cause is never offered before the amounts that show it.
11. Data is called complete, loaded or right only after its VALUES were checked. A count of rows, keys or files proves the
    shape, never the content. Every measure of the period or scope concerned is checked by machine, none left out, against a
    second source or the previous periods; a measure that falls to zero or far from its usual level is reported as missing; the
    check of this step is enough to report it.
    An automatic check that guards a load checks the values too, not only the counts. How: `Skill_Harness_Audit` § Is the
    data complete.

## Example
- Situation: the agent checks the customer table and reports "120 duplicate customers, propose deleting".
- ✗ Wrong: the number comes from a name comparison that ignores case; most are different customers with the same name, deleting
  them loses real data.
- ✓ Right: count again another way (customer code, phone number); report the number only when both ways agree; unsure ⇒ say it is
  not verified.
- Situation: asked whether last month's profit and loss data is complete, the agent counts 6,912 rows = 128 lines × 54 units,
  the same as the month before.
- ✗ Wrong: answer "complete"; the cost of goods is 19 million against 17.9 billion the month before and payroll is 0, because
  the load ran before the books closed.
- ✓ Right: sum every line of the month, set it beside the previous months and a second source, and report the lines that
  collapsed as missing.

## Check
- Keyword reminder: a request about what is left, an earlier session, a report or an audit shows this law; so does a question
  whether data is complete, enough or missing. The ledger measure: `zemory todo verify`.
- Stop hook: a reply that states a result as just obtained (ran · passed N/N · tests pass · verified) in a turn that ran no
  tool, and names no time or commit it was measured at, is blocked once with this law (Do 1, 2).
- Guard hook `hook_complete.cjs` (Do 11): a line shown since the last tool result, or a call's description, that calls data
  complete, loaded in full or not missing anything blocks the call when no tool call of the turn compared values (a SUM or
  average, a total set beside another period or a source); a row count alone does not count. A line reporting a gap passes.
  No flag.
- Do 3-10; judgment: whether a claim was traced, the history searched for the exact question, every cell read, a ban given its measure, a parent process read, memory searched before a design, a root found by measuring and the data-finding checks done, is read from the work and the reasoning; no single tool call shows it.

## Links
- Implements: `Skill_Harness_Audit` — how to measure, the false-alarm traps and the completeness check
- Implements: `Skill_Dev_Debug` — the cause of a bug taken from evidence
- Related: `Rule_Gate_01_DoneMeansRun` — done is measured
- Related: `Rule_Gate_38_TodoDoor` — the ledger items
