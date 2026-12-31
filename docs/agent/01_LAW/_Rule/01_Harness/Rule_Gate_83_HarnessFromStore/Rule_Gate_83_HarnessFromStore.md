---
id: Rule_83
name: harness-from-store
version: 31
checked: [Rule_Gate_79_HarnessEdit, Rule_Gate_85_ProposeChecked, Rule_Gate_61_HookSafetyNet, Rule_Gate_50_Git, Skill_Harness_RuleGate]
kind: action
code: 01_Harness
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_83_HarnessFromStore @v31 #7041a8e4b04e
---
# Rule_Gate_83_HarnessFromStore — A repo uses its copy of the harness; a change on HS is made by the session its kind of law belongs to

## What
The harness of a repo — its laws, constitution frames, structure slots and skills — is made in the harness store (HS) of zemory
and copied into the repo. The repo never edits its copy: an edit made there never reaches another repo, and the next sync meets
a copy that differs from HS. A change is made on HS itself, once the requester approves, by the session its kind of law belongs to
(step 7): a law of one kind of repo by that repo, a shared law by the zemory session, a session with no work next, the asking one last. The repo fills in the blanks a frame leaves for it.

## When
- An agent working in a repo wants to change a file under `docs/agent/01_LAW`, `docs/agent/02_STRUCTURE`, `docs/agent/03_SKILLS`
  or `.claude`.
- A repo needs a law, slot or skill that is missing, wrong, or different for it.

## Do
1. Daily work reads the repo's own copy of the harness; HS is read when a change is to be made.
2. Fill what a frame leaves blank, in the repo: the `Cons.md` of a constitution frame, a repo skill built on the skill frame
   (`Skill_Own_<Name>`), the values of the marker keys. Never add, remove or rename a section of a frame. Every change to the
   `Cons.md` of a frame — a ban, a loosening, a lesson in the ledger — is written out to the requester with the requester's own sentence it
   comes from, and made only once they approve it (their word counts from any session, `Rule_Gate_61_HookSafetyNet` Do 6; one-use flag `.allow-docs-write`); an agent never writes a
   law of its own making into the constitution. The harness keeper settles a measured mark there without asking, and writes the keyword
   reminder missing from a skill the repo made itself, in that skill's own folder (`Rule_Gate_79_HarnessEdit` Do 1).
3. Need a change? Find the part on HS first (`Rule_Gate_85_ProposeChecked`), then:
   a. the part is wrong or missing for every repo that uses it ⇒ ask the requester (one question with the change written out,
      `Rule_Gate_79_HarnessEdit`). Approved ⇒ the session step 7 names edits the part on HS with its `version` raised, commits
      only its own paths, rebuilds the sets that fell behind, and brings every repo that carries the part up to it, messaging the
      sessions open there (`Skill_Harness_RuleGate` §7); a law or a frame goes through its review, and once it passed the app, not the session, merges it, rebuilds the sets and brings the repos up
      (`Rule_Gate_79_HarnessEdit` Do 6). A sync that says a set waits on HS paths of another
      session ⇒ that session commits them or hands them in; the paths are never committed, reverted or assembled by a session that did not write them.
   b. only this repo needs it different ⇒ a part of its own: an article of its own constitution goes in
      `01_LAW/_Cons/Cons_<Gate|Keys|Core>_1NN_<Name>/` (numbered from 101, no `from:` line); the repo writes it once the requester
      approves the article (their word counts from any session, `Rule_Gate_61_HookSafetyNet` Do 6; one-use flag `.allow-docs-write`). A copy of a shared part is never edited here.
4. A frame that lacks a section the repo needs ⇒ add the section to the frame on HS, as in step 3a.
5. Retiring a part keeps its number and marks it retired; sync carries that state to every repo.
6. The ledgers (`04_TODO.md`, `05_CHANGES.md`) are the repo's memory, not harness: the repo writes them, under
   `Rule_Gate_38_TodoDoor` for new TODO items.
7. Who does HS work, in this order:
   a. a law that serves the asking repo's own kind of work (every `05_Domain` law and every skill that is not `Skill_Harness_*`) - that
      repo's session makes it itself (step 3a), never hands it to the zemory session;
   b. a shared, high-level law (`01_Harness` to `04_Writing`, the guard and its hooks, a constitution frame, a `Skill_Harness_*`)
      - the zemory session makes it;
   c. the zemory session busy - a session with no work running takes it ("free" is a session with no work running);
   d. none of them free - the asking session schedules it and makes it itself.
   Every hand-over needs the requester's words giving the work to the receiving session by name (`Rule_Gate_61_HookSafetyNet` Do 6);
   a message asking for it is never blocked, and a session that receives one without those words hands it back at once. A fault
   in zemory's own code is zemory's to fix.
