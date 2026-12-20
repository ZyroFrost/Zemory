---
version: 18
lang: vi
---

# upload — đẩy / publish sản phẩm lên đích

> Kích hoạt: deliverable đã xong → đưa lên đích (workspace BI · Drive · SharePoint · thư mục chung).
> Xem `Scripts_128_Scripts` — KÉO / ĐIỀN / UPLOAD file.
>
> ⚠️ Đây là thao tác **khó đảo ngược**. Đẩy đè lên bản đang chạy giống như `git push` — phải được
> cho phép rõ ràng khi đích là môi trường thật/production.

## Quy trình

1. **XÁC NHẬN ĐÍCH VÀ PHẠM VI TRƯỚC KHI ĐẨY.** Nêu rõ: đẩy file nào, lên đâu, đè lên cái gì. Chờ gật.
2. **Giữ bản hiện tại vào `attic/`** trước khi đè — để rollback được (đối xứng "backup deploy 2
   chiều" của app).
3. Chạy script publish trong **`scripts/`** (pbi-tools / PowerShell / API). Đích và credential lấy từ
   **`config/`** hoặc `.env`, **KHÔNG hardcode**.
4. **Verify ở đích**: mở lại bản vừa đẩy, kiểm vài số mốc. Đẩy xong mà không mở ra nhìn thì chưa gọi
   là xong.
5. **Ghi lần publish** vào `05_CHANGES.md` — sau khi được duyệt.
- Đổi tên file SharePoint: Graph `PATCH /drives/{d}/items/{id}` với `{"name": ...}` giữ id, link và lịch sử phiên bản; không xoá rồi tải lại. Chuyển sang site khác ⇒ giữ bản cũ ở dạng chỉ đọc, không xoá.
- Lượt giao in cảnh báo số liệu (WARN) thì dừng ở bước chạy thử: nêu số, hỏi gửi hay chờ.

## Một kỳ, một file

- Deliverable của một kỳ đè lên bản của kỳ đó; không bao giờ đặt thêm file thứ hai bên cạnh. Lỡ tạo tên sai thì xoá bản thừa.
- Tên theo mẫu của file gốc trong cùng thư mục (ngày · loại · kỳ); không bao giờ tự đặt tên.
- "File chuẩn chưa?" trả lời bằng đúng ba phép kiểm, mỗi phép kèm số, rồi dừng: nguồn đã lên · lấy đủ từ cơ sở dữ liệu (chạy lại
  truy vấn và so từng ô; so với file chính bước kéo sinh ra thì không chứng minh gì) · công thức đúng và đã có giá trị. Thứ khác
  thấy dọc đường là một dòng trong `spec.md` của task, không thành mục mới.

## Publish đè một item trên Power BI Service

- Trước khi đổi tên hay publish đè một item, mở *View item lineage* của nó. Report mỏng nối vào một semantic model bám theo ID
  của model: publish đè model làm report mỏng mất các bảng nó dùng ("Something's wrong with one or more fields"). Có report mỏng
  bám vào ⇒ không publish đè model; publish bản mới thành item riêng.
- Item do tài khoản khác cấu hình thì trang gateway chỉ đọc và báo không có gateway ⇒ *Take over* semantic model trước, rồi map
  nguồn vào gateway dùng chung của vùng.
- Không nối nguồn qua kết nối chế độ cá nhân (personal mode): nó chạy trên máy của một người, máy đó tắt là refresh hỏng.
- Report mỏng cần trỏ sang model đã publish lại thành item mới: mở nó trong Desktop · Transform data · Data source settings ·
  Change · chọn model mới · publish thay đúng tên. Không cần refresh.

## Cấm

- Đẩy khi chưa xác nhận đích.
- Đè bản đang chạy mà không sao lưu vào `attic/`.
- Coi lệnh "ghi changelog" hay câu "xong rồi" là đã cho phép publish. **Ghi sổ ≠ publish.**
