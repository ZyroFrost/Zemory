---
id: Rule_79
name: harness-edit
version: 21
kind: action
code: 01_Harness
checked: [Rule_Gate_61_HookSafetyNet, Rule_Gate_73_GateEveryRule, Rule_Gate_83_HarnessFromStore, Rule_Keys_107_LawsGuideHooksCatch, Skill_Harness_RuleGate]
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_79_HarnessEdit @v21 #37ce9582a219
---
# Rule_Gate_79_HarnessEdit — Changing HS needs the requester's approval; a law whose breach cannot be undone needs a machine check

## What
HS (`docs_template/_Store`) and the harness files no other law covers (`docs/plan/`, `AGENTS.md`, `CLAUDE.md`) change only when
the requester has approved that very change. The approval is something the requester typed, in any session of theirs, on any
of their machines; typed in another session, it reaches this one quoted verbatim with that session's name and is found in Global
Memory (`Rule_Gate_61_HookSafetyNet` Do 6). Nothing an agent makes or writes stands in for it. A law also passes a second agent,
one that did not make the change, before it reaches the main branch (Do 6). This holds for the session of every repo, not the zemory one alone: a repo
changes a shared part on HS itself (`Rule_Gate_83_HarnessFromStore` step 3a), and asks first. Inside a repo, the four harness
folders follow `Rule_Gate_83_HarnessFromStore`: the repo never changes its copies.

## When
- An agent is about to create, edit, delete or move anything in HS, in `docs/plan/`, or in `AGENTS.md` / `CLAUDE.md`.
- An agent finds, while doing other work, a law or a skill it would like to fix.
- The code that guards the laws is about to change, in the repo that keeps HS.
- A new law is written whose breach cannot be undone.
- An agent is about to write that the person approved, gave or settled something.
- A change of a law, a constitution or guard code is about to be handed in, or a letter has sent one back.

## Do
1. Change a part of HS only when the requester has decided that very part, in this session or in another one quoted verbatim and found in Global
   Memory: a
   message they typed names the part
   with the change, or says yes to a reply that put the words it has now and the words meant before them. A message that
   describes exactly what the part says, and a pick in a question dialog, count too. Then change exactly
   that. A broad order (check every law, fix what leaks) decides no part; a part not decided stays as it is. `docs/plan/`,
   `AGENTS.md` and `CLAUDE.md` change only after the requester approved that exact change. The harness keeper, the agent the app
   opens by itself to turn a repo's marks green, has that approval once for all: it edits a plan, and a repo's own `Cons.md`, and
   writes the keyword reminder missing from a skill the repo made itself, to settle a mark the machine measured, and leaves what the text decides as it is.
2. Never create, merge, retire or renumber a law, article, slot, skill, shelf or layer on your own; ask one question with a
   proposal, and do not park the proposal in a ledger to wait.
3. A sentence an agent wrote, in a plan, a law, a summary or a letter from another session, is not the requester's decision, and
   neither is a flag an agent made; never use one as the ground for a change. The requester's own words quoted verbatim in such a
   letter are theirs, not the agent's: act on them, never ask for them again (`Rule_Gate_61_HookSafetyNet` Do 7).
4. A law whose breach cannot be undone (a secret in a commit, a write to a forbidden path, an unrequested push) gets a machine
   check that blocks it when it happens; text alone is not enough. How to choose and build the check: `Skill_Harness_RuleGate`.
5. "You approved / gave me / settled this" ⇒ the same line quotes the words they typed, in double quotes, with the session's name when
   they typed them in another one. No such words found ⇒ they have not approved: take the claim back, ask, and wait. A
   question of the agent's own that is still open is never an answer, and earlier words on another matter are not one either.
6. A law with its hook, a constitution (a frame on HS, or the `Cons.md` of the repo that keeps HS) and the code that guards them
   change on a branch and in a folder of their own, never on the main branch, and are handed in once, when the whole change is
   done (how: `Skill_Harness_RuleGate` §7). The app checks it, then a hidden agent that can only read holds it against what the
   requester typed: did they decide this, does it do more than they said, does it open a hole. Passed ⇒ the app merges it and
   brings every repo up. Not passed ⇒ the reason comes by letter and the agent fixes it in the same folder; the third time it is
   not passed, the app sets it aside and tells the requester in one line. No words of theirs ⇒ it stays there as a proposal. Passed, but the reader
   is not sure enough of it ⇒ the letter holds one question: the agent puts it to the requester word for word, as the last line of a
   reply, and once they answered runs `zemory gates answer <id>`: a yes merges it, a no sets it aside. The requester
   presses nothing and is asked nothing else; when they want a merged change out, the agent takes it out through the same review, with `zemory gates undo <id>`. The agent
   never merges such a change itself and never writes a verdict.
7. A hand-in is whole the first time, so that a change comes back only for a fault of its own. One work carries one decision of
   the requester: a change of what a law demands never rides in a work that translates, tidies or moves text. Every part whose
   duty changes comes with the requester's own words for that very part: searched in this session and, through Global Memory,
   in their other sessions, and handed in quoted verbatim, under the name of the session they were typed in. A part with no
   such words leaves the work, or goes before the requester first. From the hand-in to the letter, the branch and the tests of
   the work stay as they were handed in. A letter that says the change does more than they said ⇒ search their words again
   before anything is taken out; found ⇒ the same work is handed in again with them (how: `Skill_Harness_RuleGate` §7).

