---
version: 112
lang: vi
---

# app-report — trang báo cáo của app

> Skill CHỨC NĂNG dùng chung cho mọi app có trang báo cáo, kiểu nào cũng vậy (`app-sneat-glass`, `app-glass` …), đứng cạnh
> `app-cross-filter` (các visual lọc lẫn nhau). Luật ở đây là luật đọc của chuẩn Power BI White (`pbi-white` §4–§5r, đã
> chốt với chủ report qua nhiều lượt), viết lại cho trang web; cơ chế riêng của file Power BI (bookmark, khoá JSON, Desktop
> tự sửa file khi Save, lưới toạ độ 5 px) vẫn ở `pbi-white`. Mỗi luật có phép kiểm trong `scripts/report_layout_check.mjs`
> (tên trong ngoặc vuông), bài kiểm trình duyệt của repo chạy trên mọi trang báo cáo; markup mà phép kiểm đọc ở §9.

## 0. Luật đầu tiên: một trang là một màn hình

- **Trang báo cáo vừa một màn hình, không cuộn** (v85). Luật này đứng trước mọi luật bố cục khác ở đây: người xem chỉ so sánh được
  những gì thấy cùng lúc. Nội dung nhiều hơn một màn hình thì làm theo thứ tự:
  1. bỏ phần không cốt yếu với câu hỏi của trang, bỏ hình lặp lại số của hình khác;
  2. xếp cạnh nhau: biểu đồ xu hướng tới 12 điểm ít nhất hai cái một dòng, biểu đồ nhỏ và donut ba bốn cái một dòng;
  3. chỉnh lại cỡ các panel để các hàng chia nhau chiều cao màn hình (v86): panel ít nội dung nhường chiều cao và bề rộng cho panel
     nhiều nội dung, bảng dài cuộn trong khung của chính nó. Panel chỉ thu tới mức còn đọc được: số và tên hiện đủ, chữ từ 12 px,
     không cái nào đè cái nào, donut không nhỏ hơn vòng của nó (15rem);
  4. tách trang là cách cuối, chỉ khi cả ba cách trên gộp lại vẫn không vừa: phần còn lại sang trang khác của board, trong
     các tab đang có. Tab của board là của người dùng: agent đưa hình và số đo của trang rồi chờ lời họ trước khi thêm, dời hay đổi
     tên một trang, và không bao giờ đặt tab, nút đánh số hay màn hình con bên trong trang (v93). [rp-one-tab-bar] Tách theo chủ đề
     của trang: panel và thẻ nói về nó đi cùng nhau, mỗi phần một câu hỏi, không cắt theo chỗ hết trống (v90).
- **Chiều cao các hàng panel cố định trong code, theo từng cỡ màn hình** (v97, chủ 25/12: panel tính một lần, lúc vẽ hoặc
  lúc sửa; chủ duyệt rồi thì lưu thành cố định, và cố định gồm mọi cỡ màn hình). Khi chủ bảo
  dựng hoặc sửa một
  trang, chiều cao tính
  bằng cách tối ưu của bước 3 trên từng màn nằm ngang của danh sách mà trang vừa một màn (skill app-screens), người dựng chỉnh tay nếu
  cần. Chủ duyệt rồi thì ghi cho mỗi màn tỉ lệ phần màn hình của từng hàng vào file chiều cao của app. Trang chủ không bảo sửa thì
  không tính lại. Lúc chạy, trang có chiều cao ghi sẵn không đo và không chia lại: mỗi hàng cao đúng tỉ lệ của màn gần nhất. Số về
  muộn, bộ lọc hay lọc chéo không làm hàng nào đổi cao. [rp-heights-fixed]
- **Áp trên màn hình nào:** mọi màn hình máy tính nằm ngang trong danh sách (skill app-screens) rộng từ 1200 px và có vùng trang cao từ
  700 px. Điện thoại, màn dựng đứng và cửa sổ nhỏ hơn thì xếp chồng và cuộn.
- **Trang chỉ được cuộn khi người dùng yêu cầu** cho đúng trang đó, và cuộn ít nhất có thể: gốc trang mang `data-rp-scroll="<lý do>"`,
  lý do ghi trong plan của repo. Agent không bao giờ tự đặt. Ở cách xem mọi trang nối nhau (người dùng chọn), mỗi trang vẫn vừa một
  màn hình.
- Không làm cho vừa bằng cách thu nhỏ trang [rp-no-page-scale], cắt chữ [rp-no-cut], hay đặt một hộp cuộn chứa nhiều hình. [rp-one-screen]
- **Trang không để trống màn hình** (v95): trên màn hình trang áp dụng, visual thấp nhất của trang chạm đáy vùng trang, lệch không quá
  40 px. Các panel giãn cao ra cho kín, hoặc thêm một panel thuộc nội dung của trang; không bao giờ để một dải màn hình trống dưới dòng
  cuối. Nội dung đứng ngay dưới trang (một danh sách có phân trang dưới các chart) được tính (v96): visual thấp nhất cách nó không quá
  40 px, và chính nó chạm đáy vùng trang, lệch không quá 40 px. Trang người dùng cho cuộn (`data-rp-scroll`) không bị xét. [rp-page-fill]

## 1. Phần trăm

- **Mọi % ghi rõ so với gì** — kỳ (MoM · WoW · QoQ · YoY · LMTD) hoặc mẫu (vs chỉ tiêu · của tổng …) — ngay trong chữ của
  nó, hoặc với tỷ trọng thì trong tiêu đề visual. `55,7%` trơn là sai. Trang lọc tháng đang chạy so lũy kế tháng với cùng số
  ngày của tháng trước (LMTD), không so nửa tháng với cả tháng. [rp-pct-period]
- **Mọi % phải khai** chiều hoặc tỷ trọng: `up` (tăng là tốt) · `down` (tăng là xấu: huỷ, chi phí, hoàn tiền) · `share` (một
  phần của tổng, không tốt xấu). Chưa khai ⇒ đỏ. [rp-pct-declared]
- **Chỉ hai màu, theo chiều đã khai:** tốt xanh, xấu đỏ (chỉ số `down` tăng thì đỏ); tỷ lệ đạt chỉ tiêu lấy ngưỡng 1; tỷ
  trọng không tô màu. Không có dải vàng "gần đạt", không % xám cố định. % trong ngoặc không có dấu ("(5,8)%", số âm hiện bằng ngoặc theo cài đặt của người xem) là số âm (v23, 16/11). Mọi số trong ngoặc cũng là số âm, có hay không có dấu trừ bên trong: `(132) lỗi`, `(-43,2) pp` (v24, 18/11). [rp-pct-color]
- **Card mà con số chính đã là tỷ lệ** (% chỉ tiêu, % biên lợi nhuận) ghi thay đổi bằng điểm %: `+2,5 pp MoM`, không ghi %
  lần nữa. [rp-pct-pp]

## 2. Card

- **Một card nói ba điều trên ba dòng** (v87): tên, số chính, một dòng phụ (mức thay đổi kèm mốc so, hoặc một thông tin khác) - mỗi
  thứ đúng MỘT dòng, không bao giờ nhiều hơn, mọi card của app như nhau. So sánh thứ hai, chỉ tiêu, ghi chú đưa vào tooltip. Tên
  ngắn, hai tới bốn chữ; icon đứng cạnh, không chiếm dòng. [rp-card-three]
- **Card nhỏ** (v87): vừa ba dòng cộng lề của khung, cao tối đa 9rem; chiều cao dư ra dành cho các panel bên dưới. [rp-card-three]
- **Hàng card chỉ chứa card** — không chart, không bảng — card nào cũng có dòng %. **Ít nhất bốn ở trang tổng quan**, trang đầu của
  board (board một trang thì trang đó là tổng quan); trang khác
  có bao nhiêu tuỳ chủ đề, hoặc không có (v90): biểu đồ hay bảng nói thay cũng được. Phần sau của tab nhiều phần cũng là trang như
  vậy; phần đầu được xét như chính tab đó (v105). [rp-cards]
  (v28, 19/11, Dashboard Cons_Gate_102 §18: "mỗi trang có ít nhất 4 card"; từ v90 chỉ trang tổng quan) Trang tổng quan thiếu thì bù cho đủ bốn, theo thứ tự: số liệu
  mà biểu đồ và bảng của chính trang đang đọc, giữ bộ lọc của chúng; rồi số liệu của các trang khác cùng dashboard mà dashboard đã
  tải. Card chỉ ra "—" thì bỏ. Không áp cho trang xuất dữ liệu (một bảng, không card) và board mà chủ đã chốt giữ card riêng (repo
  khai báo). Thay luật v27 bỏ cả hàng khi trang chỉ có 1–3 card mới.
- **Hàng card đứng riêng một dòng** (v10): không chart,
  donut hay bảng nào đứng cạnh nó trong cùng một hàng của lưới - chart của cùng chỉ số đặt ở hàng dưới. [rp-cards-apart]
