---
version: 11
lang: vi
---
# Rule_Keys_80_SharedChangeImpact — Sửa thứ dùng chung: nêu tên và xử đủ mọi nơi đang dùng nó

## Luật là gì
Trước khi sửa một thứ dùng chung, agent liệt kê mọi nơi đang dùng nó và tác động lên từng nơi, rồi xử đủ tất cả. Sửa một nơi dùng
mà bỏ các nơi khác cùng nguồn là lỗi.

## Khi nào áp
- Sắp sửa một thứ dùng chung: nguồn dữ liệu, bảng, câu truy vấn, hàm, thành phần giao diện, cấu hình, mẫu.
  Chưa tra nơi nào dùng nó ⇒ coi là thứ dùng chung.
- Một nguồn đổ vào nhiều nhánh (file, bảng, model).

## Phải làm gì
1. Liệt kê mọi nơi đang dùng và tác động lên từng nơi, trước khi sửa. Đề xuất sửa phải kèm danh sách đó. Với một file code, danh
   sách bắt đầu từ graph code, một lần gọi thay cho nhiều vòng grep: `graph_impact` (MCP của zemory, trả từ graph đã lưu) hoặc
   `zemory graph impact <file>`: file import nó, file import gián tiếp, có phải hub không.
2. Xử đủ mọi nơi trong danh sách. Một nguồn đổ vào nhiều nhánh: ghi một nhánh mà còn nhánh chưa đổ ⇒ việc chưa xong, dù nhánh
   vừa ghi đúng.
3. Nhiều nơi dùng chung một file: sửa file một lần là đủ, nhưng mỗi dataset / model vẫn phải làm mới riêng.
4. Không liệt kê được đủ ⇒ nói rõ phần nào chưa dò được, trước khi sửa.
5. Vá xong một cơ chế hỏng ⇒ đọc mọi chỗ gọi cùng lớp đó và hỏi chỗ đó có cùng điều kiện hỏng không; dừng ở chỗ vừa cháy là để lại
   đúng lỗi đó ở đường bên cạnh.
6. Viết lại một bề mặt ⇒ đổi neo test trong cùng thay đổi. Với mỗi test hỏi cái gì làm nó đỏ; test không đỏ được thì viết lại kèm
   dữ liệu mẫu buộc nó đỏ.

## Ví dụ
- Tình huống: một bảng nguồn nuôi ba báo cáo; agent được giao đổi cách tính một cột cho báo cáo A.
- ✗ Sai: sửa cột trong bảng nguồn cho khớp báo cáo A; hai báo cáo kia lặng lẽ đổi số.
- ✓ Đúng: liệt kê ba báo cáo đang dùng cột đó và số sẽ đổi ra sao ở từng báo cáo, trình rồi mới sửa; nếu chỉ A cần cách tính mới
  thì tách cột riêng cho A.

## Máy kiểm
- Nhắc theo từ khoá: yêu cầu đổi một cột, bảng, câu truy vấn hay component dùng chung hiện luật này. Phán đoán; có zemory thì `graph_impact` / `zemory graph impact` tra code đang dùng một file. Phần harness có danh sách riêng: `zemory impact <phần>`
  (`Rule_Gate_83_HarnessFromStore`).
- Do 1-6; judgment: danh sách nơi dùng có đủ không và mỗi nơi đã được xử lý chưa, đọc từ đề xuất và thay đổi; nơi có zemory thì `graph_impact` đưa ra danh sách.

## Liên kết
- Liên quan: `Rule_Gate_83_HarnessFromStore` — tác động của một phần harness lên các repo
- Liên quan: `Rule_Gate_35_OneHome` — một nguồn, nhiều nơi dùng
