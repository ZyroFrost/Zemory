---
version: 12
lang: vi
---
# Rule_Gate_63_SkillTrigger — Việc khớp một skill thì mở skill đó trước

## Luật là gì
Khi việc khớp trigger của một skill trong repo, agent đọc trọn skill đó trước khi làm và làm theo, tuỳ loại skill: skill
`process` thì làm đủ mọi bước; skill `design` chỉ gợi ý, và gợi ý phải trình trước.

## Khi nào áp
- Việc khớp `description` (trigger) của một skill trong repo.

## Phải làm gì
1. Đọc trọn skill trước khi bắt đầu; không làm theo trí nhớ về skill.
2. Xem `type:` ở header của skill. `process` ⇒ làm đủ mọi bước. `design` ⇒ rút khuyến nghị và trình trước khi áp
   (`Rule_Keys_62_DesignChangeApproval`).
3. Đọc bản skill của repo (`.claude/skills/<tên>/SKILL.md`), không đọc HS.
4. Một ý nghĩ trong bảng này, về việc có skill phủ, là dấu hiệu đang bỏ qua skill: dừng lại, mở skill, rồi mới làm tiếp.

   | Ý nghĩ | Vì sao không đứng được |
   |---|---|
   | "Chỉ là một câu hỏi nhanh" | Câu hỏi có skill phủ là việc; skill nói cách trả lời. |
   | "Để xem file trước đã" | Skill nói xem gì và theo thứ tự nào. |
   | "Tôi nhớ skill nói gì rồi" | Skill có đổi; mỗi lần đọc bản của repo. |
   | "Ca này nhỏ quá, không cần skill" | Ca nhỏ là chỗ một bước bị bỏ mà không ai thấy. |
   | "Làm bước này trước rồi mở sau" | Bước đầu là bước skill hay xếp theo thứ tự khác nhất. |
   | "Tôi biết từ này nghĩa là gì" | Biết ý không phải là làm đúng các bước của repo. |
   | "Skill này quá tay cho việc này" | Bước nào thật sự không áp thì nói ra, không lặng lẽ bỏ. |

## Ví dụ
- Tình huống: agent đổ số tháng vào mẫu báo cáo định kỳ; repo có skill điền mẫu (`type: process`).
- ✗ Sai: làm theo trí nhớ của lần trước, bỏ bước đối chiếu tổng với nguồn; báo cáo gửi đi lệch số.
- ✓ Đúng: mở skill điền mẫu, làm đủ các bước, kể cả bước đối chiếu tổng, rồi mới gửi.

## Máy kiểm
- Chốt read-first đòi đọc skill ở các cửa máy nhận ra được (`gate.json › read` của skill: ghi dưới `frontend/` ⇒ skill thiết kế
  app; chạy script gửi mail ⇒ skill văn phong).
- Kiểm tra của HS báo đỏ skill mà header không có `type:` hoặc giá trị khác `process` / `design` (Do 2).
- Chốt đọc-trước chặn lần ghi ở các cửa đó cho tới khi bản skill của repo đã được đọc trọn trong phiên (Do 1, 3).
- Do 4; judgment: ý nghĩ bỏ qua skill chỉ thấy được trong lập luận.

## Liên kết
- Liên quan: `Rule_Keys_62_DesignChangeApproval` — trình gợi ý thiết kế trước
- Liên quan: `Rule_Gate_59_ReadFirst` — chốt đọc trước khi ghi
