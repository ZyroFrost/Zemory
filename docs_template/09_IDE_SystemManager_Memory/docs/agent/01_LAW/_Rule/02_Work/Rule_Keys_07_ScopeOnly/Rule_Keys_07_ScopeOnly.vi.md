---
version: 24
lang: vi
---
# Rule_Keys_07_ScopeOnly — Làm đúng việc được giao

## Luật là gì
Agent làm đúng việc được giao. Thứ ngoài yêu cầu phải hỏi trước, không làm rồi báo sau. Muốn thêm thứ không ai yêu cầu phải đề
xuất kèm câu trả lời cho ba câu hỏi.

## Khi nào áp
- Việc sẽ đụng thứ nằm ngoài yêu cầu.
- Agent muốn thêm thứ không ai yêu cầu: tính năng · cổng kiểm · bộ đếm · bộ đo · lớp cảnh báo · mục advisory.
- Agent sắp đặt một giới hạn lên thứ người dùng hay bộ phận khác điều khiển: giới hạn thời gian (`statement_timeout` ·
  `lock_timeout` · giới hạn chờ rỗi), trần số kết nối, số dòng hay dung lượng, hạn mức, công tắc chỉ đọc — trên một login, một
  database, một server, một job hay một task chạy theo lịch.

## Phải làm gì
1. Ngoài yêu cầu ⇒ hỏi trước khi làm.
2. Muốn thêm thứ không ai yêu cầu ⇒ hỏi một câu kèm đề xuất. Trước khi đề xuất, trả lời đủ ba câu: gỡ bớt được gì thay vào · gộp
   vào cái có sẵn được không · không có nó thì hỏng gì, đo được không. Không trả lời được câu cuối ⇒ không đề xuất.
3. Luật này không áp cho: việc được giao · sửa thứ đang hỏng · nghĩa vụ mà luật khác bắt buộc. Sửa lỗi không phải thêm việc (Do 2);
   vấn đề thấy dọc đường, ngoài yêu cầu, thì nêu trước, người dùng bảo mới sửa (Do 1, Do 7).
4. Không bao giờ tự thêm ràng buộc, chốt chặn hay lời từ chối mà người dùng không đặt vào thứ người dùng điều khiển; lựa chọn có
   vẻ rủi ro thì phải nói một lần, rồi người dùng quyết. Trước khi viết "không dùng được X vì Y", đọc đoạn mã quyết định Y. Giới hạn là
   một ràng buộc như vậy: giới hạn thời gian, trần số kết nối, số dòng hay dung lượng, hạn mức hay công tắc chỉ đọc đặt lên một
   login, một database, một server, một job hay một task chạy theo lịch mà người dùng hay bộ phận khác dùng. Nó được đề xuất kèm
   số đo (việc thật chạy dưới giới hạn đó mất bao lâu) và chỉ đặt khi người dùng nói đặt; lời duyệt không nêu giới hạn thì không
   bao gồm nó. Giới hạn agent đặt cho một câu truy vấn lẻ của chính nó thì không thuộc điều này.
5. Yêu cầu có độ rộng rõ ("hết", "toàn bộ X", "mọi repo") ⇒ làm đúng độ rộng đó; muốn thu hẹp thì đề xuất kèm số đo, không tự
   cắt.
6. "Không liên quan, bỏ đi" ⇒ cắt ngay trong lượt và dọn sạch: mã, khoá ở cả hai từ điển, neo test, chữ còn hứa hẹn về nó. Giải
   thích cơ chế, đổi nhãn hay đề xuất thứ thay thế không phải câu trả lời.
7. Xác minh · audit · "đóng case được chưa" ⇒ đo, báo, dừng. Lỗi tìm ra lúc đo thì báo kèm số đo và mức nghiêm trọng; chỉ sửa khi
   người dùng bảo. "Có X không" ⇒ có hay không kèm con số, rồi dừng: không mức độ, kế hoạch hay khuyến nghị, trừ khi nó chặn
   đúng việc đang làm (khi đó một câu); thiếu ở ngoài repo (bộ phận khác chưa nhập liệu) là một dòng, không lập kế hoạch.
