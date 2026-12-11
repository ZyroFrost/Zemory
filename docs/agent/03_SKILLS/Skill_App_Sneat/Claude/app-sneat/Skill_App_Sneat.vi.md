---
version: 6
lang: vi
---

# app-sneat — kiểu Sneat của bề mặt app

> Skill KIỂU: `app-base` giữ những gì mọi app phải theo; skill này giữ bố cục của bộ Sneat đúng như bộ có. Một kiểu dựng trên nó
> thêm dáng và luật riêng (`app-sneat-glass`: bố cục Sneat mặc dáng Glass). Mỗi luật dưới đây đến từ một lần người yêu cầu sửa và
> mang phép kiểm của nó.

## 0. Chọn kiểu

- Repo khai `{"style": "Sneat"}` (dáng riêng của bộ) hoặc `{"style": "SneatGlass"}` (bố cục này mặc dáng Glass, skill
  `app-sneat-glass`) ở `frontend/config/ui.json`. Mọi luật ở đây giữ cho cả hai.

## 1. Nguồn của kiểu

- **Template nằm ở đâu.** Template người yêu cầu đưa được giữ nguyên, chỉ đọc, trong repo thiết kế, mỗi bộ một folder
  (`Web_Template/Sneat/Sneat_Form_Original/`, `Web_Template/Glass/…`): folder thiết kế chỉ chứa folder bộ. Bản làm việc thử trong
  `docs_visual/<bộ>/` của repo, cạnh một bản chép y nguyên các trang của bộ để so; bản đã duyệt quay về repo thiết kế. Phép kiểm:
  `Web_Template` chỉ có folder bộ; mọi file trong folder `*_Form_Original` là chỉ đọc.
- **Dựng trên chính markup của bộ.** Mỗi trang là markup của bộ cho loại trang đó (`tables-basic`, thẻ dashboard, `ui-modals`,
  `pages-account-settings-*`) với chữ và dữ liệu của sản phẩm; không chế cấu trúc. Trước khi đưa xem, chụp trang của bộ và trang sản
  phẩm cùng một khổ. Phép kiểm: số đo khung khớp (cỡ menu và thanh trên, cỡ chữ thân, chiều cao dòng).
- **Template trả phí chỉ để tham khảo.** Template có giấy phép ("all rights reserved", "buy this template") chỉ giữ ảnh chụp và ghi
  chú hiệu ứng; cái được chọn viết lại bằng mã của mình. Phép kiểm: folder của nó không có `.js`/`.css` của họ.
- **Trang trưng bày.** Bản làm việc có một trang chạy mọi hiệu ứng của kiểu, mỗi cái dưới dấu `FX:` của nó, cái chưa làm được đánh
  dấu; tông màu chọn ở Cài đặt › Giao diện, không chọn trên trang đó. Phép kiểm: mọi dấu `FX:` của template Glass có trên trang.

## 2. Khung của cả hệ — một khung, mỗi app một menu

Cách các bộ phần mềm làm (Odoo, SAP Fiori launchpad, Microsoft 365): một khung chung cho mọi app, menu riêng của app đang mở, một
nút chuyển app. Không bao giờ dồn trang của mọi app vào một menu: menu dài mãi, quyền rối, và system-manager phải biết hết trang của
từng app.

- **Thanh trên, cùng một markup ở mọi app:** trái - lời chào trên ngày hôm nay; giữa - ô tìm duy nhất (§3); phải, đúng thứ tự - ngôn
  ngữ · sáng/tối · lưới chuyển app (mọi app người đó được mở, system-manager đứng đầu, "tất cả ứng dụng" cuối) · chuông · tài khoản
  (Hồ sơ của tôi · Cài đặt · Đổi mật khẩu · Đăng xuất). Danh sách lấy từ bảng app của system-manager qua API, một nguồn cho nút chuyển
  app và trang chủ. Thanh đứng yên khi trang cuộn (sticky). Phép kiểm: markup thanh giống hệt ở mọi app; mép trên không dời khi cuộn.
- **Menu trái = chỉ các trang của app đang mở**, menu phẳng của Sneat (mục đơn, rồi mỗi nhóm một tiêu đề); phần thương hiệu hiện logo
  vuông và tên của app đang mở. Logo giữ cỡ và chỗ khi menu thu gọn; chỉ tên ẩn đi. Phép kiểm: không có mục của app khác; vị trí logo
  bằng nhau ở hai trạng thái.
