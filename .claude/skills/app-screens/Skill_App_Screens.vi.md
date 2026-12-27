---
version: 10
lang: vi
---

# app-screens — một danh sách cỡ màn hình cho mọi app

> Thi hành `Rule_Gate_78_ScreenSizes`. Danh sách nằm ở `scripts/screens.mjs`, được cài vào mọi repo app; trang này nói lại bằng
> lời. Một cỡ màn mà trang cần nhưng danh sách chưa có thì thêm vào danh sách trên HS (version + 1) để mọi app cùng nhận -
> không bao giờ viết riêng trong một app hay một bộ kiểm.

## 1. Các cỡ màn

| Mã | Màn hình | Cỡ màn (px CSS) | Tỉ lệ | Vùng trang (view) | Bắt buộc |
|---|---|---|---|---|---|
| D1 | Màn FHD 100 % | 1920 × 1080 | 16:9 | 1920 × 950 | |
| D2 | Laptop FHD 125 % (laptop văn phòng phổ biến nhất) | 1536 × 864 | 16:9 | 1536 × 730 | ✓ |
| D3 | Laptop FHD 150 % | 1280 × 720 | 16:9 | 1280 × 590 | |
| D4 | Laptop HD | 1366 × 768 | 16:9 | 1366 × 640 | |
| D5 | Laptop 16:10 | 1440 × 900 | 16:10 | 1440 × 770 | ✓ |
| D6 | MacBook 14 inch | 1512 × 982 | 3:2 | 1512 × 900 | ✓ |
| D7 | Màn QHD 100 % | 2560 × 1440 | 16:9 | 2560 × 1310 | |
| D8 | Màn siêu rộng FHD | 2560 × 1080 | 21:9 | 2560 × 950 | |
| D9 | Màn siêu rộng QHD | 3440 × 1440 | 21:9 | 3440 × 1310 | ✓ |
| D10 | Màn 4:3 | 1024 × 768 | 4:3 | 1024 × 640 | ✓ |
| D11 | Màn 4:3 (1600 × 1200 để 125 %) | 1280 × 960 | 4:3 | 1280 × 830 | |
| D2r | Màn 16:9 dựng đứng | 864 × 1536 | 9:16 | 864 × 1406 | ✓ |
| D5r | Màn 16:10 dựng đứng | 900 × 1440 | 10:16 | 900 × 1310 | ✓ |
| D6r | Màn 3:2 dựng đứng | 982 × 1512 | 2:3 | 982 × 1430 | ✓ |
| D9r | Màn 21:9 dựng đứng | 1440 × 3440 | 9:21 | 1440 × 3310 | ✓ |
| D10r | Màn 4:3 dựng đứng | 768 × 1024 | 3:4 | 768 × 894 | ✓ |
| T1 | Tablet ngang | 1180 × 820 | 10:7 | 1180 × 760 | ✓ |
| T2 | Tablet dọc | 820 × 1180 | 7:10 | 820 × 1110 | ✓ |
| P1 | Điện thoại (iPhone 12-16) | 390 × 844 | 9:19.5 | 390 × 664 | ✓ |
| P2 | Điện thoại (Android phổ biến) | 360 × 800 | 9:20 | 360 × 690 | |
| P3 | Điện thoại lớn | 430 × 932 | 9:19.5 | 430 × 750 | |
| P4 | Điện thoại xoay ngang | 844 × 390 | 19.5:9 | 844 × 340 | ✓ |
| F1 | Điện thoại gập, mở ra | 884 × 1104 | 4:5 | 884 × 975 | ✓ |
| F2 | Điện thoại gập, mở ra, xoay ngang | 1104 × 884 | 5:4 | 1104 × 755 | ✓ |

- **Cỡ màn** là màn hình tính bằng px CSS theo mức phóng của hệ điều hành: laptop 1920 × 1080 để 125 % là 1536 × 864.
- **Vùng trang** là phần CSS thấy trong cửa sổ trình duyệt mở toàn màn: cỡ màn trừ các thanh của trình duyệt (khoảng 130 px trên
  máy tính, 80 px với Safari trên Mac, 180 px trên điện thoại khi hiện thanh). Bộ kiểm đặt vùng trang, không đặt cỡ màn.
- **Bắt buộc** là 16 cỡ mọi bộ kiểm trình duyệt của app phải đo trước khi gọi một bản là đạt: mỗi tỉ lệ một cỡ (16:9 · 16:10 · 3:2 ·
  21:9 · 4:3 · tablet 10:7 · điện thoại 19.5:9 · điện thoại gập 5:4), cả nằm ngang lẫn dựng đứng (v7: tính theo tỉ lệ màn rồi xoay
  ngang dọc, không tính từng độ phân giải). Khung co một khuôn vẽ duy nhất, nên trong cùng một tỉ lệ chỉ mức zoom thay đổi; hai thứ do
  cỡ thật quyết định vẫn nằm trong bộ này - bố cục điện thoại (P1 · P4 · D10r) và giới hạn zoom (D10 ở đầu thấp, D9 ở đầu cao). Cỡ mà
  danh sách chưa có chiều kia thì lấy chính cỡ đó xoay lại: đổi chỗ rộng và cao, các thanh trình duyệt vẫn trừ vào chiều cao. Bộ kiểm
  còn thời gian thì đo đủ 24; app thêm một cỡ khác của danh sách theo mã, 16 cỡ bắt buộc vẫn là sàn.

## 2. Cửa sổ được bố cục nào

Bố cục không thuộc danh sách: nó thuộc kiểu giao diện, vì hai kiểu sắp trang khác nhau.
- Khung Sneat (Sneat, SneatGlass): khung 1920 × 1080 co theo cửa sổ, lớp điện thoại, một cột cho trang một cảnh - skill
  app-sneat §7. `layoutOf` · `zoomOf` · `textUpOf` trong `scripts/screens.mjs` tính luật đó cho các bộ kiểm import chúng.
- Kiểu khác tự viết luật của nó ở nơi giữ giao diện của nó, và giữ §3 trên mọi cỡ của danh sách.

## 3. Trang phải giữ được gì trên mọi cỡ

- Không bị cắt, không phần nào đè phần nào, trang không cuộn ngang (bảng rộng thì cuộn trong khung của nó).
- Chữ hiện ra màn không dưới 12 px (đã tính zoom); nút không thấp hơn 32 px trên máy tính, 44 px trên điện thoại.

## 4. Bộ kiểm trình duyệt

```js
import {REQUIRED_SCREENS, metricsOf} from './screens.mjs';
for (const s of REQUIRED_SCREENS) {
  await cmd('Emulation.setDeviceMetricsOverride', metricsOf(s));   // vùng trang, mobile cho điện thoại
  // vẽ mọi trang, cả hai tông; một lỗi ghi tên cỡ màn: s.id + ' ' + s.view.join('x')
}
```

- Không bao giờ tự đặt một danh sách cỡ riêng, không dùng `--widths`: thiếu cỡ nào thì thêm vào danh sách.
- Cỡ khác mà app được dùng: `SCREENS.filter(s => ['D1', 'D4'].includes(s.id))` cạnh `REQUIRED_SCREENS`.
- `node scripts/screens.mjs --list` in bảng kèm bố cục mỗi cỡ nhận; `--required` in 16 vùng trang; `--json` in tất cả.
- `scripts/ui_check.mjs` (skill app-base) đo các cỡ bắt buộc trừ khi cấu hình của nó tự ghi widths.

## Thi hành luật
- `Rule_Gate_78_ScreenSizes` — danh sách, luật chọn bố cục và các cỡ bộ kiểm phải đo