- **Hàng thẻ là dòng đầu tiên của trang** (v76): không chart, donut hay bảng nào đứng trên nó, dù report được dựng lại đặt visual
  sinh ra thẻ ở đâu (report để dải số dưới hai dòng bảng thì trang vẫn mở đầu bằng thẻ). [rp-cards-first]
- **Hàng card nằm trên một hàng có cùng số panel thì thẳng mép với chúng** (v15): mỗi card rộng bằng panel bên dưới, lệch tối đa
  2 px, kể cả khi panel nới ra cho bảng - card đi theo bề rộng panel (px bố cục: khung có zoom làm thu số đo khung chữ nhật, không
  thu bề rộng được đặt). [rp-cards-aligned]
- **Card cao vừa nội dung của nó** (v10): không bị kéo cao theo khối đứng cạnh - tối đa 1,6 lần
  các dòng chữ cộng padding, đo trên phần card vẽ ra (v11: `.card-body` của card Sneat giãn theo card). [rp-card-fit]
- **Card quá nhiều cho một dòng thì chia trên dưới thành các dòng đều nhau** (v11): card giữ đúng cỡ và thiết kế - không
  bao giờ bị ép hẹp dưới 140 px để giữ một dòng; các dòng dài đều nhau (8 → 4 + 4, 15 → 8 + 7, 7 → 4 + 3) và không card nào
  đứng một mình một dòng. [rp-cards-wrap]
- **Thẻ chỉ số mặc nền thẻ gốc của khung; tông của nó nằm ở biểu tượng** (v65, người giao việc 12/12, thay nền pha màu của v12): khung
  tô thẻ chỉ số như mọi thẻ khác (kính, hoặc nền đặc); thẻ không mang `data-tone` và app không đặt nền, vạch hay viền màu tông
  lên nó. Tông chỉ tô biểu tượng (`<span class="avatar-initial bg-label-<ô>">`), con số giữ màu chữ, dòng chênh lệch mang màu
  theo nghĩa của nó. Khoá bởi `Rule_Gate_98_FigureCardTone` (hook chặn mọi nền đặt lên thẻ). [rp-card-tone]
- **Con số không bao giờ làm tròn về 0 kèm đơn vị** (v10: Group Size 1,75 hiện "0 k"): giá trị nhỏ hơn đơn vị thì
  hiện bằng đơn vị nhỏ hơn hoặc số đầy đủ; không bao giờ có `0 k` · `0 tr` · `0 tỷ`. Số 0 thật (`data-rp-raw` bằng 0) giữ đơn vị người xem đã chọn (v24, 18/11). [rp-figure-scale]
- **Số vừa một dòng thì không xuống dòng** (v25, 18/11: "88.76 %" bị ngắt đôi cạnh thanh bar còn dư chỗ): nhãn số, số cuối
  thanh bar, số trên thẻ và số trong bảng đứng một dòng; chart bar rút ngắn thanh để số vừa (cột số rộng bằng số dài nhất,
  `white-space: nowrap`). Chỉ tên được xuống dòng, tối đa hai dòng. Tên bị cắt còn hai dòng (`-webkit-line-clamp`, hay khung ẩn phần tràn) tính số dòng
  hiện ra, không tính các dòng bị giấu (v33, Dashboard 20/11). [rp-figure-one-line]
- **Tiêu đề card vừa card;** dài thì rút gọn (bỏ vế phụ, nghĩa đủ ghi vào bảng giải thích của trang), không thu nhỏ chữ riêng
  một card — tiêu đề một hàng cùng cỡ, con số cũng vậy. [rp-card-label]
- Màu số trên card theo thứ tự màu của theme (card *i* → màu *i*).

- **Số của card không bao giờ tràn mép** (v13): số là chữ (tên nhà hàng) thì nhỏ lại theo bề ngang card, vẫn dài thì
  "…"; card một nhà hàng hiện tên ngắn, tên đủ ở tooltip, không lặp ở dòng dưới. [rp-card-no-overflow]

## 3. Màu và nhãn của chart

- **Chart nào cũng đánh dấu chuỗi và lấy màu theo thứ tự màu theme,** nối tiếp trong một màn; **hai chart cùng màn không
  trùng màu chính.** Chuỗi so sánh (LY · LM · LMTD · chỉ tiêu) là các bậc xám.
  Biểu đồ chồng theo một trường mà chú giải của nó có thì mặc màu của trường đó; điểm hai trường
  (`data-cf-dim="group|method"`) được tính khi chú giải có một trong hai (v20). [rp-chart-colour]
- **Nhãn số không có khung nền; mọi nhãn % in đậm.** Chart nào cũng hiện số (`app-sneat-glass` [chart-labels]). [rp-label]

- **Mỗi điểm dữ liệu khi trỏ vào đều cho biết nó là gì** (một cột, một đoạn cột chồng, một chấm, một lát), kèm giá trị,
  như Power BI - qua tooltip của khung (`data-tip`, nhiều dòng bằng `\n`), không dùng `title` của trình duyệt.
  [rp-tooltip]

- **Chart có legend theo một trường thì vẽ chồng theo legend** (v13): cột hay thanh chia
  theo giá trị của legend, màu của report, mỗi phần đủ rộng (6 % bề dài) mang số của nó, tổng ở cuối thanh hay đầu cột.
  Legend là các measure (Revenue · EBITDA cạnh nhau) không phải trường: cột nhóm cạnh nhau, số trên đầu mỗi cột (v16).
  [rp-stacked-labels] Các chart chồng theo cùng một trường mang màu cố định của trường đó ở mọi chart của trang (mỗi giá trị một
  màu, như xếp loại A/B/C/D) - hai chart như vậy trùng màu là đúng; chart một chuỗi vẫn lấy màu chính riêng.
- **Số của chart không đè nhau** (v13; mọi chart ở mọi board, v19 - 14/11: số không đè nhau; chỗ nào trùng thì nhãn đứng
  cách ra một chút, có đường trỏ về điểm của nó, như Power BI): không hai nhãn số nào của một hình giao nhau -
  kể cả số của đường đè số của cột trong
  chart kết hợp; nhãn sắp đè nhãn khác thì dời xa điểm của nó, lên trước, hết chỗ thì xuống, kèm một đoạn trỏ mảnh
  (`data-rp-leader`) từ nhãn về điểm, như Power BI; nhãn mang màu chuỗi của nó.
  Nhãn app đã ẩn để giữ các nhãn khác tách nhau (visibility hidden, opacity 0) không được vẽ, không tính (v20). Hai nhãn so
  theo hình đã vẽ - số xéo so theo hình đã xoay, không theo hộp thẳng: hai số xéo cạnh nhau tách nhau khi hai dòng chữ tách
  nhau (v34, Dashboard 20/11). [rp-labels-apart]
- **Không chữ nào dựng đứng** (v19, 14/11: cấm dựng đứng): số hay tên dài quá chỗ thì nghiêng 45°, không bao giờ 90° -
  không `writing-mode: vertical-*`, không xoay chữ gần một phần tư vòng; cột hẹp tới mức số nghiêng cũng không vừa thì số nằm
  trong tooltip. [rp-no-upright]
- **Nhãn trục không bao giờ đè nhau** (v28, 19/11, Dashboard Cons_Gate_102 §16), mọi biểu đồ. Thử theo thứ tự, cái đầu tiên
  vừa: ngang 1 dòng → xéo 45° → xuống hàng nằm ngang, tối đa 3 dòng → xuống hàng rồi xéo → biểu đồ nới rộng và cuộn ngang (độ
  rộng có trần, app-base). Đã cuộn thì tên dài cũng xéo; vẫn quá sát thì chỉ ghi cách quãng mỗi k tên, tên bị bỏ xem trong tooltip.
  Tên không bao giờ làm cột rộng ra. Không tên nào vượt mép panel, kể cả tên xéo ở cuối trục: hết chỗ thì nằm ngang xuống
  nhiều dòng, rồi cắt bằng "…" ngay tại mép, xem đủ trong tooltip (v107). Tên phải mang `data-rp-tick`: phép kiểm không đọc chữ
  nào khác, nên biểu đồ thiếu nó thì không được kiểm. [rp-axis-labels]
- **Cột không bao giờ dính sát nhau** (v28, §17): các cột trong một nhóm chiếm 70 % chỗ của nhóm; chật thì cột bóp nhỏ lại, không
  xích gần nhau. [rp-bar-gap]
- **Số trên đầu cột không chồng lên nhau** (v28, §17): số nào sắp che số đã hiện thì ẩn, xem trong tooltip (nhãn bị ẩn không tính,
  rp-labels-apart). Phép so dùng đúng hình chữ đã vẽ - chữ xéo so theo hình đã xoay - và chạy lại khi biểu đồ chuyển sang tên xéo
  hoặc khi cột mọc xong. [rp-bar-values-apart]
- **Tooltip mỗi dòng một thông tin, "Trường: Giá trị"** (v13): `Tháng: T3` · `Xếp loại: C` · `Số NH: 15` · `Tỷ lệ: 36%`,
  số viết đủ (244.008.536.989), không cắt thành tỷ / tr / k; % và điểm giữ dạng. Máy chỉ chấm giá trị là con số; tên lấy từ dữ liệu ("Voucher: HN - Giải khát chỉ 9k") không bị chấm (v20, Dashboard 15/11). [rp-tip-field-value]
