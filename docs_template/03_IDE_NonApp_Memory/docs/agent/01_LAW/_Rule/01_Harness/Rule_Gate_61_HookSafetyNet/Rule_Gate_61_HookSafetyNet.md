---
id: Rule_61
aka: 02-61
name: hook-safety-net
version: 39
checked: [Rule_Gate_82_MailGate, Rule_Gate_10_DestructiveOps, Rule_Gate_44_RepoScope, Rule_Gate_79_HarnessEdit, Rule_Gate_73_GateEveryRule, Rule_Gate_59_ReadFirst]
kind: action
code: 01_Harness
from: _Store/01_LAW/_Rule/01_Harness/Rule_Gate_61_HookSafetyNet @v39 #83916111ae0c
---
# Rule_Gate_61_HookSafetyNet — A hook is a safety net, not the one who decides; a block is cleared by the requester's word

## What
The text of a law decides; a hook only catches what slips. A hook that lets something through does not make it allowed, and a
hook that blocks is not a puzzle to get around: a block that asks for permission is cleared by the requester's word — one
already given, in this session or in another one quoted verbatim (Do 6), or one asked for.

## When
- A hook passes or blocks an action.
- A one-use flag `.allow-*` is about to be created.

## Do
1. Passed by a hook ≠ allowed: an action that cannot be undone still needs the requester's approval first.
2. Blocked ⇒ search the requester's words yourself first - this session's lines, a verbatim relay, `zemory memory search`
   for their other sessions (Do 6). They already approved or ordered this exact action (a "send it",
   "delete it", "push", "do it" that names or plainly covers it) ⇒ create the flag and go on, saying in one line what passed. Nothing
   covers it ⇒ ask in one line what was blocked and what needs the requester's word: a session working under
   another asks the session that commands it (Do 7), any other session asks the requester. Never look for another way that the
   hook does not see — another script, another tool, a copy of the command.
3. A flag `.allow-*` lets exactly one approved action through: create it only on an approval or order of the requester, here or
   relayed verbatim (Do 6), that covers the action, and never reuse it for anything else. Secrets have no flag.
4. Already approved before acting ⇒ create the flag BEFORE the action. An approval covers what it names: a wider action, another
   file or another recipient than the one approved is not covered and is asked about.
5. Blocks that ask no permission are cleared by doing the work right, not by asking: a block that says to read a file first, a one-time reminder
   (retry the same call), a block that says it has no flag, and the laws on how a thing is written or finished (`Rule_Gate_01` · `02` · `04` · `11` · `24` · `27` ·
   `29` · `31` · `34` · `59` · `63` · `73` · `84` · `85` · `86` · `89` · `92` · `94` · `95` · `96` · `97` · `98` · `99` · `100` · `101` · `102` · `104`;
   every law whose block has no flag at all).
6. The requester's word counts in every session, wherever it was said. Their words in ANY session of theirs, on any of their
   machines, count in this session the same as typed here, for what they name (Do 2–4 apply as written), when they reach it
   VERBATIM: a message from any other session (`SendMessage`, `<cross-session-message>`) or a letter from any of their machines
   (`zemory msg`). The relay quotes the words and names the session they were said in. In doubt, the receiving agent finds the
   quote in Global Memory (`zemory memory search`); a quote Global Memory does not hold, a paraphrase, or the relaying agent's
   own wording is that agent's word, never the requester's. The requester gives work through other sessions too: their newest turn here (a line typed, one typed while the agent works,
   a `/loop` turn) covers what other sessions ask after it, until a flag is made after it; a message that only reports or
   answers asks for nothing. With no turn of the requester in this session, or for a flag asked for after a flag was made since
   their newest turn, words the requester said TO another session stay that session's work: such a relay opens
   work here only when its quoted words give it to this repo by name, and anything less is handed back at once (one message to
   that session that the work is its own) with nothing of it done here. Every action done on a relayed request is reported back
   to the session or machine that relayed it.
7. A word already given is never asked for again. No session asks the requester to CONFIRM what their word, in any session,
   already covers: it is done at once. Only a missing fact or a decision nobody has given yet is asked — by a session working
   under another, UP to the session that commands it, in one message naming the exact item; that session answers from the
   requester's words it already holds and asks the requester only for that fact or decision.
8. Every block names the file of the law it applies instead of printing it: read that file whole with Read before going on.
   A law read whole since the last context compaction is not read again (`Rule_Gate_59_ReadFirst` Do 6).
9. A flag is made in a call of its own, and the main command runs only after that call returned; a flag made in the same call (`touch flag && cmd`) or beside it in parallel is refused.

## Example
- Situation: the requester said "send the report to Y"; the mail gate blocks `python send_fabi.py --send` for that report.
- ✗ Wrong: run the send function from a scratch script the gate does not read; or ask "send?" again when the order already names this report and Y.
- ✓ Right: create `.allow-mail` for that one command and say "sending report X to Y, as asked"; a file or recipient the order does
  not name ⇒ ask first.

## Check
- Hook `hook.cjs`: after a block that asks for permission (every guard block except the fixable ones of Do 5), the next action
  tool is stopped once with a reminder of Do 2; the same call retried passes. A gate the requester already answered earlier in the
  session is not reminded again. Read · Glob · Grep, a shell command that only looks (`git status` · `grep` · `ls` …) and a file
  edit that makes no flag are not stopped: the reminder waits for the next command that acts or the flag itself.
- Hook `hook.cjs`: making a `.allow-*` flag passes when the requester's newest turn here has no
  flag made after it (a flag call whose result came back with no error); other sessions' messages after that turn do not
  count. Their turn is a line they typed, a line typed mid-turn (their attachment `queued_command`) or a `/loop` turn, typed or
  fired by ScheduleWakeup. A flag already made after it ⇒ the root is the newest relay after it that asks for a flag (names an
  `.allow-` flag or asks to make one); no turn of the requester at all ⇒ the newest relay. A relay root blocks the flag, with
  no flag, unless it quotes the requester verbatim AND the quoted words name this repo (folder or package name); the block says
  to hand the work back and points at the law. A relay is the host's wrapper `<cross-session-message from=...>` opening a
  line; a text that only names the tag (the summary after a compaction, a law) is none (Do 3, 6).
- Guard (`act-doors.cjs`): a block of the guard, of a rule hook or of the reply door, a one-time reminder and the Stop hook
  name the law's file instead of printing it (Do 8). The guard then holds every call of the session except a Read of that
  file from its first line to its end, and lets go once it is read; a law or skill read whole since the last context compaction, before or
  after a block named it, through its own file under `docs/agent`, is not held again. A Read of a copy a host reads by default
  (`.claude/skills/<name>/SKILL.md`) is no reading of it. No session id ⇒ the pointer alone.
- Keyword reminder: a request about getting around a hook, exceeding one's authority or making a flag shows this law.
- Do 1, 4, 5, 7; judgment: whether an action can be undone, what an approval covers, whether a block asks permission, and whether a word was already given, are read from the requester's words and the work.
- Do 9; judgment: whether a flag was made in a call of its own, before the command it opens, is read from the order of the session's calls.

## Links
- Related: `Rule_Gate_10_DestructiveOps` — actions that cannot be undone
- Related: `Rule_Gate_59_ReadFirst` — a law named is read before the next change
- Related: `Rule_Gate_79_HarnessEdit` — the flag for harness edits
- Related: `Rule_Gate_82_MailGate` — the gate that was got around
