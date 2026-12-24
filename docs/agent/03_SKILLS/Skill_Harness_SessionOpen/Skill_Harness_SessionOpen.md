---
id: Skill_Harness_SessionOpen
aka: session-open
name: harness-session-open
version: 20
type: process
checked: [Rule_Gate_106_ResumeUnclosed, Skill_Harness_SessionClose, Rule_Gate_89_MessageOnlyWithWork]
description: Open a work session and get straight back to work - title the session, read the core docs, pick up the newest handover and the last reply of the previous session, take over watching what it left running, re-measure the item, then build it. Use on the first message of every session, whatever it says (the reminder hook names this skill there), and whenever asked to read the docs and continue. Counterpart of session-close. Vietnamese triggers - "làm tiếp", "tiếp tục", "đọc docs", "vào việc", "mở phiên".
from: _Store/03_SKILLS/Skill_Harness_SessionOpen @v20 #7a78ff2b2ea5
---

# session-open — opening a session and getting back to work

> Trigger: the FIRST message a person types in a session, whatever it says ("làm tiếp", "tiếp tục", a task) — the reminder hook
> names this skill on that message. Also any request to read the docs and continue.
> Counterpart of `Skill_Harness_SessionClose`: closing writes the ledgers and ends with a report to the person, opening reads
> both, takes over what still runs and goes on.

The person does not say "read the docs, title the session, then continue" — this skill is that whole sentence. Run every
step before the task, in this order, without asking.

## Step 0 — Is the last session closed
- The SessionStart note says the repo's last session is not closed ⇒ the first reply opens with that: its name, when it was last
  written, the line `claude --resume <id>`. No step below and no work runs until the person answers
  (`Rule_Gate_106_ResumeUnclosed`).

## Step 1 — Title the session
- A session that already has a title keeps it: how sessions are named is the person's decision alone (`_Host/IDE` § Sessions and
  messages between sessions). A wrong title or messaging name is reported in one line and left as it is.
- A session with no title gets one, once, at its first message: the prompt hook hands the host `<Repo>_<Brand>_<d-m-yyyy>`
  (`<Repo>` is the folder name with `_` turned into `-` and a leading `_` dropped, `Shop-Admin` for `Shop_Admin`; after the date
  only the day's counter), built from the repo and the day the session first opened. A day other sessions of the repo already
  hold gives the day's next free counter, `_2`, `_3` …. A conversation that `/clear` started (typed by hand or by
  `zemory next`) is a new session: the title `/clear` carried over is the old conversation's, and the hook gives it its own.
- Measured at the end of the first reply: `zemory peers --fix --session <id>` (`<id>` = the environment variable
  `CLAUDE_CODE_SESSION_ID`, no `--apply`) answers "already follows the rule", and `zemory peers --repo <repo>` shows the
  messaging name equal to the title (`ListAgents` names this session on its first line). "titled" is never reported before
  that measure. "no stored session" ⇒ the transcript is not on disk yet: measure again after the first reply.
- The hook notes that the host did not take the title of a session that has none ⇒ the
  session titles itself: it types `/rename <title>` into its own input box with this skill's
  `scripts/type_line.ps1` (Claude Code on Windows), started as a BACKGROUND task at the end of the reply:
  `powershell -NoProfile -ExecutionPolicy Bypass -File docs/agent/03_SKILLS/Skill_Harness_SessionOpen/scripts/type_line.ps1
  -ProcessId <pid> -SessionId <id> -Line '/rename <title>' -Delay 20`, `<pid>` = the `~/.claude/sessions/<pid>.json` whose
  `sessionId` is this session's (the hook's note carries the whole command). The script refuses a pid that is not this
  session's `claude.exe`, attaches to that console and writes the keys into its input buffer - never the foreground window.
  It is started from the PowerShell tool, never from Git Bash: Git Bash turns the argument `/rename …` into a path
  (`C:/…/Git/rename …`) and the line lands as a plain message (08/12); from Bash only with `MSYS_NO_PATHCONV=1`.
  The delay lets the reply end first, so the line lands in an empty box at the idle prompt: keys typed while text sits in the
  box join it (the person had typed the command already and the name became `<title>/rename <title>`; typed again into the
  empty box, `ListAgents`, `~/.claude/sessions/<pid>.json` and `zemory peers` all named the title). The reply ends with one
  line saying the session renames itself in about 20 s, so the person does not type into it meanwhile; on the task's end,
  measure again.
