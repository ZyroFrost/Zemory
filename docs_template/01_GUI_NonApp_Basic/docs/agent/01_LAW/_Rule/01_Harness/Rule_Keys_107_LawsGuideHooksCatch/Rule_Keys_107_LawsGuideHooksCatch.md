---
id: Rule_107
name: laws-guide-hooks-catch
version: 4
kind: judgment
code: 01_Harness
checked: [Rule_Gate_27_HarnessLanguage, Rule_Gate_61_HookSafetyNet, Rule_Gate_73_GateEveryRule, Rule_Gate_79_HarnessEdit, Rule_Gate_103_LawSpecFirst]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Keys_107_LawsGuideHooksCatch @v4 #147d919239c0
---
# Rule_Keys_107_LawsGuideHooksCatch — A law tells the agent how to do the work right; a hook only keeps it from acting alone

## What
A law is a precise description of a piece of work, written so an agent who reads it does that work right by itself. A hook
serves the law: it reminds the agent of the law when the law applies, and it blocks only one thing - the agent acting on its own
where the law needs the person's word and that word has not been given. A block is not a wall: the person's word lifts it and the
work goes on. A hook never asks the person for a set phrase, never judges in the agent's place what the person meant, and never
stops work the person gave. This law stands above every other law.

## When
- Writing or changing a law, its hook or its gate.
- A hook blocks a call, or the person says a hook blocked work they gave or did not open on their answer.

## Do
1. Write a law so an agent new to it does the work right from its text alone: when it applies, what is done, what is checked -
   in English for the agent, with a Vietnamese copy for the person.
2. A hook reminds first; it blocks only an action the agent would take alone where the law needs the person's word and none was
   given: the thing the agent asked the person about and they have not yet answered (other work they gave goes on), a delete, a push, a change of HS (the shared store of laws and skills), a message to someone
   outside.
3. Every block names its law and what lifts it; the person's own word lifts it. Once the person has written, the agent reads their
   words itself and does what they say: it takes the blocked action only when their words give it. That the hook lets the call through is not a yes;
   the hook does not decide whether they said yes.
4. A hook that blocks work the person gave, or that the person's plain answer cannot lift, is broken: fix it before other work.
   Like a change of a law, a change of a hook needs the person's word (Do 5); until they give it, the other work they gave goes on.
5. A law is changed only after the person was asked and gave their word for that change; until then the gate of
   `Rule_Gate_79_HarnessEdit` blocks every write to it.

## Example
- Situation: the agent's reply ends "Say yes and I start at once." with no question mark, and in the same turn it calls Edit on
  `backend/src/docs/held-word.ts`, the work it asked about.
- ✗ Wrong: the Edit goes through because the line has no "?"; or the person answers that they approved it already, in words not
  on the hook's list of yes words ("approved that already" instead of "approved"), and the next Edit is still blocked.
- ✓ Right: the Edit is blocked because the person has not written since the ask; once they write, the next Edit goes through, and
  the agent reads their words itself and does what they say.

## Check
- Keyword reminder (`gate.json › prompt`): the person's words about a hook or a block show this law.
- Do 1-5; judgment: whether a law can be followed from its text alone, and whether a hook blocks more than the agent acting
  alone, are read from the law and from what its hook blocked; a write to a law the person has not decided (Do 5) is blocked by
  the guard of `Rule_Gate_79_HarnessEdit`.

## Links
- Related: `Rule_Gate_27_HarnessLanguage` — the English header for the agent, the Vietnamese copy for the person
- Related: `Rule_Gate_61_HookSafetyNet` — a hook is a safety net, not the one who decides
- Related: `Rule_Gate_73_GateEveryRule` — every duty has a machine check
- Related: `Rule_Gate_79_HarnessEdit` — changing HS needs the person's approval
