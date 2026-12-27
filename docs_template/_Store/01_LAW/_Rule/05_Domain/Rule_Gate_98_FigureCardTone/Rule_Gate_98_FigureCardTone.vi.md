---
version: 9
lang: vi
---
# Rule_Gate_98_FigureCardTone — Thẻ chỉ số mặc nền thẻ gốc của khung; tông của nó nằm ở biểu tượng

## Luật là gì
Trên trang báo cáo của app kiểu Sneat hay Glass, thẻ chỉ số (`.kpi-card` trong một hàng thẻ) do khung tô nền, như mọi thẻ
khác: kính, hoặc nền đặc khi bật chế độ nền đặc. App không tô nền, vạch hay viền màu nào lên nó. Tông của thẻ (một ô màu của
theme) chỉ tô biểu tượng (`bg-label-<ô>` trên biểu tượng); con số giữ màu chữ; dòng chênh lệch mang màu theo nghĩa của chênh
lệch (tốt, xấu, đứng yên).

## Khi nào áp
- Viết hay sửa một luật style (`.css` · `.scss` · `.less`) có selector kết thúc ở thẻ chỉ số (`.kpi-card`, thẻ có
  `[data-tone]`) trong repo mà `frontend/config/ui.json` khai kiểu Sneat, Glass hay SneatGlass.
- Thêm một thẻ chỉ số vào trang báo cáo của repo như vậy.

## Phải làm gì
1. Thẻ không mang `data-tone`; tông đặt ở biểu tượng: `<span class="avatar-initial bg-label-<ô>">`.
2. Không style nào của app đặt nền cho thẻ, cũng không đặt viền màu, outline hay cạnh bóng trong lên nó. Viền màu có sẵn thì
   phải gỡ.
3. Con số giữ màu chữ; màu trên thẻ chỉ là của biểu tượng, và của dòng chênh lệch theo nghĩa của nó.

## Ví dụ
- Tình huống: tám thẻ chỉ số của một bảng doanh số, mỗi thẻ tô một màu pastel khác nhau.
- ✗ Sai: `.kpi-card[data-tone] { background: linear-gradient(160deg, color-mix(in srgb, var(--kpi-c) 34%, transparent), …); }` -
  tám màu không mang nghĩa gì, trang trông như tấm vải chắp vá.
- ✓ Đúng: không có luật nền nào cho `.kpi-card`; `<span class="avatar-initial bg-label-success">` ở biểu tượng của thẻ; khung
  tô thẻ như các thẻ xung quanh.

## Máy kiểm
- Hook chặn lần ghi vào file style mà thêm, dưới selector kết thúc ở thẻ chỉ số, bất kỳ khai báo `background` /
  `background-color` / `background-image` nào, viền màu ở một cạnh, bóng trong dọc một cạnh (`inset 4px 0 0 …`), hay cả viền
  hoặc outline mang màu của tông (`var(--tone…)`, `var(--kpi-c…)`); luật lồng được đọc với các cha ghép lại. Qua: luật cho phần
  bên trong thẻ (tiêu đề, con số, dòng chênh lệch, biểu tượng) · hover · viền đặt `0` / `none` · repo kiểu khác · khai báo đã có sẵn (hook chỉ xét phần mà lần ghi thêm vào; nền hay viền màu mà một khai báo cũ vẫn đặt lên thẻ thì vẫn phạm Do 2).
  Hook hỏng thì cho lần ghi qua (Do 2).
- Hook của guard `hook_markup.cjs`: mã giao diện mới đặt `data-tone` lên phần tử `kpi-card` thì bị chặn (Do 1); luật style mới đặt
  `color` cho con số (`.kpi-main` · `.kpi-value`) khác màu chữ thì bị chặn; dòng chênh lệch giữ màu theo nghĩa (Do 3).
- Những gì hook không thấy (style viết thẳng trong thẻ, thẻ do script vẽ) thì luật chung `rp-card-tone` của
  `scripts/report_layout_check.mjs` (skill app-report) bắt trên trang đã vẽ: thẻ chỉ số có nền khác nền thẻ của khung thì hỏng.

## Liên kết
- Thi hành: `Skill_App_Report` — thẻ chỉ số của trang báo cáo
- Liên quan: `Rule_Gate_97_BarOneSize` — luật style của kiểu bị khoá bằng hook
