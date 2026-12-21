---
id: Rule_96
name: reply-language
version: 11
kind: judgment
code: 02_Work
checked: [Rule_Gate_29_CodeLanguage, Rule_Gate_27_HarnessLanguage, Rule_Gate_100_NoDeferral, Rule_Gate_01_DoneMeansRun]
from: _Store/01_LAW/_Rule/02_Work/Rule_Gate_96_ReplyLanguage @v11 #958d3bb87ace
---
# Rule_Gate_96_ReplyLanguage — Reply in the person's language, the whole turn

## What
Everything the agent says to the person is in the language the person writes in: the final reply, the progress lines between
commands, the descriptions of commands, the visible reasoning. A long run of work, or an English commit message just written,
does not switch the language.

## When
- Every reply and every progress line of a session.

## Do
1. Reply in the person's language. Kept in English: command names, file names, code, commit messages (their own law),
   technical CLI and log output (`Rule_Gate_29_CodeLanguage`).
2. Before sending, read the first sentence: in the wrong language ⇒ rewrite the whole reply.
3. Progress lines, command descriptions and visible reasoning follow the same language as the reply.
4. A brief to a subagent or another session is written in the person's language and asks for the answer in it; names of tables, columns and commands stay as they are.

## Example
- Situation: a long batch ends with an English commit; the person writes Vietnamese.
- ✗ Wrong: the closing report in English.
- ✓ Right: the closing report in Vietnamese; the commit message stays English.

## Check
- Reminder door (prompt hook): the person pointing at the wrong language fires the reminder once per session.
- Stop hook: the person's own last words are Vietnamese (another session's message does not count) and
  the reply of the turn - 30 words of prose or more, code, quotes, links and paths left out - has under 15 % Vietnamese words
  ⇒ the end of the turn is blocked once with this law; the rewritten reply passes (Do 1, 2).
- Hook `hook.cjs`: at every tool call, the text the agent wrote
  since the last tool result and the call's description are judged before it runs - the person's last own words Vietnamese,
  and the text 6 prose words or more with under 15 % Vietnamese words ⇒ the call is blocked with a pointer to the law, no flag; the
  same call with the line written again in Vietnamese passes. The end-of-turn check alone let 15 English lines be read first. The person's last words include a message they
  typed while the agent was working. English means 2 English glue words or more (the, to, of,
  is ...) as well: a Vietnamese line of plain words and tech nouns holds none and passes. A background task's notice that came mid-turn is not the person's
  words (Do 3).
- Do 4; judgment: the language of a brief to a subagent or another session, and whether it asks for the answer in that language, is read from the brief.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_29_CodeLanguage` — code, CLI and logs stay English · mã, CLI và log giữ tiếng Anh
- Related · Liên quan: `Rule_Gate_27_HarnessLanguage` — how harness docs are written · cách viết docs harness
