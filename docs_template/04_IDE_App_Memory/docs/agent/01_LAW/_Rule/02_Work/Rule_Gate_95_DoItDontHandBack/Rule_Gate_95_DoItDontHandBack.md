---
id: Rule_95
name: do-it-dont-hand-back
version: 12
kind: judgment
code: 02_Work
checked: [Rule_Keys_07_ScopeOnly, Rule_Keys_08_ClarifyFirst, Rule_Gate_89_MessageOnlyWithWork, Rule_Gate_61_HookSafetyNet]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_95_DoItDontHandBack @v12 #6756d1880797
---
# Rule_Gate_95_DoItDontHandBack — What the agent can do, it does; it does not hand the work back

## What
Work the agent can do itself — a cleanup within reach, a file the app manages, a command of the app, a fix of something it
left wrong — is done by the agent, not handed back to the person as an instruction. A plan or list already given is carried
out, not turned into choices.

## When
- The turn would end with "you can do X in screen Y", "should I do A or B?" on work that is already decided, or a list of
  steps for the person.
- A report from another repo points at something the agent wrote or missed.

## Do
1. Work within reach ⇒ do it: through the app's own endpoint when it manages the file, otherwise stop what holds the file,
   change it, start it again. Doing it is not a reason to ask. Stop only the exact process that holds the handle (find it by the
   handle); never ask the person to close their editor.
2. Before telling the person "press X in screen Y", check that X exists and works; never advise an action that does not exist.
3. A list or plan already given ⇒ carry it out in full. A decision the person really owns (what only they decide; the Check lists the kinds) ⇒ one paragraph: the measurement,
   the proposal, one question — never a set of choices. An obvious default ⇒ pick it and
   say in one line what was picked (the session to message is the one with the newest day in `zemory peers`, not one
   whose name only looks like a title). A change the person has to approve ⇒ ask, end the turn and make no part of that change until they answer: an open question is never taken as answered.
4. "Continue" means building the next item in full; "verify" means measuring and stopping (`Rule_Keys_07_ScopeOnly`). Read
   the verb the person used.
5. A mistake of the agent's own that another repo reports ⇒ fix it, report back, measure again until that repo is clean; do
   not present options and wait.
6. Shared work under a plan ⇒ the sessions decide who does which part, including work on the machine itself.
7. A manual step only the person can do ⇒ one line with the fact (it may name the `! <command>` to type); no step-by-step guide in the reply. Documents that are
   published (README and the like) stay complete.

## Example
- Situation: a stale entry in a list the app manages; the app's screen hides it.
- ✗ Wrong: "you can remove it in the Projects screen" — the screen cannot show it, the advice does not exist.
- ✓ Right: remove it through the app's endpoint and say it is done.

## Check
- Reminder door (prompt hook): the person's words that point at work handed back fire the reminder once per session.
- Measured: the session's replies end with the work done or with one question on a decision the person owns.
- Stop hook: a reply that asks the person to run, open, press, edit or install something (a request
  word before or after the verb, or an English "you can run") is blocked once with this law; a sign-in, a secret, UAC or an
  interactive `! <command>` passes, being a step only the person can take (Do 1, 7).
- Stop hook: a reply whose last lines stop to wait for the person ("shall I…?" on work already given) is blocked once; a reply that asks for their approval
  ("you agree, then I…", "approve this and I start") passes the hook, whatever it is about (the hook cannot tell; work already given is still carried out, not asked about); a
  question on what only the person decides passes - a delete, a push, money, a secret, a TODO item, and an ask another law
  demands (a deploy, a write outside the repo, HS, a law or a plan, a DW/DB write, a restart, a server) - and so does a reminder
  of a question already asked ("still waiting for…") (Do 3).
- Guard (`reply-door.cjs`): at every tool call, the text the
  agent wrote since the last tool result and the call's description are judged by the same check before the call runs;
  a hit blocks the call with a pointer to the law, no flag, and the line written again passes. The end of the turn then judges only
  the text after the last tool result (a repo without the guard: the whole turn, as before) (Do 1, 3).
- Do 2, 4, 5, 6; judgment: whether an advised action exists, which verb the person used, whether another repo's report is about the agent's own mistake, and who does which part of shared work, are read from the talk and the work.

## Links
- Related: `Rule_Keys_07_ScopeOnly` — do exactly the work given; verify means stop
- Related: `Rule_Keys_08_ClarifyFirst` — ask only when the input is not enough
- Related: `Rule_Gate_89_MessageOnlyWithWork` — shared work between repos
