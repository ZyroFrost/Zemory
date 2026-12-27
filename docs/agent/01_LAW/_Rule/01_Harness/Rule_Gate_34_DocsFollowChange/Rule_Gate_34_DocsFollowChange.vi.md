---
version: 12
lang: vi
---
# Rule_Gate_34_DocsFollowChange — Tài liệu đổi trong cùng lần thay đổi với thứ nó mô tả

## Luật là gì
Khi một thứ thay đổi, mọi tài liệu mô tả nó đổi trong cùng lần thay đổi đó. Tài liệu sai nguy hơn tài liệu thiếu, vì người đọc
tin nó.

## Khi nào áp
- Một thay đổi đụng tới thứ có tài liệu mô tả: mã, báo cáo, task, cấu trúc, thiết kế, hướng dẫn hiện trong sản phẩm.

## Phải làm gì
1. Trong cùng thay đổi, sửa mọi tài liệu mô tả thứ đó: plan khi đổi thiết kế, `05_CHANGES` khi thay đổi đã được xác nhận,
   `04_TODO` theo `Rule_Gate_38_TodoDoor`, trang hướng dẫn hiện cho người dùng trong sản phẩm.
2. Sửa thẳng file `.md`, đúng file, đúng vai; chỉ mục tìm kiếm (nếu có) dựng lại từ file, không bao giờ ghi ngược vào file.
3. Bản harness chép về repo không phải tài liệu repo được sửa: đổi luật, slot hay skill đi theo `Rule_Gate_83_HarnessFromStore`.
4. Cuối phiên: đi qua bảng soát trong `Skill_Harness_SessionClose`.
5. Một điểm vừa chốt hoặc vừa bác trong lượt được ghi vào plan liên quan ngay trong lượt đó; hướng bị bác giữ lại thành "đã bác —
   đừng đề xuất lại" kèm lý do.

## Ví dụ
- Tình huống: app báo cáo có trang "Hướng dẫn" liệt kê các loại cảnh báo; agent vừa gỡ một loại trong mã.
- ✗ Sai: chỉ sửa mã; trang hướng dẫn vẫn ghi "9 loại", người dùng đi tìm loại đã không còn và nghĩ app lỗi.
- ✓ Đúng: cùng lần sửa đó cập nhật trang hướng dẫn; ghi changelog khi thay đổi đã được xác nhận (Do 1).

## Máy kiểm
- conform báo đỏ cây thư mục lệch cấu trúc đã ráp của repo; các ý khác là phán đoán.
- Guard chặn ghi vào bản harness của repo (luật, slot, skill trong `docs/agent/`) khi chưa có cờ của `Rule_Gate_79_HarnessEdit` (Do 3).
- Hook của guard `hook.cjs`: Write hay Edit vào file do máy dựng (dòng chú thích `zemory:generated` ở đầu: mục lục cấu trúc, mục lục
  skill) thì bị chặn; sửa nguồn của nó rồi `zemory sync` viết lại (Do 2).
- Do 1, 4, 5; judgment: mọi tài liệu mô tả thay đổi đã cập nhật chưa, đã đi hết danh sách cuối phiên chưa và điểm đã chốt có ghi vào plan của nó chưa, đọc từ thay đổi.

## Liên kết
- Thi hành: `Skill_Harness_SessionClose` — bảng soát cuối phiên
- Liên quan: `Rule_Gate_38_TodoDoor` — sổ việc
- Liên quan: `Rule_Gate_83_HarnessFromStore` — bản harness không sửa trong repo