- **Nút thu gọn** là nút tròn màu nhấn của Sneat Pro ở mép phải menu, bên trong có mũi tên, viền màu nền trang; trên máy tính nó gập
  menu còn icon, rê chuột lên thanh đã gập thì menu mở đè lên trang, lựa chọn được nhớ. Phép kiểm: nút có mũi tên nhìn thấy; bề rộng
  khi gập ≈ 84 px, khi rê = bề rộng lúc mở.
- **Trang chủ = launcher:** lưới các app của người đó kèm sức khoẻ, và những việc cần họ chú ý. Trang ứng dụng cũ trở thành trang
  này; nút "Mở" dẫn vào app. Phép kiểm: mục đầu tiên của menu system-manager là trang chủ.
- **Icon trang là huy hiệu chuẩn:** icon trên tab, dấu trang và icon màn hình chính của điện thoại là huy hiệu vuông của tổ
  chức (bản sao từ thiết kế dùng chung), khai trong head của trang - không bao giờ bỏ trống, kẻo trình duyệt giữ icon của app
  từng chạy ở địa chỉ đó. Phép kiểm: `link[rel=icon]` và `link[rel=apple-touch-icon]` trỏ tới huy hiệu.
- **Bộ không có trang đăng nhập:** mọi app đăng nhập qua trang của system-manager. Phép kiểm: bộ không có file login.
- **Không có nút nào chưa có chức năng; mỗi điều khiển một chỗ** (Cài đặt nằm trong menu tài khoản, không lặp ở thanh hay menu trái).
  Phép kiểm: mọi nút và liên kết của thanh trên và menu có xử lý hoặc đích.

## 3. Tìm kiếm

- **Ô tìm ở thanh trên** là hộp thoại bố cục như Sneat Pro: ô nhập phẳng, `[esc]` và nút đóng nằm trong hàng tìm; khi trống, hiện tối
  đa bốn nhóm gợi ý, mỗi nhóm tối đa bốn mục, chia hai cột (trang · quản trị · lệnh · app); gõ vào thì thành kết quả nhóm theo loại,
  mũi tên và Enter để chọn và chạy. Không bao giờ là một danh sách phẳng dài. Phép kiểm: ô trống = ≤ 4 nhóm × ≤ 4 mục.
- **Ô lọc của trang** nằm cạnh nút bộ lọc ở đầu thẻ: ô tìm ở thanh trên để nhảy, ô này lọc dòng ngay khi gõ. Phép kiểm: gõ vào ô thì
  các dòng không khớp ẩn đi. (`app-sneat-glass` §1: mọi thẻ trang mang ô lọc, nút bộ lọc và nút kiểu xem, một kiểu dáng.)

## 4. Nội dung

- **Thẻ là thông tin ngắn; một dòng thẻ hay một ô bảng chỉ chứa MỘT thông tin**. Mọi thông tin dạng danh sách - vai của
  một người, Dashboard của một phòng, thành viên của một nhóm - không bao giờ liệt kê trên thẻ hay trong ô, ở mọi kiểu xem (kể cả dòng bảng biến thành thẻ): hiện SỐ ĐẾM ("4 app", "2 Dashboard") thành liên kết mở bảng
  các thứ đó. Thẻ dài ra vì một danh sách làm vỡ lưới. Phép kiểm: không dòng thẻ hay ô nào chứa một danh sách (dấu phân cách như
  " · ", hoặc quá một nhãn hay một tên).
- **System-manager đứng đầu mọi danh sách app** (nút chuyển app, ma trận quyền, danh sách vai, bộ lọc app, các app dùng một máy
  chủ), dù server trả về theo thứ tự nào. Phép kiểm: cột app đầu tiên và dòng vai đầu tiên là system-manager.
- **Trạng thái tài khoản và việc đang trực tuyến là hai thông tin ở hai cột:** trạng thái nói tài khoản còn dùng hay không (đang
  dùng · không đang dùng · đã khoá · chờ đổi mật khẩu); trực tuyến nói người đó có đang online không (có phiên vừa thấy trong vài
  phút). Là người đang đăng nhập không bao giờ là một trạng thái. Phép kiểm: danh sách có đủ hai cột và không trạng thái nào là
  "Bạn".
