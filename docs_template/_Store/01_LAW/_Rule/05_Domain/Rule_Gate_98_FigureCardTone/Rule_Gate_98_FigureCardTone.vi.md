---
version: 4
lang: vi
---
# Rule_Gate_98_FigureCardTone — Thẻ chỉ số mặc nền pha màu theo tông của nó

## Luật là gì
Trên trang báo cáo của app kiểu Sneat hay Glass, mọi thẻ chỉ số (`.kpi-card` trong một hàng thẻ) mang một tông (`data-tone`,
một ô màu của theme, thẻ thứ *i* → ô *i*) và được tô bằng nó: màu pastel - màu của ô ở độ trong thấp (`--tone-bg`) - chữ màu
chữ, biểu tượng màu đầy của ô. Không bao giờ để kính trần của khung, không bao giờ nền trắng, không bao giờ chỉ thể hiện tông
bằng một vạch hay viền ở một cạnh.

## Khi nào áp
- Viết hay sửa một luật style (`.css` · `.scss` · `.less`) có selector kết thúc ở thẻ chỉ số (`.kpi-card`, thẻ có
  `[data-tone]`) trong repo mà `frontend/config/ui.json` khai kiểu Sneat hay Glass.
- Thêm một thẻ chỉ số vào trang báo cáo.

## Phải làm gì
1. Thẻ mang `data-tone="<ô>"`; style của nó lấy `background: var(--tone-bg)` (hoặc màu của ô pha nhạt thành pastel), ở cả hai
   theme.
2. Tông không bao giờ là một cạnh: không vạch `border-left` / `border-top`, không chỉ một viền có màu.
3. Khung giữ nền của thẻ có `data-tone` (kính của khung chỉ phủ thẻ không có nó); app không bao giờ tăng độ nặng selector để
   giành lại.

## Ví dụ
- Tình huống: các thẻ của một bảng doanh số được làm "nhẹ" hơn bằng một vạch màu bên trái.
- ✗ Sai: `.kpi-card { background: transparent; border-left: 4px solid var(--tone); }` - thẻ trông như kính của trang, tông
  của nó chỉ là một vạch mảnh.
- ✓ Đúng: `.kpi-card[data-tone] { background: var(--tone-bg); }`, màu của ô ở độ trong thấp; con số màu chữ, biểu tượng màu
  của ô.

## Máy kiểm
- Hook chặn lần ghi vào file style mà thêm, dưới selector kết thúc ở thẻ chỉ số, nền none, trong suốt, trắng (`#fff`,
  `rgb(255, 255, 255 …)`, `rgb(255 255 255 / …)`, `hsl(0 0% 100%)`) hay kính trần (`var(--g-glass…)`), viền màu ở một cạnh,
  bóng trong dọc một cạnh (`inset 4px 0 0 …`), hay cả viền hoặc outline mang màu của tông (`var(--tone…)`); luật lồng được đọc
  với các cha ghép lại. Qua: nền pha màu (`var(--tone-bg)`, `rgba()` của một màu, `color-mix()`) · luật cho phần bên trong thẻ
  (tiêu đề, con số, dòng %, biểu tượng) · hover · viền đặt `0` / `none` · repo kiểu khác · khai báo đã có sẵn. Hook hỏng thì
  cho lần ghi qua.
- Những gì hook không thấy (style viết thẳng trong thẻ, thẻ do script vẽ, kính riêng của khung) thì luật chung `rp-card-tone`
  của `scripts/report_layout_check.mjs` (skill app-report) bắt trên trang đã vẽ: nó chạy trên mọi trang báo cáo trong phép thử
  trình duyệt của repo và đánh hỏng thẻ chỉ số không có tông hay không có nền pha màu.

## Links · Liên kết
- Implements · Thi hành: `Skill_App_Report` — the figure cards of a report page · thẻ chỉ số của trang báo cáo
- Related · Liên quan: `Rule_Gate_97_BarOneSize` — a style rule of the kind locked by a hook · luật style của kiểu bị khoá bằng hook