- **Tooltip ghi đủ mọi mục của chú giải** (v22, 16/11): chart có chú giải từ hai chuỗi trở lên (combo, cột nhóm, cột chồng,
  nhiều đường) cho mọi mark của một mốc trục cùng một tooltip - tên mốc rồi từng mục chú giải "Tên: số" theo thứ tự chú giải,
  như tooltip combo của Power BI. Chú giải là các mục trên trục (mỗi mục một mark) thì không xét. [rp-tip-all-legend]
- **Chữ và số một cỡ** (v43; trước là v22): Cài đặt › Số liệu › Cỡ chữ của bảng (`--num-scale` trên `<html>`, ba cấp, khung
  1.49.9) phóng cả bảng - số (`data-rp-num`) cùng chữ. Nhãn trên chart (`data-rp-label`) không theo thiết lập này: số trên chart
  cùng cỡ với chữ của chart đó, nên thiết lập của bảng không bao giờ làm số của chart to hơn chữ (người giao việc 27/11). Số ở
  giữa donut là KPI của chart, giữ cỡ như thẻ KPI. [rp-num-size]
- **Màu trên một con số nói mức của nó, không bao giờ để trang trí** (v13, như tô màu có điều kiện của Power BI): một thang mức cho cả app, tốt tới xấu - xanh · vàng ·
  cam · đỏ; xếp loại A/B/C/D theo cùng thang; sọc xen kẽ của bảng không bao giờ đè ô tô theo giá trị; không màu tím hay info cho một
  mức. [rp-value-colour]
- **% so chỉ tiêu tô theo giá trị thật** (v13): < 40 % đỏ · 40 tới < 70 % cam · 70 tới < 100 % vàng · từ 100 % xanh - bốn màu, không bao giờ hai.
  [rp-target-graded]

## 4. Bảng

- **Mọi bảng một kiểu:** header đậm có nền, dòng xen màu, dòng tổng đậm, chỉ kẻ ngang; cột % tô theo chính chỉ số đó (§1);
  heat map (màu theo cường độ) được giữ. Tên cột là chữ người đọc, không để tên field (`chi_tieu`, `StoreName2`). [rp-table-style]
- **Bảng không dùng cho ít thông tin:** một dòng ⇒ card nhiều giá trị; một chiều ≤ 6 giá trị (không có trường cột) ⇒ chart,
  chỉ số khác đơn vị để trong tooltip (v11), kể cả khi nó có nhiều measure. Bảng là visual của chính report đang dựng lại
  (`data-pbi-visual` trên nó hoặc khung cha) thì giữ là bảng dù ít nhóm - report đọc đúng như nó là (v35, 20/11, Dashboard
  Cons_Gate_102 §1; thay câu "kể cả khi report vẽ nó thành bảng" của v11); bảng một dòng thì vẫn là card. Bảng chi tiết (mỗi
  dòng một bản ghi) được miễn; bảng ít nhóm không bao giờ được khai là bảng chi tiết. [rp-table-few]
- **Không gì cuộn ngang trong khung, không bảng nào tràn ra ngoài panel** (bề rộng cột đo lúc vẽ lần đầu, nên header được xuống dòng; điện thoại cho bảng dữ liệu cuộn ngang trong khung, app-base M5). Bảng trải theo kỳ chỉ hiện các kỳ gần nhất (cửa sổ đi theo bộ lọc trang); cột rộng
  vừa số dài nhất, tổng vừa khung; vẫn không vừa thì đổi sang triệu một chữ số lẻ. Bảng dài cuộn dọc trong khung của chính nó (§0). Hộp cuộn ngang riêng của
  bảng (`table-boxed` của app-sneat-glass) không phải là cuộn khi bảng vừa nó: chỉ bảng rộng hơn panel, hay hộp có nội dung tràn, mới
  phạm luật này (v13). [rp-no-side-scroll] Trang chỉ có một ma trận (visual dữ liệu duy nhất là bảng - P&L mười hai tháng, như trang của
  report) thì cuộn ngang ma trận trong khung riêng của nó, không bao giờ tràn ra ngoài panel (v16).
- **Số trong bảng theo định dạng số của từng người** (v9): Cài đặt > Số của khung chung (đơn vị, số lẻ, làm tròn, dấu phân cách, số âm), lưu trên
  `<html data-num-format>`. Ô số nói nó là gì (`data-rp-num` = `money` · `count` · `pct`) và giá trị gốc (`data-rp-raw`), và
  hiện đúng định dạng đó (`fmtNum` của khung); số đếm có phần lẻ thì giữ phần lẻ, tối đa hai chữ số (v89: 0,08 từng hiện 0), số lẻ người xem chọn cho số đếm là mức hiện ít nhất; số âm tô đỏ mang `text-danger`. Theo khung 1.33.6 (v24, 18/11): số nhỏ hơn đơn vị đã chọn hạ xuống đơn vị nó đủ lớn (275.000 khi chọn `tr` hiện `275 N`), kiểu ngoặc vẫn giữ dấu trừ `(-132)`, số đếm nguyên theo luật (số người) mang `data-rp-whole` và không có phần lẻ, tiền theo đơn vị hiện đúng số lẻ đã chọn, xem theo đồng thì không làm tròn (v111, khung 1.85.8). Chart và card KPI giữ cách hiện riêng. [rp-num-format]
- **Bảng hiện ít nhất mười dòng**, phần còn lại cuộn trong khung của chính nó, và vẫn nằm chung trang với các hình khác (v7);
  mười dòng theo chiều cao thật - dòng hai hàng chữ cao hơn - không phải chiều cao cố định. [rp-table-rows-cap] Bảng duy nhất của trang được cao hết trang, trong khung thật sự cuộn được (v16).
  Mười dòng là sàn, không phải trần: bảng còn phải cuộn thì giãn hết phần màn hình trống dưới trang, tới đáy màn hình - không
  để dòng cuộn trong khung mà dưới trang trống (v17, 14/11). Có hình nằm dưới bảng thì bảng giữ mười dòng. Mười dòng cao hơn vùng dưới thanh trên (`--table-room`) ⇒ hiện số dòng vừa
  vùng đó (v44, Dashboard 30/11 ở D4: dòng hai hàng chữ, mười dòng cần 662 px, vùng chỉ 499). Điện thoại nhận theo độ rộng
  hoặc chiều cao từ 500 px trở xuống (v45, skill app-screens v2). Một màn hình đứng trước (§0): mười dòng làm trang vượt màn hình thì
  bảng chỉ hiện số dòng mà trang còn chỗ (v85); phép kiểm đo màn hình đó như rp-one-screen, trả lại phần zoom khi tỉ lệ của khung đang tắt (v101).
- **Bảng không bao giờ hiện dưới năm dòng** (v110): bảng có từ năm dòng trở lên hiện ít nhất năm dòng trọn vẹn trong khung, dòng hai
  hàng chữ tính là một dòng; bảng ít dòng hơn thì hiện đủ. Việc gói vừa một màn hình (§0, v85) dừng ở mức đó: bảng bị bóp dưới năm
  dòng thì lấy chiều cao của các panel bên cạnh hoặc tách hàng (§0 bước 3-4), không cắt dòng. [rp-table-rows-floor]
- **Cách cho bảng vừa panel** (v15, cách giữ rp-no-side-scroll): bảng rộng hơn panel ở lề của kit thì dùng lề ô hẹp; đo cả hàng
  một lần, bảng được nới tới cỡ cần chỉ khi mọi panel của hàng vẫn vừa (donut/chart giữ 15rem), không thì tách hàng thành ít dòng
  đều nhất mà panel nào cũng chứa trọn bảng của nó (năm panel: 3 + 2) - không bao giờ giữ tỉ lệ của report bằng cách cắt chữ;
  tiêu đề xuống dòng giữa các từ, không bẻ giữa một từ; ma trận có trường cột hơn 24 giá trị (80 cửa hàng làm cột) lật lại, các
  giá trị đó thành dòng, màu đi theo ô; bảng chỉ đứng riêng một hàng khi các cột
  của nó cần (rp-panel-alone), dù report đặt nó rộng bao nhiêu (v87).
- **Bề ngang của bảng chia cho các cột theo thứ tự này** (v87, v92):
  1. mọi tiêu đề nằm trên một dòng, khi chữ trong các cột vẫn đủ chỗ;
  2. cột có giá trị dài bằng nhau hoặc gần bằng nhau (mã, ngày, số lượng, số tiền) rộng bằng giá trị dài nhất hoặc tiêu đề của nó,
     không rộng hơn;
  3. phần dư chia cho các cột chữ dài (nội dung, tên món) theo độ dài trung bình của chữ trong cột; chỉ có một cột như vậy thì nó
     nhận hết; vẫn thiếu thì chữ xuống dòng;
  4. còn dư từ 40 % dòng trở lên mà không chữ nào cần ⇒ bảng chung dòng với panel khác (rp-table-slack);
  5. nhiều cột số ngắn dưới tiêu đề dài ⇒ lấy số làm mốc bề rộng, tiêu đề xuống tối đa hai dòng: tiêu đề nào cần ba dòng thì cột của
     nó rộng thêm tới khi còn hai. [rp-head-lines]