- **Chữ hiện tên, không hiện mã:** câu ghép từ mã của server (mã app, mã vai) hiện tên app và nhãn vai. Phép kiểm: không câu
  thông báo nào chứa mã vai.
- **Bảng theo `tables-basic`:** một người là avatar + tên trên tên tài khoản; thao tác là menu ba chấm; ô chữ dài giữ một dòng, cắt
  bằng dấu "…", toàn bộ chữ nằm trong tooltip; dòng không bao giờ xuống hàng. Phép kiểm: mọi dòng cao bằng nhau; ô bị cắt có
  `title` chứa toàn bộ chữ.
- **Tiếng Việt giữ cách viết hoa của nó:** không `text-transform: capitalize` trên nhãn hay tab (Sneat viết hoa tab pill cho tiếng
  Anh). Phép kiểm: không phần tử chữ nào tính ra `capitalize`.

## 5. Điều khiển

- Điều khiển của chính bộ (form control Bootstrap, dropdown, modal, tab pill) dựng trên markup của bộ; một kiểu đứng trên nó có thể
  thay dáng (`app-sneat-glass` §5: menu kính cho ô chọn), không bao giờ thay markup.

## 6. Kiểm

- Bài kiểm trình duyệt của repo mở mọi trang ở 1440 và 390, cả hai theme: không lỗi JS, không cuộn ngang, cùng các phép kiểm nêu
  trên. Thêm một luật vào skill này thì thêm phép kiểm của nó vào bài kiểm đó trong cùng một lần sửa. Repo `SneatGlass` chạy
  chúng qua `scripts/sneat_glass_check.mjs` (`app-sneat-glass` §6).

## 7. Cửa sổ được bố cục nào (khung 1920)

> Dời từ skill app-screens §2 sang đây: danh sách cỡ màn dùng chung cho mọi app, còn luật này là của khung Sneat. Bộ kiểm
> tính nó bằng `layoutOf` · `zoomOf` · `textUpOf` của `scripts/screens.mjs`.

**Trang app trong khung** (`layoutOf(w, h)`):
- Rộng 768 px trở xuống, hoặc cao 500 px trở xuống ⇒ lớp điện thoại: không co giãn, cỡ chạm, hộp thoại toàn màn (skill app-base,
  phần điện thoại); một cột, trang cuộn. Điện thoại xoay ngang (P4, 844 × 340) là điện thoại: trên khung 1920 × 1080 chữ của nó
  dưới 12 px, và danh sách không thể vừa một màn mà vẫn hiện mười dòng (v2, người dùng 30/11, CRM · Infrastructure · Dashboard ở P4).
- Rộng hơn ⇒ trang vẽ trên khung 1920 × 1080 rồi co theo cửa sổ: zoom = min(w / 1920, h / 1080), giữ trong 0,7 tới 1. Khung
  chiếm phần còn lại của cửa sổ (w / zoom × h / zoom): cửa sổ rộng hay cao thì có thêm chỗ, trang không bị kéo giãn.

**Trang một cảnh toàn màn** - trang đăng nhập, màn chờ của launcher, bảng treo tường (`layoutOf(w, h, 'scene')`):
- Từ 900 × 560 trở lên và ngang gấp 1,2 lần dọc trở lên ⇒ khung 1920 × 1080, zoom = min(w / 1920, h / 1080) không chặn. Chữ to
  lên trên màn nhỏ để còn đọc được: `--up` = `textUpOf(w, h)` = kẹp(1, 1 / zoom, 1,5), các hộp chứa chữ to theo.
- Còn lại ⇒ một cột cuộn dọc: màn dọc, cửa sổ hẹp, điện thoại xoay ngang.

- Màn 21:9 giữ nội dung đúng cỡ khung ở giữa, hai bên là hình nền; màn cao thì các hàng có thêm chỗ.
- Cỡ viết bằng px của khung (zoom lo phần còn lại); hộp theo cỡ cửa sổ đọc `--app-w` / `--app-h` của khung, không dùng `vw` /
  `vh` trần (skill app-shell-use).

## Implements · Thi hành luật
- `Rule_Gate_78_ScreenSizes` — the layout of the Sneat frame for every screen of the list · bố cục của khung Sneat trên mọi cỡ của danh sách
- `Rule_Keys_62_DesignChangeApproval` — the look of a kind is approved on its template before it is ported · kiểu được duyệt trên template trước khi chép sang app
