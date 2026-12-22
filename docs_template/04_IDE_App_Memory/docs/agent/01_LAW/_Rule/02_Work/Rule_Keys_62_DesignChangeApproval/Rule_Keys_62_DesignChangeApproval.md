---
id: Rule_62
aka: 02-62
name: design-change-approval
version: 25
kind: judgment
code: 02_Work
from: _Store/01_LAW/_Rule/02_Work/Rule_Keys_62_DesignChangeApproval @v25 #2a6e22901b06
---
# Rule_Keys_62_DesignChangeApproval — Changing the look of something others use: show it first

## What
A change to the shape of something other people use is proposed and approved before it is built. A layout already settled does
not move on its own. Fixing a technical fault needs no approval.

## When
- Changing the shape of: a UI (layout · size · frame · colour · theme · component shape · adding or removing an element · style ·
  order) · a report or dashboard layout, the choice of chart, the presentation theme · a delivered template.
- A design suggestion comes from a skill of `type: design`.

## Do
1. Show a concrete proposal, or a draft / picture, and wait for approval.
2. A settled layout does not change: no moving positions or order on your own.
3. No need to show: fixing a technical fault (misaligned · overflowing · broken) · filling numbers into an existing template.
4. The given direction leaves design details open ⇒ show options for the open part. A suggestion from a design skill is shown,
   never applied on its own.
5. Concrete conventions: `Skill_App_Base` · `Skill_PBI_Base` (the skills the repo carries) · the conventions slot
   and the UI name dictionary.
6. Every word a person using the app can read, a window title too, is part of the surface; a request to fix a bug adds nothing to the screen.

## Example
- Situation: the agent is asked to put the new month's numbers into a sales dashboard.
- ✗ Wrong: while there, turn the bar chart into a pie and rearrange the tiles because it looks nicer; viewers used to the old
  layout can't find their numbers.
- ✓ Right: fill the numbers into the template; an idea for a new layout is shown as an option and changed only once approved.
- Situation: two cards of a page look uneven by a few pixels.
- ✗ Wrong: even them out on sight; evening out is a change of the look too, and the size may be the one already settled.
- ✓ Right: look the size up in the standard and in `git log` first; settled ⇒ leave it, not settled ⇒ propose.

## Check
- Keyword reminder: a request about UI, layout, colour, dialog, chart and the like shows this law; the rest is judgment.
- Do 1-5; judgment: whether a change is a design change or a technical fix, and whether a layout is settled, are read from the person's words and the design.
- Do 6; judgment: whether a fix added words or anything else to the screen is read from the change.
- Do 3, 5; no duty: they name what needs no approval and where the conventions are.

## Links · Liên kết
- Implements · Thi hành: `Skill_App_Base` — the app design standard · chuẩn thiết kế app
- Implements · Thi hành: `Skill_App_Glass` — the Glass kind, approved in the template before it is ported · kiểu Glass, duyệt trên template trước khi chép sang app
- Implements · Thi hành: `Skill_App_Sneat` — the Sneat kind, approved in the template before it is ported · kiểu Sneat, duyệt trên template trước khi chép sang app
- Implements · Thi hành: `Skill_App_SneatGlass` — the Sneat layout with the Glass look, approved in the template before it is ported · bố cục Sneat mặc dáng Glass, duyệt trên template trước khi chép sang app
- Implements · Thi hành: `Skill_App_CrossFilter` — how the visuals of a report page filter each other · cách các visual của một trang báo cáo lọc lẫn nhau
- Implements · Thi hành: `Skill_App_Report` — the report pages of an app · các trang báo cáo của một app
- Implements · Thi hành: `Skill_PBI_Base` — the report design standard · chuẩn thiết kế báo cáo
- Implements · Thi hành: `Skill_PBI_White` — the White design standard a report keeps once approved · chuẩn thiết kế White report giữ sau khi duyệt
- Related · Liên quan: `Rule_Gate_63_SkillTrigger` — a design skill only suggests · skill thiết kế chỉ gợi ý