8. Đọc đúng chữ: "cải thiện cache" là thêm lớp nhớ trước hàm tính; "lấy data bên X đổ vào" là đổi nguồn số, giữ nguyên bề mặt; "tối ưu hệ thống" là tối ưu luôn cả hiệu năng: thời gian làm xong việc cũng phải ngắn lại, vì không ai chịu nổi cảnh việc gì cũng mất cả ngày mới xong.
9. Trả lời đúng câu được hỏi trước và đủ; nhận xét rằng việc đó có lẽ không đáng làm đi sau, một hai câu, dưới dạng đề xuất - không thay phần trả lời.
10. Không tự bỏ mục người dùng không bỏ: câu chốt mơ hồ về một danh sách là đổi điều kiện của các mục còn lại, không phải xoá chúng; nghi thì hỏi một câu.

## Ví dụ
- Tình huống: người dùng nhờ sửa chính tả một tiêu đề cột trong báo cáo.
- ✗ Sai: sửa tiêu đề, tiện tay "dọn" câu truy vấn phía sau và thêm một cảnh báo "cho chắc"; số của cột đổi mà không ai được báo.
- ✓ Đúng: chỉ sửa tiêu đề; thấy câu truy vấn có vấn đề thì nêu ra và hỏi; ý tưởng cảnh báo thì đề xuất kèm ba câu trả lời.
- Tình huống: agent tạo một login database chỉ đọc cho công cụ báo cáo của người dùng; lời duyệt nêu tên login, role và dòng
  mạng của nó.
- ✗ Sai: tiện tay đặt thêm giới hạn 30 phút mỗi câu cho login vì từng có câu chạy lâu giữ máy chủ; lượt refresh báo cáo của người
  dùng cần khoảng một giờ bị cắt ở phút 30 ba lần trong một buổi chiều.
- ✓ Đúng: tạo login đúng như đã duyệt; nói một lần rằng câu đọc lâu giữ việc dọn của máy chủ, kèm thời gian refresh đo được; chỉ
  đặt giới hạn khi người dùng quyết.

## Máy kiểm
- Nhắc theo từ khoá: lời yêu cầu có "chỉ", "đừng", "ai kêu" thì hiện luật này, và các từ đặt giới hạn cũng vậy
  (`statement_timeout`, `lock_timeout`, giới hạn chờ rỗi, `CONNECTION LIMIT`, giới hạn thời gian), cả các từ nói về tối ưu hay
  hiệu năng; phần còn lại là phán đoán.
- Cửa hành động (`gate.json › prompt.act`): lời gọi công cụ của chính agent đặt một giới hạn như vậy bị chặn tới khi luật này được đọc trọn
  kể từ lần nén ngữ cảnh gần nhất (`Rule_Gate_59_ReadFirst` Do 6). Bị bắt: `ALTER ROLE` · `ALTER USER` · `ALTER DATABASE` · `ALTER SYSTEM`
  đi kèm `SET statement_timeout` hay một giới hạn thời gian khác, `CONNECTION LIMIT`, `-ExecutionTimeLimit` của task chạy theo
  lịch, trong lệnh shell, heredoc hay file đang ghi. Lệnh `SET` cho một câu truy vấn lẻ của chính agent không bị bắt (Do 4).
- Do 1, 2, 5, 6, 7; judgment: cái gì nằm ngoài yêu cầu, yêu cầu rộng tới đâu, cái gì được bảo cắt và động từ có phải là xác minh không, đọc từ lời người dùng.
- Do 8, 9, 10; judgment: lời yêu cầu được hiểu thế nào, câu hỏi có được trả lời trước và trọn không, và có mục nào bị bỏ không, đọc từ lời người dùng và câu trả lời.
- Do 3; no duty: câu này liệt kê thứ luật không áp.

## Liên kết
- Liên quan: `Rule_Keys_08_ClarifyFirst` — hỏi khi phạm vi chưa rõ
- Liên quan: `Rule_Keys_81_FollowExistingPattern` — nêu vấn đề của khuôn cũ, không tự đổi