- **Không chữ nào của bảng bị cắt** (v76): không "…", không chữ bị xén, không từ bị bẻ đôi qua hai dòng, ở tiêu đề, tên hay dòng
  tổng. Bảng giữ dòng của nó bằng cách cắt chữ là thiếu chỗ y như bảng tràn khỏi panel: hàng tách thành các dòng đều. Chỉ tên kẹp
  hai dòng (`-webkit-line-clamp`) được cắt. Áp cho mọi màn hình, cả điện thoại (v77): bảng trên điện thoại cuộn ngang trong khung của
  nó thay vì cắt chữ. Luật này là của bố cục tự động: cột người dùng tự kéo hẹp dưới chữ dài nhất (khung 1.85.9: `data-tight` trên
  bảng ghi cột đó) là của họ, chữ xuống dòng, và luật không đọc các ô của cột đó (v112). [rp-no-cut]
- **Hai bảng dư chỗ chung một dòng** (v76): bảng đứng riêng một dòng mà chữ của nó chỉ cần từ 60 % dòng trở xuống (cột đầu bị kéo
  qua chỗ trống) chung dòng với một bảng như thế khác của trang mà chữ vừa đứng cạnh, mỗi panel rộng đúng bằng chữ của nó cần; cột
  đầu không bao giờ là cột ôm phần chỗ thừa. [rp-table-slack]
- **Bảng tự cân cột của chính nó** (v82): cột rộng hơn dòng dài nhất của nó quá 60 px nhường chỗ cho tiêu đề của cột khác đang
  xuống hai dòng, hay cho ô đang bị cắt - tiêu đề bị gãy trước, mỗi tiêu đề về một dòng, phần còn lại chia đều; cột đang bị cắt thì
  không có chỗ để nhường. Khung tự làm việc này cho mọi `table[data-resize-id]` (shell 1.79.2): cột ngắn trọn một dòng, cột chữ dài
  nhất nhận chỗ còn lại. App không tự đặt bề rộng cột ở đó và không đặt `max-width` lên chữ trong ô, vì như vậy cột không dùng được chỗ
  của nó (v84). [rp-col-slack]
- **Không cột trống** (v15): ma trận không hiện cột mà mọi số đều trống, như Power BI không hiện mục không có dữ liệu (như dòng
  trống). [rp-blank-cols]
- **Tiêu đề không là tên trường** (v15): kiểu CamelCase (`StoreName2`, `ShortName`) hay có số bản sao (`Vị Trí1`) thì đọc tên
  của trường trên trang. [rp-header-words]
- **Câu chữ không là ô bảng** (v15): measure chữ không có trường (kết luận, nhận xét) là khối chữ xuống dòng trong panel.
  [rp-sentences] Ô gồm nhiều dòng ngắn, mỗi dòng một tên (một sản phẩm quy ra hai, ba sản phẩm gốc), khai danh sách đó
  `data-rp-lines` và mỗi dòng được xét riêng (v68). Measure chữ viết ra một số (số đếm, % theo công tắc) thì hiện như số đó, theo định dạng của người xem.
- **Số sắp theo giá trị** (v16): số viết kèm đơn vị (`2,8 tỷ`, `15 tr`, `3k`) không phải số với bộ sắp đọc chữ; ô mang giá trị
  của nó (`data-sort-value`, chữ số trơn, không dấu phân cách). Dòng tổng đứng ngoài phần thân được sắp (`tfoot`): luôn ở cuối.
  [rp-sort-value] Bấm tiêu đề thì cột được sắp và không panel nào đổi bề ngang: panel chỉ nới cho bảng phần bảng tràn ra ngoài
  khung, không bao giờ lấy bề rộng của chính bảng đã giãn theo panel (nó lớn dần sau mỗi lần đổi cỡ). [SORT_PROBE]

## 5. Bố cục

- **Visual cùng loại, cùng trường** (chỉ khác bộ lọc) **xếp một hàng,** cùng chiều cao, chia đều chiều rộng. [rp-same-row] Visual nào cũng trải hết hàng (chuỗi thời gian theo từng
  dòng P&L) thì xếp chồng (v16).
- **Hàng quá chật thì chia thành các hàng đều, cùng nội dung** (v25, 18/11: năm chart đường 340 px bị cắt tiêu đề, legend
  nằm cạnh tiêu đề ở hai panel, dưới tiêu đề ở ba panel): khi một hàng làm panel hẹp dưới khoảng 400 px, hoặc tiêu đề hay legend
  không còn vừa dòng đầu, các visual chia hàng đều - 5 = 3 + 2, 6 = 3 + 3 - không visual nào lẻ một hàng, mỗi hàng chia đều trên
  cùng một bề rộng. [rp-same-row] Trên một hàng, panel nào cũng giữ trọn tiêu đề, legend cùng độ cao, vùng vẽ cùng đỉnh cùng đáy
  (2 px). [rp-row-squeeze]
- **Chia đều là đều tuyệt đối** — hai khối định bằng nhau không lệch vài px (325 + 330). [rp-even-split]
- **Chart rộng theo số nhóm** (khoảng 60 px một nhóm); chart ngắn đặt cạnh nhau; chart ít thông tin (một chuỗi, ít điểm, donut
  vài lát) thì nhỏ — tối đa nửa màn — và donut nằm trong một hàng, không kéo thành cột. Chart dài (≥ 28 nhóm) dùng cả chiều
  rộng và không tự cuộn.
- **Không panel nào chiếm một hàng riêng** (v87): ít nhất hai panel một hàng, ít nội dung thì ba bốn cái, mỗi panel chỉ lớn vừa nội
  dung của nó. Được đứng một mình chỉ có: panel duy nhất của trang; biểu đồ từ 28 nhóm trở lên; bảng hay ma trận nhiều cột mà chữ
  cần từ 60 % bề rộng hàng - cột chữ dài chỉ tính 320 px vì nó xuống dòng được: bảng ít cột không thành bảng rộng chỉ vì một cột
  chứa cả câu. [rp-panel-alone]
- **Donut chung dòng** (v78): hai ba donut một dòng, hoặc donut đứng cạnh các visual khác - không bao giờ một mình một dòng,
  không rộng quá nửa trang; legend dài quá phần đầu khung thì xuống dưới tên và xuống dòng, không bao giờ đẩy donut thành một
  hàng riêng, và donut không bị bóp nhỏ hơn vòng của nó (15rem). Treemap ít phần vẽ thành donut. [rp-donut-row] Legend đứng ở chỗ
  panel còn dư, không bao giờ ở một chỗ cố định (v79). Khi legend đứng cạnh vòng, phần dư theo chiều ngang là bề rộng panel trừ vòng,
  khe và legend; phần dư theo chiều dọc là chiều cao panel trừ cái cao hơn trong hai. Bề rộng đo ở hộp mang `.donut-fit` khi panel
  có hộp đó, là hộp khung bố trí, không đo ở panel bao quanh nó (v99). Legend nằm dưới vòng khi vừa ở đó và phần dư theo
  chiều dọc lớn hơn (panel bị ô cao hơn bên cạnh kéo giãn); không thì đứng cạnh vòng, bên phải (panel rộng). Legend rộng vừa chữ của
  nó (một cột thì tối đa 60 % panel), không để tên ở một mép và số ở mép kia với vòng tròn trơ trọi ở giữa. Legend cao hơn vòng thì chia
  2 hoặc 3 cột đứng cạnh vòng, số cột ít nhất đủ để thấp bằng vòng, khi panel còn chỗ theo chiều ngang (v84). `.donut-fit` của khung
  (shell 1.78.0) quyết cả hai việc: hộp chứa vòng và legend mang class đó, app không tự viết luật flex hay cột cho nó. Phần nào có số
  chính đã là tỷ lệ thì không ghi tỷ lệ hai lần. [rp-donut-legend]
- **Chart ít mốc là chart nhỏ** (v78; chart theo tháng khi chọn một tháng): line hay area từ hai mốc trở xuống vẽ thành cột;
  chart từ ba mốc trở xuống không bao giờ thành một hàng riêng, dù legend dài - nó gộp lên dòng trên (thành khung thứ tư, dòng
  chia đều), tên xuống hai dòng, legend xuống dòng, không cắt. [rp-few-points]
- **Không chart cột nào trống quá 30 % chiều rộng** khi đã đủ dữ liệu (cột trải ít nhất 70 % vùng vẽ; danh sách thanh xếp hạng được miễn); màn không có lỗ. Thiếu nội dung ⇒ đề xuất thêm khối với
  chủ report, không phóng to chart. [rp-fill]
