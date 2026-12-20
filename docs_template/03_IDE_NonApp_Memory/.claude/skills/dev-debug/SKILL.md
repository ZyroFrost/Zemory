---
id: Skill_Dev_Debug
name: dev-debug
version: 8
type: process
checked: [Rule_Gate_01_DoneMeansRun, Rule_Gate_11_VerifyClaims, Skill_Harness_Audit, Rule_Keys_80_SharedChangeImpact]
description: Find the root cause of a bug before changing any code - read the error whole, reproduce it, narrow it down against a case that works, test one hypothesis at a time, then fix the cause with a test that pins it. Use whenever something fails, throws, gives a wrong result or behaves differently from before, a test is red, or a fix did not hold. Vietnamese triggers - "debug", "tìm lỗi", "sửa lỗi", "bị lỗi", "báo lỗi", "không chạy", "chạy sai", "bug".
from: _Store/03_SKILLS/Skill_Dev_Debug @v8 #94fe99f6fbfa
---

# dev-debug — finding the cause before the fix

> A change made before the cause is known is a guess. A guess that turns the symptom off hides the bug and adds a second one.
> This skill is the order of work; the repo's own constitution names where its logs, data and gates are.
> Family `Dev`: the way of doing code work in any product. Skills tied to one kind of product stay in their own family (`App` ·
> `Db` · `PBI`).
> Weighed: `Rule_Gate_01_DoneMeansRun` and `Rule_Gate_11_VerifyClaims` say when a result counts as proven, not how to find a
> cause; `Skill_Harness_Audit` breaks code to test a check, it does not trace a failure; `Rule_Keys_80_SharedChangeImpact`
> covers the importers of a change, used here in §5. None holds the order of work from a failure to its cause.

## 1. Read the failure whole

- Read the full error: message, stack, exit code, the log lines just before it. The line that names the file and the value is
  usually already there.
- Write down what was expected and what happened, with the real values (input · output · time · machine · version).
- A failure reported by someone else ⇒ get the exact text or screenshot; a paraphrase is not evidence.

## 2. Reproduce it

- Find the smallest run that fails every time: one command, one input, one page.
- It fails only sometimes ⇒ it depends on time, order, load or state; record when it fails and when it passes before going on.
- It cannot be reproduced ⇒ add logging at the boundary where it happens and wait for the next run; never fix what was not seen.

## 3. Narrow it down

- Find a case that works: the same code on another input, the previous version, the other machine, a sibling feature.
- List every difference between the working case and the failing one (code · data · config · version · environment); the
  cause is among them.
- A recent change ⇒ read the history of the files involved (`git log -p`, the ledger); a bisect over the versions is allowed.
- A chain of components ⇒ check the value at each boundary (what goes in, what comes out) up to the first boundary where it is
  already wrong; that component holds the cause.
- An outside system says it sent and your side has nothing ⇒ look at your own receiving end first; every refusal logs its reason and the IP and keeps the request body.
- Use the product's own diagnostic or self-test before a probe of your own; a probe counts only when it proves its target answers (files read, rows, return code). An empty result is "missed", never "clean".
- Three green measurements in a row while the symptom stays ⇒ change the layer, not the measurement; get the full error message first (the first message is often a symptom of a cause one layer down).

## 4. One hypothesis at a time

- State one cause in one sentence: "X is wrong because Y".
- Test it with the smallest change or probe that proves or refutes it; change one thing at a time.
- Refuted ⇒ undo the probe, take the next hypothesis; never stack a second change on a failed one.
- Nothing fits ⇒ back to §3 with more evidence; say what is not understood instead of guessing.

## 5. Fix the cause and pin it

- Write a test (or a check) that fails on the bug first, and see it red.
- Make one change that removes the cause, not the symptom; no side improvements in the same change.
- Run the test green, then the repo's gate; break the fix once and see the test go red again (`Rule_Gate_01_DoneMeansRun`).
- Look for the same cause elsewhere: the same pattern in other files, the importers of the changed file
  (`Rule_Keys_80_SharedChangeImpact`, the code graph).
- The fix does not hold ⇒ back to §1 with what the failed fix showed.
- Three fixes failed on the same bug ⇒ stop changing code; the design is the question. Report what was tried and what each
  attempt showed, and propose the design change to the requester.

## Forbidden

- Changing code before §2 (a reproduction) and §4 (a stated hypothesis).
- Several changes at once, kept as a set because the symptom went away.
- Turning off a check, catching and silencing an error, or adding a retry or a sleep to make a failure go quiet.
- Calling a bug fixed without a run that fails before the fix and passes after it.

## Example

- Situation: an export page shows 0 rows for last month, but the database has rows.
- ✗ Wrong: widen the date filter in the query, see rows appear, report it fixed; a timezone shift still drops the last day.
- ✓ Right: reproduce with last month; compare with this month, which works; check the value at each boundary — the API receives
  `2026-11-30T17:00Z` as the end date instead of the local end of day, so the cause is the date conversion in the client. Write
  a test for the last day of a month, fix the conversion, run the gate, check the other pages that use the same conversion.

## Checking this skill

- `tests/` holds the cases that prove the skill fires when it should and stays quiet when it should not: `fires_vi_export`
  (a failing export, asked in Vietnamese, must call the skill) · `no_fire_email` (rewording an email must not).
- Run them after changing this skill: `claude plugin eval .claude/skills/dev-debug --eval-dir tests --no-publish --runs 1
  --output-dir <scratch folder>` — `--no-publish` keeps the report on the machine; each case is one paid agent run.
- A request where the skill should have fired and did not ⇒ add it as a new case beside these.

## Implements · Thi hành luật
- `Rule_Gate_01_DoneMeansRun` — a fix pinned by a test seen red, then green (§5) · bản sửa ghim bằng test đã thấy đỏ rồi xanh
- `Rule_Gate_11_VerifyClaims` — the cause taken from evidence, not from a guess (§1–§4) · nguyên nhân lấy từ bằng chứng, không đoán

## Links · Liên kết
- Related · Liên quan: `Rule_Keys_80_SharedChangeImpact` — the importers of a changed file · nơi dùng file vừa đổi
