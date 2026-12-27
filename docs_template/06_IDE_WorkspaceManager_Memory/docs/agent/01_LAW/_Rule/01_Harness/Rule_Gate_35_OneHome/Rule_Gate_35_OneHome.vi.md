---
version: 18
lang: vi
---
# Rule_Gate_35_OneHome — Mỗi thứ một nhà

## Luật là gì
Mỗi thứ chỉ tồn tại một lần: một bản cho một nội dung, một tên cho một khái niệm, một màn cho một chức năng, một câu truy vấn có
tên cho một cách tính. Mọi chỗ khác trỏ về đó.

## Khi nào áp
- Thêm bất cứ thứ gì: file, tên, màn hình, câu truy vấn, đoạn văn.
- Thấy cùng một thứ ở hai nơi.

## Phải làm gì
1. Tìm cái đã có trước; có thì dùng lại. Không có ⇒ thêm một bản ở đúng nhà. Thấy bản trùng ⇒ đề xuất dọn.
2. Tên: một khái niệm một tên, xuyên suốt mã, dữ liệu, tài liệu, bản giao. Tên nghiệp vụ ánh xạ sang định danh ở chỗ riêng của
   repo cho việc đó (khung hiến pháp `Cons_Gate_12_SourceOfTruth`). Đổi tên ⇒ đổi một lượt cả mã lẫn dữ liệu đã lưu, rồi tìm tên cũ.
3. Một mã chỉ duy nhất trong một đơn vị (số chứng từ mỗi cửa hàng tự đánh) không phải khoá của cả hệ: join theo riêng nó là nhân
   dòng chéo đơn vị. Thêm đơn vị vào khoá, hoặc đặt tên cho khoá đã ghép.
4. Tên do hệ khác đặt (bảng, cột, file nguồn của họ) giữ nguyên; luật này áp cho thứ repo tự đặt tên: measure, cột của bản giao,
   tên case, tên slot.
5. Nội dung: mỗi nội dung sống ở một file đúng vai; chỗ khác dẫn link kèm số hiệu, không chép lại.
6. Màn hình: một chức năng một màn (hoặc trang báo cáo) cộng bộ lọc. Bộ lọc chỉ chọn dòng, không đổi cách tính; cách tính mới ⇒
   màn riêng.
7. Truy vấn (SQL · DAX · M): mỗi câu có tên, nằm trong bộ câu truy vấn của repo (một slot cấu trúc), gọi theo tên, không viết tại
   chỗ. Repo có câu viết tại chỗ từ trước thì chỉ được giảm số đó. Muốn giữ một câu mới viết tại chỗ thì hỏi người dùng trước: được
   đồng ý thì tạo cờ dùng một lần `.allow-one-home`, cờ này cho đúng lần ghi đó qua.
8. Không dựng sổ hay manifest lặp lại điều tên thư mục đã nói: thư mục là nguồn duy nhất.
9. Một việc có nhiều cách làm thì giữ MỘT cách chạy được ở mọi hoàn cảnh; các cách còn lại gỡ hẳn — mã, chữ ở cả hai từ điển, test,
   và dữ liệu chúng đã ghi ra ngoài. Cơ chế tự chạy và không bắt ai chọn không tính là cách thứ hai.

## Ví dụ
- Tình huống: app đối soát có màn "Chi tiết hóa đơn"; cần thêm màn xem hóa đơn theo giờ.
- ✗ Sai: vẽ bảng mới với truy vấn riêng; vài tuần sau hai bảng đếm "hóa đơn chưa ký" ra hai số khác nhau cho cùng cửa hàng, cùng
  ngày.
- ✓ Đúng: dùng lại bảng cũ, thêm bộ lọc theo giờ; cách tính giữ nguyên, truy vấn gọi theo tên từ bộ câu truy vấn.

## Máy kiểm
- Hook chặn câu SQL mới viết tại chỗ khi repo khai bộ câu truy vấn - chuỗi trong `.prepare()`, chuỗi đọc ra là SQL trong `.exec()` ·
  `.all()` · `.get()` · `.run()` · `.query()` · `.execute()` · `.raw()`, hay chuỗi như vậy cất vào biến rồi đưa cho một trong các
  hàm đó; lời người dùng gỡ chặn bằng cờ dùng một lần `.allow-one-home`. Các ý khác là phán đoán (Do 7).
- Do 1-3, 5, 6, 8, 9; judgment: thứ đó đã có chưa, một khái niệm có giữ một tên không, một khoá có đúng cho cả hệ thống không, một đoạn có bị chép không, một màn hình có lặp chức năng không, một sổ có lặp tên thư mục không, hay còn hai cách làm, đọc từ cả repo; không lệnh gọi công cụ nào cho thấy.
- Do 4; no duty: câu này liệt kê tên luật không áp.

## Liên kết
- Liên quan: `Cons_Gate_12_SourceOfTruth` — nơi repo định nghĩa tên nghiệp vụ
- Liên quan: `Rule_Gate_85_ProposeChecked` — dò trước khi thêm phần
- Thi hành: `Skill_App_AssetsPull` — một nguồn cho logo, icon, màu dùng chung, chép vào từng repo
