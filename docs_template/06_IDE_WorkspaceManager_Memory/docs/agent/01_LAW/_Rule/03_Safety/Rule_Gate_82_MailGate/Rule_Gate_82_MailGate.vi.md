---
version: 20
lang: vi
---
# Rule_Gate_82_MailGate — Agent không bao giờ tự gửi mail

## Luật là gì
Agent không gửi mail vì bất kỳ lý do gì của chính nó. Mail chỉ đi khi người dùng nói rõ, trong phiên này hoặc ở phiên khác được trích
nguyên văn (`Rule_Gate_61_HookSafetyNet` Do 6), gửi mail này cho người này.

## Khi nào áp
- Agent sắp chạy thứ có thể gửi mail.
- Agent cần thông tin từ một người.

## Phải làm gì
1. Không tự gửi mail: không để hỏi ai một câu, không để "kiểm tra", không gửi thử tới đồng nghiệp.
2. Cần thông tin từ một người ⇒ hỏi phiên của repo sở hữu việc đó, hoặc nói với người dùng một dòng.
3. Chỉ gửi khi người dùng nói rõ, ở đây hoặc ở phiên khác được trích nguyên văn (`Rule_Gate_61_HookSafetyNet` Do 6): gửi mail này cho người này. Khi đó tạo cờ `.allow-mail`; cờ dùng cho đúng một
   lệnh. Lệnh bị chặn nhầm cũng cần lời người dùng mới tạo cờ. Mail thứ hai cho cùng người, kể cả bản sửa, cần lời người dùng lần nữa.
4. Tác vụ định kỳ chạy trên máy chủ theo lịch không đi qua đây; luật này gác lệnh của agent.
5. Lần gửi đã duyệt, hay việc đổi quyền một file hoặc link dùng chung, được thử trước bằng đúng lệnh sẽ chạy, trên đúng máy sẽ chạy; lượt gửi thử chỉ tới người vận hành; quyền của từng người nhận link phải kiểm, không chỉ của chủ (admin thử thì mở được hết).

## Ví dụ
- Tình huống: agent cần biết một con số từ phòng khác để làm tiếp báo cáo.
- ✗ Sai: viết nhanh một script gửi mail hỏi người phụ trách phòng đó.
- ✓ Đúng: hỏi phiên của repo phòng đó, hoặc báo người dùng một dòng rằng đang thiếu con số nào.

## Máy kiểm
- Guard chặn lệnh có thể gửi mail: gọi thẳng API mail (`smtplib` · `send_message(` · `sendmail(` · `/sendMail` ·
  `Send-MailMessage` · `Send-MgUserMail` · Outlook qua COM · URL `smtp://` hay `--mail-rcpt` · nodemailer
  `createTransport(` / `.sendMail(` · dịch vụ API mail: SendGrid, Mailgun, Postmark, Resend, Mandrill, `aws ses send-email`) · chạy script tên chứa mail / send / alert · chạy launcher `bin\*` với đối số gửi thật
  (`live` · `send` · `--send` · `--send-real` · `--resend`) · chạy một script mà chính nội dung có lời gọi gửi mail · chạy
  launcher `bin\*` — trực tiếp hoặc sau `scripts/task_run.py ... --` — mà pipeline của nó có script gửi mail (lượt thử cũng gửi
  tới người vận hành) · `git send-email` (Do 1, 3).
- Chương trình mà lệnh đưa cho trình thông dịch thì bị soát như mã: heredoc hay here-string đẩy vào `python`, `node` hoặc shell, `-c` / `-e`,
  cả khi đi qua `ssh`, và script do chính lệnh đó viết ra rồi chạy. Lời gọi mail nằm trong mã, hoặc script mail mà nó khởi chạy, là lệnh
  gửi; chữ "mail" trong chuỗi hay ghi chú của nó thì không (Do 1).
- Chữ không phải lệnh gửi: thân heredoc ghi vào file, vào tin nhắn hay vào câu truy vấn, tên đang giữ trong một biến và lệnh git (commit
  message có chữ "mail") không bị soát; biến bị soát ở chỗ nó được chạy.
- Đọc không phải lệnh gửi: một đoạn của lệnh mở đầu bằng lệnh đọc (`cat` · `type` · `head` · `tail` · `grep` · `rg` · `findstr` ·
  `sed` · `awk` · `Select-String` · `Get-Content` · `Get-FileHash` · `ls` · `dir` · `wc` · `echo` …), lệnh chép, xoá hay lấy mã băm một file,
  lệnh kiểm cú pháp (`python -m py_compile`), vòng lặp qua tên file mà không đưa tên nào cho trình thông dịch, và tên file đưa cho một
  công cụ mà nội dung của nó không khởi chạy chương trình nào thì không bị soát; qua `ssh <máy> "…"` thì mọi lệnh của dòng đó đều phải
  thuộc loại này. Mọi lệnh khác vẫn bị soát.
- Do 2, 4; judgment: hỏi ai để lấy thông tin, và một việc có chạy theo lịch của server không, đọc từ việc đã làm; Do 4 khoanh phạm vi luật, không chặn gì.
- Do 5; judgment: việc gửi đã duyệt hay việc đổi quyền có được thử bằng đúng lệnh trên đúng máy chạy nó, và quyền của mọi người nhận có được kiểm không, đọc từ lượt chạy thử.
- Do 4; no duty: câu này nói job nào luật không áp.

## Liên kết
- Liên quan: `Skill_Doc_WriteStyle` — cách viết mail khi được gửi
- Liên quan: `Rule_Gate_61_HookSafetyNet` — một cờ, một việc đã duyệt
