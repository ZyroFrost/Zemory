---
id: Skill_Harness_RuleGate
name: harness-rule-gate
version: 27
type: process
checked: [Skill_Frame_Own, Skill_Harness_Conform, Rule_Gate_01_DoneMeansRun, Rule_Gate_86_LawLayersAgree, Rule_Gate_59_ReadFirst]
description: Write a new rule, constitution frame or skill for a harness, place it in the right home, and build its machine gate with positive and negative cases; close a door that missed with `zemory gates learn`. Use once adding or changing a rule, a constitution frame or a gate has been approved, or when a law's or skill's reminder did not show when it should have. Vietnamese triggers - "thêm luật", "viết luật", "dựng cổng", "chốt máy cho luật", "xếp nhà luật", "sót luật", "luật bị sót", "bổ sung từ khoá".
from: _Store/03_SKILLS/Skill_Harness_RuleGate @v27 #8ec0af4000be
---

# harness-rule-gate — writing a law and building its machine check

> Runs only once the requester has approved (in any session, quoted verbatim) adding or changing a law (`Rule_Gate_79_HarnessEdit`). Naming and where each piece lives:
> `docs_template/_Store/README.md`.

## 0. What a law holds — the law spec (read whole before touching a law: `Rule_Gate_103_LawSpecFirst`)

- A law states only the duty: when it applies, what must hold, what the machine checks. Every way of doing the work (steps,
  formats, names of columns or headers, flows, commands) lives in the skill the law names under `Implements`. This holds for
  every law, long or short; it is not a remedy kept for long laws.
- A law carries no version tags, dates, quotes of a person or stories of past incidents (`Rule_Gate_27_HarnessLanguage`). An
  example stays only when it teaches what the text does not say.
- A law found holding how-to ⇒ move that text into the skill, never delete it. First a table gives each sentence of the law its
  fate (kept · moved to which skill · dropped, only for a tag, a date, a quote or a story), approved by the requester before
  anything is written.
- Then prove nothing was lost: independent readers answer questions built from the original; the law with its skill answers
  every question right, the law alone every question on the duty, the trigger and the check. Before any reader runs, tell the
  requester how many agents and about how many tokens it takes, and wait for the answer.
- The Vietnamese copy carries every idea of the English, with the same number of steps.

- A law has five parts: What · When · Do · Example (✗ wrong / ✓ right, with real names and numbers) · Check (what the machine
  blocks, or "no machine check, the agent keeps it"). Short sentences; an internal term is explained the first time. Before a law
  is finished it is read again as a newcomer and its example solved; misread ⇒ rewrite (`Rule_Gate_27_HarnessLanguage` Do 3).

## 1. Find the home before writing

- A sentence about how the agent works in every repo ⇒ a shared law (`01_LAW/_Rule`).
- A sentence about the repo's own product ⇒ the `Cons.md` of the matching frame, or an article of its own from number 101.
- A sentence that is a way to do one kind of work ⇒ a skill. A sentence about where a file goes ⇒ a slot (proposing a slot or a new template: `Skill_Harness_Structure`
  §5). A sentence about a tool mechanism per host ⇒ `_Host`.
- Two pieces saying the same thing ⇒ merge into the existing one; never a new piece.
- Any work on a set of laws (adding examples, rewording, pushing a standard) starts with a table that gives every law its home:
  common (true in every repo) · a group law (`applies`) or a suggested constitution article · a skill (how to do a kind of work)
  · the structure with its `conform` check · merged or dropped. Present the table, then rearrange; never polish a law that sits
  in the wrong home.

- Weighing a new law, a change to a law or a new gate against the real cases (`Rule_Gate_85_ProposeChecked` Do 8): the
  person's own words about that kind of work and the agent calls that did it (`zemory memory search "<the kind of work>" --all`;
  for a door, `zemory gates misses`), and the ledger for a fix already made (`zemory changelog search`).
