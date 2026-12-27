---
version: 18
lang: vi
---
# Rule_Gate_78_ScreenSizes — Mọi app dựng cho một danh sách cỡ màn và được kiểm trên đó

## Luật là gì
Các app của một hệ dùng chung một danh sách cỡ màn (skill app-screens, `scripts/screens.mjs`): 24 cỡ từ màn 21:9 và màn 4:3 tới
điện thoại gập và điện thoại xoay ngang, mỗi cỡ có kích thước, tỉ lệ và vùng trang mà trình duyệt chừa lại. Trang phải giữ được
trên mọi cỡ của danh sách; CÁCH bố cục theo cửa sổ thuộc kiểu giao diện (khung Sneat: khung 1920 × 1080 co theo cửa sổ, skill
app-sneat §7). Bộ kiểm trình duyệt đo các cỡ bắt buộc - mọi tỉ lệ của danh sách, cả nằm ngang lẫn dựng đứng, 16 cỡ - và có thể đo
thêm các cỡ còn lại. Bộ kiểm không bao giờ đo một danh sách cỡ của riêng nó: các danh sách riêng lệch dần giữa các app, và cỡ màn
không ai ghi chính là chỗ vỡ.

## Khi nào áp
- Viết hay sửa code đặt cỡ trang trình duyệt (`setDeviceMetricsOverride`, viewport, `--widths`).
- Chạy deploy của một app mang khung.
- Dựng bố cục phụ thuộc cửa sổ: co giãn, điểm gãy, trang toàn màn.

## Phải làm gì
1. Lấy cỡ từ danh sách: `import {REQUIRED_SCREENS, metricsOf} from './screens.mjs'`, vùng trang của mỗi cỡ làm cỡ trang,
   `mobile` cho điện thoại. Bộ kiểm còn thời gian có thể lấy đủ `SCREENS`.
2. Danh sách thiếu một cỡ ⇒ thêm vào danh sách trên HS (harness store, sửa theo `Rule_Gate_83_HarnessFromStore`; skill app-screens, version + 1) để mọi app cùng nhận - là cỡ tuỳ
   chọn, trừ khi mọi app đều phải đo; cỡ bắt buộc chỉ đổi khi quyết cho mọi app.
3. Bố cục trang theo luật của kiểu (khung Sneat: `layoutOf`, skill app-sneat §7) và giữ §3 của skill app-screens trên mọi cỡ: không cắt, không đè, không
   cuộn ngang, chữ hiện ra màn từ 12 px trở lên.

## Ví dụ
- Tình huống: bộ kiểm trình duyệt của một app bán hàng chỉ vẽ trang ở 1440 × 900 và 390 × 844.
- ✗ Sai: giữ hai cỡ đó; laptop 1366 × 768 của quản lý cửa hàng cắt mất thanh lọc, màn 21:9 kéo giãn các thẻ, không bộ kiểm nào
  thấy.
- ✓ Đúng: bộ kiểm import `REQUIRED_SCREENS` và vẽ mọi trang trên 16 cỡ bắt buộc; thanh lọc bị cắt hiện đỏ ở D10 trước khi
  bản được gọi là đạt.

## Máy kiểm
- Hook chặn một lần Write hay Edit trong repo app (có `frontend/config/shell.json`, hoặc `frontend/shell/` của khung) thêm vào
  code (chú thích không tính) một dòng đặt cỡ trang trình duyệt bằng số - `setDeviceMetricsOverride`, `setViewport`,
  `--window-size`, `defaultViewport`, `--widths`, `widths: [...]`, `set_window_size`, `resizeTo` - hay các cỡ đặt tách khỏi lệnh
  đặt cỡ đó trong cùng file (`[[1440, 900], …]`, `width: 1440`, `1440x900`) - vào một file không lấy danh sách (`screens.mjs`,
  `REQUIRED_SCREENS`, `SCREENS`). Các script dùng chung (`screens`, `sneat_glass_check`, `report_layout_check`, `ui_check`) và
  các thư mục harness không bị đọc (Do 1).
- Chạy deploy của một app mà bộ kiểm trình duyệt (những gì script deploy chạy, sâu ba tầng, đọc xuyên tới bộ chạy chung của hệ trong `frontend/test/` của repo khung cạnh repo) không lấy danh sách, hoặc truyền
  `--widths`, bị chặn một lần mỗi phiên như lời nhắc; chạy lại đúng lệnh đó thì qua, nên deploy không phải chờ: các app chuyển dần sang danh sách, và việc chuyển bộ kiểm của app này sang danh sách vẫn còn nợ (Do 1). `zemory
  conform` (`rule-conform`, chỉ báo) nêu mọi script deploy như vậy theo hiện trạng repo (Do 1).
- Hook lỗi thì cho qua.
- Lúc commit, hook soi lại mọi file mã mà commit đó đổi, dòng do ai viết cũng vậy - lệnh shell, script, phiên của repo khác, hay
  người - và chỉ nhắc điều nó thấy: commit vẫn đi tiếp. File chỉ dời chỗ, hoặc do HS đặt vào, thì không xét.
- Do 2, 3; judgment: thêm một cỡ vào danh sách trên HS là sửa một skill, còn bố cục trang theo kiểu của nó do các phép đo trình duyệt của kiểu đó ở từng app đo; hook chỉ thấy cỡ trang đặt bằng số trong một file không lấy danh sách.

## Liên kết
- Thi hành: `Skill_App_Screens` — danh sách cỡ màn và bộ kiểm trình duyệt
- Thi hành: `Skill_App_Sneat` — bố cục của khung Sneat theo cửa sổ (§7)
- Liên quan: `Rule_Gate_76_DeployChecksFrame` — deploy chạy bộ kiểm của khung
- Liên quan: `Skill_App_Base` — lớp điện thoại và bộ đo
