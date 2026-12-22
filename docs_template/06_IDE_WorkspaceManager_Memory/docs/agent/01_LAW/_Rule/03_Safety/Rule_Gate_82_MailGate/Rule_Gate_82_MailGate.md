---
id: Rule_82
name: mail-gate
version: 16
kind: action
code: 03_Safety
from: _Store/01_LAW/_Rule/03_Safety/Rule_Gate_82_MailGate @v16 #1eaddbd262fc
---
# Rule_Gate_82_MailGate — The agent never sends mail on its own

## What
The agent does not send mail for any reason of its own. Mail goes out only when the requester says clearly, in this session, to send
this mail to this person.

## When
- The agent is about to run something that can send mail.
- The agent needs information from a person.

## Do
1. Never send mail on your own: not to ask someone a question, not to "check", not as a test to a colleague.
2. Need information from a person ⇒ ask the session of the repo that owns the work, or tell the requester in one line.
3. Send only when the requester says clearly in this session: send this mail to this person. Then create the flag `.allow-mail`; the
   flag serves exactly one command.
4. Scheduled jobs that run on a server by timetable do not go through here; this law guards the agent's commands.
5. An approved send, or a change of access to a shared file or link, is tried first with the very command that will run, on the machine where it runs; the access of every recipient of a link is checked, not only the owner's (an admin's test opens everything).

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
- Text is not a send: a heredoc body and a git command (a commit message that says "mail") are not judged.
- Reading is not a send: a part of the command led by a reader (`cat` · `type` · `head` · `tail` · `grep` · `rg` · `findstr` ·
  `Select-String` · `Get-Content` · `Get-FileHash` · `ls` · `dir` · `wc` · `echo` …), also when run over `ssh <host> "…"`, is not
  judged; any other command still is.
- Do 2, 4; judgment: whom to ask for information, and whether a job runs on a server's timetable, are read from the work; Do 4 bounds the law and blocks nothing.
- Do 5; judgment: whether an approved send or a change of access was tried with the very command on the machine that runs it, and every recipient's access checked, is read from the trial run.
- Do 4; no duty: it says which jobs the law leaves out.

## Links · Liên kết
- Related · Liên quan: `Skill_Doc_WriteStyle` — how a mail is written when it is sent · cách viết mail khi được gửi
- Related · Liên quan: `Rule_Gate_61_HookSafetyNet` — one flag, one approved action · một cờ, một việc đã duyệt