- Cases (`Rule_Gate_85_ProposeChecked`):
  · The workspace manager template needs `requirements.txt` and its shared standards in a content folder of the repo ⇒ not new
    slots `Root_142_Requirements` and `Content_141_WorkspaceStandard`: `requirements.txt` is a dependency manifest, so extend the
    path of `Root_059_PackageJson`; shared standards belong in HS parts (laws, skills, frames), so dissolve the folder into them.
  · Every slicer of a report must offer Select all ⇒ not a 🔴 line in `Skill_PBI_White` and a check in its gate script weighing
    nothing: search the laws and the PBI skills for the duty, name them in `checked:`, raise `version`, name the law the skill
    carries out under `## Implements`, and name the check `select-all` in the skill's text.
  · An agent sent a letter to the other machine on its own and the thread grew into an evening of work nobody gave ⇒ not a gate
    that blocks every new letter unless the person names that machine in the session: Global Memory holds the person telling the
    agents, again and again, to work and talk with each other on their own, and the gate would block exactly that. Search Global
    Memory and the ledger first — the person's own cases of agents working with each other, and the fix already recorded for an
    agent that starts work when it was only asked what is left — and propose nothing new.

## 2. Classify by the question: when it is broken, what does the machine see?

1. **An action on a tool** (delete · push · write outside the repo · SQL to a server · edit a protected path · a git command that discards work) ⇒ a
   `PreToolUse` guard branch looking at the tool name and the command/path. An action allowed once ⇒ an `.allow-*` flag.
2. **Content being written** (line endings · names · spelling · quotes · a new ledger item · inline SQL) ⇒ a `PreToolUse` hook
   on Write/Edit, looking only at what is added; files entering git ⇒ pre-commit; the shape of docs ⇒ `zemory validate`; the folder tree ⇒
   `zemory conform`; an invariant of the code ⇒ a test in the repo's gate.
3. **A breach that shows in what the agent writes** (a claim made without its measure · "complete" said after a row count · a
   reply in the wrong language · work handed back) ⇒ the machine sees it: a guard hook in the law's folder reads the text shown
   since the last tool result and the call's description, and the turn's tool calls (shape: `Rule_Gate_96_ReplyLanguage/hook.cjs`,
   `Rule_Gate_11_VerifyClaims/hook_complete.cjs`); the reply at the end of a turn goes to `zemory hook stop`. Never only a keyword
   (`Rule_Gate_73_GateEveryRule` Do 7: the guard blocks a new Do step whose gate has no new blocking case).
4. **Judgment, words** (ask when unclear · not verified · propose a design) ⇒ no tool call to hook: still, the floor of
   `Rule_Gate_73_GateEveryRule` holds — at least a `prompt` (Keys) on the words that announce it, or `read` (require a skill) in `gate.json`.
   The keywords are held against the person's message alone, never against a call of the agent: a word stands in many calls that
   do other work. Only a law no word can announce stays `Core`, with a written `"core": "<why>"`.
5. **Judgment that an action announces** (a limit set on a login · a `.tmdl` edited · a table created · a file written into HS) ⇒
   an action door beside the keywords: `gate.json › prompt.act`, a pattern over the text of the agent's own tool call — the
   command of Bash or PowerShell, or the path (first line) and the content of a Write or Edit, or a Grep/Glob pattern. A call that
   matches the door of a law and does more than look is held until the law was read whole since the last context compaction
   (`Rule_Gate_59_ReadFirst` Do 6); the first one that matches the door of a skill is stopped once in a session with its path, and
   the same call retried passes. The pattern names the act itself, not a word about it: every match costs a reading. It
   needs its own tool-call examples both ways (`{"tool_name": "Edit", "tool_input": {"file_path": …, "new_string": …}}`).
- A law whose breach cannot be undone (a secret in a commit · a write to a protected path · a push not asked for) ⇒ must have a machine check; text alone
  is not enough.

## 3. Building the check

- The hook sits in the law's folder: `hook.cjs`; a law that took in another law ⇒ add `hook-<name>.cjs`, `gate.json › hook` lists them all.
- The block message names the law in full, what was just caught (file · line · command) and the Right way if the law prescribes how to write it.
- `gate.json` has cases to block (`block`) and cases to let through (`pass`: things that look alike but are right). Break the hook's code, then run again: the block cases
  must go red (`Rule_Gate_01_DoneMeansRun`).