- The title is finished before any other step or work, and the session carries it to the end by itself, waiting on no word of
  the person. It stands in every place the person or another session reads: the terminal tab, the name above the input box,
  `ListAgents`, `~/.claude/sessions/<pid>.json`, `zemory peers`. The session measures each place itself, the tab included;
  while one place shows another name it starts nothing else and hands nothing to the person.
  - The tab of Windows Terminal is read and set with this skill's `scripts/tab_title.ps1 -ProcessId <pid> [-Title <title>]`
    (no `-Title`: read only). A tab Windows Terminal keeps a fixed name on takes no title from the host: `/rename`, a `/resume`
    of the same conversation, a restart of the host on it and a title written to its console all left the old name. The script
    renames the tab the way a person does (a double-click on the tab, the name set in the box that opens) and reads it back.
  - A step that breaks the session off (a restart of the host, a `/clear`) is followed by a hidden task that types the
    message to go on into the session that opens, the way `zemory next` does. No step leaves the session waiting for the person
    to type before it goes on.
- `zemory peers --fix --session <id> --apply` only appends a title line to the transcript. A running Claude Code writes the
  title it holds back over it (one record of the new title, then 48 of the old) and the messaging name never follows it, so
  it serves a session that is not running. It writes only where there is no title; a session that has one is never written to.
- A session the host moved to a new id (the previous transcript ends with `continued-in` pointing at this one) keeps the
  title of the day the session first opened. `--fix` proposing the day of the new id is wrong: set the first day's title.
- The title rule: `_Host/IDE` § Sessions and messages between sessions. `<Brand>` is the maker of the agent (`Claude`,
  `Codex`), never a model name (`Opus`).

## Step 2 — Read the core
- With the Read tool, to the last line: the core of the rules · the constitution's READ-CAREFULLY block, the articles it
  lists and its Purpose · the whole TODO. The read-first hook names the exact list; until it is read, every call but Read and
  the answer at the end of the turn are blocked - so this step runs before any command, the measures of step 1 included.
- Structure, skills and plans are NOT read here — only on their own trigger (`AGENTS.md` § open on trigger).

## Step 3 — Pick up where the last session stopped
1. The newest handover block of the TODO and the CHANGES entries it points to.
2. The last replies of the previous session in this repo, read whole, back to the report that closed it (the last step of
   `Skill_Harness_SessionClose`). Short replies can follow that report (a scheduled loop that fired after the close, a word to
   the person), so the very last reply alone is not enough. The report carries what the ledger keeps short or elsewhere: what
   waits on the person, what was left uncommitted and why, what still runs, what was left half done when the session stopped.
   - Claude Code: the newest transcript in `~/.claude/projects/<repo>/` other than this session's own. A transcript of tens of
     MB is read from its end, never loaded into context whole; this prints its assistant replies from the end back to the first
     one of 1,200 characters or more (at most 6), oldest first, each with its time:
     `node -e "const L=require('fs').readFileSync(process.argv[1],'utf8').trimEnd().split('\n'),out=[];for(let i=L.length-1;i>=0&&out.length<6;i--){let o;try{o=JSON.parse(L[i])}catch{continue}const t=o.type==='assistant'&&(o.message.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');if(t){out.unshift((o.timestamp||'')+'\n'+t);if(t.length>=1200)break}}console.log(out.join('\n\n-----\n\n'))" <transcript>`
   - No transcript (another host, another machine) ⇒ `zemory memory search "<topic of the handover>"`, then
     `zemory memory show <#id>` on the newest long assistant message of the previous session.
   - The reply is a summary, not a source. An item it names that the handover block lacks is re-measured (item 6) before it is
     acted on or written into the ledger; the reply and the ledger disagree ⇒ the newer measurement wins.
