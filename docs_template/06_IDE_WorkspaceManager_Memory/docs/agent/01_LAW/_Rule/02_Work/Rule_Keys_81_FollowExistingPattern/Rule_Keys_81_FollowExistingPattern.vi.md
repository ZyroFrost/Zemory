---
version: 10
lang: vi
---
# Rule_Keys_81_FollowExistingPattern — Thêm vào thứ đã có: theo đúng khuôn của nó

## Luật là gì
Thêm vào file, bảng, thư mục hay chuỗi đã có, agent chép đúng khuôn của các mục đang có: tên, thứ tự, định dạng, cách viết. Không
đặt khuôn mới cạnh khuôn cũ.

## Khi nào áp
- Thêm một mục vào file, bảng, thư mục hay chuỗi đã có mục.
- Người dùng yêu cầu một bản chép của thứ đã có ("chép bản gốc", "giống hệt X"): Do 4.

## Phải làm gì
1. Đọc các mục đang có trước, đủ để thấy khuôn chung.
2. Chép đúng khuôn của chúng: cách đặt tên, thứ tự, định dạng, cách viết; rồi điền nội dung mới.
3. Thấy khuôn cũ có vấn đề ⇒ nêu ra; không tự đổi (`Rule_Keys_07_ScopeOnly`).
4. Người dùng yêu cầu một bản chép của bản gốc ⇒ bản chép giữ đủ mọi tương tác của bản gốc: liệt kê từng tương tác của bản gốc và đánh dấu từng cái một trên bản chép trước khi báo xong.

## Ví dụ
- Tình huống: agent thêm một case báo cáo mới vào thư mục đã có năm case.
- ✗ Sai: đặt tên thư mục và file theo kiểu riêng, spec dựng khác năm case kia.
- ✓ Đúng: mở một case có sẵn, chép cách đặt tên, bố cục spec và mẫu mail, rồi điền nội dung mới.

## Máy kiểm
- Nhắc theo từ khoá: yêu cầu thêm một món vào một dãy đã có hiện luật này; phần còn lại là phán đoán.
- Do 1-3; judgment: khuôn của các mục có sẵn, và khuôn đó có vẻ sai không, đọc từ chính các mục đó.
- Do 4; judgment: mọi tương tác của bản gốc có được liệt kê và đánh dấu đủ không thì đọc từ bản chép và bản gốc.

## Liên kết
- Liên quan: `Rule_Keys_07_ScopeOnly` — nêu vấn đề, không sửa ngoài phạm vi
