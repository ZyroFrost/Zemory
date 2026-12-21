---
version: 15
lang: vi
---

# app-shell-use — app mang khung của hệ, không bao giờ tự dựng khung

> Khung (thanh trên, menu, thanh trang, bộ lọc, cách bảng chạy, hộp thoại, toast, cài đặt, phiên) do repo quản hệ giữ
> (`Skill_App_Shell`, `Frontend_173_Shell`) và phát thành các bản có số. Một app của hệ lấy bản mới nhất mỗi lần tải trang, đưa config của nó cho khung và
> chỉ dựng phần bên trong trang (`Rule_Keys_90_AppFamilyContract` bước 6). Cả hai trông thế nào là skill của kiểu
> (`Skill_App_SneatGlass`).

## 1. Những gì app không bao giờ dựng

- Thanh trên, menu, thanh trang, popover bộ lọc, tay kéo cột, dòng tiêu đề ghim, khung hộp thoại, toast, hộp Cài đặt, trang đăng
  nhập, việc kiểm phiên trong trình duyệt — mỗi thứ đó là của khung. Bản riêng của app, cũ hay mới, bị gỡ khi app lên khung.
- Một thứ của khung trông hay chạy sai ⇒ nhắn phiên của repo quản hệ kèm trang, độ rộng, theme và điều mong đợi; không bao giờ vá
  trong app, kể cả "tạm thời". Bản sửa tới dưới dạng một bản build mới của khung (§2).
- App cần một thứ khung chưa có ⇒ xin repo quản hệ một khoá hay một thẻ (`Skill_App_Shell` §3); không bao giờ vẽ nó cạnh khung.

## 2. Lấy khung từ server

(v12, người dùng 1/12: "đã khung dùng chung mà cứ con nào cũng up lại là xàm xí") Khung là một bản trên server mà mọi app gọi với config của riêng nó; app không bao giờ build khung
vào mình, nên một bản sửa khung do repo quản hệ phát một lần là tới mọi app ở lần tải sau, app không phải build hay deploy.
1. `frontend/config/shell.json` ghi `{"version": "latest"}`: app lấy `/shared/shell/latest/` mỗi lần tải. Ghi số ở đó
   (`{"version": "<M.m.p>"}`) chỉ để giữ một bản trong một thời gian (lùi bản, ghi vào sổ của app kèm lý do).
2. App React cài gói của khung (khung 1.51.0 trở lên) để lấy kiểu và plugin build, và gọi plugin trong `frontend/vite.config`:
   `import {sasinShell} from '@<family>/shell/vite'` · `plugins: [react(), sasinShell()]` (giữ một số:
   `sasinShell({base: '/shared/shell/<number>/'})`). Bản build thật khi đó không chứa khung lẫn React: plugin ghi vào `index.html`
   một import map trỏ `@<family>/shell` và React về server, kèm stylesheet của khung, và dừng đỏ khi lỡ gộp một trong hai. Dev server
   và bản build mock (`--mode mock`) vẫn gộp gói đã cài, nên phép kiểm không cần server vẫn chạy. App chỉ import `@<family>/shell`,
   `@<family>/shell/style.css`, `react`, `react-dom`, `react-dom/client`, `react/jsx-runtime`.
3. App không có React nạp bản thẻ (`<base>` + script của nó) và `.css` lúc chạy, base đọc từ `frontend/config/shell.json` (`latest` ⇒
   `/shared/shell/latest/`).
4. Một khoá mới của khung được dùng sau khi đọc ghi chú hợp đồng của số đó; gói đã cài chỉ lên số khi app cần kiểu của khoá đó.
   Một bản sửa khung không đòi app làm gì.

## 3. Gắn khung và đưa config

- App dùng framework của khung import gốc khung và các phần từ MỘT cửa của khung; app không có framework hay bước build nạp module và
  stylesheet của bản build bằng thẻ thường và dùng các thẻ của khung. Cả hai nhận cùng các khoá.
- Config (`Skill_App_Shell` §3): `area` (khoá riêng của app cho tên nó) · `home` (đầu mọi đường app sở hữu, `/<app>/`) · `nav` ·
  `title` · `crumbs` (chỉ các lớp SAU hệ và app - hai lớp đó khung tự vẽ) · `page` · `redirect` · `load` (dữ liệu riêng của app mà
  khung cần - menu dựng từ danh sách của app, vai của người này trong app; 403 ở đó là "không có vai trong app này", do trang của app
  hiện, không bao giờ chuyển về đăng nhập) · `health` (đường health riêng của app, trả `{"version": "<M.m.p>"}` không cần phiên) ·
  lệnh và bản ghi của app cho ô tìm · thẻ và tab của app cho Cài đặt. Không có `login`: người chưa có phiên được chuyển tới trang đăng
  nhập chung và quay lại đúng trang.
