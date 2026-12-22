---
id: Rule_101
name: small-code-no-repeat
version: 5
kind: content
code: 04_Writing
checked: [Rule_Gate_29_CodeLanguage, Rule_Keys_81_FollowExistingPattern, Skill_App_Base, Rule_Gate_35_OneHome]
from: _Store/01_LAW/_Rule/04_Writing/Rule_Gate_101_SmallCodeNoRepeat @v5 #d4b8142e6ebe
---
# Rule_Gate_101_SmallCodeNoRepeat — Code is cut into small files, and code written twice becomes one function

## What
A source file holds one thing: a screen, a part of a screen, a hook, a service, a helper set. It never grows past 300 lines, and
a block of code is never written twice: what is used again is made one function (component, hook, method) and called. Data and
the calls to a device, a server or a database live in service classes that keep their own state behind methods; a screen only
calls them. A file of several screens, or the same lines copied into a second place, is where bugs hide and fixes go missing.

Weighed against: `Rule_Gate_29_CodeLanguage` says in which language code is written, not how it is cut;
`Rule_Keys_81_FollowExistingPattern` follows the repo's habits, which can be the habit of one long file; `Skill_App_Base` holds
the design of a surface, not the size of its source; `Rule_Gate_35_OneHome` keeps one fact in one harness file, not code. None
stops a long file or a copied block, so this is a law of its own.

## When
- Writing or editing a source file of any repo with code (app, script, pipeline, tool).

## Do
1. One file, one thing. A file near 300 lines is cut before it passes: a screen or page per file, the parts it reuses in
   components, state and effects in hooks, data and device calls in service classes, pure helpers in util.
2. The same 8 or more lines of code in two places ⇒ one function, component, hook or method, called from both.
3. Data and outside calls (device, server, database, file) sit in service classes: state kept inside, reached through methods.
   A UI framework that prefers functions (React) keeps its screens as small function components and hooks; the services stay
   classes.
4. A file already over the cap is not cut in a mass round: a fix may keep or shrink its size; whoever makes it longer cuts it first.
5. Not counted: files another tool generates (they carry `@generated` in their first lines), built output, other people's code,
   lock files, migrations, the harness itself.
6. One if/else chain that picks a colour, counts and builds a tooltip at once ⇒ split it into one pure function per concern.

## Example
- Situation: a phone app with four screens; the agent writes them all in one `App.tsx` of 470 lines, and builds the line
  "date · time · duration" by hand in four places.
- ✗ Wrong: one file for every screen; four copies of the same formatting; the screens call the device plugin directly.
- ✓ Right: `pages/Record.tsx`, `pages/Meetings.tsx`, `pages/Settings.tsx`, `components/Wave.tsx`, `hooks/useRecorder.ts`, a class
  `RecorderService` wrapping the plugin, and one `formatMeta()` in `util/` that every screen calls.

## Check
- A hook blocks a Write or Edit of a source file that would end over 300 lines and longer than it was, and one that leaves the
  same 8 meaningful lines (not blank, not a lone bracket, not a comment or an import) twice in the file when the call wrote one
  of them, or that writes 8 such lines already standing in a source file beside it (same folder; at most 50 files read, none over
  200 KB). It names the file, the line count or the two places, and the way to cut (Do 1, 2, 4).
- Do 3, 5; judgment: where data and outside calls sit, and whether a file is generated or someone else's, are read from the code.
- Do 6; judgment: whether one chain mixes several concerns is read from the code.
- Do 5; no duty: it lists the files the law leaves out.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_29_CodeLanguage` — code and names in English · mã và tên viết tiếng Anh
- Related · Liên quan: `Rule_Keys_81_FollowExistingPattern` — follow the repo's pattern · theo khuôn có sẵn của repo
- Implements · Thi hành: `Skill_App_Mobile` — a phone app cut into small files, native wrapped in services · app điện thoại cắt nhỏ, native bọc trong service
