---
version: 9
lang: vi
---
# Rule_Gate_106_ResumeUnclosed — Phiên tắt mà chưa chốt thì mở lại chính nó; không mở phiên mới bên cạnh

## Luật là gì
Một phiên được coi là đã chốt khi `Skill_Harness_SessionClose` đã chạy trong nó và sau đó không còn sửa file nào cho một yêu cầu
mới. Tắt cửa sổ, khởi động lại máy, sập, hay `/clear` đều không phải là chốt. Khi phiên gần nhất của một repo chưa chốt, repo đó
không có phiên mới dưới bất cứ hình thức nào: mở lại chính phiên đó, còn nguyên cuộc trò chuyện. Lỡ mở phiên mới thì phiên mới
cảnh báo người dùng ngay.
Chỉ tính việc làm từ 17:30 ngày 22/12/2026 (giờ Việt Nam): phiên có lần sửa file cuối cũ hơn mốc đó coi như đã chốt, không ai mở lại
nó chỉ để chốt.

## Khi nào áp
- Một agent sắp mở hoặc gọi một phiên của một repo: dòng lệnh mở phiên, giao việc xuống, khởi động lại máy.
- Người dùng tự mở phiên trong một repo (`claude`, `/clear`, thẻ mới).

## Phải làm gì
1. Trước khi mở phiên của một repo, tìm phiên gần nhất của repo đó: phiên agent trả lời sau cùng, bỏ qua lượt không có người trong đó (`claude -p`) và phiên không đổi gì, không phải phiên có file ghi sau
   cùng (sửa tên là chạm vào mọi file). Chưa chốt ⇒ mở lại nó (`claude --resume <id>`), ai yêu cầu cũng
   vậy. Còn đang chạy ⇒ gửi việc vào đó, không mở gì.
2. Chưa chốt mà ngữ cảnh đã đầy ⇒ vẫn mở lại nó, chỉ để chạy `Skill_Harness_SessionClose` trong đó; chốt xong mới có phiên mới.
3. Phiên mới thấy phiên gần nhất chưa chốt thì nói ra ngay ở câu trả lời đầu tiên, trước mọi thứ khác: tên phiên đó, lần ghi cuối,
   và dòng lệnh mở lại. Chưa bắt đầu việc gì cho tới khi câu trả lời của người dùng cho nó làm tiếp (Do 4).
4. Chỉ lời của chính người dùng, nói sau cảnh báo đó, mới cho phiên mới làm tiếp. Agent không bao giờ tự cho.
5. Chỉ mở phiên mới khi phiên gần nhất đã chốt.

## Ví dụ
- Tình huống: phiên `Shop_Claude_3-5-2026` đã sửa 40 file thì máy khởi động lại. Tối đó một phiên ở repo khác có việc cho Shop.
- ✗ Sai: `claude --name Shop_Claude_3-5-2026_2 "…"` vì không thấy phiên Shop nào đang chạy: giờ một repo có hai phiên dở dang.
- ✓ Đúng: `claude --resume <id của Shop_Claude_3-5-2026>`, kèm việc mới làm tin nhắn.

## Máy kiểm
- Guard (`session-latch.cjs`): lệnh mở một phiên có tên của repo mà phiên gần nhất chưa chốt thì bị chặn, không có cờ; câu chặn nêu
  phiên đó và dòng `claude --resume <id>`. Mở lại chính nó thì được, đầy hay chưa cũng vậy (Do 1, 2, 5).
- Hook SessionStart: phiên không phải mở lại, ở repo có phiên gần nhất chưa chốt, hiện dòng cảnh báo cho người dùng trước tin nhắn
  đầu tiên và đưa Làm 3 cho agent.
- Lượt `zemory agent` mở trong cửa sổ sẽ mở lại phiên chưa chốt của repo nhận, hoặc báo hỏng kèm tên phiên khi nó đang chạy (Do 1).
- Cách tính, sau lần chốt cuối và từ mốc giờ ở phần đầu, theo giờ ghi trên từng dòng nhật ký: mỗi lần sửa file bằng Edit, Write,
  MultiEdit hay NotebookEdit, và mỗi commit làm qua shell. Không tính: nháp của chính agent (thư mục tạm, đường dẫn `_scratch_`) và
  commit chỉ gồm bản chép harness. Sổ (`05_CHANGES.md`) được sửa, hoặc được commit qua shell, thì đếm lại từ đầu;
  `zemory next` (`--check` hoặc lần đổi phiên) đo thấy đã chốt đủ cũng vậy. Trong lúc đang chốt, các sổ nó ghi (`04_TODO.md` · `docs/plan/` ·
  `docs/archive/` · `spec.md` của một case) vẫn thuộc việc chốt dù người dùng nhắn chen giữa chừng, và dù phiên sau đó đóng kiểu nào; khi
  đã đo thấy chốt đủ, hoặc có sửa thứ khác sau lời người dùng nhắn, thì ghi sổ lại được tính. Dòng cảnh báo của hook SessionStart nêu tên ba thay đổi
  cuối. Lượt không có người trong đó (`claude -p`) và phiên không đổi gì thì không phải phiên cần quay lại.
- Do 4; phán đoán: câu trả lời của người dùng có cho phiên mới làm tiếp hay không, đọc từ lời của họ sau cảnh báo.
- Guard hook `hook_unclosed.cjs`: ở phiên đã được hook SessionStart cảnh báo, mọi lần sửa file bị chặn, không có cờ gỡ, cho tới khi
  agent đã viết ra tên hay id của phiên cũ và người dùng đã nhắn sau đó, nhắn gì cũng vậy: lời đó có cho phiên làm tiếp hay không vẫn thuộc Do 4. Câu họ
  viết cho phiên này ở trang Chat của app hay trên điện thoại cũng tính như gõ tại đây, theo biên nhận mà hộp thư giữ lại. Lệnh đọc thì qua (Do 3, 4).

## Liên kết
- Thi hành: `Skill_Harness_SessionOpen` — phiên làm gì khi mở
- Thi hành: `Skill_Harness_SessionClose` — thế nào là đã chốt phiên
- Liên quan: `Rule_Gate_89_MessageOnlyWithWork` — việc gửi cho phiên đang chạy bằng tin nhắn
- Liên quan: `Rule_Gate_105_HandoffDown` — giao việc xuống mở phiên ở repo dưới