- API của app gọi qua client khung tạo cho nó (`createClient` với đường gốc của app và thời gian câu trả lời chậm nhất cần): 401 về
  đăng nhập, 503 "không kiểm được phiên" hiện dải mất kết nối; app không tự xử 401.
- Nhãn: một khoá trong từ điển của app (thêm một lần lúc nạp) hoặc chữ đọc nguyên từ cơ sở dữ liệu. App không bao giờ chép khoá của
  khung vào từ điển của nó và không bao giờ đặt lại một khoá của khung: khoá của app thắng, nên một khoá `brandName` của app sẽ đổi tên
  cả hệ.

## 4. Vùng trang — trang dựng gì

- Khung đưa mỗi trang một chỗ trong thẻ trang, ở light DOM (class của kiểu và token của khung chạm tới được). Thẻ phủ kín khung, cuộn
  bên trong, ghim dòng tiêu đề và cho kéo cột - trang chỉ vẽ một bảng thường với class của kiểu là có đủ. Một dòng riêng của trang cần
  luôn trong tầm nhìn (dòng tổng) do trang tự ghim.
- **Trang bảng: thẻ lấp đầy, bảng cuộn bên trong** (v3 - đã chốt cho cả hệ, app-sneat-glass §2): không bao giờ
  đổi trang bảng sang cuộn cả cột để lấy chỗ; để `fill` bật và để người dùng thu hàng 1 (Cài đặt > Bố cục > "Thu gọn hàng 1 khi
  cuộn"). Board nhiều thẻ dùng `board` của khung (React `PageCard board`, DOM `DomPage.board`): thanh
  trang giữ nguyên, không thẻ trang bọc board, các thẻ đứng thẳng trên nền (v4). Nhiều trang dưới một hàng menu: bật dải tab của khung (`pageHead: true`),
  không bao giờ tự vẽ tab; dải tự neo dưới thanh trên và tự dính lên hàng 2 khi hàng 1 thu (v5) - trang không dời hay che nó.
- **Cả app co giãn theo cửa sổ** (v5, app-sneat-glass §2 [ui-scale]): khung zoom trang vẽ trên 1920 x 1080 cho vừa cửa
  sổ. Trang không bao giờ lấy cỡ từ `vh` / `vw` hay `innerHeight` / `innerWidth`: dùng `var(--app-h)` / `var(--app-w)`, và cỡ
  hay vị trí ghi từ số đo trên màn hình (rect, vị trí con trỏ, kéo) đi qua `toPage(px)` của khung (hoặc chia `uiZoom()`) - cả hai
  có trên `window.sasinShell`. Bộ co giãn cũ riêng của app (zoom hay transform trên trang) bị gỡ khi app lên khung.
- Bộ lọc: trang khai các bộ lọc nó có (chọn một · chọn nhiều · ngày · khoảng ngày · số · custom - ô trang tự vẽ, cho kiểu khung chưa
  có). Khoảng ngày của báo cáo đưa khung `latest` (ngày cuối có dữ liệu) và lưu token `relative` mà `onChange` trả (tháng này · tháng
  trước · năm nay) vào cài đặt của người dùng, không lưu hai ngày (v6, app-sneat-glass [date-relative]). Bộ lọc trong popover là bản nháp tới khi người dùng bấm Áp dụng; bộ lọc ghim trên thanh lọc ngay; trang nhận mỗi giá trị khi nó
  có hiệu lực, rồi gọi API của nó. Trang báo có bao nhiêu bộ lọc đang đặt và cách xoá hết; một giá trị trang luôn có (kỳ) không bao giờ
  được đếm. Ô lọc: khung đưa cho trang mỗi lần chữ đổi và không tự lọc trang; trang lọc thứ nó hiện - tại chỗ, hoặc gọi API của nó
  (chờ người dùng gõ xong là việc của trang).
- Công cụ của trang đứng bên trái thanh trang (thao tác chính, một công tắc như luồng trực tiếp); các góc nhìn của nó (hai cách trở lên
  để xem cùng các bản ghi) vào nút chuyển góc nhìn bên phải, mỗi góc nhìn thật sự đổi thứ được hiện.
- Hộp thoại và toast: trang xin khung một hộp thoại cỡ S, M hay L và đưa nội dung; kết quả thao tác là toast qua khung. Không bao giờ
  một khung `<dialog>` hay một dòng báo trong luồng trang của riêng app.
- Cài đặt giao diện của người dùng mà trang giữ (góc nhìn, độ rộng cột, ghim) lưu qua khung, vào cài đặt chung của hệ, không bao giờ
  trong chỗ lưu riêng của app.
- Thông báo người dùng cần thấy đi vào chuông duy nhất của hệ qua luồng thông báo của repo quản hệ (xin repo quản hệ thêm loại); app
  không vẽ chuông riêng.

## 5. Chữ và dữ liệu

- API của app chỉ trả dữ liệu của app; phiên, người dùng và cài đặt của họ đến từ API của repo quản hệ, do khung đọc. 401 từ API của
  app do khung xử lý (về đăng nhập); 503 "không kiểm được" giữ trang kèm dải mất kết nối (`Skill_App_Base` › "An app of a family").
- Từ điển của app chỉ giữ khoá của app, đủ cả hai thứ tiếng.

## 6. Phép kiểm

- Phép kiểm trình duyệt của app chạy luật và bộ đo của kiểu (`Skill_App_SneatGlass` §6) trên mọi trang của app CÓ gắn khung server đang phát,
  ở một độ rộng máy bàn và một độ rộng điện thoại, cả hai theme; xanh trước mỗi lần phát. Phép kiểm đo px thiết kế: đặt
  `localStorage sasinShell.scale = off` trước khi trang tải (v5).
- Phép kiểm mở mọi trang mà menu của chính app trỏ tới (v15, `Rule_Gate_76_DeployChecksFrame` v14, người dùng 21/12: "bộ
  kiểm là ở cấp sasinone cho mọi app luôn chứ"): phép kiểm riêng đi theo một danh sách trang thì gọi `pagesCover` của
  `scripts/pages_cover.mjs` (skill này cài xuống) - trang có trong menu mà thiếu trong danh sách là đỏ (pages-cover-menu), và
  `--only` không khớp trang nào của danh sách là đỏ (pages-only-empty). Bộ chạy `live-app.mjs` của repo quản hệ tự đi theo
  menu. Dashboard 21/12: danh sách gõ tay chưa từng mở trang bản đồ và năm trang phòng ban, mà vẫn xanh.
- Lệnh deploy cài trước, rồi chạy phép kiểm đó trên đúng bản vừa lên và tự báo hỏng khi đỏ (v10,
  `Rule_Gate_76_DeployChecksFrame` v5, người dùng 26/11: "deploy liền rồi mới kiểm"): phép kiểm nạp
  `RULES` · `PROBES` · `DIALOG_RULES` của `scripts/sneat_glass_check.mjs` (hoặc giao file đó cho bộ chạy `live-app.mjs` của repo
  quản hệ), và `RULES` của `scripts/report_layout_check.mjs` khi app có trang gắn `data-rp-page`. Không công tắc nào của lệnh
  deploy được bỏ nó. App React mà bản build thiếu plugin bị chặn (luật 76 v8); giữ một số thấp hơn mức sàn của họ
  (`shell_floor.json` của luật 76) bị chặn, thấp hơn bản mới nhất thì cảnh báo một lần.
- Phép kiểm của lệnh deploy đứng trên cổng máy riêng của app (v9): app khai cổng preview một lần, ở `url` của `ui_check.json`,
  lệnh deploy đọc từ đó; mọi cổng nó chiếm (một preview, một cổng CDP cố định) nằm trong bảng app của repo quản hệ, một cổng một
  app, ngoài dải Vite tự nhảy (từ 5173 lên). Cổng đã bị chiếm thì lệnh deploy dừng; lệnh deploy chỉ dừng tiến trình chính nó bật
  (cả cây, theo id), không bao giờ dừng thứ đang nghe trên một cổng - đó có thể là phép kiểm của app khác đang chạy dở.
- Build của app hỏng khi thiếu `frontend/config/shell.json`, hoặc nó giữ một số gateway không phục vụ; plugin dừng bản build
  thật nào gộp khung hay React.
- Phép kiểm trên bản build mock hay dev server đo khung app ĐÃ CÀI, không phải khung server đưa (v13): cài bản mới nhất
  đã phát trước (`npm i @<family>/shell@latest`), không thì phép kiểm xanh hay đỏ trên một khung cũ.
- Một phần của khung bị app tự dựng lại (§1) do chủ repo xét; luật của kiểu bắt phần lớn trên trang.

## Implements · Thi hành luật
- `Rule_Keys_90_AppFamilyContract` — an app wears the system's one frame, taken from the server at every load · app mang khung duy nhất của hệ, lấy từ server mỗi lần tải
- `Rule_Gate_76_DeployChecksFrame` — a deploy goes through the frame's shared checks · deploy đi qua bộ kiểm chung của khung