- **Top / Bottom N hiện đúng N** (phá hoà), dạng cột đứng, khi chưa phóng to. [rp-topn]
- **Top / Bottom N chỉ đứng ở trang tổng quan** (v108): trang tổng quan của board, nơi danh sách là một panel giữa nhiều panel,
  được hiện N mục đầu; mọi trang hay phần khác hiện đủ danh sách trong khung của nó (rp-table-rows-cap) - không tiêu đề Top N, không
  nút xem tất cả hay chỉ top. Phần mang tên của danh sách (Sản phẩm, Nhân viên) không phải trang tổng quan, dù nó nằm dưới trang nào.
  Trang tổng quan là gốc trang có `data-rp-overview`, hoặc trang có mục breadcrumb hiện tại hay tab đang chọn ghi đúng Tổng quan /
  Overview. Ở trang tổng quan, Top N có nút phóng to (rp-focus) và khi phóng to thì hiện đủ danh sách - mọi mục dữ liệu có
  (`data-rp-rows`), không cắt lại N mục đầu (v109). [rp-topn-overview-only]
- **Chart có số âm đứng trên trục 0 ở giữa** (v95, thay luật v94 vẽ số lỗ thành số dương): thanh hay cột âm mọc từ trục về một phía,
  dương về phía kia, cùng một thang; đường trục được vẽ (`data-rp-zero`), dấu giữ ở nhãn. Không bao giờ cắt một thanh về không vì số của
  nó âm. % được âm. [rp-negative-axis]
- **Đáy cột của các chart cùng hàng nằm trên một đường** (cùng chỗ cho nhãn trục). [rp-baseline]

- **Board không để ô trống** (v13): chart ngắn chồng một cột cạnh chart cao, danh sách dài (Top 10) đứng nửa hàng và
  cao bằng hai ô; mọi cột của một hàng chạm tới đáy hàng. (v47) Áp ở mọi trang: một hàng là mọi nhóm visual đứng cạnh nhau,
  dù markup nào xếp chúng (cả trang dựng theo report), và bảng bị hàng kéo cao thì dòng của nó lấp
  panel, hoặc cuộn trong khung lấp panel (v48; chart thì vùng vẽ giãn theo, rp-plot-fills; lề trong của panel không tính là chỗ
  trống; v49 một cột gồm mọi panel xếp chồng trong nó). [rp-no-hole]
- **Chart lấp tới đáy panel** (v16): panel bị kéo cao theo ô cao hơn cùng hàng (một bảng) thì vùng vẽ giãn theo - cột đứng trên
  đáy panel, đường trải hết chiều cao; chiều cao riêng của vùng vẽ là mức bắt đầu, không phải sàn: trang thiếu chiều cao thì hạ xuống, miễn còn đọc được (§0 bước 3). [rp-plot-fills]
- **Thanh xếp hạng chừa chỗ cho tên** (v13): cột tên 30 tới 40 % bề ngang thanh, tối đa hai dòng (tên đủ ở tooltip), không
  bao giờ thanh dài cạnh tên sáu dòng. [rp-rank-name]
- **Panel nào cũng phóng to riêng được** (v13, như focus mode của Power BI; v94: cả panel bảng): một nút (`.rp-focus-btn`)
  trên mỗi panel chart, donut và bảng, kể cả thẻ bảng của một danh sách nằm trên board. Ngoại lệ: thẻ số liệu, và danh sách
  duy nhất của một trang bảng (nó đã chiếm trọn trang). Nút được đọc từ thứ panel đang chứa, trên mọi trang (skill
  app-sneat-glass §5c [panel-enlarge]). Nút cao bằng một chip legend và cùng hàng; bấm thì visual chiếm đúng chỗ của các visual khác trong board - bề ngang của
  board, từ dưới thanh trang xuống chân cửa sổ - nền đặc, ở lớp phóng to (`--z-focus`, skill app-sneat-glass §2c): trên trang và khung chat AI, dưới mọi lớp nổi - menu, popover, tip và hộp thoại vẫn nằm trên (v40) - không bao giờ đè lên
  menu hay thanh trên (v38, nó chỉ phóng trong khung, tức chiếm hết chỗ của các bảng khác lúc đầu); bấm lại hay Esc thì trang
  về đúng như cũ. [rp-focus] [rp-focus-cover: FOCUS_PROBE bấm từng nút phóng to, đo chỗ visual
  đứng, thứ gì đè lên nó và nền của nó, rồi bấm Esc; nó phóng thêm một visual lúc trang đã cuộn rồi cuộn về đầu]
  Chỗ đứng được đo lại mỗi khi các thanh phía trên đổi chiều cao: visual phóng to lúc trang đang cuộn, thanh trên đang gập, không
  trượt đè lên bộ lọc hay panel khác khi thanh hiện lại. **Phóng to không bao giờ ra trắng** (v28, 19/11, Dashboard Cons_Gate_102 §19): mọi biểu đồ,
  bảng, card, khung chữ giữ nguyên nội dung khi phóng to. [rp-focus-whole]
  **Phóng to thì hiện số** (v80): phóng to là để đọc số, nên chart phóng to phải ghi số - ít nhất một số, và bốn phần năm số nó
  ghi; không số nào bị giấu vì chữ to hơn. Chart để số trong tooltip ở trang thường thì khi phóng to vẫn ghi số; cột nới ra theo
  chỗ của nó và số lấy cỡ chữ vừa phần cột, giữ đủ chữ số (không làm tròn cho vừa). [rp-focus-figures: FOCUS_PROBE]
  **Thôi phóng to thì mọi visual về đúng cỡ và chỗ cũ** (v54): một visual đã thôi phóng to mà đứng khác cỡ hay khác chỗ so với
  trước là một lỗi riêng, ghi cả hai hộp - phép kiểm không bấm lại nút của nó (bấm lại là phóng to nó lần nữa và để trang ở trạng
  thái phóng to cho phép kiểm sau). [rp-focus-whole: FOCUS_PROBE]
- **Trang giữ nguyên cỡ** (v15): không bao giờ thu nhỏ cho vừa màn hình (không transform scale trên trang hay một khối của nó);
  trang cao hơn màn hình thì chia thành nhiều trang (§0). Từng trang một tab hay mọi trang nối nhau là cách xem; không cách nào thu nhỏ. [rp-no-page-scale]
- **Danh sách báo cáo của phòng ban là các dòng rộng bằng trang** (v13): mỗi card báo cáo của trang
  danh mục là một dòng rộng bằng trang, các trang của nó trải đều bề ngang đó - không bao giờ card trong cột hẹp. [rp-catalog-rows]

## 6. Tab, tên, tiêu đề

- **Chỉ thêm tab vì quá tải** — nội dung không vừa một màn mà không phạm §4–§5; khi đó tách theo chủ đề (§0). Tab nào cũng đầy; hai
  tab thưa gộp lại dưới một chữ ngắn. Nhãn tab tối đa 10 ký tự và hiện đủ. [rp-tab-label]
- **Tên trang và tab** không mang mã phòng, không có chữ Report / Dashboard / Báo cáo; bảng chỉ một trang thì gọi là Tổng quan.
  [rp-page-name]
- **Trang tổng quan đứng đầu** (v74): board có trang Tổng quan (Overview) thì trang đó là tab đầu tiên ở mọi danh sách trang của board
  (dải tab, menu "thêm", thẻ ở trang danh mục) và board mở ra ở trang đó; các trang khác theo sau theo thứ tự đọc.
  [rp-tab-overview-first]
- **Một nội dung một trang, dù kỳ nào** (v75): hai trang của một board có cùng visual và cùng measure, chỉ khác kỳ (năm · quý · tháng ·
  tuần · ngày · giờ), là MỘT trang; kỳ được chọn bằng một công tắc trên thanh trang, và số, trục, phép so với kỳ trước đều đi theo kỳ
  đã chọn. Visual chỉ có ở một kỳ (trung bình theo thứ trong tuần, MTD, theo giờ) thì hiện khi chọn kỳ đó. Trang có nội dung riêng thì
  không gộp. Board có các trang chỉ chung một phần lõi thì gộp sau các trang giống hệt nhau. [rp-period-pages]
- **Một nội dung một chỗ** (v108; F6 của app-base, có cổng): hai trang hay hai phần của một board không bao giờ hiện cùng một bảng -
  cùng tiêu đề, cùng tiêu đề cột và cùng các dòng đầu. Bảng ở lại trang sở hữu chủ đề của nó (nhân viên của một kênh ở trang của kênh
  đó), trang kia bỏ bảng đi; trang tổng quan không lặp bảng của trang kênh. Bảng cố ý lặp thì gắn `data-rp-repeat="<lý do>"` lên nó
  hoặc lên khối bọc nó. [rp-one-home]
- **Visual nào cũng có tiêu đề,** canh trái, một cỡ trên trang; chú giải ở trên bên trái (donut thì bên cạnh). [rp-title]
- **Tiêu đề và chú giải chia dòng đầu theo độ dài** (v28, 19/11, Dashboard Cons_Gate_102 §7), không chia cố định một nửa: tiêu
  đề chiếm đúng độ rộng của nó trên một dòng, chú giải lấy phần còn lại. Chỉ khi không đứng chung một dòng được thì chú giải mới
  xuống dòng riêng, lúc đó tiêu đề được dài tối đa 2 dòng. Chú giải không bao giờ bị cắt hay che; panel rộng ra thì đo lại từ đầu,
  panel rộng 0 px thì không đo. [rp-title-legend]
