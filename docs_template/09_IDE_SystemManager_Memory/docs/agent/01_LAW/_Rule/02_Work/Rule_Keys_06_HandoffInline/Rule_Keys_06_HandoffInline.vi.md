---
version: 11
lang: vi
---
# Rule_Keys_06_HandoffInline — Văn bản gửi một lần thì in trong câu trả lời, không lưu thành file

## Luật là gì
Văn bản gửi người khác một lần (bàn giao, memo, báo cáo, prompt, ghi chú cho repo hay phòng khác) in nguyên khối trong câu trả
lời. Repo chỉ giữ thứ nó chạy hoặc thứ định nghĩa việc nó chạy.

## Khi nào áp
- Agent viết một văn bản gửi một lần cho người, repo hay phòng khác.

## Phải làm gì
1. In nguyên khối trong câu trả lời, sẵn để chép.
2. Không ghi vào `tasks/`, không đính kèm file.
3. Dài tới mức khó đọc trong chat ⇒ hỏi có lưu thành file không.
4. Phép thử thứ repo giữ: spec · model · script · cấu hình · sổ · mẫu dùng lại. Văn bản gửi một lần không thuộc loại nào trong đó.

## Ví dụ
- Tình huống: agent cần nhờ nhóm dữ liệu bổ sung hai cột cho một bảng.
- ✗ Sai: tạo file yêu cầu trong thư mục việc của repo rồi bảo người dùng mở file đó ra gửi.
- ✓ Đúng: in nguyên khối lời nhờ trong câu trả lời để người dùng chép gửi; quá dài thì hỏi có muốn lưu thành file không.

## Máy kiểm
- Nhắc theo từ khoá: lời yêu cầu soạn tin, memo hay prompt cho người khác thì hiện luật này.
- Cửa hành động (`gate.json › prompt.act`): file agent ghi mà tên nói bàn giao, memo, message-for, note-for hay prompt-for bị chặn tới khi luật này được đọc trọn kể từ lần nén ngữ cảnh gần nhất (Do 2; `Rule_Gate_59_ReadFirst` Do 6).
- Do 1, 3, 4; judgment: văn bản có đủ trong câu trả lời không, có quá dài cho khung chat không, hay là thứ repo phải giữ, đọc từ văn bản và việc đã làm.
- Do 4; no duty: câu này định nghĩa thứ repo giữ.

## Liên kết
- Liên quan: `Rule_Gate_02_ReaderText` — cách viết văn bản cho người đọc
