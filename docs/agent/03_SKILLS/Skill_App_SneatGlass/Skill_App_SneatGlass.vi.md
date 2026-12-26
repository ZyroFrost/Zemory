---
version: 155
lang: vi
---

# app-sneat-glass — bố cục Sneat mặc dáng Glass

> Skill KIỂU ghép từ hai skill: `app-sneat` giữ bố cục của bộ Sneat đúng như bộ có; `app-glass` giữ dáng; skill này giữ những gì
> riêng chỗ ghép cần. Mỗi luật đến từ một lần người yêu cầu sửa và có phép kiểm máy trong `scripts/sneat_glass_check.mjs` (tên
> trong ngoặc vuông); bài kiểm trình duyệt của repo chạy nó trên mọi trang. Luật nào trang không tự chứng minh được qua DOM thì
> là một phép đo của bài kiểm trình duyệt, liệt kê ở §6.

## 0. Chọn kiểu

- Repo khai `{"style": "SneatGlass"}` ở `frontend/config/ui.json`; theo `app-sneat` cho bố cục, `app-glass` cho dáng, và skill
  này ở chỗ ba cái gặp nhau. Trên bề mặt kiểu này, luật ở đây thắng hai skill kia.

## 1. Thanh trang — hai cụm không bao giờ chạm nhau

- **Mọi thẻ trang mang một thanh, một kiểu dáng**, ở hàng 2 của thanh trên (§2b), chia hai cụm:
  - **nút riêng của trang** xếp từ TRÁI: thứ trang hiện cạnh tên (ai đang trực tuyến), thao tác chính (nút thêm);
  - **cụm tìm** đứng ở mép PHẢI, luôn liền nhau theo thứ tự: các bộ lọc đã ghim lên thanh (§5), nút lọc, ô lọc, nút kiểu
    xem (danh sách · thẻ, hoặc các kiểu riêng của trang). [bar-anchor]
- Cụm tìm lấy phần còn lại của dòng; các bộ lọc ghim co lại (cắt bằng "…") trước khi chạm tới cụm trái; hai cụm không bao giờ
  đè nhau; ghim bộ lọc không làm cụm trái xê dịch. [bar-anchor] [filter-row]
- **Mọi nút công cụ riêng của trang là nút có khung** (v41): ở cụm trái mỗi nút mang khung của nút lọc - cao bằng thanh, có nền hoặc viền, bo
  góc theo kit, sáng màu nhấn khi bật, lún khi bấm - không bao giờ là icon trơ; nút có màu (nút thêm) giữ màu, cùng chiều cao.
  Khung tự cho nút thường kiểu này. [tool-framed] Mọi nút của cụm trái, cả nút thêm, cao bằng bộ lọc bên phải, lệch tối đa
  1 px (v42). [tool-framed]
