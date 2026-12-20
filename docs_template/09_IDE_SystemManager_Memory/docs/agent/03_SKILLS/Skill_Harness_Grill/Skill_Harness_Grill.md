---
id: Skill_Harness_Grill
aka: grill
name: harness-grill
version: 13
type: process
description: Clarify an ambiguous request before doing any work - stop, read what can be read, then ask one question at a time with your own proposal attached. Use whenever a request is ambiguous, uses terms with several meanings, lacks facts, has undefined scope, carries an unstated assumption, contains contradictory demands, or precedes a hard-to-undo action. Vietnamese triggers - "grill", "chưa rõ", "làm sao", "ý là gì", or any request you cannot execute correctly without guessing.
from: _Store/03_SKILLS/Skill_Harness_Grill @v13 #a75c3dd9cf51
---

# grill — clarify the request before doing the work

> **Triggers ON ITS OWN**, without waiting to be called: `Rule_Keys_08_ClarifyFirst` fires when a request is not enough to carry out
> correctly. The word "grill" = forces a manual run of the same mechanism.

**Goal:** clarify the request BEFORE carrying it out — NEVER pick the broadest reading on your own, NEVER fill gaps by inference.

## Triggers (any one)

- the request has several meanings
- a term can be read in several ways
- facts needed to do it right are missing
- the scope is not defined
- an unstated assumption is present
- two requests contradict each other
- an action that is hard to undo is next (delete · move in bulk · push to a real destination)

## Procedure

1. **STOP** — build nothing, do nothing yet.
2. **Read first, ask after.** Whatever can be read from the code/docs/deliverable/data, **READ it, do not ask**.
   Ask only for the input still missing to do it right — the part that **cannot be read anywhere and is known only by
   asking** (NOT for general knowledge).
3. **Ask ONE question at a time** — with **your own proposal**, restating the request to confirm the intent.
4. **Walk every branch that is still unclear** until the facts are enough.
5. **Only once it is clear enough, build / do the work.**

## Forbidden

- Asking many questions at once and demanding answers to the whole batch.
- Asking what reading a file would tell.
- Asking a bare question without a proposal — pushing the whole weight of the decision onto the person asked.
- Asking through the host's choice box (AskUserQuestion): the question is written in the reply. A technical choice is
  decided by the agent, not asked.
- Picking the broadest reading, running with it, sorting it out later.

## Implements · Thi hành luật
- `Rule_Keys_08_ClarifyFirst` — the question-by-question process · quy trình hỏi từng câu
