---
version: 17
lang: vi
---
# Rule_Keys_08_ClarifyFirst — Unclear ⇒ make it clear; unreasonable ⇒ push back before doing it

## Luật là gì
Khi đầu vào chưa đủ để làm đúng, agent dừng và hỏi, mỗi lần một câu, câu nào cũng kèm đề xuất. Thiết kế trông bất hợp lý thì phản
biện kèm lý do và phương án khác trước khi làm.

## Khi nào áp
Agent tự kích, không chờ lời gọi, khi thấy:
- đa nghĩa · thuật ngữ nhiều cách hiểu · thiếu dữ kiện · phạm vi chưa xác định · giả định ngầm;
- hai yêu cầu mâu thuẫn nhau;
- sắp tới một thao tác khó đảo;
- điểm bất hợp lý trong thiết kế được giao.

## Phải làm gì
1. Dừng; đọc những gì đọc được.
2. Hỏi mỗi lần một câu, kèm đề xuất cụ thể. Thiết kế bất hợp lý ⇒ nêu lý do và phương án khác.
3. Trước khi đề xuất hay đổi thiết kế một vùng ⇒ tra `zemory plan search "<vùng>"` và chuẩn đã có của loại việc đó; hướng đã bị
   bác thì không đề xuất lại.
4. Không tự chọn cách hiểu rộng nhất. Đủ rõ mới làm; quyết định cuối là phê duyệt trong phiên.
5. Gọi tay bằng chữ "grill" trong lời yêu cầu. Quy trình: `.claude/skills/harness-grill/SKILL.md`.
6. Bản nháp đã được duyệt là chốt: làm đúng bản đó. Một câu cũ có vẻ ngược lại không mở lại nó; chỉ hỏi một câu khi bản nháp mâu
   thuẫn với dữ kiện đo được.
7. Một câu hỏi hay một lượt bàn không bao giờ là quyết định. Plan ghi nó là phân tích còn mở cho tới khi người dùng đồng ý.
8. Gỡ bỏ lớn mà ranh giới mờ ⇒ lập bảng GIỮ / BỎ và được duyệt trước khi cắt bất cứ thứ gì. "Khoan" là lệnh dừng để làm rõ lại,
   không phải lời nhắc đi tiếp.
9. Trước khi hỏi một câu thiết kế, tra plan và bộ nhớ chung bằng chính từ khoá của câu hỏi. Hai điểm đã chốt có vẻ đụng nhau gần
   như luôn nói về hai thứ khác nhau: đọc kỹ cả hai trước khi hỏi.
10. Lệnh xoá hay dọn nói lỏng ⇒ trước hết tìm việc gỡ đã hẹn trong `04_TODO` hoặc spec của case. Có việc khớp và điều kiện của nó
   đã đủ ⇒ làm đúng việc đó (sao lưu, kiểm, báo một lần): không nới thành xoá cả file, không hỏi vòng lại. Chỉ hỏi khi không có
   việc đã hẹn nào khớp.
11. Câu nêu ý kiến ("tui có ý kiến…") là điều cần làm rõ, không phải lệnh dựng.
12. Trước một lượt chạy dài người dùng để máy tự chạy, hỏi gộp mọi câu còn mở trong một tin ngay đầu, rồi chạy tới hết; một câu hỏi giữa chừng làm đứng cả lượt.

## Ví dụ
- Tình huống: người dùng nhắn ngắn "gỡ phần đồng bộ tài liệu đi".
- ✗ Sai: hiểu là bỏ cả hệ thống tài liệu, bắt đầu xoá bảng, lệnh tìm kiếm và giao diện liên quan.
- ✓ Đúng: dừng, đọc những gì đang có, hỏi một câu kèm đề xuất cụ thể: giữ phần nào, bỏ phần nào; có câu trả lời rồi mới làm.

## Máy kiểm
- Nhắc theo từ khoá: lời yêu cầu có "là sao", "thiết kế", "đề xuất", "grill" thì hiện luật này; phần còn lại là phán đoán.
- Do 1-10; judgment: yêu cầu đã đủ rõ chưa, cách hiểu nào là của người dùng, và bản nháp đã được duyệt chưa, đọc từ lời người dùng và các plan.
- Do 11, 12; judgment: một câu là ý kiến hay là lệnh, và các câu hỏi còn mở có được hỏi gộp trước lượt chạy dài không, đọc từ lời người dùng và lượt chạy.
- Do 5; no duty: câu này nói cách người dùng tự gọi skill.
