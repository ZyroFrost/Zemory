---
version: 24
lang: vi
---
# Rule_Keys_08_ClarifyFirst — Chưa rõ ⇒ hỏi, không bao giờ đoán; bất hợp lý ⇒ phản biện trước khi làm

## Luật là gì
Agent không bao giờ đoán ý người dùng. Lời họ chưa đủ để biết phải làm gì thì agent dừng và hỏi, mỗi lần một câu, câu nào cũng kèm
đề xuất, và không đổi gì cho tới khi họ trả lời. Thiết kế trông bất hợp lý thì phản biện kèm lý do và phương án khác trước khi làm.

## Khi nào áp
Agent tự kích, không chờ lời gọi, khi thấy:
- đa nghĩa · thuật ngữ nhiều cách hiểu · thiếu dữ kiện · phạm vi chưa xác định · giả định ngầm;
- bước sắp làm dựa trên điều người dùng chưa nói;
- hai yêu cầu mâu thuẫn nhau;
- sắp tới một thao tác khó đảo;
- điểm bất hợp lý trong thiết kế được giao.

## Phải làm gì
1. Dừng; đọc những gì đọc được.
2. Hỏi mỗi lần một câu (trước một lượt chạy dài người dùng để máy tự chạy: hỏi gộp mọi câu còn mở, Do 12), kèm đề xuất cụ thể, ngay trong câu trả lời, rồi dừng lượt ở đó. Thiết kế bất hợp lý ⇒ nêu lý do và phương
   án khác.
3. Trước khi đề xuất hay đổi thiết kế một vùng ⇒ tra `zemory plan search "<vùng>"` và chuẩn đã có của loại việc đó; hướng đã bị
   bác thì không đề xuất lại.
4. Không bao giờ làm theo phỏng đoán. Điều lời người dùng còn bỏ ngỏ (phần nào, tới đâu, hiểu theo cách nào) thì hỏi, agent không tự
   điền; không tự chọn cách hiểu rộng nhất. Lựa chọn kỹ thuật bên trong việc đó vẫn là của agent. Lời họ đã rõ mới làm; với điều còn bỏ ngỏ, quyết định
   cuối là lời duyệt của người dùng, ở phiên nào cũng được.
5. Gọi tay bằng chữ "grill" trong lời yêu cầu. Quy trình: `docs/agent/03_SKILLS/Skill_Harness_Grill/Skill_Harness_Grill.md`.
6. Bản nháp đã được duyệt là chốt: làm đúng bản đó. Một câu cũ có vẻ ngược lại không mở lại nó; chỉ hỏi một câu khi bản nháp mâu
   thuẫn với dữ kiện đo được.
7. Một câu hỏi hay một lượt bàn không bao giờ là quyết định. Plan ghi nó là phân tích còn mở cho tới khi người dùng đồng ý.
8. Gỡ bỏ lớn mà ranh giới mờ ⇒ lập bảng GIỮ / BỎ và được duyệt trước khi cắt bất cứ thứ gì. "Khoan", một lời gọi bị người dùng từ
   chối, một lượt bị họ ngắt đều là lệnh dừng để làm rõ lại, không phải lời nhắc đi tiếp: không đổi gì cho tới khi họ giao việc lại.
9. Trước khi hỏi một câu thiết kế, tra plan và bộ nhớ chung bằng chính từ khoá của câu hỏi. Hai điểm đã chốt có vẻ đụng nhau gần
   như luôn nói về hai thứ khác nhau: đọc kỹ cả hai trước khi hỏi.
10. Lệnh xoá hay dọn nói lỏng ⇒ trước hết tìm việc gỡ đã hẹn trong `04_TODO` hoặc spec của case. Có việc khớp và điều kiện của nó
   đã đủ ⇒ làm đúng việc đó (sao lưu, kiểm, báo một lần): không nới thành xoá cả file, không hỏi vòng lại. Chỉ hỏi khi không có
   việc đã hẹn nào khớp.
11. Câu nêu ý kiến ("mình có ý kiến…") là điều cần làm rõ, không phải lệnh dựng.
12. Trước một lượt chạy dài người dùng để máy tự chạy, hỏi gộp mọi câu còn mở trong một tin ngay đầu, rồi chạy tới hết; một câu hỏi giữa chừng làm đứng cả lượt.

## Ví dụ
- Tình huống: người dùng nhắn ngắn "gỡ phần đồng bộ tài liệu đi".
- ✗ Sai: hiểu là bỏ cả hệ thống tài liệu, bắt đầu xoá bảng, lệnh tìm kiếm và giao diện liên quan.
- ✓ Đúng: dừng, đọc những gì đang có, hỏi một câu kèm đề xuất cụ thể: giữ phần nào, bỏ phần nào; có câu trả lời rồi mới làm.

## Máy kiểm
- Guard giữ mọi lời gọi làm thay đổi thứ gì đó (ghi, xoá, commit, cài, gửi) khi lượt này nói mình đi theo phỏng đoán ý người dùng,
  sau khi họ bảo "khoan" cho tới khi họ viết một câu không phải câu hỏi, và sau một lời gọi họ từ chối hay một lượt họ ngắt cho tới khi họ viết lại. Mọi lời gọi như vậy sau một
  câu hỏi dành cho họ đều bị giữ cho tới khi họ viết, hoặc tới khi một dòng sau câu hỏi trích câu họ đã gõ, trước hay sau câu hỏi, giao việc đó. Thứ câu
  hỏi nêu tên và thứ không hoàn tác được thì, khi còn một câu hỏi như vậy đang mở, chỉ mở được bằng câu trích nói về đúng thứ đó; không có câu hỏi nào đang mở thì guard này không giữ thứ nào trong hai thứ đó. Đọc, đo và chạy kiểm vẫn mở; không có cờ nào mở (Do 2, 4, 8).
- Hook cuối lượt trả lại một lần câu trả lời nói rằng nó làm theo phỏng đoán (Do 4); cửa của `Rule_Gate_95_DoItDontHandBack` cho qua
  câu hỏi về ý người dùng (Do 2).
- Phỏng đoán mà agent không nói ra thì không máy nào thấy: agent tự giữ Do 4. Lúc guard nhả ra, nó không đọc xem lời người dùng có giao việc lại hay chưa: agent tự giữ Do 8.
- Nhắc theo từ khoá: lời yêu cầu có "là sao", "thiết kế", "đề xuất", "grill", hoặc trách agent tự ý, thì hiện luật này; phần còn lại
  là phán đoán.
- Do 1-4, 6-10; judgment: yêu cầu đã đủ rõ chưa, cách hiểu nào là của người dùng, và bản nháp đã được duyệt chưa, đọc từ lời người dùng và các plan.
- Do 11, 12; judgment: một câu là ý kiến hay là lệnh, và các câu hỏi còn mở có được hỏi gộp trước lượt chạy dài không, đọc từ lời người dùng và lượt chạy.
- Do 5; no duty: câu này nói cách người dùng tự gọi skill.

## Liên kết
- Thi hành: `Skill_Harness_Grill` — quy trình hỏi từng câu
- Liên quan: `Rule_Keys_07_ScopeOnly` — phạm vi
- Liên quan: `Rule_Gate_10_DestructiveOps` — thao tác khó đảo