- The hook itself failing ⇒ let it through (fail-open).
- The kind in the name (`Gate` · `Keys` · `Core`) must match what `gate.json` really does; the store's name check reports a mismatch.

## 4. A new constitution frame

- One frame = one kind of invariant many products share. Folder `Cons_Gate_<NN>_<Name>/`: the law file (`frame: true`, "the repo
  must declare …", a written example) · a template `Cons.md` (`status: template`, blanks `<…>`, an `n/a` way out) · `gate.json` `{"gate": "conform"}`.
- An invariant only one product has ⇒ no frame; let the repo write its own article.

## 5. An article covering a whole set ⇒ a register + a gate

- A constitution article demanding that EVERY element of a set has something ("every kind of anomaly keeps its evidence", "every endpoint
  goes through the guard") ⇒ text alone cannot hold it: a new element appears and nobody remembers the article.
- Build a machine-readable register (`register.json`) in the repo's own skill (`Skill_Own_<Name>`, `Skill_Frame_Own`): one entry per
  element, declaring where the duty is kept, with a one-sentence `why`.
- The repo's gate compares both ways: the set in the code (read from its one declaring place, e.g. a registry) == the set in the register; then checks each entry
  — the query name exists, the writing function is called on every path the register names, the reading function exists in every storage layer.
- Check itself by mutation on an in-memory copy (drop an entry · add an element · remove a call · change a name): each mutation
  must turn the gate red (`Rule_Gate_01_DoneMeansRun`). The build calls the gate; the article names the skill and the gate.
- Example: a reconciliation app with the article "never lose an anomaly once found" ⇒ the register declares for each kind of anomaly (11 kinds) whether it is recomputed from
  the source or kept in the app's log; the gate checks 11 = 11 and goes red on 6 mutations.

## 6. A door that missed ⇒ it learns the case, from any repo, in one step

- A door missed when its reminder should have shown and did not: the person points out the miss (the hook then adds a
  "Late door" line naming the part), a hook caught the harm after it was done, or the agent sees it broke a law or skipped a skill.
- Find the call or request that should have opened it, in the session's own recent turns, and record it on HS:
  - a request, told again in plain words the door must catch, never as it was typed (`Rule_Gate_27_HarnessLanguage` Do 4):
    `zemory gates learn <part> "<the request, told again>"`;
  - a command: `zemory gates learn <part> --act "<the command>"`;
  - a file written: `zemory gates learn <part> --file <path> "<what was written>"`.
- The door does not catch it yet ⇒ add `--keyword "<pattern>"`; without one the command proposes words and writes nothing. An
  action door a part does not have yet needs a case it must let through first: the same command with `--pass`.
- The command proves every example of the part, refuses a private name, an e-mail, a user-profile path or an address, assembles
  the sets and commits the part with them. Every repo takes it with its next `zemory sync`. For a law the command opens a folder of
  its own and hands the case in by itself (§7); the letter with the answer comes later.
- Text with a real name is rewritten with a generic one before it is recorded (`report_reader`, `dw-server`, `Dept_XY`).
- A skill that did not fire on a request ⇒ besides the keyword case, add the request as an eval case in the skill's own
  `tests/<case>/` (`prompt.md` + `graders/skill_fired.md`, a `tool_used: Skill` grader with `min: 1`; a request it must leave alone
  takes `min: 0, max: 0`; shape: `Skill_Dev_Debug/tests/`). Run `claude plugin eval <the skill's folder>/Claude/<host-name>
  --eval-dir tests --no-publish --runs 1` (the host build zemory keeps in the skill's folder, never the copy in `.claude`) before
  and after the fix: red before, green after. Each case is a paid agent run, so the gate never runs them.

## 7. Changing a part on HS and carrying it to the repos (`Rule_Gate_83_HarnessFromStore` step 3a)

Once the requester approved the change, the session `Rule_Gate_83_HarnessFromStore` step 7 names makes it.

A law with its hook, a constitution or guard code goes through the review (`Rule_Gate_79_HarnessEdit` Do 6, 7), from any repo:
1. `zemory gates open <work>` gives a folder on the branch `law/<work>` in the zemory clone. One work carries one decision of the
   requester, with every part of it. A change of what a law demands never rides in a work that translates, tidies or moves text:
   it gets a work of its own;
2. make the change there, raise each `version`, add the cases that prove it. Then, in that folder: build it
   (`node ../../../node_modules/typescript/bin/tsc -p .`), lay the sets down again from HS (`node dist/cli.js store assemble`) and
   commit, naming the paths: sync holds back a set that carries an uncommitted part, so its tests are red before the commit. Then
   run what the machine will run (`node --test backend/test/<file>`; the choice is `testsFor` in
   `backend/src/modules/review/machine-checks.ts`): every test file that names a part or a module the work touches and, for a law
   or guard code, the test files of the store, the sets and the laws, for guard code those of the guard too. The tests are not in
   git: the hand-in takes them from the folder. A red one is fixed before the hand-in, not after the letter. The laws in force do
   not move;
3. before handing in, find the requester's words for every part whose duty changes: in this session, and in their other sessions
   with `zemory memory search "<the part, or its subject>" --all`. A part with no such words ⇒ take it out of the work, or put it
   before the requester first;
4. the whole change done ⇒ `zemory gates submit <work> --what "<one line in the requester's language>"`, once, with one `--words`
   for each of those words: `--words "<their words, verbatim>"` when typed in this session, `--words "<session title>: <their
   words, verbatim>"` when typed in another. The machine reads this session by itself and looks in Global Memory for what they
   typed about each part; the words handed in always stand before the reader. From then until the letter comes, change neither
   the branch nor its tests: a work that moved goes back unread;
5. go on with other work, the answer comes by letter. Passed ⇒ the app has merged it, rebuilt the sets and brought the repos up:
   nothing is left to do. Not passed ⇒ the letter names the check that is red, or the part and the line of each no: fix that in
   the same folder, commit, submit again. It says the change does more than they said ⇒ search their words again first (step 3): found ⇒ submit the same
   work again with them; none ⇒ take that line out, or ask. It came back because the main branch changed ⇒ that round is not
   counted: run `git merge main` in the folder, settle what both changed, commit, submit again; a clash in nothing but copies a
   machine makes from HS the app settles by itself. Passed but the reader is not sure enough ⇒ the letter holds one question: put
   it to the requester at once, word for word, as the last line of a reply, and once they answered run `zemory gates answer <id>`:
   a yes merges it, a no sets it aside;
6. `zemory gates reviews` lists what was handed in and why it passed or not; `zemory gates close <work>` gives a work up;
   `zemory gates undo <id> --words "<their words>"` takes a merged change out when the requester wants it out.

Any other part (a skill, a slot, the structure), the session:
1. edits the part on HS (`docs_template/_Store` in the zemory clone) and raises its `version`;
2. runs `zemory impact <part>` to list every repo that carries it;
3. commits the part in the zemory repo, naming only its own paths (`git commit --only <paths>`): several sessions write HS at
   once, and sync holds back every set that carries a part not yet committed — it neither rebuilds the set nor writes a repo
   that uses it, and names the paths it waits on;
4. runs `zemory sync` in its own repo: it rebuilds every set folder that fell behind HS, then brings the repo up; commits the set
   folders it rebuilt, naming only those paths;
5. runs `zemory sync` in every other repo the impact listed, and messages the sessions open in them
   (`Rule_Gate_89_MessageOnlyWithWork`).

## Implements
- `Rule_Gate_73_GateEveryRule` — classifying a law and building its machine check
- `Rule_Gate_79_HarnessEdit` — giving a law whose breach cannot be undone its machine check; handing a change of a law in whole (§7)
- `Rule_Gate_85_ProposeChecked` — proposing a new part after the store was searched
- `Rule_Gate_103_LawSpecFirst` — the law spec read before touching a law
- `Rule_Gate_27_HarnessLanguage` — the five-parts format of a law and how a newcomer reads it (§0)
- `Rule_Gate_83_HarnessFromStore` — changing a part on HS and carrying it to the repos (§7)