- **Mọi control của thanh cùng MỘT cỡ, khoá cứng** (v43: nút "+" cao 38 px cạnh bộ lọc ghim 34 px, "phải khóa lại
  chính xác size"): công cụ của trang và nút "+", mọi bộ lọc ghim, nút lọc, ô tìm và nút đổi kiểu xem vẽ ra đúng `--tool-h`
  (38 px, đặt một lần trên `.page-toolbar`), lệch tối đa 1 px; nút chỉ có icon là ô vuông cỡ đó. Không luật style nào của khung
  hay của app ghi số cho chiều cao một control của thanh, hay bề rộng một nút icon - `Rule_Gate_97_BarOneSize` chặn ngay lúc ghi;
  cỡ chỉ đổi qua `--tool-h`. [bar-one-size]
- **Hai đầu mỗi hàng chừa bằng nhau** (v42): hàng 1 và thanh trang - từ mép trái tới control đầu bằng từ control
  cuối tới mép phải, lệch tối đa 2 px. [bar-ends-even]
- **Một khoảng chừa từ mép, từ trên xuống** (v75, 14/11): hàng 1, hàng 2 và nội dung mọi panel của trang (mỗi phần của
  thẻ - đầu, thân, bảng, chân) cách mép panel đúng khoảng của khung `--frame-pad` (16 px) - không dính mép, không lệch hàng
  với phần khác. Phần cố ý canh giữa (trạng thái trống) và mép phải của phần cuộn ngang thì không xét. App không tự đặt khoảng
  riêng cho panel: dùng token của khung. Bảng được đo theo khung viền của nó (v78, 16/11: "từ mép padding tới chữ và
  khung matrix luôn"): khung cách hai mép panel đúng khoảng đó, chữ cột đầu cách khung `--table-pad` (.75rem) - tức 28 px từ mép
  panel. Panel đặt bảng trong khối thân riêng (`.card > .rp-body` hoặc `[data-rp-body]`) cũng đo như vậy (v79, 16/11); khối chỉ bọc đúng một khung bảng cũng vậy, kể cả panel trần không có `.card` (v80, 17/11). Chỉ đọc thứ nằm trọn trong cửa sổ; một thứ bị mép trên hay đáy cửa sổ cắt thì bỏ luôn cả hàng của nó (v103, Automation 28/11 ở D4: icon một hàng thò 2 px qua đáy, chữ còn nguyên nên hàng bị đọc ở 66 px). Mép đọc được kéo lại tới khi đứng
  yên: thứ bị mép mới cắt cũng kéo cả hàng ra (v106, Automation 30/11 ở D4: kéo một lần dừng ở dòng chữ thứ hai, icon bị bỏ, tên
  vẫn được đọc). [pad-even]
- **Mỗi cột một thanh cuộn** (v75, 14/11: panel giới hạn trong màn hình hiện 2 thanh cuộn cạnh nhau): hộp cuộn dọc
  không bao giờ nằm trong một hộp cuộn dọc khác của trang. Trong thẻ trang lấp khung, cửa sổ danh sách cao đúng phần chỗ thân
  thẻ còn chừa (chiều cao thân trừ đầu panel, padding, viền quanh nó); cửa sổ bị chừa quá ít thì cuộn theo thân. [one-scroll]
- **Mọi cài đặt chạy thật và được kiểm thật** (v75, 15/11: cài đặt số khung có lưu mà không báo cáo nào đọc - kiểm ở
  cài đặt đang có thì không bao giờ thấy). Cài đặt được chứng minh bằng cách đổi nó: bộ kiểm khung bấm mọi lựa chọn của mọi
  cài đặt khung, mỗi lựa chọn phải đổi thứ người dùng thấy; bộ kiểm live lưu từng lựa chọn của định dạng số và định dạng ngày
  như Settings lưu, mọi ô số (`td[data-rp-num][data-rp-raw]`, % là tỉ lệ: 0.125) và mọi ngày trong bảng phải đổi theo trong
  15 s - rồi trả lại cài đặt cũ. Ô trông như số báo cáo mà không gắn định dạng cũng là lỗi đó. Trang không React đọc định dạng
  ở `<html data-num-format>` / `<html data-date-format>` và viết bằng `sasinShell.fmtNum` / `sasinShell.fmtDate`.
  Probe viết số như khung 1.33.6: số nhỏ hơn đơn vị đã chọn hạ xuống đơn vị nó đủ lớn, kiểu ngoặc giữ dấu trừ `(-132)` (v81, 18/11).
  Ô tiền ghi đơn vị chung của cột (`data-rp-unit`, skill app-report v33) đứng đúng đơn vị đó khi người dùng để `auto` (v83, 20/11).
  [num-format-works] [date-format-works]
- **Settings của khung giữ được lựa chọn ở mọi app** (v76, 15/11): Settings > Định dạng ngày và Settings > Số, bấm như người dùng,
  3 s sau vẫn giữ và không báo lỗi. App không đổi đường hay chặn lời gọi của khung (`/api/auth/*`, `/api/apps`,
  `/api/notifications`, `/api/health`); probe live lưu và đọc bằng fetch sạch nên lớp bọc fetch của app không làm lệch.
  [settings-save-works]
- **Chọn tông là đổi cả trang** (v90, người dùng 25/11: "chọn theme phải đổi toàn bộ ko chỉ cái ảnh nền"; khung 1.44.0): mỗi tông
  mang cặp màu nhấn riêng, nên nút đang bật, switch đang bật, link, tab và kiểu xem đang chọn, vạch đầu bảng, dòng rê chuột và
  dòng đang chọn, thanh cuộn đều đổi theo, cả sáng lẫn tối (skill app-glass, token). Không màu nào của trang được viết cứng
  (Rule_Gate_77_ColoursFromTheme). [theme-follow: probe xem trang dưới hai tông, Ocean và Sunset]
- **Nút hàng 1 có khung** (v42): nút ứng dụng và chuông là
  ô vuông mang khung của thanh (nền, viền, bo góc kit), cao bằng ô tìm; khi mở thì sáng như nút lọc. [head-framed] **Ô tìm là một phần ba
  giữa của hàng 1** (v89, người dùng 25/11: "chỉnh lại cái search này vào giữa cho cân bằng", thay một phần ba ở cuối của v51): từ máy
  tính (1200 px) trở lên, hàng 1 chia ba phần của thanh trên cùng - đường dẫn, ô tìm có tâm trùng tâm thanh, dãy nút kết thúc ở
  cuối hàng, các nút cách nhau đúng khoảng cách của thanh trang. Ô tìm lấp đúng một phần ba giữa; khi đường dẫn cần thêm chỗ để
  đọc đủ thì ô co đều từ hai đầu, vẫn ở giữa, nhỏ nhất 14rem; đường dẫn dài hơn nữa thì đẩy ô (ở 14rem) sang phải. Từ 768 px tới cỡ máy
  tính, hàng 1 vẫn là hàng đó: đường dẫn, ô tìm ở giữa, lời chào và dãy nút; đường dẫn và lời chào co thành "…" trước. [row1-thirds]
  **Đường
  dẫn ngăn bằng mũi tên của kit,** không bao giờ là "/" gõ tay ("cái path nên thành >"). [crumb-chevron]
- **Cái đang chọn thì sáng, phần còn lại mang khung xám** (v42): mọi tab trong hàng có khung khi chưa chọn; tab đang chọn, kiểu xem đang
  chọn và công cụ đang bật được tô màu nhấn (chữ trắng), và một vệt sáng chạy qua cái vừa chọn,
  một lần (FX: sheen; tắt theo hiệu ứng con trỏ (`html.fx-off`), không theo chế độ giảm chuyển động). [chosen-lit] (v113, Infrastructure 1/12) Phép kiểm chỉ so dòng menu đang chọn với một dòng khác khi cả hai đã đổi màu xong. **Hàng menu của trang đang mở giữ đúng kiểu chọn của mẫu** (v50): đứng trên viên kính trắng (màu glass-strong), chữ màu chữ thường,
  icon màu nhấn - không bao giờ tô màu nhấn như tab đang chọn. [menu-pill-glass]
- Trang chỉ có một kiểu xem (mọi trang báo cáo) không hiện nút kiểu xem (nút mờ chỉ chiếm chỗ trên thanh); nút kiểu xem, khi có, có từ hai kiểu trở lên. Trang chưa có bộ lọc vẫn hiện nút lọc, ở trạng thái tắt.
  [toolbar] Nút đang bật thì làm đúng việc nó nói: dạng danh sách hiện dòng (một bảng, sắp được theo tiêu đề cột khi có ích -
  trạng thái, độ trễ), dạng thẻ hiện thẻ; trang toàn thẻ (trang chọn app) có dạng danh sách thật, không bao giờ để nút bấm mà
  không đổi gì. [view-real]
- **Một kiểu dáng:** ô lọc, nút lọc và nút kiểu xem cùng chiều cao, cùng bo góc, cùng nền kính và viền; nút kiểu xem là một
  nhóm; không bao giờ để nút kiểu Sneat cạnh ô kiểu Glass. Kiểu xem đang chọn sáng màu nhấn, nút lọc cũng sáng khi popover của
  nó đang mở. [toolbar]
- **Ô lọc giữ nguyên bề rộng khi được focus** - focus chỉ làm sáng viền, không giãn ô (ô giãn ra thì tràn khỏi panel) - và giữ
  chỗ cho icon (Sneat thu lề trong của ô đang focus; bề mặt ghim lề đầu). [search-steady] [toolbar]

## 2. Khung đứng yên (`app-base` F21 trong kiểu này)

> Bản gốc tiếng Anh của mục này nằm ở `references/frame.md`; đọc hết trước khi đụng khung, các khu và tab của thanh trang, hộp cuộn của
> bảng, tỉ lệ theo cửa sổ, hoặc một danh sách có phân trang.

- Từ khổ máy tính bảng trở lên, cửa sổ không bao giờ cuộn. Trang có nhiều thẻ thì cột trang cuộn dưới thanh trên bằng kính:
  thanh đứng yên, nằm đè lên thứ trượt bên dưới, phía trên thanh không hiện gì - các thẻ trượt xuống dưới thanh, không bao giờ bị
  cắt ở mép dưới của thanh. [frame]
- Trang có nội dung là một thẻ trang thì thẻ lấp đầy vùng đó và cuộn BÊN TRONG thẻ: thanh trang (hàng 2 của thanh trên) và hàng
  tiêu đề bảng luôn ghim, như khung Glass. Khung con trong thân thẻ không làm ô cuộn riêng, trừ khi chính nó ghim thứ gì (ma trận
  ghim cột đầu theo chiều ngang). [frame]
- **Trang bảng: thẻ lấp đầy, bảng cuộn bên trong - đã chốt** (v46, cho mọi app của hệ): trang của
  một bảng hay ma trận là một thẻ trang lấp đầy khung (`fill`, mặc định), bảng cuộn bên trong với hàng tiêu đề và cột đầu ghim,
  thanh trang luôn có; trang không bao giờ cuộn cả cột vì một bảng. Chỉ board nhiều thẻ (tổng quan số liệu và biểu đồ) mới cuộn
  cả cột, và board đứng như trang Thống kê của repo quản hệ: cùng thanh trang, không thẻ trang bọc ngoài, mỗi thẻ là một tấm kính
  riêng đứng thẳng trên nền, cách nhau bằng khoảng hàng của kit (`board` của khung, v49). Chỗ cho dữ liệu đến từ việc thu hàng 1 (`head_fold` Tối đa chỗ, §2b), không bao giờ từ cuộn cả trang.
  Bảng thẳng hàng với thanh trang: khung viền của bảng bắt đầu đúng chỗ công cụ của thanh bắt đầu (cách mép thẻ đúng khoảng
  của khung), chữ cột đầu cách khung `--table-pad` (v78). Bảng của trang
  bảng nằm thẳng trong thân thẻ trang, không bao giờ bọc trong thẻ con; bảng trong panel của board (một thẻ con) giữ lề 1rem của
  thẻ đó (v47, Dashboard 09/11). [table-edges] [card-inset]
- **Dải tab các trang cùng nhóm** (v46, Dashboard 08/11 - "khu vực tab phải là khu vực tách rời, ko được load lại…
  gần như là panel khung dòng thứ 3… nó cũng phải neo"): app gom nhiều trang dưới một hàng menu thì bật dải tab của khung
  (`pageHead`); dải nằm trên trang và ngoài trang - đổi tab chỉ đổi trang - neo trên đầu; dải là phần trên của thẻ trang, cùng
  một khối kính, ngăn với trang bằng một đường kẻ mờ, không bao giờ thành panel rời (v48); thấp và gọn, không bao giờ rộng hơn thẻ; mọi tab cách nhau đúng một khoảng,
  bằng lề hai đầu dải ("phải cách bằng với padding 2 đầu chứ"); tab của trang đang mở sáng nhờ viên trượt từ tab trước; tab không vừa một dòng gom vào
  "Thêm (n)", tab đang mở luôn trên dòng (không để tab xuống 3 dòng). [page-tabs] **Một cài đặt cho cách xem các trang cùng
  nhóm** (v56), Cài đặt > Bố cục: Tab từng trang (mặc định, cho người mới ở mọi màn hình) · Cuộn dài (mọi trang của nhóm nối thành
  một trang dài, chỉ ở app có kiểu này) · Không tab; cuộn dài và không tab đều không hiện dải - trang dài không cần tab, và app
  không giữ nút chuyển riêng cho việc này trên thanh trang. [page-view-scroll] **Dải là hàng 3 của thanh trên** (v50, v56): dải
  neo ngay DƯỚI thanh trên cùng, không bao giờ neo ở đỉnh khung cuộn sau lưng thanh (trang board từng mất dải dưới thanh), dính
  lên hàng 2 không khe dù hàng 1 hiện hay thu - một khối, góc dưới của thanh và góc trên của dải vuông, giữa là line đứt mờ - luôn
  thấy được, không gì đè lên; khe duy nhất còn lại là từ khối tới trang (dải đứng riêng làm khe trên và khe dưới dải không đều).
  [tabs-dock] **Các tab là một cụm, đầu cụm là tay nắm** (v56: báo cáo ít trang mất trọn một hàng cho dải tab): để tự động (mặc
  định), cụm đứng ở hàng 2 - giữa công cụ của trang và cụm tìm, không chạm bên nào, một nhóm có khung cao bằng cỡ chung của thanh
  - khi mọi tab vừa ở đó và còn dư chỗ, không thì thành hàng 3; chỉ quay lại khi không còn vừa, không bao giờ nhảy qua lại vì vài
  px. Người dùng kéo tay nắm thả lên hàng 2 hoặc xuống dưới thanh để ghim cụm ở đó (cài đặt của họ; Cài đặt > Bố cục đưa về tự
  động); ghim ở hàng 2 mà thiếu chỗ thì tab dư vào "Thêm (n)". Điện thoại giữ hàng 3. [tabs-cluster] Mỗi người kéo một tab thả
  vào chỗ khác để đổi thứ tự các tab của nhóm; thứ tự là của họ, giữ riêng từng nhóm, Cài đặt > Bố cục đưa mọi nhóm về thứ tự
  menu (v58). [tabs-reorder] **Hàng 2 chia khu, ở mọi app** (v58): nút của trang, rồi thông tin nếu app có khai - chữ và số về trang, trong
  `.page-info` ((v148) khu này không có mặc định: chỉ app cần nhiều thông tin cạnh trang, như app đối chiếu, mới có và khai bằng
  `<html data-page-info>`; trang báo cáo nói kỳ bằng bộ lọc, ngày dữ liệu để trong chú thích của thẻ số; trang của một bản ghi
  được ghi tên bản ghi đó) [info-declared] - rồi cụm tab khi nó đứng ở hàng 2; khu thông tin cách khu nút bằng khe của hàng và một vạch ngăn mờ, cụm tab tách
  chỉ bằng khung riêng của nó - trước nó chỉ có khe của hàng, không thêm vạch ngăn và đệm riêng (v60: "nó bị cách tới 2 lần");
  không chữ nào nằm lẫn giữa các nút. **Hàng 2 quản lý theo cụm** (v62, 11/11): các nút của trang đứng liền nhau trong MỘT
  cụm có khung và tay nắm, tin của trang trong một cụm có khung, tay nắm và mép kéo để thu ngắn (chữ dư thành "…"), cụm tab là cụm
  thứ ba; người dùng kéo tay nắm để dời cả cụm sang chỗ khác trong ba cụm, hoặc kéo một mục để đổi chỗ trong chính cụm của nó
  (không sang cụm khác); bố cục là của họ, giữ riêng từng trang; Cài đặt > Bố cục đặt lại. Khung dựng cụm cho `PageCard` và
  `PageToolbar`. **Các cụm đều nhau** (v63, 12/11): mọi cụm - nút, tin, tab - mang cùng một khung, cùng một chiều cao (control
  bên trong thấp hơn, như tab), tin luôn nằm trong khung như nút, không bao giờ là chữ trơn; hai cụm cạnh nhau cách đúng bằng padding
  hai đầu của chính hàng 2, luôn cố định. [bar-zones] **Tab gọn hoặc dài** (v63, 12/11): nút cạnh tay nắm của cụm thu tab
  về tab đang mở và "Thêm (n)", hoặc bung mọi tab (mặc định); lựa chọn của từng người, giữ riêng từng nhóm, cũng là lựa chọn ở
  Cài đặt > Bố cục. Ở hàng 2 cụm không bao giờ đè cụm tìm hay bộ lọc ghim: chỉ bung khi mọi tab vừa phần còn lại, không thì giữ gọn
  và đề xuất "Đưa xuống hàng 3 và bung" hoặc "Giữ gọn ở hàng 2". [tabs-style] **Làm mới và Chú thích đứng đầu cụm nút của mọi
  trang** (v63, 12/11: "khung chuẩn của nút riêng phải luôn có nút refresh với chú thích glossary đi kèm"): khung vẽ cả hai
  đầu cụm nút ở mọi trang; app truyền cách tải lại (`onRefresh`) và thuật ngữ (`glossary`), không tự vẽ nút làm mới hay chú thích
  riêng; chưa có thuật ngữ thì nút chú thích tắt. [page-std-tools] **Cụm tìm là cụm thứ tư** (v64, 12/11: "khu vực filter
  search tính là 1 khu vực riêng thứ 4"): có khung và tay nắm như các cụm kia; mặc định (và khi để tự động) neo ở mép phải của hàng
  ("mặc định nó dính vào đó… khi người dùng kéo thì vẫn dc"); người dùng kéo cả cụm sang chỗ khác, và kéo từng bộ lọc ghim thả lên bộ
  khác để đổi thứ tự, như tab ("kéo dc từng khung filter giống tab"). Mọi người mở hàng 2 theo thứ tự **tab, nút trang, tin trang, cụm
  tìm** cho tới khi tự kéo ("mặc định… luôn là tab, nút trang, thông tin, filter… khi nào người dùng kéo mới đổi"). **Bộ lọc ghim không bao giờ tràn sang cụm khác**: mỗi bộ lọc trên thanh giữ bề rộng còn bấm được ("1 khung filter
  nhỏ xíu cũng ko bấm vào dc"); các bộ lọc ghim đầu tiên vừa chỗ thì đứng đó, phần còn lại chờ trong popover; đo bằng px của trang
  nên mỗi cỡ hiển thị có số riêng của nó. [seek-cluster] Cụm không có gì để hiện thì ẩn, không bao giờ là khung trống. **Mọi
  cụm phải chạy được khi bấm** (v64, 12/11: "bộ kiểm phải kiểm luôn filter và search và mọi cụm chức năng đều phải hoạt động
  dc để các repo nó tự dò và sửa"): Làm mới gọi lại server, Chú thích mở danh sách thuật ngữ, nút lọc mở popover có bộ lọc, ô tìm
  lọc được dòng (và mục của chart) và trả lại khi xoá chữ - ô đã hiện thì gõ được, không có ô giả bị khoá (v71, 14/11); trang không có gì để tìm thì không vẽ ô, luật thanh công cụ chỉ đòi ô ở trang có ô (v72), nút làm mới chỉ bấm khi lượt trước đã xong - nút còn bận tính là đã hỏi (v73), bấm xong thì phép kiểm chờ lượt đó xong tối đa 60 s rồi mới bấm cụm kế (v112, Dashboard 1/12, người dùng 2/12: trang làm mới lâu hơn 15 s làm ô lọc bị đo trên các dòng còn đang tải); thanh của lớp trong - hộp thoại, đầu thẻ (sasinShell.toolbar) - theo đúng vùng của hàng 2, luật inner-bar: mọi thứ nằm trong cụm, cụm nút từ trái, cụm tin sau đó, cụm tìm neo phải, mỗi loại một cụm, có khung, không chồng nhau, chữ chỉ trong cụm tin, ô lọc gõ được (v74, Reconcile 14/11, đã duyệt), nút gọn/dài đổi được tab - bài kiểm trình duyệt bấm từng cái trên mọi trang rồi để
  trang như cũ. (v102, người dùng 27/11) **Một dòng, một cỡ:** mọi ô của một dòng bảng, chữ lẫn số, cùng một cỡ chữ; cài đặt cỡ phóng cả bảng, không bao giờ chỉ riêng số. [row-one-size] (v101) Danh sách vẽ thành lưới thẻ thì gắn `data-item` lên từng thẻ, để ô lọc được đo trên các thẻ như trên dòng. [bar-works] **Hai đầu neo** (v66, 12/11: "ko dc để nó nằm giữa"): hàng 2 có nhóm trái xếp từ trái và nhóm
  phải xếp sát phải, giữa là khoảng trống co giãn - không cụm nào trôi ra giữa; kéo một cụm thì hiện mọi chỗ có thể thả (hai đầu,
  trước, giữa, sau các cụm mỗi đầu) và cụm vào vạch gần con trỏ nhất. **Cả điện thoại** (v66): mọi luật hàng 2 áp cho điện thoại
  như máy tính - cụm có khung và tay nắm, bộ lọc ghim, tay nắm cụm tab. [seek-cluster] [bar-zones]
- **Mọi điểm dừng của đường dẫn là một trang** (v53): mọi nút của menu là một trang - lá là trang của app, nhánh (phòng ban, nhóm
  báo cáo, nhóm con) là danh sách những gì nó chứa, mỗi phần một dòng rộng bằng trang, các trang của nó trải đều. App đưa nhánh
  trang danh sách riêng (`to` của hàng, của nhóm `toggle`); không có thì khung tự vẽ ở `/~/<khoá>`, đường dẫn là các nhánh xuống tới
  nó. Trên menu bấm chữ hàng có hàng con thì mở trang danh sách, mũi tên chỉ gập/mở, rê chuột lên hàng thì bung cây (rời chuột thì
  gập, nhánh của trang đang mở thì giữ); menu thu gọn thì bấm icon mở trang. Đường dẫn, menu và trang danh sách đọc chung một cây.
  [nav-stops] Trên một board, dải là phần cuối của khối thanh, hai góc dưới bo (v52); trên thẻ trang thì hai góc dưới nối vào thẻ. [tabs-round]
- **Kỳ trang luôn giữ không bao giờ được đếm là một bộ lọc** (v52): nút lọc chỉ đếm cái người
  dùng đặt - kỳ hay ngày làm việc cố định (`fixed`, `data-fixed` trên ô của nó) không bao giờ vào số đếm, cũng không sáng như đã đặt.
  [filter-count-fixed]
- **Ô gợi ý một dòng một thông tin, cỡ chữ của trang** (v51): mỗi dòng của `data-tip` (`\n`) là một dòng của ô
  gợi ý và không bao giờ xuống dòng; hộp rộng theo dòng dài nhất (tối đa bằng cửa sổ, đặt lại vào trong cửa sổ); chữ cỡ của trang
  (.875rem), không nhỏ hơn; số trong ô gợi ý viết đủ. [tip-lines]
- **Mọi bảng đứng trong một hộp cuộn ngang của riêng nó** (v51: kéo rộng một cột làm bảng tràn ra
  khỏi panel): bảng trong thẻ trang, thẻ board hay hộp thoại nằm trong hộp riêng cuộn ngang được (`.table-responsive`, hoặc thân
  thẻ trang), bên trong thẻ của nó; cột kéo rộng quá thẻ thì cuộn trong hộp đó, không bao giờ tràn ra ngoài thẻ. Hộp CÓ THỂ cuộn
  không phải là cuộn: chỉ nội dung rộng hơn hộp mới là cuộn (v52: một app tưởng luật này đá với luật báo cáo cấm cuộn ngang - hai
  luật đi cùng nhau: bảng nào cũng có hộp, không bảng nào tràn). [table-boxed]
- **Danh sách dài hơn màn hình chỉ chiếm một màn hình** (v55, mọi app của hệ): bảng cao hơn khoảng trống dưới thanh trên
  (`--table-room`) cuộn trong một hộp cao tối đa bằng khoảng đó, hàng tiêu đề neo ở đầu hộp - thân thẻ trang lấp khung, hoặc
  hộp riêng (một panel, một nhật ký); không bao giờ để cột trang cuộn cả danh sách, không bao giờ có hộp cao bằng cả danh sách.
  Khung tự lo việc này: trong thẻ lấp khung, mỗi hộp riêng chứa bảng là một cửa sổ danh sách cao tối đa bằng phần thân thẻ đang
  hiện (`.list-window`, `--card-room`); trang không lấp khung thì dùng cửa sổ bảng (1.13.1) - app không tự viết giới hạn riêng.
  Đọc sau khi trang đã vẽ xong các bảng. Cửa sổ cao 500 px trở xuống là điện thoại (skill app-screens §2): trang cuộn, luật này
  và luật khung không cuộn bỏ qua nó (v104, người dùng 30/11). Từ v105 mọi luật nhận điện thoại theo độ rộng (crumbs, tay kéo
  cột, hộp thoại, thanh trên) đọc cả chiều cao, như khung 1.50.0 (Automation 30/11 ở P4). Thẻ trang có dòng của một bảng cao ít
  nhất 40 px trên mọi cỡ (v105, Automation ở P1/P4: thẻ vẽ cao 0 px trên các dòng). Bảng trong panel bị hàng kéo cao (cạnh nó có
  khối cao bằng: một chart, một cột panel) cuộn trong khung cao bằng hàng, có thể quá một màn hình: hàng giữ chiều cao, không
  phải danh sách (v114). [list-one-screen] Danh sách dài
  được phân trang (v115, mọi app): danh sách có thể quá
  một trang thì không cắt còn N dòng mới nhất, cũng không vẽ hết - API nhận `limit` + `offset` và trả `total`, trang hiện
  `Pager` của khung (khung 1.52.0, `PageCard({pager})`, `usePaged`) dưới các dòng; số dòng mỗi trang (20 · 50 · 100 · 200,
  mặc định 50) do từng người chọn theo app, ở Cài đặt > Bố cục > Riêng app này và ngay ở thanh chuyển trang. Mỗi ý một bộ lọc (v117, mọi app): không có hai bộ lọc trên một trang cùng cho chọn những thứ như nhau hoặc chia dòng như nhau; nhóm và các thành viên của nó là một bộ lọc dạng cây (khung 1.54.0 `Option.parent`: chọn nhóm là chọn cả nhóm). Hai trường cùng một khái niệm (tên ngắn và tên đầy đủ của cùng một người, một mã và tên của nó, một nhóm và loại của nó) chỉ giữ một bộ lọc (v119). [filter-dup] Mỗi loại bộ lọc một lần trên một trang (v142, mọi app): không có hai bộ lọc cùng tên, và chỉ MỘT bộ lọc trên trục thời gian (năm, quý, tháng, tuần, ngày, kỳ) - cách chia kỳ (tháng · quý · tuần) và mọi phần của kỳ được chọn ngay trong bộ lọc kỳ (khung 1.77.0 `DateRange` `grains`), không bao giờ là một bộ lọc kỳ thứ hai đứng cạnh, cũng không bao giờ là cụm nút nằm trong panel biểu đồ hay bảng (Tháng · Quý · Năm, Cả kỳ · Theo quý): mọi hình đọc chung một cách chia (v155); một phần của ngày sinh (tháng sinh) là trường của một người, không phải trục thời gian (v147). [filter-kind] Thẻ lật mặt không làm xê dịch gì khác (v119, mọi app): các mặt không quyết định cỡ thẻ (hai mặt đứng chung một chỗ), trạng thái đang tải của một mặt nằm trong chính mặt đó, không chèn lên trên nội dung, và lúc quay 3D không làm thanh cuộn hiện ra hay biến mất. [flip-steady] [card-not-empty] Trang đang hiện hộp lỗi tải của khung (`.message.danger[role=alert]`)
  không có danh sách để lọc: không đòi bộ lọc, và hộp lỗi đó là một khối khi đo lề đều (v108, Audit khi dữ liệu sập). [filter-set] [bar-works] [pad-even]
- **Cả app co giãn theo cửa sổ từ một khuôn thiết kế** (v50): đã đăng nhập, trang vẽ trên 1920 x 1080 rồi zoom = min(rộng/1920, cao/1080), không quá 1, không dưới
  0,7, nên kéo cửa sổ không làm bố cục xô lệch; điện thoại (768 px trở xuống) không co. Mỗi người tắt được ở Cài đặt › Bố cục
  (Tỉ lệ theo màn hình: tự co giãn | 100%). Dưới zoom, chiều cao/rộng cửa sổ lấy từ --app-h / --app-w của khung (không dùng
  vh / vw), và cỡ hay vị trí ghi từ số đo trên màn hình (dropdown, popover, tip, menu, viên chọn, kéo) chia cho zoom - khung
  xuất uiZoom / toPage cho code riêng của app. Bộ soi đo px thiết kế: tắt co giãn (localStorage sasinShell.scale = off) trước
  khi trang tải. [ui-scale]
- Trên điện thoại, cửa sổ cuộn và thanh trên dính (sticky).

## 2b. Thanh trên — một khối kính hai hàng, giống nhau ở mọi app của hệ

- **Một khối kính, hai hàng, không khe hở:** hàng 1 (56 px) là thanh chung của hệ, hàng 2 (44 px) là thanh của trang, giữa hai
  hàng là một vạch mảnh. **Hàng 1 có thu lại hay không là cài đặt của từng người** (v45), Cài đặt > Bố
  cục > "Thu gọn hàng 1 khi cuộn" (`head_fold`): **Cố định** (mặc định) - hàng 1 luôn hiện; **Tối đa chỗ** - cuộn xuống ở
  cuộn của chính trang thì hàng 1 thu lại, chỉ còn thanh trang dính trên cùng và trang lấy chỗ của nó, cuộn lên hay về đầu trang
  thì hàng 1 hiện lại; khi hàng 1 đang thu, cuối thanh trang có một nút (cỡ chung của thanh) để mở lại bằng tay, lần cuộn xuống
  sau lại thu. Cuộn của chính trang là cửa sổ, cột trang, thân thẻ trang, hộp khai `data-page-scroll`, và trên trang lấp đầy
  khung thì hộp cuộn riêng của bảng trong thân thẻ khi cao ít nhất nửa thân thẻ; một hộp nhỏ bên trong trang (nhật ký ở chân,
  danh sách trong hộp thoại) không bao giờ thu hàng 1 (v42, Reconcile 07/11). Chỉ một lần cuộn: hàng tiêu đề, cột đầu ghim và
  thanh trang luôn đứng yên. Trang không có thanh riêng thì chỉ có hàng 1. [crumbs] [frame] Đầu trang lớn theo hai hàng của nó - không bao giờ giữ
  `block-size: 4rem` cố định của bộ mẫu để thanh trang tràn ra ngoài - và trang bắt đầu dưới nó, không phần nào của trang nằm dưới
  thanh. [head-whole]
- **Hàng 1 nhường chỗ cho đường dẫn:** đường dẫn từ đầu hàng, ô tìm duy nhất ở giữa (row1-thirds; từ 768 px vẫn là hàng đó), dãy nút ở cuối, và dãy nút chỉ còn app ·
  chuông · tài khoản. Không có ngày giờ. Điện thoại bỏ đường dẫn khỏi hàng 1. [crumbs] Lớp app và trang đang xem luôn đọc
  đủ; chỉ các lớp ở giữa co lại thành "…" và hiện đủ tên khi rê chuột. [crumbs-whole]
- **Đường dẫn là app / [nhóm] / trang** (v123): không có lớp hệ - hệ luôn là một, và tên hiệu trên menu đã dẫn về trang chọn
  app. App nhỏ là `<app> / <trang>`; bản thân system-manager cũng là một app, là app trung tâm (`<app trung tâm> / Quản trị /
  Người dùng`). Nấc đầu là app được ghi dưới tên hệ trong menu. Mọi lớp trước trang hiện tại
  đều là liên kết về trang đầu của lớp đó (trang đầu của app trung tâm là trang chọn app, của một nhóm là trang đầu của nhóm) -
  kể cả khi trang đầu đó chính là trang đang mở; chỉ trang hiện tại là chữ thường (`aria-current="page"`); không title nào lặp
  lại nấc cuối. [crumbs] Trang đang xem, nấc cuối của đường dẫn ở hàng 1, in đậm và lớn hơn các nấc khác một cỡ, thỉnh thoảng có
  ánh kim lướt qua (FX: crumb-shine, tắt theo `html.fx-off` và khi máy bật giảm chuyển động); hàng 1 giữ nguyên chiều cao
  (v149, khung 1.80.0). [crumb-current]
- **Lời chào nằm ở hàng 1, ngay trước các nút** (v94, người dùng 26/11: "chào + tên sso ở ngoài luôn để đỡ cấn, chức vụ để lại
  trong popover tài khoản"): "Chào buổi sáng, <họ tên đầy đủ của tài khoản>" trên một dòng, dài thì cắt bằng "…", từ 768 px. **Menu
  tài khoản theo bộ mẫu:** tên (phần trước " - "), dưới là vai; rồi Hồ sơ của tôi, Cài đặt, các cài đặt nhanh - ngôn ngữ (VI ·
  EN), sáng / tối, công tắc kính - rồi Đăng xuất. [crumbs] [bar-switches]
- **Số phiên bản của app đang mở nằm ở chân menu** (`v<M.m.p>`, đọc từ health của app), ẩn khi menu thu gọn; không bao giờ ở hàng 1.
- **Thanh trang không có tab riêng của app tới một trang của menu:** các trang của app tìm trong menu; cụm trái của thanh trang là
  công cụ của trang (thao tác chính, một công tắc, các chip lọc chéo). Chỉ cụm tab của khung được đứng ở hàng 2 (v56,
  [tabs-cluster]). [tabs-in-menu]
- **Tên người dùng đọc không mang mã bản ghi phía trước:** menu, đường dẫn và tiêu đề thẻ ghi tên ("Internal Control Report"), không
  bao giờ ghi mã trước ("IC_02 …") - mã là định danh. [no-code-prefix]
- **Tên app ở menu có phần nhấn (`.text-primary`, cuối tên) mang token màu thương hiệu chung `--g-brand`,** ở cả hai theme; app
  tự định nghĩa token. [brand-one-red]
- **Hình nền của hệ là ba màu đỏ, trắng, đen, trắng nhiều nhất** (v43): tông thương hiệu của hệ (khung ghi tên nó ở `data-wall-brand` trên `<html>`), ở cả hai giao diện: mảng
  lớn a là ánh trắng, mảng lớn b là đen (xám than ở giao diện sáng), màu thương hiệu (`--g-brand`) chỉ ở mảng nhỏ c giữa màn
  hình, nhỏ và nhạt hơn hai mảng kia; ô mẫu của tông này trong Cài đặt cũng đúng ba màu đó. [wall-brand]
- **Dưới tên hệ,** dòng nhỏ chỉ ghi app đang mở (`data-app-name` của menu): tên app dashboard trong app dashboard, tên riêng của
  app trung tâm trong app trung tâm. Dòng này giữ nguyên khi đi giữa các trang của app đó; đường dẫn ghi trang hiện tại. [brand-area]
- **Nhãn nhóm của menu cách vạch ngăn ngắn** ít nhất 8 px khi menu mở. [menu-header-gap]
- **Một nhóm của menu là một lớp của đường dẫn, không bao giờ là tiêu đề trong trang:** phòng ban hay khu vực mà menu gom trang vào là
  một lớp của đường dẫn (`<app> / <group> / ... / <page>` - nhiều lớp nhóm khi menu lồng nhiều tầng), trang riêng của nhóm
  liệt kê những gì nó chứa, và mọi trang thuộc nhóm hiện nhóm đó trong đường dẫn. Thẻ trang không bao giờ lặp tên nhóm thành tiêu đề
  trên nội dung; tiêu đề của một thẻ con là tên riêng của thẻ đó. [group-in-crumbs]

## 2c. Lớp — một thứ tự cho mọi app (v91)

Người dùng 25/11, qua Dashboard: "bảng skill phải có thứ tư lớp cho từng loại và mọi app phải bám theo"; "mấy cái popover và dialogbox
phải luôn ở lớp cao nhất". Khung đặt tên các lớp thành biến CSS (khung 1.43.6; thứ tự dưới đây từ 1.45.0); app dùng các biến này -
z-index của app là một biến trong bảng (`var(--z-focus)`), không bao giờ là số tự đặt.

| Lớp, từ thấp lên cao | Biến | Cái gì nằm ở đó |
|---|---|---|
| 1 | `--z-page` (1) | trang, các card, đầu bảng dính và cột ghim (lớp riêng bên trong card dưới 10) |
| 2 | `--z-bar` (1075) | thanh trên cùng và thanh trang |
| 2b | `--z-menu` (1077) | menu bên trái ở mọi trạng thái - mở, thu gọn, rê chuột mở ra, trên cửa sổ hẹp (lớp phủ của nó ngay dưới nó) - trên thanh đầu (v149, khung 1.80.0) |
| 3 | `--z-ai` (1078) | khung chat AI và nút AI - trên thanh đầu và trên menu (người dùng 19/11: "chat phải luôn ở trên cùng") [ai-over-menu] |
| 4 | `--z-focus` (1079) | visual phóng to trên trang, trong khung trang, trên khung chat AI (skill app-report, rp-focus) |
| 5 | `--z-offcanvas` (1090) | ngăn kéo, tấm phủ trên trang |
| 5b | `--z-modal` (1095) | hộp thoại vẽ thành lớp phủ: ô tìm (Ctrl+K), `.modal` của Bootstrap và nền mờ của nó (khung 1.47.0) |
| 6 | `--z-tip` (1100) | tip (tip trong hộp thoại hay popover đang mở thì gắn vào đó) |
| 7 | top layer | menu và popover của thanh đầu (`--z-float` 1080 chỉ cho lớp nổi vẽ tại chỗ) |
| 8 | top layer | hộp thoại |
| 9 | top layer | toast |

- Lớp nổi (dropdown, menu, popover, tip, hộp thoại) không bao giờ bị thứ gì của trang che, kể cả visual phóng to và khung chat
  AI. [float-on-top]
- Không app nào đưa nội dung trang lên top layer: top layer chỉ giữ menu, popover, hộp thoại và toast của khung.
- Hộp nào chứa một lớp nổi thì không tạo lớp xếp chồng riêng giam nó (z-index kèm position, transform, filter, backdrop-filter,
  isolation, contain): lớp nổi gắn vào `<body>` hoặc hộp thoại đang mở, như menu chọn và tip của khung.

## 3. Hộp thoại — đúng S / M / L (`app-base` F2 trong kiểu này)

- Hộp thoại là một `<dialog>` chứa `modal-content` của bộ mẫu, lớp cỡ `sz-s` · `sz-m` · `sz-l`: `width: min(P vw, P vh × 16/9)` và
  `aspect-ratio: 16 / 9`, P = 40 / 60 / 90. Không `min-width`, không `max-height` làm méo khung; thân cuộn bên trong; đổi tab không
  làm khung dời hay đổi cỡ. Toàn màn trên điện thoại. Mở xong, hộp thoại kết thúc hiệu ứng mở ở đúng cỡ: hộp đứng yên mà vẫn
  thu nhỏ là chưa nhận trạng thái đã mở, và được gọi đúng tên như vậy (v57). [dialog-size]
- Lớp nổi - ngăn kéo đang mở (`.offcanvas.show`), thân hộp thoại đang mở, menu đang mở - là mặt đặc: nền đục ít nhất 85 %, hoặc
  có làm mờ phía sau; chỉ màu giấy của kiểu kính thì nhìn xuyên thấy trang (v85, CRM 23/11). [layer-solid]
- **Hộp thoại liệt kê dữ liệu thì tìm được:** bảng hay ma trận hơn mười dòng trong hộp thoại có ô tìm ở cuối bên phải thanh của
  chính hộp thoại (cụm tìm, như trên thanh trang), dù màn nào hay hàm dùng chung nào mở nó. Bảng giải thích, danh sách phím tắt và
  bảng ghi `data-seek="off"` được miễn. [dialog-seek]

## 4. Cài đặt bố cục (bộ tuỳ chỉnh của bộ mẫu)

- Cài đặt › Bố cục, cho mọi người, lưu thành cài đặt giao diện của họ: **bề rộng nội dung** rộng (mặc định: nội dung lấp khung,
  `app-base` F22) hoặc gọn (bề rộng container của bộ mẫu); **menu** mở hoặc thu (nút tròn trên menu lưu cùng cài đặt). [wide]

## 5. Control và hiệu ứng

> Bản gốc tiếng Anh của mục này nằm ở `references/controls.md`; đọc hết trước khi thêm hay sửa nút, bộ lọc, ô chọn, ngày, số của biểu
> đồ, hiệu ứng, tab hoặc avatar.

- **Góc bo nhẹ, như bộ mẫu:** thẻ, ô nhập, nút và menu `.375rem`, hộp thoại và khung lớn `.5rem`, không bao giờ hơn - trừ hình
  cố ý tròn (viên thuốc, hình tròn: bán kính tới nửa chiều cao). [radius-kit]
- **Ô chọn mở menu kính,** không bao giờ là danh sách của trình duyệt: bật ra có lò xo, nền đặc, đánh dấu mục đang chọn, giữ bàn
  phím (mũi tên, Enter, Escape) và bắn `change`. Trong hộp thoại đang mở, menu vào cùng lớp với hộp thoại (top layer).
- **Không có ô vuông khi rê từng ô:** ở dạng thẻ, một thẻ là một panel; `table-hover` của bộ mẫu tô từng ô nên bị tắt ở đó.
  [card-hover]
- **Phần tử hiệu ứng không mang trang trí của trình duyệt:** viên thuốc làm từ mục danh sách có `list-style: none`; nút đóng nằm
  trong hàng nó đóng. Phần tử mà một hiệu ứng chèn vào control (vòng gợn sóng) được CSS của chính kiểu này đặt ra ngoài luồng -
  mỗi control một hiệu ứng, không bao giờ để sót hiệu ứng của kiểu cũ mà CSS đã mất (vòng khi đó nằm trong luồng và làm to mọi
  nút bị bấm). Bài kiểm trình duyệt bấm từng nút của hộp thoại bằng con trỏ thật và đo nó khi đang giữ (§6).
- **Menu nổi trên thẻ kính** (menu ba chấm của hàng, menu của ô chọn, danh sách của bộ lọc) đặt trên `<body>` (hoặc hộp thoại đang
  mở): thẻ có `backdrop-filter` trở thành khung chứa của menu fixed.
- **Menu rộng vừa chữ của nó:** menu mở từ thanh trang hay dải tab rộng bằng tên dài nhất (ít nhất 10rem), không bao giờ bằng cả
  hàng chứa nó, và nằm trọn trong cửa sổ. [menu-width]
- **Mọi hiệu ứng của template Glass** giữ dấu `FX:` trong code (`app-glass`); các thẻ của trang lần lượt hiện lên khi trang mở
  (FX: reveal). (v99, người dùng 27/11) **Hiệu ứng con trỏ phải chạy và thấy được:** vệt sáng chạy theo con trỏ bằng một màu thấy
  được ở mọi tông (`--g-sheen` không bao giờ trong suốt), thẻ `.tilt` nghiêng theo, nút `.magnet` bị hút theo; probe đưa con trỏ
  qua từng thứ như người dùng. (v109, người dùng 1/12: "ánh sáng con trỏ phải là lớp trên cùng chứ, rê vào khoảng hở nó mất là ko
  đúng") **Ánh sáng là lớp trên cùng của cả trang** (khung 1.50.5, `.g-spot`): một lớp cố định đè lên mọi thẻ, khoảng hở, thanh và
  hộp thoại, không bắt con trỏ, chạy theo con trỏ trên thẻ lẫn ở khoảng hở cạnh thẻ - không vẽ trong từng thẻ, nơi mép thẻ cắt nó.
  Khung trước 1.50.5 được đo trên ánh sáng của chính thẻ. (v110, người dùng 1/12: "khối sáng bị lệch trung tâm con chuột") **Tâm
  ánh sáng đứng đúng dưới con trỏ trên màn hình** ở mọi mức zoom của trang: toạ độ màn hình của con trỏ được đổi sang px của trang
  đã zoom rồi mới ghi; probe đo tâm trên màn hình, lệch tối đa 2 px, và đo thêm một lần với trang zoom .8 khi màn không zoom. (v111) Một lần rê và lần đọc chỉ tính khi zoom của trang ở hai lúc như nhau: khung có thể tự trả zoom của nó về giữa hai lúc đó.
  [fx-alive]
- **Thanh cuộn là của template Glass** ở mọi ô cuộn (12 px, rãnh bo mềm, con trượt chuyển màu nhấn lùi vào bằng viền trong
  suốt), không bao giờ là mặc định của trình duyệt; không luật nào đặt `scrollbar-color` hay `scrollbar-width` (Chromium khi đó
  bỏ các phần của template). [scrollbar]
- **Hàng tiêu đề hay cột ghim là kính của thẻ, trong suốt:** khi bật kính nó không tự tô gì - không màu nền, không lớp làm mờ
  (lớp nằm trong thẻ kính chỉ làm mờ màu trắng của thẻ: thành dải trắng; vả lại ô bảng không mang được `backdrop-filter`). Thay
  vào đó các dòng cuộn dưới hàng tiêu đề ghim bị CẮT ở mép dưới của nó: thân bảng được cắt theo độ cuộn
  (`clip-path: inset(var(--st) 0 0 0)`, `--st` lấy từ `scrollTop` của ô cuộn), nên không gì hiện xuyên qua chữ tiêu đề. Khi tắt
  kính, ô ghim mang nền đặc. Cột ĐẦU ghim được cắt cùng cách theo chiều ngang: mỗi ô khác cắt phần nằm dưới cột đó
  (`clip-path: inset(0 0 0 max(0px, --sl + --fw - --x))` theo độ cuộn ngang của ô cuộn, bề rộng cột và vị trí trái của ô). [pin-cover]
- **Thanh cuộn dọc bắt đầu dưới hàng tiêu đề ghim:** ô cuộn mang chiều cao hàng tiêu đề (`--th`) làm lề trên của rãnh thanh
  cuộn, nên cả con trượt lẫn các dòng đều không lên tới cạnh chữ tiêu đề. (Phép đo của bài kiểm trình duyệt, §6.)
- **Công tắc kính nằm trong menu tài khoản** cạnh sáng / tối, bật khi kính đang bật. [bar-switches]
- **Những gì thẻ trang chứa giữ lề của bộ mẫu:** thẻ con đầu tiên (một panel, một thẻ số liệu, một ô) bắt đầu cách ít nhất 1rem bên
  trong thân thẻ trang - dưới mép trên và trong hai mép bên - không bao giờ dính sát; bảng đứng trong khung viền riêng, thụt cùng khoảng đó (v78).
  [card-inset]
- **Chỉ control của bộ mẫu, một phông:** mọi control là `form-control` · `form-select` · `form-check-input`, mọi nhãn trong hộp thoại
  là `form-label` · `form-check-label`, form trên lưới của bộ mẫu (`row g-*` · `col-*`), phông token ở mọi nơi - cả chữ và số trong
  svg - và phông đó thật sự ĐÃ TẢI: app tự mang file phông (phông chỉ được gọi tên sẽ lặng lẽ rơi về phông hệ thống); không lớp
  nào của kiểu cũ sống sót qua lần chép. Công tắc giữ khoảng cách với nhãn. [kit-controls] [switch-gap]
- **Trang đăng nhập giữ dáng riêng nhưng theo phông và cỡ đọc của app:** phông token, nhãn và ô nhập 16 px (ô dưới 16 px làm điện
  thoại phóng to trang khi focus), ghi chú từ 14 px. Cỡ được đo như khi hiện: trang vẽ trên khung cố định rồi phóng cho vừa thì
  mọi cỡ là mức sàn trên màn (cỡ × 1/zoom, không dưới cỡ đã viết); phép kiểm nhân cỡ chữ với `currentCSSZoom`.
- **Danh sách cuộn không bóp dòng** (menu thả, danh sách trong hộp thoại): các dòng của cột flex bị giới hạn chiều cao giữ chiều
  cao của chúng (`flex-shrink: 0`), không dòng nào đè dòng sau; danh sách giữ rãnh thanh cuộn. [list-rows]
- **Menu thu gọn nằm giữa:** huy hiệu, hàng thương hiệu và mọi icon trên đường giữa của rail, lệch tối đa 1 px; khi thu gọn,
  hàng thương hiệu rộng đúng bằng rail, không giữ bề rộng riêng của kit (v43: huy hiệu lệch phải 6 px so với icon);
  chữ thương hiệu không để lại khoảng trống. Mỗi hàng khi thu gọn là một ô vuông, nên ô sáng của mục đang chọn cũng vuông (v44). [folded-centre]
- **Menu thu gọn là thanh mảnh, huy hiệu nguyên vẹn** (v41; v43): 64 px (4rem), không phải 84 của kit; huy hiệu ít nhất 28 px, nằm trong thanh, không bị cắt, đúng hình của
  nó - không bị bóp hay kéo giãn. [rail-slim]
- **Không có nút giả:** mọi nút đều làm một việc - liên kết mang dáng nút không bao giờ trỏ về trang đang mở; mục nào sẽ làm vậy
  (thông báo về trang chủ) thì nhận đúng thao tác nó muốn nói (mở app đó, lật thẻ đó) hoặc không có thao tác. [real-actions]
- **Mọi bảng dữ liệu giữ việc đổi độ rộng cột,** cả hai chiều: mỗi ô tiêu đề có tay kéo `col-resize` nhìn thấy được ở dạng danh
  sách; độ rộng là cài đặt giao diện của người dùng. Bảng đổi được độ rộng dàn theo độ rộng đã đặt (`table-layout: fixed`, chữ
  dài hơn cột kết thúc bằng "…"), nên cột thu nhỏ được như khi kéo rộng, tới từ dài nhất của nó - kiểu dàn tự động giữ cột rộng
  bằng dòng chữ dài nhất. Độ rộng chưa ai đặt thì theo nội dung: tiêu đề và chữ ngắn nằm trọn một dòng, cột chữ dài nhất nhận hết
  chỗ còn lại. Kéo một mép chỉ chuyển chỗ giữa hai bên của mép đó: kéo sang phải thì các cột sau nhường chỗ thừa trước rồi mới
  hẹp lại; kéo sang trái thì cột ngay sau nhận chỗ; không cột nào khác to ra, hết chỗ nhường thì bảng cuộn ngang (v144, shell 1.78.0). Độ rộng đo trên bố cục (`offsetWidth`), không bao giờ trên trang đang vẽ (trang đang hiện lên bị thu phóng);
  cú kéo bắt đầu từ độ rộng đang vẽ và được theo dõi trên cả cửa sổ cho tới khi nhả chuột (tay kéo bị vẽ lại giữa chừng không
  được làm dừng cú kéo); tay kéo không mang trình nghe riêng - một trình nghe trên document nhận mọi tay kéo và mỗi
  bảng tự giữ độ rộng của nó (tay kéo còn lại từ lần gắn trước, đã mất trình nghe, không bao giờ bắt đầu được cú kéo), và cú bấm được nhận theo vị
  trí - trong 8 px sát mép phải của ô tiêu đề - không theo target của sự kiện (phần tử khác có thể đang giữ con trỏ); ô
  tiêu đề bị vẽ lại được gắn lại tay kéo. Lần chép mang theo cả CSS của tay kéo. [resize] (Bản thân cú
  kéo là phép đo của bài kiểm trình duyệt, §6.)
- **Mọi biểu đồ hiện số của nó,** như báo cáo: giá trị trên từng cột, nhãn số trên đường (mọi điểm khi đủ chỗ, không thì điểm cao
  nhất, thấp nhất và cuối), tỉ phần của từng phần bánh cạnh giá trị. [chart-labels]
- **Màn cảm ứng đổi theme ngay:** vòng tròn hiện theme mới (view transition) chỉ chạy với con trỏ tinh; với con trỏ thô trang vẽ
  lại thẳng, vì trình duyệt điện thoại có thể giữ ảnh cũ trên màn trong lúc lưu cài đặt. Thanh trình duyệt của điện thoại
  (`theme-color`) theo theme.
- **Trang khai bảng màu của nó** (`<meta name="color-scheme" content="light dark">`, `html { color-scheme }` = theme), để chế độ tối
  ép buộc của trình duyệt điện thoại không đụng tới theme của người dùng. [color-scheme]
- **Icon của bộ mẫu:** chỉ mang các icon code có gọi tên (một tập con sinh ra từ CSS icon của bộ mẫu, bản build kiểm), không mang
  cả bộ. Mọi icon của khung - thanh trên, menu, bảng lệnh, thanh trang, các menu - lấy từ bộ icon của bộ mẫu (`bx-…`), icon của
  trang giống nhau ở menu và bảng lệnh; không emoji hay ký tự gõ nào thay cho icon. [kit-icons]
- **Mọi thẻ số liệu có một phần trăm:** mức đổi so với kỳ trước - WoW / MoM / QoQ theo khoảng đã chọn, đỏ khi giảm - hoặc tỉ phần
  con số chiếm (người đã đăng nhập trên số tài khoản người đang mở, tỉ phần lượt đăng nhập của app đứng đầu); một dòng phụ có thể
  thêm một thông tin (agent tách khỏi người). [kpi-pct]
- **Bốn số liệu Thống kê khác nhau:** số liệu tài khoản chia dòng chính làm hai nửa, tài khoản người và tài khoản agent, mỗi nửa
  có số đếm và, ở dòng phần trăm bên dưới, tỉ phần của nó trên tổng hoạt động của cả hai (hai tỉ phần cộng lại 100%); số liệu thứ
  tư báo số app đã dùng, tỉ phần trên số app đang bật và tổng số app đang bật, không lặp lại phép so lượt đăng nhập.
  [insights-kpis]
- **Mỗi số liệu Thống kê có bốn vai chữ theo thứ tự:** tên thẻ, nội dung chính, phần trăm, nội dung phụ. Nội dung chính lớn hơn
  tên thẻ; phần trăm đậm hơn và khác màu với nội dung phụ. Ở số liệu tài khoản, mỗi số đếm là nội dung chính và nhãn loại tài
  khoản bên cạnh mang vai phụ, nên một nửa không bao giờ lớn quá thẻ hẹp. [kpi-type]
- **Các thẻ số liệu cùng hàng giữ dòng ngang nhau:** dòng chính, dòng phần trăm và dòng phụ bắt đầu cùng độ cao ở mọi thẻ của
  hàng, đo trên bố cục (thẻ đang hiện lên hay đang nghiêng theo con trỏ không tính), và không dòng nào rộng hơn thẻ. [kpi-align]
- **Hiệu ứng con trỏ tắt được:** Cài đặt › Giao diện tắt đốm sáng, ánh lướt, nghiêng và gợn sóng cho người dùng (cài đặt giao
  diện `fx`, lưu cùng các cài đặt khác; `html.fx-off`); các panel kính vẫn giữ. Đốm sáng dưới con trỏ còn có công tắc riêng (cài
  đặt `spot`, `html.spot-off`): tắt nó thì các thẻ vẫn nghiêng.
- **Bộ lọc là slicer của báo cáo, chỉ cho trường ít giá trị:** danh sách chọn (chọn nhiều có chọn tất cả và bỏ chọn, hoặc chọn
  một) tối đa 10 giá trị - trạng thái, loại, app, vai, mức, hành động; cột ngày dùng khoảng ngày (từ - đến). Bản ghi chính của
  trang (người, địa chỉ, phòng ban, đầu mối) tìm bằng ô tìm, không bao giờ liệt kê trong bộ lọc. Bộ lọc đang đặt được đánh dấu
  (`.filter-field.on`, theo giá trị ĐÃ ÁP DỤNG). Danh sách của bộ lọc treo trên `<body>` dưới control của nó, như mọi menu trên
  thẻ kính. [filter-set] Một trục thời gian có thứ tự (các tháng trong năm, các quý) không phải danh sách bản ghi: nó giữ đủ mọi giá
  trị và được khai như vậy (`data-filter-kind="period"`); một kỳ trang luôn có (từ - đến, không bao giờ trống) không bao giờ được đánh
  dấu đã đặt (`.on`) và không bao giờ bị Xoá lọc xoá.
- **Nút lọc luôn mở popover;** người dùng ghim từng bộ lọc lên thanh hoặc để nó trong popover. Đầu popover chỉ là MỘT dòng (v41: mỗi bộ lọc một ô tick chiếm chỗ của popover): các bộ lọc đã ghim thành chip (dấu x bỏ ghim từng cái), Ghim tất
  cả và Bỏ ghim tất cả là hai icon cuối dòng; mỗi bộ lọc trong popover mang nút ghim ngay trên dòng nhãn của nó, không thêm
  chiều cao [pins-slim]; rồi mọi bộ lọc chưa ghim; popover giữ một bề rộng cố định (22rem) dù ghim gì. Ghim
  là cài đặt giao diện `filter_pins` của người dùng (một map JSON đường dẫn trang → id bộ lọc), nên giữ ở mọi app; trang chưa có
  ghim riêng theo cài đặt `filters` (`bar` ghim tất cả, `popover` không ghim). Điện thoại giữ mọi bộ lọc trong popover. Bộ lọc
  được ghim hay bỏ ghim BAY từ chỗ cũ tới chỗ mới (FX: flip: chỗ xuất phát ghi lại trước khi ghim, giữ tới khi nó đã dời - hàng
  ghim xuất hiện một lần vẽ sau lần ghim đầu). Bộ lọc ghim đứng sát nút lọc trên một dòng của thanh, mỗi cái là một control mang
  nhãn của nó ("Vai: Tất cả"), tối đa bề rộng chuẩn (12rem), co lại cùng nhau, không bị đẩy ra ngoài, không bao giờ thành dòng
  thứ hai. [filter-row] [bar-anchor]
- **Popover vừa cửa sổ và lọc khi bấm Áp dụng:** nó không bao giờ tràn khỏi màn hình - danh sách ghim và bộ lọc cuộn bên trong
  (thân có thanh cuộn riêng, chiều cao tính từ chỗ nó mở ra), và chân popover luôn hiện ở đáy với Xoá lọc cạnh Áp dụng. Bộ lọc đổi
  trong popover là BẢN NHÁP (`.filter-field.pending`): các dòng không đổi cho tới khi Áp dụng chạy mọi bản nháp cùng lúc (số bản
  nháp hiện trên nút: "Áp dụng (2)"); đóng popover thì bỏ bản nháp. Bộ lọc ghim trên thanh lọc ngay. [filter-pop] [filter-count]
- **Số đếm bộ lọc và nút X:** nút lọc đếm các bộ lọc đang đặt (đã áp dụng, không tính bản nháp); khi có bộ lọc đang đặt, thanh
  hiện nút X để xoá chúng, cạnh nút lọc - dù bộ lọc đang ghim hay nằm cả trong popover. [filter-count]
  Một giá trị trang luôn có (kỳ của báo cáo: ngày từ và ngày đến không bao giờ trống) không bao giờ được đếm là bộ lọc đã đặt và Xoá
  lọc giữ nguyên nó: trang vừa mở, chưa áp gì, không có số đếm và không có nút X; bấm X thì số về 0, X mất và thứ trang hiện thay đổi -
  một nút X không đổi gì là nút giả (các bộ đo ở §6).
- **Mọi bộ lọc cắt ở nơi dòng bị giới hạn:** danh sách server gửi về có giới hạn dòng (N dòng mới nhất của nhật ký) thì lọc bằng
  câu truy vấn của server, TRƯỚC giới hạn - mỗi bộ lọc (khoảng thời gian, app, mức, loại tài khoản, hành động, khoảng ngày, chữ)
  đi vào câu truy vấn; lọc trên trình duyệt trong các dòng mới nhất thì bộ lọc ngày cũ hay giá trị hiếm không ra gì.
- **Mọi ngày theo định dạng ngày của người dùng:** ngày mà bề mặt hiện hay nhận (một ô, một bộ lọc, một lịch) theo cài đặt chung
  `date_format` (`vn` dd/mm/yyyy, `us` mm/dd/yyyy) và ngôn ngữ của app - ô ngày và lịch riêng của app (tuần bắt đầu từ thứ Hai),
  không bao giờ là ô ngày của trình duyệt, vốn theo locale của trình duyệt. [date-format]
- **Khoảng ngày có các kỳ tương đối, như bộ lọc ngày tương đối của Power BI** (v51; sáu nút từ v154): cạnh hai ô ngày, mọi khoảng
  ngày có ở hàng 1 bốn loại kỳ Tuần · Tháng · Quý · Năm và ở hàng 2 cặp nút của loại đang mở - kỳ trước rồi kỳ này (Tuần trước ·
  Tuần này, Tháng trước · Tháng này, Quý trước · Quý này, Năm trước · Năm nay). Giá trị là TOKEN, không phải hai ngày chết (`week`,
  `lastWeek`, `month`, `lastMonth`, `quarter`, `lastQuarter`, `year`, `lastYear`): "tháng này" là tháng của ngày cuối có dữ liệu
  (hôm nay nếu trang không có ngày đó); tuần chạy từ thứ Hai tới Chủ nhật, tháng và quý là trọn tháng lịch và quý lịch, năm từ 1/1
  tới 31/12; ô hiện tên kỳ ("Tháng này (11/2026)", "Quý trước (Q3/2026)"); app lưu token vào cài đặt của người dùng, nên lần sau
  mở trang là kỳ mới nhất; ngày cuối có dữ liệu mới hơn thì kỳ dời theo. App nào lưu token thì nhận đủ tám token, cả ở backend.
  Khoảng có dạng khác thì gõ hai ngày. [date-relative] Cặp nút chọn nhanh là một nhóm nút chuyển của khung (v56) - kính xám có
  khung khi chưa chọn, nút đang chọn tô màu nhấn có vệt sáng, như nút kiểu xem, không bao giờ là nút viền màu nhấn - trải hết hàng
  của hai ô ngày, các phần bằng nhau. [date-quick-even]
- **Hàng 1 của bộ lọc kỳ là bốn loại kỳ, theo một thứ tự** (v152; ở mọi trang từ v154): tuần · tháng · quý · năm (value `week`,
  `month`, `quarter`, `year`), đúng thứ tự đó, đủ cả bốn ở mọi trang - kể cả trang không chia số theo loại nào, vì bỏ một loại là
  mất luôn cặp kỳ nhanh của nó. Chúng nằm trong bộ lọc kỳ duy nhất (filter-kind), phía trên hàng 2, một nhóm nút chuyển của khung
  rộng bằng hàng 2 và chia đều. Đúng một loại đang mở (`aria-expanded="true"`) và hàng 2 chỉ có cặp nút của loại đó (id
  `-rel-last<Loại>` rồi `-rel-<loại>`). Bấm một loại thì mở cặp của nó và, ở trang chia số theo loại đó, đặt luôn loại chia; loại
  chia đang chọn sáng như nút kỳ nhanh đang chọn, loại đang mở mà không phải loại chia thì mang vòng viền màu nhấn. Loại trang
  không chia được - không có trong `grains`, hoặc đưa kèm `Option.disabled` - thì làm mờ (`data-cut="off"`) kèm lý do khi rê chuột
  (`Option.tip`, không có thì chữ của khung), không bao giờ ẩn, và bấm vào vẫn mở cặp của nó, loại chia giữ nguyên. Khung vẽ toàn
  bộ (khung 1.85.0, `DateRange` `grains`); app đưa value và tên, không tự vẽ ô chọn loại chia. [date-grain-four]
- **Người dùng đọc tên, không đọc mã:** danh sách chọn, bộ lọc, nhãn hay tên hành động hiện tên của giá trị lấy từ từ điển, không
  bao giờ hiện mã lưu (`data_query`, `login_ok`); mã ngoài danh sách đọc là "Hành động khác". Mã hành động là danh sách đóng của
  hệ (hợp đồng app của DB hệ): app giữ danh sách đó, mỗi mã có tên ở mọi ngôn ngữ, và một phép kiểm tĩnh đối chiếu danh sách với
  hợp đồng khi hợp đồng có trên máy. [no-raw-code] (v87, người dùng 25/11: bộ lọc Nhóm liệt kê `data` và `ops`) một chữ thường đứng
  một mình cũng là mã, và một cột bảng mà mọi ô đều là mã cũng vậy (cột tên Mã / Code / ID cố ý hiện mã). (v98, Audit 27/11 qua repo quản hệ)
  Bảng bằng chứng thô - các dòng log hiện đúng như lưu, gắn `data-raw-evidence` trên bảng hay một hộp bọc nó - giữ mã ở các cột:
  đó là dữ liệu; badge, bộ lọc hay danh sách chọn vẫn được đọc như cũ, cả trong bảng đó. Danh sách chọn chỉ vẽ
  khi mở thì được mở như người dùng mở - từng bộ lọc trên trang, trên hàng 2 và trong ô bộ lọc - và không lựa chọn nào được đọc
  ra mã. [names-in-lists] Danh sách dựng từ giá trị lưu phải đặt tên từng giá trị: `optionsOf(values, v => name(v))`, không bao
  giờ chỉ `optionsOf(values)`.
- **Trang nói đúng ngôn ngữ đã chọn** (v88, người dùng 25/11: "cổng tiếng anh việt đang bị thiếu à?" - hai từ điển chỉ được so từng
  khoá, chưa phép kiểm nào nhìn một trang ở tiếng Anh): chuyển sang tiếng Anh bằng nút ngôn ngữ trong menu tài khoản thì không
  chữ nào của khung hay của app còn tiếng Việt - nút, nhãn, tiêu đề cột, tiêu đề, tab, tiêu đề hộp thoại, gợi ý trong ô nhập,
  tooltip của nút. Dữ liệu giữ chữ của nó (dòng bảng, lựa chọn trong danh sách, nội dung báo cáo, tên người); tên là dữ liệu mà
  đứng ở chỗ của một chữ thì đánh dấu `translate="no"`. Phép thử chuyển trang lại như cũ, mỗi trang một lần trong một trình
  duyệt. [lang-both]
- **Chấm trạng thái nguyên vẹn:** chấm của avatar trực tuyến nằm trên mép nó, và không khung nào bao quanh - nút hay dòng menu cắt
  tràn vì hiệu ứng gợn sóng - cắt mất chấm. Con số trên một nút (số tin chưa đọc của chuông, `.badge-notifications` hoặc `data-count-badge`)
  cũng nằm trọn, lòi ra ngoài nút như vậy (v33: con số bị cắt trong nút tròn của chuông). [dot-whole]
- **Ảnh đại diện nằm trong khung bọc nó:** khung không được nhỏ hơn ảnh - khung cố định 100 px bọc ảnh hồ sơ 120 px, ảnh
  tràn qua khoảng cách, dính vào tên (v35). Chồng ảnh (cố ý chồng lên nhau) được miễn. [box-holds]
- **Tab đang chọn là một ô có nền, như Sneat:** hàng tab (`.nav-pills`, tablist) hiện tab đang chọn bằng nền của chính nó
  hoặc ô trượt bên dưới - không để chữ trơn nằm lẻ trên trang (v35). Khung chung tự tô nền cho hàng `.nav-pills` không có ô trượt riêng. [tab-pill]
- **Trang nào cũng có panel hàng 2** - thanh riêng của trang (`page-toolbar`) dưới thanh đầu: hàng 2 của khung gọn
  (`#page-bar`), hoặc card đầu tiên của trang ở khung cổ điển. Trang không phải một page card thì lấp hàng 2 bằng
  `PageToolbar({start, tools})` của khung - tab hoặc hành động chính từ trái, công cụ tìm lọc từ phải; không bao giờ để
  trống hàng 2 (v36). [page-bar]
- **Hàng tab không nằm trơ trong trang:** nó ở thanh trang (hàng 2), trong một card hoặc trong hộp thoại (v36:
  tab của cài đặt hồ sơ nằm trơ dưới thanh). [tabs-in-panel]
- **Trợ giúp mở từ một chỗ:** trang Trợ giúp của khung (mục Trợ giúp ở menu) có hai tab - Chung, của khung (sau này đặt trợ lý AI
  ở đây), và hướng dẫn riêng của app, mang tên app, khai trong `config.help` (các mục kèm trang mà mục đó nói về; mở ở trang nào
  thì chọn mục của trang đó). Thanh trang không có nút trợ giúp hay hướng dẫn riêng; liên kết trong trang có thể mở một mục bằng
  `openHelp` / `sasinShell.openHelp` (v39;
  khung 1.10.0). [help-in-menu]
- **Các ô trong một hàng thẳng một đường:** mọi nút, ô nhập, ô chọn, tab và ô tìm đứng cạnh nhau trong một hàng - thanh
  trang, đầu card hay panel, mọi hàng trong trang, hộp thoại - có chung tâm dọc (lệch tối đa 3 px); một hàng là hàng flex
  ngoài cùng chứa chúng, nên nhóm ô nhập và nhóm nút trong cùng một đầu panel vẫn là một hàng (v38, Reconcile 07/11: lỗi nằm ở
  đầu một panel trong trang, ngoài thanh trang). CSS cũ của app (luật `.card button` của thẻ đăng nhập cũ, nặng hơn `.btn`)
  không được đẩy một ô xuống - để CSS đó trong một `@layer` thấp hơn (v37, Reconcile 07/11: các nút của thanh thấp 16 px mà
  kiểm vẫn xanh). [bar-aligned]
- **Avatar giữ đúng hình vuông:** trong mọi hàng - trang, thanh trên, menu, menu thả xuống - avatar của bộ mẫu đứng `flex-shrink-0`
  cạnh chữ có thể dài, khối chữ co lại và kết bằng "…"; một tên dài không bao giờ ép bẹp avatar. [avatar-square]
- **Giao diện là của người dùng trên cả hệ:** các cài đặt giao diện tạo nên bề mặt chung - theme, ngôn ngữ, định dạng ngày, kính
  và độ mờ, hiệu ứng con trỏ và đốm sáng, kiểu bộ lọc và ghim, bề rộng nội dung và menu - lưu một lần, là cài đặt của người dùng
  ở system-manager trong DB của hệ, và mọi app của hệ đọc và ghi ở đó, nên chọn ở một app là đúng ở mọi app.
- **Mọi control tự xưng tên khi trỏ vào:** control không có chữ riêng (nút icon, công tắc, avatar) mang tên của nó (`data-tip`,
  không thì `aria-label` hay `title`); trỏ vào hay tới nó bằng bàn phím thì tên đó hiện trong một chú thích duy nhất trên `<body>`,
  dưới control và trong cửa sổ - chú thích vẽ bên trong control bị nó cắt. Chữ bị rút gọn hiện chữ đầy đủ cùng cách. [control-name]
- **Menu của thanh trên mở nguyên vẹn:** không phần nào của thanh cắt tràn khi menu của nó có thể mở (ngôn ngữ, chuyển app, chuông,
  tài khoản); thanh thu lại chỉ cắt khi đang thu.
- **Bản build mới được báo:** app đọc phiên bản của server qua phép đo health; phiên bản khác với bản tab đã tải thì hiện băng
  thông báo có nút tải lại (hỏi trước nếu có thay đổi chưa lưu), để không ai làm tiếp trên bản cũ.
- **Danh sách tài khoản hiện loại tài khoản** (người · agent) thành cột riêng với bộ lọc riêng, và trình sửa tài khoản đặt nó;
  phiên đăng nhập và nhật ký cũng lọc theo nó; số liệu về người chỉ đếm người. Hồ sơ là trang của một người: không hiện loại
  tài khoản.
- **Trang của người dùng, theo bộ mẫu:** Hồ sơ của tôi (trang user-profile của bộ mẫu: thẻ đầu có ảnh nền, avatar nhô lên ảnh
  nền và tách khỏi tên, tên và các thông tin nằm dưới ảnh nền, nút sửa trên một dòng; thẻ Giới thiệu và dòng thời gian hoạt động
  cao bằng nhau, app ghi bằng tên, không bằng mã) và Cài đặt hồ sơ (trang account-settings của bộ mẫu: tab Tài khoản và Bảo mật;
  người dùng sửa họ tên và email, tên đăng nhập là của quản trị viên; đổi mật khẩu). Ảnh đại diện và ảnh nền là file giữ ngoài
  code, DB của hệ chỉ giữ thông tin trỏ tới chúng.

## 5b. Menu, bảng, accordion (v29 - nâng lên từ một app của hệ)

- **Menu tự cuộn bên trong** khi các dòng cao hơn cửa sổ; brand và nút thu gọn đứng yên. [menu-scroll] **Dòng có dòng con
  thì gập/mở** bằng mũi tên (`menu-toggle` mang `aria-expanded`), nhánh chứa trang đang xem thì mở. [menu-fold] **Mọi tên nằm
  gọn trong menu** - tên dài cắt bằng "…" và hiện đủ khi trỏ vào; nút tròn thu gọn ở mép không mang tên. [menu-fits] **Các
  trang của một nhóm mang icon khác nhau**, mỗi icon chọn theo thứ trang đó hiện. [menu-icons-distinct]
- **Mọi bảng dữ liệu kéo giãn cột được và sắp xếp được:** bảng có dòng tiêu đề và dòng dữ liệu thì có tay kéo cột và sắp theo
  tiêu đề (`aria-sort`), dù tên gì; hộp trợ giúp phím tắt được miễn, bảng hay cột trang khai `data-sort="off"` cũng vậy.
  [table-resize-every] [table-sort]
- **Accordion trong thẻ trang thì phẳng** - không nền, không bo góc, không khe, giữa các mục có vạch kẻ - và **mũi tên của nó
  đọc được** (tương phản tối thiểu 3:1 với thẻ). [accordion-flat] [chevron-visible]
- **Không gì của thanh đầu trang lòi ra mép trái hay phải** (một nút của thanh trang ở 390 px). [head-whole]

- **Hộp thoại, menu và popover có nền đục** ở mọi giao diện, kính bật hay tắt - trang phía sau không bao giờ đọc xuyên qua
  (`app-base` F18 kèm phép kiểm máy). [surface-opaque]
- **Chỗ trống và chỗ chờ dùng một mẫu chung**: nằm giữa nơi chúng đứng - chỗ trống có icon tròn, tiêu đề và gợi ý
  (`Empty` của khung, `sasinShell.empty`); chỗ chờ là spinner lớn của bộ mẫu, chữ chỉ cho trình đọc màn hình (`Loading`,
  `sasinShell.loading`). Không bao giờ để một dòng chữ trơ như "không có dòng khớp" hay "đang tải". [state-template] (v121) Một ô trong hàng bảng có
  các ô khác là giá trị của hàng đó, không phải trạng thái: "chưa có chỉ tiêu" ở ngày chưa đặt chỉ tiêu (đúng chữ `app-report`
  rp-pct-sane yêu cầu) được qua; hàng một ô của bảng trống vẫn là trạng thái. (v137) Tên của một điểm dữ liệu là giá trị
  lấy từ dữ liệu, không phải trạng thái: tên thanh xếp hạng, mục chú thích hay dấu của biểu đồ đọc "Không có dấu hiệu…" được qua.

- **Trường nhiều giá trị là slicer có ô tìm** (`data-searchable`; v31): nhà hàng, món, nhân viên mà báo cáo lọc chéo
  nằm trên bộ lọc duy nhất của trang; ô chọn thường vẫn tối đa 10 giá trị. [filter-set]
- **Thanh đầu trang chỉ có crumb và các nút** - không có dòng ngày rời bên cạnh; kỳ mà trang đang giữ do bộ lọc của nó nói. [bar-no-extra-text]
- **Mọi dòng của bảng đã cuộn tới đều được vẽ** - chỉ các dòng nằm dưới đầu bảng ghim của chính nó, hoặc sau dòng chân ghim ở đáy (dòng TỔNG, v32; ghim trên ô, trên dòng hay trên `tfoot`, v40, Reconcile 07/11: dòng TỔNG ghim trên dòng bị tính là một dòng chưa vẽ), được miễn (một bảng
  giữa trang mất mấy dòng đầu). Phép đo động: `PROBES` của script kiểm, chạy có chờ trên mọi trang có bảng; đo bên trong khung cuộn riêng của bảng, không tính thanh cuộn, và
  trả lại mọi khung đã cuộn (v34, Reconcile 06/11: lưới trong khung con bị tính là chưa vẽ, một khung bị lệch đẩy avatar ra
  ngoài). [rows-painted] Các dòng trôi xuống dưới đầu bảng ghim bị cắt tại đó, trong mọi khung cuộn (v32), và dưới
  thanh trang hoặc thanh tab của trang ghim trên điện thoại (v115, v116). Với đầu bảng hai hàng, vết cắt tới hàng ghim thấp
  nhất, và được đo bằng px của chính trang khi trang có zoom, lệch không quá 1 px (v124). [head-clear] Các
  dòng trôi ra sau dòng chân ghim ở đáy bị cắt tại mép trên của nó, và thanh cuộn dọc của khung chạy giữa đầu bảng ghim và chân
  ghim (v33, phép đo động). Khung là khung cuộn của các ô ghim; khung không tràn thì không che dòng nào và được bỏ qua
  (v77, Dashboard 15/11). [foot-clear]

## 5c. Panel — các hàng cân nhau, không gì bị cắt (v136)

Cho dashboard và cho nội dung của mọi app: panel xếp sao cho vừa nhất, không có hàng dài mỏng để trống nửa khung, không có panel thấp
đứng cạnh panel cao mà một bên trống, hai panel chỉ ghép đôi khi nội dung gần bằng nhau, và không gì trong panel đè nhau hay bị cắt. Menu
bên trái không bị đụng tới. Chỉ các panel của vùng nội dung được xếp lại.

- **Các panel của một trang đứng trong một `.panel-grid`** (của khung, shell 1.73.0). Khung đo từng panel ở nửa bề rộng lưới và chỉ
  ghép hai panel liền nhau khi chiều cao lệch không quá 15 % của cái cao hơn. Panel còn lại đứng riêng một hàng, rộng hết hàng. Ghép
  từ trái sang phải và không bao giờ để một panel nửa hàng thiếu bạn. App không đặt bề rộng cột (`col-*`) cho panel. Panel ghi
  `data-panel="wide"` luôn đứng riêng. [panel-pair]
- **Bảng cần hơn nửa chỗ thì đứng riêng** một hàng, rộng hết hàng. Panel chung hàng không bao giờ chứa bảng bị ép tới mức phải cuộn
  ngang. Bảng hẹp mà vừa thì được chung hàng, như `rp-table-slack` của app-report ghép hai bảng như vậy. [panel-table-alone]
- **Panel đứng riêng một hàng thì trải các trường ra hết bề rộng của nó.** `.form-grid` xếp các trường thành cột tự vừa
  (`minmax(220px, 1fr)`), nên các trường chiếm ít nhất hai phần ba panel và không bao giờ nằm trong một cột hẹp. [panel-fill]
- **Hai panel cùng hàng cao bằng nhau** (lưới kéo giãn). Phần được phép dài ra (một danh sách) là `.panel-scroll`, cuộn bên trong panel
  của nó.
- **Không gì trong panel bị cắt hay đè nhau.** Chữ xuống dòng, không giá trị nào bị giấu sau "…" hay sau một hộp cắt tràn. Giá trị của
  một trường không bao giờ tràn khỏi trường, không hai trường nào của form vẽ đè nhau. Thiếu chỗ thì các panel xếp chồng, không ép nội
  dung. Bảng giữ luật riêng của nó, và phần cố ý cắt thì mang `data-clip-ok`. [panel-clip]
- **Hộp hẹp hơn 1200 px thì xếp chồng mọi panel** thành một cột (container query trên lưới).
- **App tự xếp hàng của nó thì giữ hàng đó và để khung cân** (v139, Dashboard 17/12: bộ report đặt ba bốn panel một hàng, lưới 6 cột có
  span, trang dựng lại từ report Power BI). App đánh dấu khối đó `data-panel-balance` (shell 1.75.0), giá trị là selector của các panel,
  hoặc để trống nếu là các con trực tiếp của khối. Khung giữ nguyên cột và span của app. Hàng nào có chiều cao lệch quá 15 % thì khung
  đánh dấu mọi panel của hàng đó `data-panel-alone`, và panel đó chiếm một hàng riêng. App không bao giờ tự viết phần cân hàng.
- **Không panel nào nằm trong một panel khác** (v149): không thẻ nào nằm trong thẻ khác. Trang có thẻ chỉ số, biểu đồ hay từ hai panel
  trở lên là một board (`board` của khung, references/frame.md §2): không thẻ trang nào bọc quanh, mỗi thẻ là tấm kính riêng đặt
  thẳng trên hình nền, bảng của board nằm trong thẻ riêng của nó. Thẻ trang chỉ chứa một danh sách của trang bảng. Không tính: thẻ
  bản ghi của danh sách hiện dạng lưới (`data-item`, thẻ trang ở chế độ lưới), ô của một lưới ô (`[data-tiles]`), và những gì nằm
  trong hộp thoại, ngăn kéo, menu hay popover. Khung viền quanh bảng bên trong một thẻ vẫn giữ. [card-nested]
- **Panel nào cũng phóng to riêng được** (v151): panel chứa biểu đồ hay bảng thì có nút phóng to (`.rp-focus-btn`, skill app-report
  rp-focus), đọc từ thứ panel đang chứa, không đọc từ thứ nó tự khai. Ngoại lệ: thẻ chỉ số, và trang chỉ có đúng một thẻ là panel
  đó. [panel-enlarge]
- **Không tính là panel:** hàng thẻ chỉ số (`.kpi-grid`, hoặc hàng `[data-rp-visual="cards"]` của app-report, v138), một lưới các ô giống
  nhau (`[data-tiles]`), thẻ bản ghi của danh sách dạng lưới, và mọi thứ trong hộp thoại.
- Sáu luật này nằm ở `scripts/panel_check.mjs`. Chúng được gộp vào `RULES` và chạy trên mọi trang ở mọi cỡ màn của bộ kiểm.

## 5d. Bước cuối kết thúc bằng dấu tick xanh (v136)

Gửi xong một thứ thì phải hiện dấu tick xanh báo đã nhận; phần lớn quy trình đang kết thúc mà không có dấu tick xanh nào cho biết đã
nhận hay đã xong.

- **Mọi quy trình kết thúc bằng `DoneMark` của khung** (shell 1.73.0), đặt đúng chỗ form hoặc bước cuối của nó. Áp cho một form đã gửi,
  một yêu cầu đã nộp, một lần nhập liệu hay lượt chạy đã xong, và bước cuối của một trình hướng dẫn. Dấu gồm một tick xanh vẽ trong vòng
  tròn, tiêu đề nói đã nhận hay đã làm gì (kèm số hiệu khi có), một dòng nói bước tiếp theo, và lối đi tiếp (gửi cái khác, đóng, mở thứ
  vừa tạo). App không dùng React vẽ đúng dấu đó bằng `window.sasinShell.done(el, {title, text, action})` (shell 1.73.2). Hàm này làm
  trống `el`, và hàm nó trả về đặt form trở lại. App không bao giờ chép markup của dấu.
- Chỉ một toast thì chưa phải kết thúc quy trình: nó trượt đi và để lại form như chưa có gì xảy ra. Toast vẫn có thể đi kèm dấu này.
- Khi hỏng thì không bao giờ hiện tick. Form giữ nguyên, lỗi hiện đúng chỗ của nó.
- Bài kiểm trình duyệt của repo chạy mỗi quy trình tới cuối một lần và phải thấy `[data-done]` hiện ra.

## 6. Kiểm

- Bài kiểm trình duyệt của repo import `scripts/sneat_glass_check.mjs` và chạy mọi mục `RULES` trên mọi trang, mọi mục
  `DIALOG_RULES` trên mọi hộp thoại nó mở, ở một khổ máy tính và một khổ điện thoại, cả hai theme, sau khi các hiệu ứng mở đã
  dừng, với giả lập focus bật (tab chạy nền không khớp `:focus`). Luật thêm ở đây thì thêm mục của nó ở đó trong cùng thay đổi;
  mỗi mục mới được chứng minh đỏ bằng cách làm hỏng thứ nó canh - với code vẫn build được: bài kiểm build lại trước khi chạy, nên
  build hỏng không bao giờ để nó kiểm một bundle cũ.
- Thứ DOM không chứng minh được là phép đo của bài kiểm trình duyệt, mỗi phép được chứng minh đỏ cùng cách:
  - **thanh cuộn dưới tiêu đề:** chụp dải ở mép phải ô cuộn (`Page.captureScreenshot`) khi ô ở đầu, đọc màu con trượt ngay dưới
    tiêu đề, và không điểm ảnh nào của cột thanh cuộn cạnh tiêu đề được mang màu đó (đảo overflow của ô trước, để luật vừa đổi
    hiện ra);
  - **kéo cột:** con trỏ thật (`Input.dispatchMouseEvent`) kéo một tay kéo rộng thêm 80 px và hẹp đi 200 px trên vài bảng, và cột
    được kiểm THEO ĐỘ RỘNG VẼ RA (bề rộng `th`) so với độ rộng đã đặt; ô tiêu đề bị vẽ lại phải có lại tay kéo và kéo được;
  - **đường bay khi ghim:** ghi lại `Element.animate` - bộ lọc vừa ghim xuất phát bên dưới chỗ của nó trên thanh, bộ lọc vừa bỏ ghim
    xuất phát bên trên chỗ của nó trong popover;
  - **bản nháp:** hai lựa chọn trong popover giữ nguyên các dòng và số đếm cho tới khi bấm Áp dụng, lúc đó cả hai cùng chạy;
  - **cú bấm:** mỗi nút có chữ của hộp thoại, khi bấm bằng con trỏ thật và đang giữ, vẫn giữ cỡ của nó;
  - **lần mở sạch:** mỗi trang mở trong hồ sơ chưa áp gì không có số đếm bộ lọc và không có nút X (kỳ trang luôn có không phải bộ
    lọc); nơi nút X hiện sau khi đặt một bộ lọc, bấm nó thì số về 0, X mất và các dòng đang hiện thay đổi.

## 7. Ai dựng phần nào trong một hệ

Trong một hệ, khung là MỘT gói do system-manager giữ (`frontend/shell/`, `Frontend_173_Shell`) và phát theo số
(`Rule_Keys_90_AppFamilyContract` bước 6). Luật của skill này áp trên mọi trang của mọi app; ai dựng từng phần:

| Phần (mục) | Ai dựng |
|---|---|
| đầu trang hai hàng (§2b), menu, đường dẫn, menu tài khoản, dòng thương hiệu | khung (`Skill_App_Shell`) |
| thanh trang và cụm tìm của nó (§1), popover bộ lọc, ghim, bản nháp và xoá lọc (§5), ô lọc, nút góc nhìn | khung; trang đưa bộ lọc, công cụ và góc nhìn của nó |
| khung đứng yên, thẻ trang phủ kín khung, dòng tiêu đề ghim, kéo cột, thanh cuộn dưới tiêu đề (§2, §5) | khung; trang chỉ vẽ một bảng thường |
| hộp thoại S / M / L (§3), toast, chú thích duy nhất (§5), Cài đặt và cài đặt bố cục (§4) | khung; trang đưa nội dung cho hộp thoại |
| nội dung một trang: thẻ, dòng, ô, biểu đồ, tên, ngày, dòng ghim riêng của nó | app (`Skill_App_ShellUse`) |

Một app chuyển sang kiểu này, theo thứ tự:
1. Khai `{"style": "SneatGlass"}` ở `frontend/config/ui.json`; `zemory sync` mang về skill này, `app-sneat`, `app-glass`,
   `app-shell-use` và `scripts/sneat_glass_check.mjs`.
2. Ghim một bản khung đã phát và gắn nó với config của app (`Skill_App_ShellUse` §2–3); gỡ mọi phần khung riêng của app - app không
   bao giờ dựng một phần mà bảng trên giao cho khung.
3. Dựng mọi trang danh sách thành nội dung trang (`Skill_App_ShellUse` §4): bộ lọc khai báo, mỗi giá trị nhận khi nó có hiệu lực
   (khi Áp dụng trong popover, ngay lập tức trên thanh), cắt bởi
   server ở nơi dòng bị giới hạn; công cụ và góc nhìn đưa cho thanh trang.
4. Chạy phép kiểm: bài kiểm trình duyệt của app import `RULES` và `DIALOG_RULES`, chạy chúng trên mọi trang và hộp thoại CÓ gắn khung,
   ở một khổ máy tính và một khổ điện thoại, cả hai theme, và chạy các phép đo của §6; xanh trên mọi trang trước lần phát hành đầu
   của app trong kiểu này.
5. Báo system-manager khi app đã chạy trên đường dẫn của nó, để bảng app và cổng điều hướng của hệ dẫn tới nó.

Repo không thuộc hệ nào tự dựng khung theo §1–§5, lấy frontend của system-manager làm mẫu sống.

## Implements · Thi hành luật
- `Rule_Keys_62_DesignChangeApproval` — the look of a kind is approved on its template before it is ported · kiểu được duyệt trên template trước khi chép sang app
- `Rule_Gate_97_BarOneSize` — every control of the page bar is the bar's one size · mọi control của thanh trang cùng một cỡ
- `Rule_Keys_90_AppFamilyContract` — in a family, the frame of this kind is built once by the system-manager · trong một hệ, khung của kiểu này do repo quản hệ dựng một lần
