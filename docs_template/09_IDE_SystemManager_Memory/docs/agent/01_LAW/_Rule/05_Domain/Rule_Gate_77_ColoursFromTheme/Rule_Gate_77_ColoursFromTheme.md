---
id: Rule_77
name: colours-from-theme
version: 6
kind: content
code: 05_Domain
checked: [Skill_App_Glass, Skill_App_SneatGlass, Skill_App_Shell, Rule_Gate_76_DeployChecksFrame]
from: _Store/01_LAW/_Rule/05_Domain/Rule_Gate_77_ColoursFromTheme @v6 #3cfa3ae50aa1
---
# Rule_Gate_77_ColoursFromTheme — Every colour of an app comes from the theme's tokens

## What
An app of a family wears the frame's theme: the person picks a tone (Settings) and every colour of the page follows it - a
button on, a switch on, a link, a table, the scrollbar. A colour written as a literal (`#hex`, `rgb()`, `rgba()`, `hsl()` and the others listed in Check)
in a stylesheet never follows: it stays the same in every tone, light and dark. So a stylesheet of an app, or of the frame,
writes no colour literal: it takes the frame's tokens.

## When
- Writing or changing a stylesheet (`.css`, `.scss`, `.less`) of an app or of the frame.

## Do
1. Take a token: `var(--g-accent)`, `var(--g-accent-2)`, `rgba(var(--g-accent-rgb), .16)`, `var(--g-on-accent)` (words on
   an accent fill), `var(--g-text)`, `var(--g-muted)`, `var(--g-pop)`, `var(--g-solid)`, `rgba(var(--g-shade-rgb), .3)` (a
   shadow), `rgba(var(--g-light-rgb), .5)` (a highlight), the status pairs `--g-good` · `--g-warn` · `--g-danger`.
2. A token the frame lacks ⇒ ask the system manager to add it to the frame; never a literal in the app.
3. A colour that must not follow the tone - a brand logo, the official colours of a sign-in button, a page that keeps one fixed
   look - carries a comment on its line: `/* theme-fixed: <why> */`. A colour the person asks for, or a token the frame lacks,
   does not make a colour one of these.
4. A token's own definition (`--x: #…`), the frame's wallpaper swatches (`.sw[data-w]`), the value of a mask property (`mask`, `mask-image`) and a `url(#id)` are not
   colours of the page and pass.

## Example
- Situation: an app styles its chosen row.
- ✗ Wrong: `tr.on { background: rgba(124, 196, 255, .16); }` - the base blue, also under the brand's red tone.
- ✓ Right: `tr.on { background: rgba(var(--g-accent-rgb), .16); }` - the chosen tone's accent, light and dark.

## Check
- Hook: a Write or Edit that adds a line with a colour literal to a stylesheet is blocked, with the line and the tokens to
  take; a line marked `theme-fixed:` passes, and so do the four kinds of Do 4. A literal is a hex, an `rgb()` · `hsl()` · `oklch()` · `oklab()` · `lab()` · `lch()`
  · `hwb()` · `color()`, or a named colour in a colour property; an inline style of a component (`.tsx` `.jsx` `.vue` `.svelte`
  `.html`) and a `<style>` block are judged the same. Lines already there are left alone until they are changed (Do 1, 3, 4).
- The frame's own tests red any colour literal in its stylesheets (proven on planted faults); the shared probe of the kind
  switches the tone in the browser and reds a page whose accent surfaces keep one colour (Do 1).
- At a commit the hook is asked again about every source file it changes, whoever wrote the lines - a shell command, a script, a
  session of another repo, a person - and what it finds is said as a reminder: the commit goes on. A file only moved, or laid by HS,
  is not judged.
- Do 2; judgment: asking the system manager for a token the frame lacks is read from the talk; the hook of Do 1 blocks the literal meanwhile.