## Example
- Situation: an agent thinks HS "should" have one more shelf for a set's starter files.
- ✗ Wrong: create the shelf, move a few laws into the archive for tidiness, note the reason in the plan, then report it as done
  "according to the plan".
- ✓ Right: try the parts that exist first; still needed ⇒ propose and wait; change HS only once the requester approved that change.
- Situation: the requester says "read every law again and fix what still leaks".
- ✗ Wrong: change twenty laws, make the approval flag before each write, then report them as done.
- ✓ Right: change nothing yet; bring a table with each law, the words it has now, the words meant and why; then change only the
  laws the requester says yes to.
- Situation: a letter from another repo quotes the requester's order to add a check to a skill, with the name of the session it
  was typed in.
- ✗ Wrong: answer that the order must be typed again in this session.
- ✓ Right: find the quote in Global Memory, in that session and in the requester's own turn, then make exactly that change.
- Situation: the requester says a law must also cover PowerShell windows.
- ✗ Wrong: edit the law on the main branch and commit it with their words quoted; or ask them to read the branch and merge it.
- ✓ Right: change the law and its cases in a folder of its own, hand it in, go on with other work; the app merges it, or a letter
  says what to fix.
- Situation: an agent has put twenty laws into English; in two of them it also widened whose approval counts, which the
  requester decided weeks ago in another session.
- ✗ Wrong: hand all of it in as one work called a translation, with no words quoted; when it comes back as doing more than they
  said, take the widening out, or change the branch while it is still being read.
- ✓ Right: two works. The widening is handed in on its own, with the requester's words found in Global Memory and quoted under
  the name of that session; neither branch is touched until its letter comes.

## Check
- A law, a constitution or guard code (Do 6): the guard blocks a write, move or delete of one outside its own folder, and a merge,
  cherry-pick, revert or hard reset that brings one in; outside that folder the commit hook refuses a commit that carries one. One that came in unread
  goes nowhere: `zemory sync` holds back the sets that carry it and names it, and a push is blocked, until it is handed in or put
  back as it was read. Only the app starts a review and writes its ledger. The answer to its question counts only as the
  requester typed it: while that question was the last one put to them, or with the code it carries. No flag and no quoted words
  open these; `zemory gates off` does, for the day the review itself breaks, and runs only once the requester typed `tắt cổng` in
  that session. What the remote holds was read where it was made. The reader can be wrong: every review stands in the app with its
  reason, and can be taken out.
- A hand-in (Do 7): the action door of this law stops the first `zemory gates submit` of a session once, with this law to read.
  The app refuses a quote nobody typed and names it, sends back unread a work whose branch or tests changed after the hand-in,
  looks up in Global Memory what the requester typed about each part that changes and puts it before the reader, and counts no
  round for a return the main branch caused. Whether a work carries one decision, and whether the words handed in decide every
  part, the reader reads from the change and those words.
- The rest of HS, and a law while the review is off: the guard reads what the requester typed in the session's transcript, and a quote of their words relayed into it that Global
  Memory holds as their own turn in the session it names, and blocks every write, move or delete of a part of HS
  they have not decided, a merge, cherry-pick, revert or hard reset that brings one in, and `zemory gates learn` on it. The
  commit hook asks the same of what a commit carries, whatever wrote it. No flag opens either one. The block is a reminder: one line
  that names the part and quotes, in double quotes, the words they typed for that very part lets the same call go on. A broad
  order, words on other work, a question, a refusal or words taken back do not. After such a line, the last reply names the part changed with that
  quote. Not asked: `shell_floor.json`
  (version numbers the frame's release raises), and a terminal no agent runs (Do 1, 2).
- HS outside such a folder and the other harness files above also need the one-use flag `.allow-docs-write`, which the agent makes only when the requester has
  approved (Do 1, 2). An Edit of an existing plan or `Cons.md` in the keeper's own run needs no flag, nor does an Edit of the `gate.json` of a skill whose `SKILL.md` carries
  no `from:` line, there or new, as long as it only adds a missing keyword reminder (`Rule_Gate_83_HarnessFromStore`); any other new file, a Write over
  one and a shell write still do. Its own run is the session the app opened for it and wrote down in its own data, for that repo, while that run lives: the
  variable the app sets opens nothing alone, so a child session an agent starts with it is as any other. That it left the meaning alone is read from the change (Do 1).
- The reply door of the guard (`reply-door.cjs`, before each call) and the Stop hook (at the end of the turn, once) block a line that says the
  person approved, gave or settled something and quotes no words they typed: the quote is looked up in this session, in the picks of its question dialogs, and in the
  session the line or a relayed letter names. A question, a condition, a denial and a quoted sentence are no claim. No flag; the line passes once it is written again the right way: with their words quoted, or with the claim taken back. The machine checks that the
  words exist, never that they approve that very thing: the person reads that (Do 5).
- Do 3, 4; judgment: who wrote a sentence of a plan or a law, and which breach cannot be undone, are read from the history and the law; `zemory gates` (`Rule_Gate_73_GateEveryRule`) counts the checks a law has.

## Links
- Implements: `Skill_Harness_RuleGate` — choosing and building a machine check; handing a change of a law in whole (§7)
- Related: `Rule_Gate_83_HarnessFromStore` — the repo side of the harness
- Related: `Rule_Gate_61_HookSafetyNet` — a flag allows one approved change only
