---
id: Rule_1
aka: 02-1
name: done-means-run
version: 19
kind: action
code: 02_Work
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_01_DoneMeansRun @v19 #54f319c422e2
---
# Rule_Gate_01_DoneMeansRun — "Done" means it really ran

## What
The agent says "done" only when the work has really run and been measured. A green gate alone is not proof.

## When
- About to report a task as done.

## Do
Say "done" only when all three hold:
1. Code changed ⇒ after the last change, the repo's check has run (gate · test · type check · lint · the check command the
   marker declares).
2. A new check was written (test · script · reconciliation formula · comparison table) ⇒ break exactly what it guards and see it
   go red; it stays green ⇒ fix the check. Two common holes: the check never reaches the dangerous branch; a copy of the logic
   elsewhere carries the load instead.
3. What was built is used on another machine (a storage layer · an index · a secret · a delivered asset) ⇒ the path to that
   machine is declared and measured at the receiving end.

One missing ⇒ the work is unfinished, even with a green gate. How to break code: `.claude/skills/harness-audit/SKILL.md`. The
path to a second machine: `.claude/skills/harness-sync-path/SKILL.md`.
4. A gate's exit code is read from its own log file (`> gate.log 2>&1; echo EXIT=$?`), never through a pipe, which returns the
   exit code of the last command in it.
5. Three kinds of defect no gate catches: a race between recorded state and a network call in flight · a lane that fails
   without a word · a lifecycle that never recovers. Work that touches the network or runs in the background is done only
   after the real app has run and its log has been read.
6. A dangerous branch (starting or stopping a process, deleting, overwriting) is run for real end to end; a second fix in the same session is checked where it meets the first.

## Example
- Situation: the agent writes a reconciliation formula to check that the report's revenue total matches the DW.
- ✗ Wrong: it matches on the first run, so report done; in fact the formula compares the total with itself, and a changed number
  in the DW would still match.
- ✓ Right: change one number at the source on purpose and run again; the reconciliation must show a gap; if it does not, fix the
  formula, then report done.

## Check
- The end-of-turn hook blocks a turn that changed code without running any check command, or whose last
  check went red while the reply does not say so (the runner's own count, or the exit code of a check that ends its command); a
  call a hook stopped counts as neither a change nor a check (Do 1).
- A hook reminds once per session when a new test file is written and when code creates a new stored table.
- Do 2, 3, 5; judgment: whether a check was broken at exactly what it guards, whether a second machine uses the work, and whether the real app ran and its log was read, are read from the work, not from one tool call.
- Guard hook `hook_pipe.cjs`: a check or build command piped into another (`| tail` · `| head` · `| grep`) on a line that then uses the exit code (`&&` · `||` after the pipe, `$?`, `EXIT=`) is blocked unless the line sets `pipefail` or reads `PIPESTATUS`; PowerShell's `$LASTEXITCODE` and a heredoc body pass (Do 4).
- Do 6; judgment: whether a dangerous branch ran for real end to end, and whether a second fix was checked where it meets the first, is read from the run and its log.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_Audit` — how to break code to test a check · cách phá mã để thử phép kiểm
- Implements · Thi hành: `Skill_Harness_SyncPath` — the path to a second machine · đường sang máy thứ hai
- Implements · Thi hành: `Skill_Harness_RepoMove` — a moved repo is done only with its acceptance table measured · repo đã dời chỉ xong khi đo đủ bảng nghiệm thu
- Implements · Thi hành: `Skill_Dev_Debug` — a bug fix pinned by a test seen red, then green · bản sửa lỗi ghim bằng test đã thấy đỏ rồi xanh
- Related · Liên quan: `Rule_Gate_11_VerifyClaims` — every claim is measured · mọi khẳng định phải đo