8. A law for every repo that another session relays in the person's words ⇒ the session of the repo that keeps HS makes it (step 7b; when it is busy, steps 7c and 7d apply);
   a change that serves one repo only stays with that repo.
9. The session of the repo that keeps HS never syncs or commits a set into another repo on its behalf, and never records
   "repo X has not synced" in its own ledger: each repo syncs itself.
10. The repo's `.claude` is a copy zemory makes for the host, never the main version: everything in it (skills, agents,
   settings) is built or copied there by zemory, and nobody writes it, in the repo that keeps HS too. A skill is written at its
   source: a shared one on HS, one of the repo's own in `docs/agent/03_SKILLS/Skill_Own_<Name>/` with its `gate.json` beside its
   file; an agent comes from its template; a checkout beside the main one goes in `data/worktrees/`. A repo skill found only in
   `.claude/skills` has no source yet: it moves to `Skill_Own_<Name>` on the frame, and a skill another maker wrote goes to
   `external/skills/`.

## Example
- Situation: the OPS session finds a better step for the skill that builds a report.
- ✗ Wrong: edit `.claude/skills/pbi-white/SKILL.md` in the OPS repo — the other departments never get the step, and the next
  sync meets a copy that differs from HS. Wrong too: send it to the zemory session - a skill of the departments is theirs.
- ✓ Right: check on HS whether every department building that report needs the step. Yes ⇒ ask the requester; approved ⇒ the
  OPS session adds the step to `Skill_PBI_White` on HS with `version` +1, runs `zemory impact Skill_PBI_White`, runs `zemory sync`
  in OPS (the sets carrying the skill are rebuilt first), then in each department repo the impact listed, messages the open
  department sessions, and commits the skill with the rebuilt sets in zemory.

## Check
- The repo's guard blocks every Write / Edit under the four harness folders, no flag (the path compared without case on
  Windows), and every shell command that writes there (`sed -i` · a redirect · `Set-Content` · a copy); a fill of a frame keeps the frame's
  sections as they are and passes only with the requester's one-use flag `.allow-docs-write`; an article of the repo's own (`Cons_*_1NN`, no `from:`) passes with the requester's one-use flag
  `.allow-docs-write`. A write into HS needs that flag too (`Rule_Gate_79_HarnessEdit`) (Do 3).
- The guard blocks every Write, Edit and shell write inside the repo's `.claude`, no flag, in every repo, the repo that keeps HS
  and the keeper's own run included, and a shell command whatever target it writes first; the block names the source to write
  instead. A `.claude` outside the repo is not judged (Do 10).
- `zemory conform` reds a skill met only in the repo's `.claude/skills`, with no source in `03_SKILLS` (`skill-no-source`, Do 10).
- conform `harness-edited-here`: a copy that differs from what was assembled is red (Do 3).
- No machine blocks a message asking the zemory session for HS work. When one reaches it (a part name with a word of change,
  or a sync asked of it), the line under the letter in `zemory msg wait` and `zemory msg read`, or the prompt hook for a pasted
  one, tells the zemory session whose work it is (step 7): a `05_Domain` law or a skill
  not of the harness => hand it back; a shared law => zemory's on the requester's words naming it; busy => a session with no
  work running, else the asking session schedules it. `Rule_Gate_61` blocks the flag a relay without those words would open.
- `zemory impact <part>` lists every repo carrying the part and its state (`current` · `behind` · `edited` · `absent`); exit 1
  while a copy is edited in a repo.
- `zemory sync` rebuilds every set folder behind HS before it assembles the repo, and says which; the gate's "every set folder
  is up to date with the store" is red while a set is behind.
- Two syncs never write one folder at once: the set rebuild and each repo pass hold a lock in `.harness-state/`; a sync that
  meets another one writing waits, then stops and names the holder, writing nothing.
- Do 1, 2, 4, 7, 8; judgment: which copy a session reads, what a frame leaves blank, what a frame lacks, and which session does HS work, are read from the work and the person's words.
- The guard of `Rule_Gate_10_DestructiveOps` blocks an edit that removes a law number, so a retired part keeps its number (Do 5); the guard of `Rule_Gate_44_RepoScope` blocks a zemory command that writes into another repo from this session, a sync run on that repo's behalf included (Do 9).
- Do 6; no duty: it says the ledgers are outside the law.

## Links
- Implements: `Skill_Harness_RuleGate` — the steps of a change on HS and of carrying it to the repos
- Implements: `Skill_Harness_Reshape` — applying HS to a repo
- Related: `Rule_Gate_85_ProposeChecked` — searching HS before changing it
- Related: `Rule_Gate_79_HarnessEdit` — changing HS itself needs the requester's approval
- Related: `Rule_Gate_89_MessageOnlyWithWork` — messaging the repos that must sync
