---
id: Rule_75
name: scoped-export
version: 7
kind: action
code: 05_Domain
checked: [Skill_App_Export, Skill_App_Base, Rule_Keys_90_AppFamilyContract, Rule_Keys_87_NoSilentBlankPage]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_75_ScopedExport @v7 #72862975db61
---
# Rule_Gate_75_ScopedExport — Data leaves an app as a file only with a scope, picked columns, a chosen format and a log row

## What
An export is never one click on everything. Every export of an app opens a dialog where the person sets the scope, the period,
the columns, the format and where the file is saved; the backend checks all of it again and writes the log row before the file
leaves the server. A law of its own: `Rule_Keys_90_AppFamilyContract` names the family's log codes but not what may leave an
app, `Skill_App_Base` how a surface is built, `Rule_Keys_87_NoSilentBlankPage` what a page shows when it has nothing; none of
them holds the duty of an export.

## When
- About to build or change an export, a download of a list, a "CSV", "Excel" or "report file" button of an app.
- About to write a backend answer that sends a file (`Content-Disposition: attachment`).

## Do
1. The button is shown only to a role of manager or above in the app (in a family: manager and admin of the frame's four ranks;
   the rank alone decides, no grant per person). It opens a dialog, never a file. The dialog shows:
   - the scope: the page's filters or a saved group's - at least one filter, a period counting as one;
   - the period of the data, inside one calendar year;
   - the columns, picked from ONE fixed list of the app, personal data marked; none personal ticked when it opens;
   - the format: CSV (UTF-8 with a BOM) or Excel (.xlsx);
   - where to save: the browser's "Save as" where it has one, else the browser's downloads;
   - the number of rows before the file is made;
   - the purpose, required when a personal column is picked.
2. The backend refuses, closed on failure: no scope · a column not in the list (a column name never reaches the SQL from the
   request) · a personal column without a purpose · a format not offered · a role below manager · a period whose first and last
   day are not in one calendar year.
3. The log row - rows · scope · columns · purpose · format, the app's export code, level warn - is written BEFORE the file leaves;
   a row that cannot be written means no file.
4. The file is built in memory, never kept on the server, sent with `Cache-Control: no-store`, named
   `<app>-<entity>-<yyyymmdd-hhmm>.<ext>`.
5. Tests: rank (a viewer and an operator refused, a manager let through) · a period crossing a year · no scope · an unknown
   column · no purpose · the log row first · a failed log gives no file · the column order;
   breaking each condition turns a test red. The browser test opens the dialog from the button.

## Example
- Situation: a members app gets an "Export CSV" button for the marketing team.
- ✗ Wrong: the button downloads every member the page shows, with full phones, even when no filter is set; nothing says what the
  file was for.
- ✓ Right: the button opens a dialog; the person sets a tier and a period, ticks card code, tier and phone, writes "birthday gift
  for VIP", picks Excel, chooses the folder; the file holds 141 rows and the log row names the scope, the three columns and the
  purpose.

## Check
- Hook: a write to a source file in any folder (pages, tests and other people's code excepted) that adds a file answer -
  `Content-Disposition: attachment`, `res.attachment` · `res.download` · `ctx.attachment`, `send_file(…, as_attachment=True)`,
  `FileResponse(…, as_attachment=True)`, `return File(bytes, type, name)` - to a file with no call that writes the
  export's log row (a named action such as `store.log('member_export', …)`) is blocked; the same answer beside such a call
  passes (Do 3). A logger of the language (`console.log('export')`, `log.info('exporting')`) does not count.
- The rank and the one-year period are proven by each app's backend tests (Do 5: a viewer and an operator refused, a period
  crossing a year refused). In a family the frame holds the ranks once (`canExport`, `exportPeriodOk`, `useCanExport`) and the
  system-manager's export forms refuse a role below manager.
- Keyword reminder: a request to export, download a list, or make a CSV or Excel file shows this rule.
- Guard hook `hook_nostore.cjs`: a new file answer in a server source file where `no-store` stands nowhere is blocked (Do 4).
- Do 1, 2, 5; judgment: the dialog, the backend's refusals and the tests live in each app and are proven by that app's own
  backend and browser tests (`Skill_App_Export`); zemory's hooks see only the file answer, its log call and its cache header.

## Links
- Implements: `Skill_App_Export` — the routes, the dialog and the tests
- Related: `Rule_Keys_90_AppFamilyContract` — the family's log codes
