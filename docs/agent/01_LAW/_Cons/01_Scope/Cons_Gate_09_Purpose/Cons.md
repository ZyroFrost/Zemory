---
frame: Cons_Gate_09_Purpose
status: written
---
# Zemory — Purpose

> **The HIGHEST layer of the harness — read BEFORE every other file.** Every plan / code / decision is checked against it; **a breach = a design bug**, even when the code runs.
> DIFFERENT from the shared laws (`01_LAW/_Rule/`): a shared law is a law of WORKING, common to every project (shipped from the template); the constitution holds the ARCHITECTURE invariants **of zemory alone** — one per app, as each country has its own constitution.
> **One source of truth for "zemory's own laws":** they are settled HERE. A plan or spec only REFERS to an article (`Cons article N`) and never creates a new law scattered through a plan.

## Purpose

**zemory is the control centre of AI on the machine — one core shared by EVERY project on the machine.** Three roles: **remember** (Global Memory) · **discipline** (harness) · **coordinate** (agents, accounts, machines, local models):
1. **One shared Global Memory** — every agent session (Claude Code · Codex · Continue · LM Studio) + web chat (ChatGPT…) is ingested into ONE local SQLite, deduplicated, redacted, searchable by keyword and by meaning, **across projects and across machines** (encrypted sync bundle). The real goal: the agent **remembers the work of earlier sessions** instead of making the person tell it again — that is where tokens are really saved.
2. **One standard harness for each project** — constitution / rules / structure / TODO / changelog + numbered plans, so agents follow it instead of every repo having its own way.
3. **Coordination** — giving work to agents registered beforehand (each agent one job · one model · one harness of its own), by account and quota (plan/42), by machine and local model (plan/43). It wraps existing agents (Claude Code · Codex) and does not rewrite them.

Coding is still done by **the agent at the terminal** (article 6). zemory may use judgement in the **coordination layer** (picking the agent, picking the model, splitting the work) — never in the memory core or the harness.

**Independent of every provider.** zemory serves many AI models, from many providers to local models, and never relies on a default of any provider. The folder a host reads by default (`.claude` of Claude Code, and its like for any other host) is only an adapter copy zemory writes from its own sources, for the few people who work with that one host; the owner does not use it. zemory never reads such a folder as a source and nothing writes into it by hand (`Rule_Gate_83_HarnessFromStore` Do 10).

**NON-GOALS (deliberately NOT done):**
- **No proxy / no model API calls of its own** (article 6) — no `ANTHROPIC_BASE_URL`, no rewriting of history, no text generation in the memory core or the harness. A **local** model in the coordination layer is allowed (`Cons_Core_106_FewLlmCalls`).
- **No context compression** — it was built once and then **DROPPED from scope** (no real net saving on a subscription); the code is in `attic/`, see plan 03 DROPPED.
- **The CONTENT of a project's docs is not fixed** — zemory fixes only the **folder structure + the shared rules + the harness set**; the content is written by the agent or the person, following the standard is enough (article 3, FILE WINS).
- **No second store / no auto-summary turned into a source** (article 3).
- **Nothing outside the scope given is touched** — another project, a git remote: writing is forbidden until allowed (see `Rule_Gate_44_RepoScope`).

## Changing the constitution
- **Only the person decides** — both §Purpose and the articles. An agent that sees a need to change or add → **ASKS the person in the session itself** and writes only after a yes; it never edits this file on its own. *(The full law on the way in, including the repeal of "park the proposal in `04_TODO` until approved", is `Rule_Gate_38_TodoDoor`. It is not repeated here.)*
- Once the person settles a change: update it here + write `05_CHANGES.md` (supersede — name the old article and the reason for the change).

## What it does, for whom

zemory helps coding agents (Claude Code · Codex · Continue · LM Studio) in every project of the machine remember the work of earlier sessions through one shared Global Memory and follow one standard harness, so that the person need not tell it again and every repo works the same way; then it coordinates work between agents, accounts, machines and local models (§Purpose).

## Highest priority

When the retrieval quality of the memory clashes with disk space or a small gain in speed ⇒ quality wins (`Cons_Core_115_MemoryQualityFirst`, article 15).

## Out of scope

The NON-GOALS list in §Purpose: no proxy, no model API calls of its own (a local model in the coordination layer is allowed) · no context compression · a project's docs content is not fixed · no second store, no auto-summary turned into a source · nothing outside the scope given is touched.
