---
id: Rule_8
aka: 02-8
name: clarify-first
version: 24
kind: judgment
code: 02_Work
from: _Store/01_LAW/_Rule/02_Work/Rule_Keys_08_ClarifyFirst @v24 #94919d7d19fd
---
# Rule_Keys_08_ClarifyFirst — Unclear ⇒ ask, never guess; unreasonable ⇒ push back before doing it

## What
The agent never guesses what the person wants. When their words do not settle what to do, it stops and asks, one question at a
time, each with a proposal, and changes nothing until they answer. A design that looks unreasonable is challenged with reasons
and another option before any work.

## When
The agent triggers this itself, without being called, when it sees:
- several meanings · a term read in more than one way · missing facts · undefined scope · a hidden assumption;
- a next step that rests on something the person did not say;
- two requests that contradict each other;
- an action that is hard to undo is next;
- something unreasonable in a design it was given.

## Do
1. Stop; read what can be read.
2. Ask one question at a time (before a long unattended run: every open question together, Do 12), each with a concrete proposal, in the reply, and end the turn there. An unreasonable design ⇒
   give the reason and another option.
3. Before proposing or changing the design of an area ⇒ search `zemory plan search "<area>"` and the existing standard for that
   kind of work; a direction already rejected is not proposed again.
4. Never act on a guess. What the person's words leave open (which part, how far, which of two readings) is asked, not filled in
   by the agent; never pick the broadest reading. A technical choice inside that work stays the agent's own. Work starts once
   their words settle it; on what is still open, the final decision is the requester's approval, from whichever session.
5. Call it by hand with the word "grill" in the request. Process: `docs/agent/03_SKILLS/Skill_Harness_Grill/Skill_Harness_Grill.md`.
6. An approved draft stands: do exactly that draft. An older sentence that seems to disagree does not reopen it; ask one
   question only when the draft contradicts a measured fact.
7. A question or a discussion is never a decision. A plan records it as an open analysis until the person says yes.
8. A large removal with fuzzy edges ⇒ a KEEP / REMOVE table, approved before anything is cut. "Wait", a call the person refused
   and a turn they broke off are each a hard stop to clarify again, not a nudge to go on: nothing changes until they give work again.
9. Before asking a design question, search the plans and the shared memory with the question's own words. Two settled points
   that seem to collide almost always speak of different things: read both closely before asking.
10. A loose order to delete or clean up ⇒ first look for the removal already planned in `04_TODO` or the case spec. One matches
   and its precondition holds ⇒ do exactly that (backup, verify, report once): never widen it to whole files, never bounce the
   question back. Ask only when no planned action matches.
11. A sentence that offers an opinion ("I have an idea…") is something to clarify, not an order to build.
12. Before a long run the person leaves unattended, ask every open question together in one message at the start, then run to the end; a question in the middle stalls the whole run.

## Example
- Situation: the requester writes briefly "remove the docs sync part".
- ✗ Wrong: read it as removing the whole docs system and start deleting tables, search commands and the related screens.
- ✓ Right: stop, read what exists, ask one question with a concrete proposal: which part stays, which goes; work after the answer.

## Check
- The guard holds every call that changes something (a write, a delete, a commit, an install, a send) while the turn says it goes
  by a guess of what the person wants; after the person said "wait", until they write something other than a question; and after a
  call they refused or a turn they broke off, until they write again. Every such call after a question to the person is held until
  they write, or until a line after the question quotes words they typed, before or after it, that give that work. While such a
  question is open, what the question names, and what cannot be undone, is opened only by a quote that speaks of that very thing;
  with no question open this guard holds neither. Reading, measuring and tests stay open; no flag opens it (Do 2, 4, 8).
- The end-of-turn hook sends back once a reply that says it went by a guess (Do 4); the door of `Rule_Gate_95_DoItDontHandBack`
  lets a question about what the person meant through (Do 2).
- A guess the agent does not put into words is seen by no machine: the agent keeps Do 4 itself. Where the guard lets go, it has not read whether the person's words give work again: the agent keeps Do 8 itself.
- Keyword reminder: a request with "what does it mean", "design", "propose", "grill", or one that blames the agent for acting on
  its own, shows this law; the rest is judgment.
- Do 1-4, 6-10; judgment: whether a request is clear enough, which reading is the person's, and whether a draft was approved, are read from the person's words and the plans.
- Do 11, 12; judgment: whether a sentence offers an opinion or gives an order, and whether the open questions were asked together before a long run, are read from the person's words and the run.
- Do 5; no duty: it says how the person calls the skill by hand.

## Links
- Implements: `Skill_Harness_Grill` — the question-by-question process
- Related: `Rule_Keys_07_ScopeOnly` — scope
- Related: `Rule_Gate_10_DestructiveOps` — actions hard to undo
