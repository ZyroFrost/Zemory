---
version: 8
lang: vi
---
# Rule_Gate_97_BarOneSize — Mọi điều khiển trên thanh trang cùng một cỡ của thanh

## Luật là gì
Trong app kiểu Sneat-Glass, mọi điều khiển trên thanh trang cao MỘT cỡ: công cụ riêng của trang (nút thêm và dấu "+" của nó),
mọi bộ lọc ghim trên thanh, nút lọc, ô lọc và nút đổi kiểu xem. Cỡ đó là `--tool-h` (38 px), đặt một lần trên `.page-toolbar`;
nút chỉ có biểu tượng là hình vuông cạnh bằng cỡ đó. Không luật style nào cho một điều khiển của thanh cỡ riêng.

## Khi nào áp
- Viết hay sửa một luật style (`.css` · `.scss` · `.less`) có selector chỉ một điều khiển của thanh trang, trong repo mà
  `frontend/config/ui.json` khai kiểu Sneat.
- Thêm một công cụ, một bộ lọc hay một nút lên thanh trang.

## Phải làm gì
1. Điều khiển của thanh lấy `height: var(--tool-h)`; nút chỉ có biểu tượng lấy thêm `width: var(--tool-h)`. Không bao giờ viết chiều cao này hay chiều rộng này thành một
   con số (`34px`, `2.5rem`).
2. Muốn đổi cỡ thanh thì đổi `--tool-h` trên `.page-toolbar` - mọi điều khiển theo.
3. Luật này không đặt bề rộng cho ô nhập (ô lọc, bộ lọc ghim co lại cùng các bộ lọc khác); chỉ chiều cao là của thanh.

## Ví dụ
- Tình huống: các bộ lọc ghim trên thanh được cho thấp hơn để trông nhẹ hơn.
- ✗ Sai: `.filter-row .form-select { height: 34px; }` - dấu "+" và nút lọc vẫn 38 px, hàng bị lệch.
- ✓ Đúng: `.filter-row .form-select { height: var(--tool-h); }`; muốn nhẹ hơn thì đổi phần nền, không bao giờ đổi cỡ.

## Máy kiểm
- Hook chặn lần ghi vào file style mà thêm, dưới selector của một điều khiển trên thanh trang, chiều cao (hay chiều rộng với nút: hook không phân biệt được nút chỉ có biểu tượng với nút có chữ nên chặn cả hai)
  là một con số `px` · `rem` · `em` thay vì `var(--tool-h)`. Qua: `var(--tool-h)` và `calc()` của nó · danh sách hay popover do điều khiển mở ra,
  biểu tượng hay dấu bên trong điều khiển · bề rộng của ô nhập · repo không phải kiểu Sneat · khai báo đã có sẵn. Luật lồng
  (SCSS, Less, CSS lồng với `&`) được đọc với các cha ghép lại. Hook hỏng thì cho lần ghi qua (Do 1).
- Những gì hook không thấy (style viết thẳng trong thẻ, cỡ do script đặt, luật của bộ kit) thì luật chung `bar-one-size` của
  `scripts/sneat_glass_check.mjs` (skill app-sneat-glass) bắt trên trang đã vẽ: nó chạy trên mọi trang trong phép thử trình duyệt
  của repo và trong lần kiểm thật, và đánh hỏng điều khiển vẽ lệch `--tool-h` quá 1 px hay nút chỉ có biểu tượng mà không vuông.
- Do 2; judgment: đổi cỡ thanh ở chỗ nào, đọc từ file style; hook của Do 1 chặn control được đặt bằng số.
- Do 3; no duty: câu này nói luật không đặt bề rộng cho ô nhập.
- Do 3; no duty: câu này nói kích thước nào để ô nhập tự quyết.

## Liên kết
- Thi hành: `Skill_App_SneatGlass` — thanh trang và luật chung của nó
- Liên quan: `Rule_Keys_90_AppFamilyContract` — khung do repo quản hệ dựng một lần