- **Viết tắt thì viết hoa hết, không thì viết đầy đủ** (v28, §9): NQ, EBITDA - không bao giờ nửa vời ("Nq", "Ebitda"). App giữ một
  danh sách mã duy nhất; nhãn, tiêu đề, tooltip đều đọc từ đó. [rp-abbr-caps]

## 7. Bảng giải thích

- **Mỗi trang báo cáo có bảng giải thích riêng** (sau một nút, không ghim lên trang), nêu mọi chữ người đọc thấy: tiêu đề, tên
  cột và trục, tiêu đề card. Chữ viết tắt ghi kèm nguyên văn một lần (`TC (Transaction Count): số hoá đơn`), tra theo thứ tự
  thuật ngữ của công ty → từ điển hệ cũ → tài liệu DW → chính measure — không tự đặt. Mỗi định nghĩa một dòng. Lời giải thích
  một con số nằm ở đây, không nằm trong khung trên trang. Mỗi dòng bắt đầu bằng chính từ nó giải thích, viết như người đọc thấy
  trên trang và viết hoa chữ đầu - không bao giờ là tên khoá trong mã (`source`, `plan`). Mọi tiêu đề panel, tiêu đề card và tên
  cột của trang đều được nêu trong một dòng; ô tiêu đề cột là giá trị dữ liệu (một tháng, một cửa hàng) mang `data-rp-value`,
  còn tên có chữ số (một ngày, "Top 5") không cần dòng riêng. [rp-glossary]
- **Trang báo cáo chỉ có một kiểu xem: không có nút danh sách / thẻ** trên thanh - báo cáo đọc một cách, nút
  chỉ chiếm chỗ. Trang khai điều đó (`views={false}` trên khung chung của hệ), khung khi đó không vẽ nút. [rp-no-view-switch]

## 8. Dựng lại một report

> Bản gốc tiếng Anh của mục này nằm ở `references/rebuild.md`; đọc hết trước khi dựng lại một report thành trang của app.

> 🔄 v26 (18/11) thay v11, khi bản White là report đang thay.
- **Nội dung mọi report là bản Classic** (v26, 18/11: lấy bản Classic làm gốc): trang, visual, số liệu và thứ tự theo
  report Classic. Bản White không còn là nguồn; skill này chỉ giữ của nó cách sắp xếp trang cho ngay ngắn (§1-7: hàng card, chia
  đều, các luật đọc). Đối chiếu giữ cái Classic hiện, theo dạng skill này quy định: hàng card bổ sung cho đủ bốn (§2), bảng nhỏ
  vẽ thành chart (§4).
- **Board giữ cấu trúc của chính nó** (v26): trang và tab theo cấu trúc board của app đã có; không chia tab theo kiểu report
  White.
- **Mọi trang và mọi visual của report đang thay đều có mặt**, đúng thứ tự. Visual bỏ có chủ đích, hoặc đang chờ nguồn DW
  chưa có, khai trong danh sách đối chiếu của bảng kèm lý do; test của repo so danh sách đó với visual của report (cả hai chiều).
- **Số khớp report:** mỗi measure dựng lại từ công thức và đối chiếu với chính số của report, từng phần; chỗ lệch có chủ đích
  (một phần report để trống) khai kèm lý do.
- Những gì chủ report đã chỉnh giữ nguyên như chủ để lại; bố cục đã chốt chỉ đổi khi được duyệt
  (`Rule_Keys_62_DesignChangeApproval`).

- **Thẻ report ở trang danh mục** xếp các trang của nó thành nhiều cột đều nhất mà bề ngang thẻ chứa được, tính theo tên trang
  dài nhất cộng chỗ thở (v37, dựa vào phần dư của màn hình mà tự thêm cột): mọi cột
  một bề rộng, không tên trang nào bị cắt, và không còn chỗ cho thêm một cột khi trang còn nhiều - mọi thẻ của trang dùng chung
  một bề rộng cột để cột thẳng hàng, đo theo tên trang dài nhất của cả trang chứ không theo từng thẻ (v39) (`data-rp-card-pages`), và, khi đã dựng, lật được bằng một
  nút ở góc phải trên (`data-rp-card-flip`) sang trạng thái số liệu (`data-rp-card-status`): bình thường, kỳ chưa có số, đọc
  lỗi kèm lần đọc tốt gần nhất, chưa đọc; giờ cập nhật, kỳ, thời gian đọc, chu kỳ tự làm mới. Chỉ phần nội dung lật, nền kính của
  thẻ đứng yên (v7). [rp-card-pages-even] [rp-card-status]

- **Card tổng của report dùng measure của chart** (v13): số của chuỗi mà report vẽ từ cùng measure với một chart (điểm
  chuỗi = đường xu hướng) được tính như chart đó; card đếm nhà hàng (đạt, xếp loại D, A) giữ điểm của từng nhà; DAX của report chép
  đúng như nó, cả cách trung bình theo dòng - app không "sửa" report. Xét khi xem trang.
- **Số lệch report thì truy theo nguồn trước** (v13): lệch với Power BI thì đối chiếu từng nguồn (bảng datalake và file
  report đọc) trước khi sửa app.
- **Số bán theo ngày chỉ tính ngày đã đóng sổ** (v13): số theo ngày bán chỉ đọc ngày đã đóng sổ
  (`Dim_Date.IsSaleDayClosed = 1`), như report.
- **Mỗi visual vẽ đúng loại của nó** (v15): scatter là chấm (X, Y, Size), cột chồng 100 % là các phần của 100 % có % từng phần, pie
  chỉ có trường Legend thì mỗi giá trị legend một lát - không bao giờ cột nhóm hay panel trống cho một loại chưa dựng (visual đó
  chờ, có khai, rp-parity).

## 9. Hợp đồng markup

| Thuộc tính | Gắn vào | Nghĩa |
|---|---|---|
| `data-rp-page` (`data-rp-dept`) | gốc trang | một trang báo cáo (mã phòng, cho [rp-page-name]); bắt buộc trên mọi trang có điểm dữ liệu, là phạm vi của [rp-marked] (icon dưới 40 px không tính là visual) |
| `data-rp-visual` = `chart` · `donut` · `table` · `cards` | mỗi visual | loại khối; mọi `.card` chứa svg / bảng / điểm dữ liệu phải có [rp-marked] |
| `data-rp-title` | tiêu đề visual | [rp-title] [rp-glossary] |
| `data-rp-glossary` | bảng thuật ngữ của trang, sau nút của nó | [rp-glossary] |
| `data-rp-fields` | một visual | bộ trường: cùng loại + cùng trường ⇒ một hàng [rp-same-row] |
| `data-rp-axis="column"` · `data-rp-body` | chart cột · vùng vẽ | [rp-baseline] [rp-fill] |
| `data-rp-axis="line"` · `data-rp-points` | chart line hay area (v78) · số mốc trên trục của chart | [rp-few-points] |
| `data-rp-mark` (`data-rp-compare`, `data-rp-value`) | mỗi cột / lát / điểm | dấu của chuỗi (chuỗi so sánh; giá trị) |
| `data-rp-zero` | đường trục 0 của chart có số âm (v95) | [rp-negative-axis] |
| `data-rp-fixed` | mỗi hàng panel của trang có chiều cao cố định trong code: chiều cao (px) nó được cấp (v97) | [rp-heights-fixed] |
| `data-rp-item` · `data-rp-topn` · `data-rp-rows` | mục · visual Top N · số mục có thật | [rp-topn] |
| `data-rp-label` | nhãn số | [rp-label] [rp-bar-values-apart] |
| `data-rp-tick` | mỗi nhãn trục (v29) | hình vẽ không chạm nhau, nằm trong panel [rp-axis-labels] |
| `data-rp-pct` = `up` · `down` · `share` | mỗi % (dòng card, nhãn, ô) | [rp-pct-*] |
| `data-rp-target` = số % (như 85) | một % so chỉ tiêu | màu theo dải [rp-target-graded] |
| `data-rp-cf` = `good` · `ok` · `warn` · `bad` | giá trị tô theo mức | mỗi mức một màu [rp-value-colour] |
| `.rp-focus-btn` · `.bar-name` | nút phóng to của chart · tên của thanh xếp hạng | [rp-focus] [rp-rank-name] |
| `aria-pressed="true"` trên `.rp-focus-btn` · `data-rp-focused` | visual đang phóng to (v29) | không bao giờ trắng [rp-focus-whole], hiện đủ số [rp-focus-figures] |
| `data-rp-cards-own` | gốc trang (v29) | chủ bảng đã chốt card riêng: không bù cho đủ bốn [rp-cards] |
| `data-rp-overview` | gốc trang (v108) | trang tổng quan của board: trang duy nhất được có Top / Bottom N [rp-topn-overview-only] |
| `data-rp-repeat` = lý do | bảng hoặc khối bọc nó (v108) | bảng cố ý hiện ở hai trang của một board [rp-one-home] |
| `bg-label-<ô>` trên `.avatar-initial` | biểu tượng của mỗi thẻ chỉ số | tông của nó - thẻ mặc nền của khung [rp-card-tone] |
| `data-rp-dims` · `data-rp-rows` · `data-rp-detail` · `data-rp-total` | bảng · dòng tổng | [rp-table-few] [rp-table-style] |
| `data-pbi-visual` (trên visual hoặc khung cha) | visual là của chính report đang dựng lại: bảng ít nhóm giữ là bảng (v35) | [rp-table-few] |
| `data-rp-glossary` (`data-rp-common`) · `data-rp-term` · `data-rp-value` | bảng giải thích · mỗi dòng · ô tiêu đề cột là giá trị dữ liệu | [rp-glossary] |
| `data-rp-num` = `money` · `count` · `pct` · `data-rp-raw` | ô số của bảng · giá trị gốc | [rp-num-format] |
| `data-rp-id` | ô hay cột mã (mã nhân viên 03163) | không phải số [rp-num-format] |
| `data-rp-unit` = `bn` · `m` · `k` | ô tiền của một cột giữ một đơn vị (v33): khi người dùng để `auto`, số đứng đúng đơn vị đó, không hạ xuống (-770000 theo `m` = -0,8 tr); đơn vị người dùng tự chọn thì thắng | [rp-num-format] [num-format-works] |
| `data-rp-name` | ô chứa tên một thứ lấy từ dữ liệu (vật tư "Thớt nhựa (…), 25cm, cái") | một dữ kiện: dấu phẩy trong tên không phải danh sách [one-fact] (v20) |
| `data-rp-lines` | ô liệt kê các dòng ngắn, mỗi phần tử con một dòng | mỗi dòng tối đa 80 ký tự, không tính cả ô [rp-sentences] (v68); mỗi dòng là một ô số riêng, có `data-rp-num` và `data-rp-raw` của nó [rp-num-format] (v69) |
| `data-rp-log` | ô hiện nguyên văn một bản ghi đã lưu (dòng log "upn · tid …" đúng như nguồn ghi) | một dữ kiện: không tách, dấu " · " không phải danh sách [one-fact] (v46, Audit 30/11) |