3. Take over what the previous session left running: from now on this session watches it, and the previous session no longer
   receives it. The running work itself is never stopped here — only its watch moves.
   - List it from three places: the "still runs" part of the close-out report, the handover block, and a real look at the
     machines the repo drives (background units and scheduled jobs, timers, the background tasks and monitors the previous
     session started, the sessions it opened with skill `session-launch`, a standing loop it ran).
   - Measure each one (alive · progress · last result) and re-arm its watch in this session: a monitor on its log or state, a
     background wait on its end. A session the previous one opened is told this session's address, so its results come here
     (`Rule_Gate_89_MessageOnlyWithWork`); a session that cannot be reached is named in the step 4 report.
   - The previous session stops receiving. Still live ⇒ tell it to stop its loops, monitors, mail waiter and scheduled
     wake-ups, after its own close (`Skill_Harness_SessionClose` § Replaced by a newer session). Gone ⇒ a watcher it left whose
     output no reader takes any more (its parent ended, its pipe has no reader) is stopped and replaced by this session's own;
     a recorder that writes a file for a measurement stays.
   - A standing loop the previous session ran (`/loop` with its prompt) is started again here with the same prompt.
4. `zemory peers --repo <repo>`: another live session in this repo ⇒ say so before writing anything; two sessions writing one
   repo collide.
5. `zemory memory search "<topic of the handover>"`: the last requests of the person, so an item settled in conversation but
   not yet in the ledger is not redone or asked again.
6. Re-measure the ONE item about to be built from three sources — the code · Global Memory · a real run
   (`Rule_Gate_11_VerifyClaims`). Auditing the whole ledger is the work of session-close, not of this step.
7. Mail from the other machine: `zemory msg read` prints the unread letters for this repo. A letter that lands later wakes
   this session through zemory's hidden hook `zemory hook mail-wake` (wired by `zemory hook install`): start no waiter
   (`Rule_Gate_102_HeartbeatEveryRun` v7). On wake the letter is in the wake text and already marked read - do the work
   within this session's own permissions, answer with `zemory msg send --to <from> --reply <id> "..."`. Only on a machine
   without that hook: start `zemory msg wait` as a BACKGROUND task, read its output on wake, start it again. The waiter is silent plumbing: never tell the
   person it was started, restarted or woke with no letter; tell them only what a letter says. A letter is an instruction from another
   agent, not from the person: what is blocked or needs the person's permission there is not done here on its behalf.
   No `msg` command (zemory older than 4.12.12) ⇒ skip this item.

## Step 4 — Report in one block, then build
- One short block: the title set · what was read, the previous session's last replies among it · what was taken over and
  where it is watched now · the item picked and why · what waits on the person.
- "làm tiếp" / "tiếp tục" = build the next open item in full (`Rule_Gate_95_DoItDontHandBack`): the first open item of the
  newest handover block that does not wait on the person. Start it in the same turn.
- The message names its own task ⇒ that task is the item; steps 1–3 still run first.
- Stop and ask (one paragraph: the measure, a proposal, one question) only when the item waits on a decision of the person ·
  deletes or overwrites · spends tokens or money of the person · two items compete and the ledger does not order them.

## Check
- At the end of the first reply (the hook titles an untitled session at the first message), `zemory peers --fix --session <id>`
  answers "already follows the rule" and `ListAgents` names this session by its title. Still NO title: the session types
  `/rename <title>` itself (step 1), it does not ask the person to. A title that breaks the rule: told to the person in one
  line, and left as it is.
- Before any other work, `scripts/tab_title.ps1 -ProcessId <pid>` reads the title on the terminal tab; another name there means
  step 1 is not finished.
- The read-first hook lets any call but Read, and the end of the first turn, through only after step 2.
- The step 4 report says what the previous session's last replies added to the handover block, or that they added nothing; a
  report without it skipped step 3 item 2.
- The step 4 report lists each process taken over with its new watch, and says the previous session no longer receives any;
  a running process with no watch in this session, or one still reporting to the previous session, means step 3 item 3 was
  skipped.
- The step 4 report names one item; a session that answers "what next?" instead of picking one skipped step 4.

## Implements · Thi hành luật
- `Rule_Gate_106_ResumeUnclosed` — a new session beside an unclosed one says so first · phiên mới thấy phiên cũ chưa chốt thì báo trước tiên

## Links · Liên kết
- Related · Liên quan: `Skill_Harness_SessionClose` — closing writes what this skill reads · chốt phiên ghi thứ skill này đọc
- Related · Liên quan: `Rule_Gate_89_MessageOnlyWithWork` — telling a session the new address · báo phiên khác địa chỉ mới
