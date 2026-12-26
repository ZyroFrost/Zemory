# The machine-readable block at the head of `spec.md`

> Part of `Skill_Task_Case`. Every `tasks/<case>/spec.md` opens with YAML front matter, placed before anything else. The body of the spec explains
> to people; this block is the ONLY place a machine reads. Consumers (the schedule-watching app of the cluster, the agent) read through to it each time and keep no copy —
> the repo has nothing more to declare for the app.

```yaml
---
status: open                  # open · closed · retired (one word for "finished": closed — done is not used)
updated: 2026-01-31           # the day this block was changed — changed in the same pass as the work
evidence: "GM #123456"        # a measurement / URL / figure in the DB that proves the status — required when closed
cadence: Monthly              # the same rhythm set as the case name (references/naming.md §1)
run_at: "monthly:3 07:00"     # the exact running time; null = no time settled yet
run_at_since: 2026-01-31      # the day the schedule above takes effect
sla_hours: 48                 # the "stale" threshold of the case; null = not settled
delivered_by: null            # the repo that really delivers; null = this repo itself
deliveries_per_period: 1      # per DESTINATION, per PERIOD, exactly how many deliveries
destinations: 1               # how many destinations the case delivers to (mail · each SharePoint file is one destination)
delivers_to: mail             # mail · sharepoint · bi · dw · none
direction: out                # in · out — scheduled task (skill task-vm-automation)
input_url: null               # root folder of those who submit figures (task-vm-automation)
output_url: null              # result folder (task-vm-automation)
---
```

## Rules of the block

1. `updated` changes in the same pass as the work, not at the closing of the session — a status that changes only when somebody remembers makes the ledger call finished work "still pending".
2. `evidence` can be looked up (a measurement, a URL, `GM #id`, a figure in the DB). `status: closed` with an empty `evidence` = not closed.
   The status has only three words: `open` (being worked on, waiting included) · `closed` (finished, closed) · `retired` (a scheduled task stopped for good).
   `done` is an old word meaning `closed` — change it to `closed` where met (one single word for a finished case).
3. `cadence` uses exactly the tokens of the case name ⇒ the folder name and the declaration can be compared. They differ ⇒ report, do not choose a side.
4. The block beats prose: when the two differ, the block is the source.
5. `run_at: null` must not be turned into any time; the reader shows "no exact time yet". Guessing a time from prose leads to running again a period
   somebody has already delivered.
6. Before calling a case "due", read `delivered_by`: a scheduled case may be a copy that runs on its own while the one who delivers is in another repo.
7. `run_at_since` is the mark for judging lateness: only cycles due from that mark on are judged late. `run_at` changed ⇒ change `run_at_since` in the same pass.
   Missing ⇒ the consumer falls back to the mtime of `spec.md` and says plainly that it uses the rough way.
8. No tables or sources are declared in the block — their home is the source map of the repo.
9. `deliveries_per_period` and `destinations` let a machine tell "run again" from "another product" by subtraction: files expected per period
   = `destinations` × `deliveries_per_period`; anything more for the same destination in the same period is a rerun or a correction, and the newest is the one in
   force. `delivers_to: dw` — a case writing straight into the DW delivers too (no delivery file, no mail, but the destination is the DW).

- The two fields of point 9 missing ⇒ the consumer lumps the whole case together and says plainly that this is a guess; NEVER defaults to `1`. A case that HAS delivery files in
  `03_output/` and a delivery path readable in the code ⇒ declare them all in one pass, each value traced from the case's own pipeline (the call that sends /
  pushes, the constant of the destination path). A one-off case without a delivery path in the code ⇒ leave `null` — the right state, not a debt.
- The other fields are filled in over time: a case without the block ⇒ the consumer infers from the NAME and says plainly that it does; whichever case is touched gets
  its block then, no campaign to change them all at once.
10. `run_at` is the schedule the requester settled: what the agent builds (deploy, launcher) keeps its running time EQUAL to `run_at` and is checked again in the run; `run_at` is never changed to match what was built.

## Closing a case = bringing the spec in line, not changing one word

In the same pass:
1. Read the WHOLE spec again, not only the status line.
2. Hold every statement of the status section (`Trạng thái`) against the body of the spec. The body has the evidence, the status is only a summary ⇒ where they differ, correct the summary by the
   body.
3. Every `[ ]` must be true: finished ⇒ tick it; not finished and out of scope ⇒ write "KHÔNG đóng theo" (not closed with it) and where it goes on.
4. Pointers to other files (ledger, another section, another case) are opened and checked; one that misses is put right.
5. Work still owed ⇒ propose it as pending, with the condition that brings it back.

- Close when the work is over. "It might come back" is no reason to keep it open — the sign to watch for goes into the section on when to reopen the case (`Mở lại case khi nào`); if it comes back, reopen.
- Check: a closed case with `grep -c '^- \[ \]' spec.md` > 0 ⇒ not in line yet.