Card dùng bốn vai chữ của `app-sneat-glass` (`kpi-title` · `kpi-main` · `kpi-percentage` · `kpi-secondary`).

## 10. Kiểm

> Bản gốc tiếng Anh của mục này nằm ở `references/check.md`; đọc hết trước khi nối hay sửa bài kiểm trình duyệt của trang báo cáo, hoặc
> gọi một board là xong.

- Bài kiểm trình duyệt của repo nhập `scripts/report_layout_check.mjs`, chạy mọi mục `RULES` trên mọi trang báo cáo (mọi màn và
  tab), ở khổ desktop và điện thoại, cả hai theme. Chạy `SELF_TEST` trước: trang tốt qua mọi luật, trang lỗi trượt từng luật,
  nên luật nào cũng đã được chứng minh đỏ. Thêm luật ở đây thì thêm mục ở đó trong cùng lần sửa.
- `SORT_PROBE` (v16, bất đồng bộ) do cùng bài kiểm chạy trên mỗi trang báo cáo ở khổ desktop: bấm tiêu đề một cột số ba lần
  (tăng, giảm, bỏ) và đỏ khi cột không được sắp hoặc một panel rộng ra. Đã chứng minh đỏ trên đúng hai lỗi nó sinh ra để bắt
  (không có giá trị sắp; bề ngang lớn dần) bằng cách chạy trên trang có từng lỗi được đặt lại.
- `FOCUS_PROBE` (v29, bất đồng bộ) do cùng bài kiểm chạy trên mỗi trang báo cáo ở khổ desktop: lần lượt bấm từng nút phóng to,
  chạy [rp-focus-whole] trên visual đang phóng và, khi các mark đã đứng yên, [rp-focus-figures] (v80), rồi bấm lại. Bảy luật của v28 có cổng máy từ v29: [rp-cards] (trang có chart mà
  không có hàng card, card chỉ hiện "—"), [rp-axis-labels] (`data-rp-tick`), [rp-bar-gap], [rp-bar-values-apart],
  [rp-focus-whole], [rp-title-legend] (v30-32: chỗ trống là dòng của phần đầu, trừ cột nút phóng to dù nút đang ở dòng nào và 8 px trước nút), [rp-abbr-caps] (mã của ngành, cộng các mục 3 đến 5 chữ in hoa trong bảng giải thích của
  trang, soát trên chữ mở đầu bằng chữ hoa); chữ nghiêng được so theo hình đã xoay.
- **Hiệu ứng** (v50: mọi bảng mang đủ hiệu ứng của bộ Glass gốc, và có cổng kiểm gọi tên bảng nào
  thiếu; áp cho mọi repo trong hệ): [fx-charts] mọi mark của chart đang hiện phải vào bằng hiệu ứng của template. Khung lo phần
  này qua effects.css (khung 1.53.0) cho mọi mark mà bộ report vẽ: cột mọc lên, đường tự vẽ, chấm hiện dần, donut quét vòng.
  [fx-cards] mọi thẻ số có sheen và tilt của khung, và số đếm lên khi hiện ra (`data-fx="count"` trên con số, bộ đếm của kit);
  mọi panel có khung có sheen. Cả hai luật đứng ngoài khi tắt hiệu ứng (`fx-off`) và trên trang không nạp hiệu ứng của khung.
  (v56, Dashboard 05/12) Trình duyệt kiểm báo giảm chuyển động (Edge headless báo vậy) thì cả ba luật fx đỏ, vì chúng không
  kiểm được gì: bài kiểm trình duyệt giả lập `FX_MEDIA` (`Emulation.setEmulatedMedia`, `prefers-reduced-motion: no-preference`)
  trước khi chạy các luật.
- **v53, mọi repo trong hệ** - bốn lỗi gặp trên một bảng, nay là cổng kiểm chung:
  - [rp-title-legend-apart] tiêu đề chart và chú giải không bao giờ chạm nhau, dù 1 pixel: cùng một dòng thì mục chú giải đầu
    cách chữ cuối của tiêu đề từ 8 px trở lên (đo trên chữ, sau khi font web đã tải); sắp chạm thì chú giải xuống dòng riêng,
    bắt đầu thẳng dưới chữ đầu của tiêu đề, và các panel cùng hàng giãn theo.
  - [rp-pct-sane] tỉ lệ có mẫu số chỉ phủ một phần phạm vi (chỉ tiêu chỉ giao cho vài cửa hàng) ghi chữ "chưa có <mẫu số>",
    không ra số; trên trang báo cáo, % từ 1.000 trở lên được coi là lỗi đó, trừ khi con số khai `data-rp-pct-wide` (tăng
    trưởng trên nền rất nhỏ).
  - [rp-figure-contrast] mọi chữ số trong bảng và thẻ số nổi rõ trên nền phía sau, ít nhất 3:1, ở cả hai theme: màu có nghĩa
    chép từ báo cáo nguồn thì dùng biến theme của nghĩa đó (`--rp-bad`, `--rp-good`), màu không có sắc độ thì dùng màu chữ của
    bảng - không bao giờ là mã màu cố định đứng tối trên panel tối.
  - [fx-tables] mọi bảng báo cáo cho dòng vào bằng hiệu ứng của template (khung cho các dòng hiện dần lần lượt, khung 1.55.0);
    trang vẽ bảng mà chưa nạp hiệu ứng của khung là đỏ, bản build đang mang khung quá cũ. (v61) Số trong mỗi hàng cũng hiện
    ra, lần lượt từng cột: ô số mang `rp-fx-*` riêng, và hiệu ứng của hàng không bao giờ dời hàng (không transform), để cột
    ghim đứng yên.
- **v57, mọi repo trong hệ (người dùng 06/12 qua Dashboard): đo hiệu ứng lúc đang chạy, ở mọi khổ bắt buộc.** Bài kiểm trình
  duyệt gọi `fxLive` của `scripts/fx_live_check.mjs` trên mọi trang báo cáo ở từng khổ của `REQUIRED_SCREENS`
  (`scripts/screens.mjs`), không thì deploy bị chặn (`Rule_Gate_76` v10): [fx-on-view] không panel nào bắt đầu hiệu ứng khi còn
  ngoài màn hình, cuộn tới thì chạy · [fx-card-rise] mọi thẻ trồi lên khi vào màn hình · [fx-focus-replay] phóng to và đóng
  đều chạy lại hiệu ứng trong 1 s (desktop) · [fx-update-replay] bấm lọc chéo thì mọi visual đổi số chạy lại trong 4 s
  (desktop) · [fx-bar-redraw] thanh ngang vẽ lại tại chỗ thì mọc lại (desktop, v61) · [rp-steady-panels] [fx-every-action] bấm trong một panel không xê dịch panel nào và có hiệu ứng (desktop, v62) · [fx-chart-marks] mọi cột, thanh, chấm, phần donut mang `data-rp-mark`. Code app giữ điều đó thế nào (Dashboard
  `useFxOnView`):
  - hiệu ứng chờ tới khi panel vào màn hình (`data-rp-fx="wait"`); nội dung mới tới lúc panel còn khuất thì cũng chờ;
  - "số đổi" đọc từ chính MutationRecord, không quét lại cả panel (quét lại làm một trang nặng đứng: 232 bước quá 60 s);
  - gom một lần đọc bố cục mỗi khung hình;
  - hiệu ứng đang dừng (paused) vẫn phát `animationstart` ở thời điểm 0: chỉ tính hiệu ứng đang chạy.
