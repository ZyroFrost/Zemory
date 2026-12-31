---
id: Rule_82
name: mail-gate
version: 20
kind: action
code: 03_Safety
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_82_MailGate @v20 #2e1fa0b8580e
---
# Rule_Gate_82_MailGate — The agent never sends mail on its own

## What
The agent does not send mail for any reason of its own. Mail goes out only when the requester says clearly, in this session or in
another one quoted verbatim (`Rule_Gate_61_HookSafetyNet` Do 6), to send this mail to this person.

## When
- The agent is about to run something that can send mail.
- The agent needs information from a person.

## Do
1. Never send mail on your own: not to ask someone a question, not to "check", not as a test to a colleague.
2. Need information from a person ⇒ ask the session of the repo that owns the work, or tell the requester in one line.
3. Send only when the requester says clearly, here or in another session quoted verbatim (`Rule_Gate_61_HookSafetyNet` Do 6): send this mail to this person. Then create the flag `.allow-mail`; the
   flag serves exactly one command. A command the guard blocks by mistake gets the flag the same way, on the requester's word. A
   second mail to the same person, a corrected one included, needs their word again.
4. Scheduled jobs that run on a server by timetable do not go through here; this law guards the agent's commands.
5. An approved send, or a change of access to a shared file or link, is tried first with the very command that will run, on the machine where it runs; the trial of a send goes to the operator only; the access of every recipient of a link is checked, not only the owner's (an admin's test opens everything).

## Example
- Situation: the agent needs a number from another department to continue a report.
- ✗ Wrong: write a quick script that mails the person in charge of that department.
- ✓ Right: ask the session of that department's repo, or tell the requester in one line which number is missing.

## Check
- The guard blocks commands that can send mail: a direct call to a mail API (`smtplib` · `send_message(` · `sendmail(` ·
  `/sendMail` · `Send-MailMessage` · `Send-MgUserMail` · Outlook through COM · an `smtp://` URL or `--mail-rcpt` · nodemailer
  `createTransport(` / `.sendMail(` · a mail API service: SendGrid, Mailgun, Postmark, Resend, Mandrill, `aws ses send-email`) · running a script whose name contains mail / send / alert · running a
  launcher `bin\*` with a real-send argument (`live` · `send` · `--send` · `--send-real` · `--resend`) · running a script whose
  content calls a mail send or imports the repo's mail helper · running a launcher `bin\*` — directly or behind `scripts/task_run.py ... --` — whose pipeline has
  a script that sends (a test run mails the operator too) · `git send-email` (Do 1, 3).
- A program the command hands to an interpreter is judged as code: a heredoc or a here-string fed to `python`, `node` or a shell, `-c` /
  `-e`, the same over `ssh`, and a script the command writes and then runs. A mail call in its code, or a mail script it starts, is a
  send; a mail word in its strings or remarks is not (Do 1).
- Text is not a send: a heredoc body that goes into a file, a message or a query, a name kept in a variable and a git command (a commit
  message that says "mail") are not judged; a variable is judged where it is run.
- Reading is not a send: a part of the command led by a reader (`cat` · `type` · `head` · `tail` · `grep` · `rg` · `findstr` ·
  `sed` · `awk` · `Select-String` · `Get-Content` · `Get-FileHash` · `ls` · `dir` · `wc` · `echo` …), a copy, a delete or a checksum of a
  file, a syntax check (`python -m py_compile`), a loop over file names that hands none to an interpreter and a file name handed to a tool
  whose own text starts no program are not judged; over `ssh <host> "…"` every command of the remote line must be one of these. Any other
  command still is.
- Do 2, 4; judgment: whom to ask for information, and whether a job runs on a server's timetable, are read from the work; Do 4 bounds the law and blocks nothing.
- Do 5; judgment: whether an approved send or a change of access was tried with the very command on the machine that runs it, and every recipient's access checked, is read from the trial run.
- Do 4; no duty: it says which jobs the law leaves out.

## Links
- Related: `Skill_Doc_WriteStyle` — how a mail is written when it is sent
- Related: `Rule_Gate_61_HookSafetyNet` — one flag, one approved action
