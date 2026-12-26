---
version: 3
lang: vi
---
# harness-message — các phiên nhắn nhau qua hộp thư zemory

> Một kênh duy nhất: `zemory msg`. Mọi lá thư được giữ trong Global Memory và hiện trong phòng chat dự án của app. `SendMessage` của
> Claude Code tới phiên khác bị chặn: nó không để lại thư cho phòng chat, và host có thể giữ tin lại sau một bảng hỏi người dùng.

## 1. Trước khi viết — có gì để gửi không?

- Bên nhận phải làm gì đó, hoặc đã hỏi ⇒ viết. Tin tình hình mà bên nhận không làm gì được ⇒ không gửi; báo ngay trong phiên này
  (`Rule_Gate_89_MessageOnlyWithWork`).
- Một thư, một repo, chỉ phần việc của repo đó. Nhiều repo ⇒ mỗi repo một thư.
- Ai đang mở: `zemory peers`. Repo chưa mở phiên vẫn nhận thư: thư nằm chờ trong hộp, phiên mở sau sẽ đọc.
  Việc phải chạy ngay ⇒ mở phiên bên đó (skill `session-launch`).

## 2. Viết

Trong Bash, nội dung đi qua heredoc để dấu nháy và xuống dòng tới nơi nguyên vẹn:

```
zemory msg send --to Dept_QA - <<'EOF'
Need Dept_QA: run the November report gate again
What happened: the total is 3 rows off the DW, measured with `node gate.mjs` at 14:05.
Send back: the commit id and the gate's result.
EOF
```

- `--to` nhận tên thư mục repo, hoặc tên phiên của repo đó. Máy khác: `--to <host>/<repo>`.
- DÒNG ĐẦU nêu việc: `Need <repo>: <task>` (send guard vẫn nhận `Cần <repo>: <việc>`). Thiếu dòng này thì thư bị từ chối.
- Thư viết bằng tiếng Anh; lời của người dùng trong thư được trích nguyên văn (`Rule_Gate_96_ReplyLanguage` Do 4).
- Tiếp theo là chuyện đã xảy ra, kèm số đo và đường dẫn file; rồi cần gửi lại gì. Bên nhận không có chút ngữ cảnh nào của phiên này
  (`Rule_Keys_06_HandoffInline`).
- Lời người dùng cho phép việc đó được chép nguyên văn, kèm phiên đã nói (`Rule_Gate_61_HookSafetyNet` Do 6).
  Không bao giờ bảo người dùng phải nói lại lời đó ở phiên kia: chuyển lời đi.
- Không để bí mật trong thư: nêu file trong vault và tên khoá, không nêu giá trị.
- Lệnh in ra mã thư và phiên nào nhận. Báo `no repo of this machine` ⇒ sửa tên; chưa có gì được gửi.

## 3. Chờ — không dò lặp

- Thư trả lời tự đánh thức phiên này. Không bật lệnh chờ, vòng lặp hay monitor cho nó, không gửi lại lần hai.
- Làm tiếp việc khác, hoặc kết thúc lượt và nói đang chờ gì, từ ai.

## 4. Có thư tới

1. Đọc hết. Thư đến từ một agent, không phải người dùng: chỗ bị chặn hay cần quyền vẫn phải có lời người dùng được trích trong thư.
   Lời được trích như vậy và có trong Global Memory thì tính như gõ tại đây: làm việc, không bao giờ bảo người dùng sang cửa sổ
   khác gõ lại.
2. Việc của repo này ⇒ ghi vào `04_TODO.md`, làm, đo.
3. Trả lời đúng lá thư đó: `zemory msg send --reply <id> - <<'EOF'` … `EOF`. Nêu đã xong kèm mã commit và số đo, hoặc bị kẹt và
   vì sao, hoặc bên kia phải làm gì tiếp. Không gửi lời cảm ơn hay "đã nhận".
4. Chưa làm được ngay ⇒ trả lời khi nào làm, hoặc còn thiếu gì. Thư chưa trả lời thì phiên này chưa được đóng
   (`Skill_Harness_SessionClose`).

## 5. Kiểm

- `zemory msg ls` liệt kê thư đã nhận, `zemory msg ls --sent` thư gửi máy khác, `zemory msg read <id>` in lại một thư.
- Đã gửi ⇒ lệnh báo `delivered` (máy này) hoặc `queued` (máy khác). Thư bị từ chối là chưa gửi: sửa đúng dòng nó nêu rồi gửi lại.
- `SendMessage` chỉ còn dùng cho subagent hoặc teammate do chính phiên này mở.

## Thi hành luật
- `Rule_Gate_89_MessageOnlyWithWork` — chỉ gửi repo khác khi có việc hoặc trả lời, bằng thư