- **v58 (bài kiểm chạy quá lâu): bài kiểm chờ hiệu ứng, không chờ đồng hồ.** Mỗi lần chờ của
  `fxLive` dừng khi không còn hiệu ứng nào chạy (trừ hiệu ứng lặp), ít nhất 0,5 s, nhiều nhất bằng khoảng chờ cố định cũ; bên
  gọi không đo gì thêm trên trang sau `fxLive` thì truyền `restore: false`, trang không phải nạp lại lần nữa. Ba trang ở D1
  (Dashboard): trước 9 phút 48 giây, sau 6 phút 29 giây, năm bài kiểm fx vẫn xanh. (v63) `fxLive` gỡ bộ theo dõi dù `cmd` trả về
  nguyên câu trả lời của DevTools hay chỉ phần `result`: bộ theo dõi còn sót khai báo lại `fxCardOf` ở mỗi lần nạp trang sau (một
  repo audit: 52 lỗi "Identifier fxCardOf has already been declared" mỗi lượt, sau khi sửa còn 0).
- **v59 (ghi vào skill, và đồ tạm tự xoá khi đầy): bài kiểm trình duyệt không
  bao giờ làm đầy đĩa.** Mọi bài kiểm trình duyệt của repo tạo profile trình duyệt bằng `makeProfile(prefix)` của
  `scripts/browser_temp.mjs`: thư mục mang số tiến trình của bài kiểm và bị xoá khi bài kiểm thoát; lúc bắt đầu, mọi profile
  cùng tiền tố mà tiến trình đã chết (lane deploy bị dừng, phiên đã đóng) đều bị xoá, và đĩa vẫn dưới 3 GB trống thì bài kiểm
  dừng kèm lý do đó, không chạy tới khi đầy. Đo 06/12 (Dashboard): một script để lại một profile mỗi trang đã bỏ lại 821
  profile, 60 GB, cổng deploy chết vì ENOSPC; `scripts/browser_temp.mjs` xoá profile của lượt đã chết và profile cũ, giữ
  profile đang chạy, và bài thử của nó đỏ khi bỏ lệnh xoá.
- **v60 (Dashboard 06/12): con số đang đếm lên mang `data-fx-counting` trong lúc đếm, và mọi bài kiểm đọc số đều bỏ qua nó.**
  Hiệu ứng đếm số (FX: reveal) ghi các giá trị đi qua từ 0; bài kiểm đọc trúng giữa lúc đếm sẽ báo một con số không có thật.
  App gắn `data-fx-counting` lên con số từ lúc bắt đầu tới lúc đếm xong (và kết thúc bằng hẹn giờ khi khung hình không chạy, để
  tab nền không bao giờ giữ số 0); `rp-figure-scale` bỏ qua nó. Đo 06/12 (cổng deploy Dashboard 1.55.20): "0,0 k" · "0 tr" ·
  "0,00 tỷ" trên 20 trang khi máy tải nặng, đọc ngay sau khi `num-format-works` đổi đơn vị và số đếm lại; cùng các trang đó lúc
  rảnh thì không có.
- **v70 (Dashboard 14/12, BIZ_01): con số có hiệu ứng đếm mà nằm ngoài màn hình thì `rp-figure-scale` không xét.** Hiệu ứng
  đếm chỉ bắt đầu khi thẻ vào màn hình, nên thẻ ở dưới vẫn ghi "0 tr" (franchise "DT cửa hàng NQ", raw 24.377.175). Con số trong
  `[data-fx="count"]`, `data-rp-raw` khác 0, nằm ngoài cửa sổ thì bỏ qua; cùng "0 tr" mà ở trên màn hình thì vẫn đỏ. Đo bằng
  Edge headless: ngoài màn hình thì qua; trên màn hình, hoặc số không có hiệu ứng đếm, thì vẫn đỏ.
- **v61 (Dashboard 09/12, mọi repo trong hệ): hàng và số của bảng hiện lần lượt, thanh ngang mọc lại khi vẽ lại.**
  - Các hàng của bảng hiện dần lần lượt, khoảng 60 ms một hàng (chỉ opacity: hàng không xê dịch, cột ghim đứng yên); rồi số
    trong hàng hiện theo từng cột, khoảng 40 ms một cột (opacity và nhích lên 4 px trong ô). Dashboard `board.css`:
    `rp-fx-row-in` trên hàng, `rp-fx-cell-in` trên mọi ô trừ ô đầu. [fx-tables]
  - Bar xếp hạng và bar xếp chồng chạy lại hiệu ứng mọc ngang mỗi khi được vẽ lại tại chỗ (độ dài đổi, nhãn số đổi), không chỉ
    lúc mới gắn vào trang: mark và nhãn số của nó (`[data-rp-mark]`, `[data-rp-label]`) là số, và đổi style chỉ tính trên
    mark (Dashboard `useFxOnView`). [fx-bar-redraw] của `fxLive` (desktop) rút một thanh ngang trong màn hình còn một nửa và
    đòi `rp-fx-grow-x` chạy lại trong 1,5 s; [fx-update-replay] tính độ dài của mark và nhãn số của nó là số đã đổi, bỏ qua panel ló dưới 5% đang giữ hiệu ứng sau cú bấm. Đo 09/12
    (Dashboard, IC_02 Stores và Violations): thanh chạy lại sau khi đổi tại chỗ 0/3 trước, 3/3 sau.
- **v62 (một repo phòng ban 10/12, mọi repo trong hệ): bấm trong một panel không xê dịch panel nào, và có hiệu ứng.**
  - Một nút bên trong panel - gập mở dòng, đổi kỳ hay hạt thời gian, xem tất cả, sắp xếp - không đổi cỡ hay vị trí của panel nào
    trên trang. Khung bảng hay ma trận giữ chiều cao; hàng vượt khung thì cuộn trong khung, khung không bao giờ lớn ra.
    [rp-steady-panels]
  - Mỗi cú bấm như vậy có hiệu ứng trong panel của nó: dòng mở ra lớn dần, gập lại thu dần (khoảng 0,3 s: collapse của bộ kit,
    Bootstrap `.collapsing` trên chiều cao, hoặc opacity; không bao giờ transform trên hàng), visual vẽ lại do bật tắt thì chạy
    lại hiệu ứng vào. Chỉ `fx-off` đứng ngoài; giảm chuyển động thì không (skill app-glass). [fx-every-action]
  - `PANEL_ACTIONS` của `scripts/panel_action_check.mjs`, do `fxLive` chạy ở desktop, bấm mọi nút của mọi `.rp-panel` (button,
    `role=button`, link trong trang; điểm lọc chéo, khung phóng to, hộp thoại, tải về, link rời trang đứng ngoài) sau khi cuộn
    nó ra giữa; dòng đã mở được gập lại và đo luôn, nút bật tắt được trả về lựa chọn cũ. Đỏ: top hay chiều cao của một
    `.rp-panel` bất kỳ lệch quá 1 px khi trang đã đứng yên (nêu panel, nút và số px), hoặc không có animation nào trên phần tử
    của panel đó trong 500 ms. `PANEL_ACTION_SELF_TEST` chứng minh cả hai: trang tốt mở dòng trong khung cao cố định và vẽ lại
    bar kèm hiệu ứng vào; ma trận của trang lỗi lớn ra theo hàng (+144 px cho hai panel bên dưới) và nút bật tắt vẽ lại không
    hiệu ứng. Đo 10/12 (a department repo, its overview board): mở một dòng đẩy bốn panel 108 px trước khi sửa, 0 px sau, mỗi cú bấm có
    6 đến 301 animation.
- **Bảng chưa xong khi bài kiểm này chưa xanh trên các trang của nó** (v15, `Rule_Gate_01_DoneMeansRun`): đếm đủ visual không
  phải là kiểm. Bài kiểm của repo chạy riêng một bảng (`--only <tiền tố đường dẫn>`) trong lúc dựng.
- Máy chưa đo (xét khi trình trang): chiều rộng chart theo số nhóm, tab chỉ thêm vì quá tải, màu theo nghĩa.

## Thi hành luật
- `Rule_Gate_98_FigureCardTone` — a figure card wears the tinted fill of its tone · thẻ chỉ số mang nền tô màu theo tông
- `Rule_Keys_62_DesignChangeApproval` — a report layout is approved before it is built or changed · bố cục báo cáo được duyệt trước khi dựng hay đổi
