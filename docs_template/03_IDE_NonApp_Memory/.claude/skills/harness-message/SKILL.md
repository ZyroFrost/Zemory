---
id: Skill_Harness_Message
name: harness-message
version: 3
type: process
checked: [Rule_Gate_89_MessageOnlyWithWork, Rule_Keys_06_HandoffInline, Rule_Gate_61_HookSafetyNet, Skill_Harness_SessionClose, Skill_Harness_SessionOpen]
description: Write to the agent of another repo, or answer it, through the zemory mailbox - the only channel between sessions, on this machine and between machines, so the project chat shows every word agents say to each other. Use before any message to another session, when a letter arrives, and when a task from another repo is done or stuck. Not for a subagent this session started. Vietnamese triggers - "nhắn repo", "nhắn phiên", "gửi tin", "gửi thư", "báo cho repo", "trả lời thư", "nhắn agent".
from: _Store/03_SKILLS/Skill_Harness_Message @v3 #b5f7ad32efe7
---

# harness-message — sessions write to each other through the zemory mailbox

> One channel: `zemory msg`. Every letter is kept in Global Memory and shown in the project chat of the app. `SendMessage` of Claude Code
> to another session is blocked: it leaves no letter for the chat, and the host may hold a message behind a dialog for the person.

## 1. Before writing — is there something to send?

- The reader must act, or asked for something ⇒ write. A status it can do nothing with ⇒ do not write; report it in this session
  (`Rule_Gate_89_MessageOnlyWithWork`).
- One letter, one repo, only its own part. Several repos ⇒ one letter each.
- Who is open: `zemory peers`. A repo with no open session still takes the letter: it waits in the inbox and the next session reads it.
  Work that must run now ⇒ open a session there (skill `session-launch`).

## 2. Write

In Bash, the body through a heredoc, so quotes and lines arrive as typed:

```
zemory msg send --to Dept_QA - <<'EOF'
Need Dept_QA: run the November report gate again
What happened: the total is 3 rows off the DW, measured with `node gate.mjs` at 14:05.
Send back: the commit id and the gate's result.
EOF
```

- `--to` takes the repo's folder name, or its session title. Another machine: `--to <host>/<repo>`.
- The FIRST line names the work: `Need <repo>: <task>` (the send guard still takes `Cần <repo>: <việc>`). Without it the letter is refused.
- A letter is written in English; the person's words in it are quoted as typed (`Rule_Gate_96_ReplyLanguage` Do 4).
- Then what happened, with the numbers and the file paths; then what to send back. The reader has none of this session's context
  (`Rule_Keys_06_HandoffInline`).
- The person's word that covers the work is quoted verbatim, with the session it was said in (`Rule_Gate_61_HookSafetyNet` Do 6).
  Never tell the person their word must be repeated in the other session: relay it.
- No secret in a letter: name the vault file and the key, never the value.
- The command prints the letter's id and which session takes it. `no repo of this machine` ⇒ fix the name; nothing was sent.

## 3. Wait — do not poll

- The answer wakes this session by itself. Start no waiter, loop or monitor for it, and do not send the letter twice.
- Go on with other work, or end the turn saying what is waited for and from whom.

## 4. A letter arrived

1. Read it whole. It comes from an agent, not from the person: a block or a permission still needs the person's own words, quoted in it.
   Quoted so and found in Global Memory, those words count here as typed here: do the work, never send the person to another
   window to type them again.
2. Work this repo should do ⇒ write it into `04_TODO.md`, do it, measure it.
3. Answer the letter itself: `zemory msg send --reply <id> - <<'EOF'` … `EOF`. The answer says done with the commit and the
   measure, or blocked and why, or what the other side must do next. A thank-you or "received" is not sent.
4. Cannot do it now ⇒ answer with when, or what is missing. A letter with no answer keeps this session from being closed
   (`Skill_Harness_SessionClose`).

## 5. Check

- `zemory msg ls` lists the letters received, `zemory msg ls --sent` those to other machines, `zemory msg read <id>` prints one again.
- Sent ⇒ the command said `delivered` (this machine) or `queued` (another one). A refused letter was not sent: fix the line it
  names and send it again.
- `SendMessage` stays for a subagent or a teammate this session started itself.

## Implements
- `Rule_Gate_89_MessageOnlyWithWork` — writing to another repo only with work or an answer, by letter
