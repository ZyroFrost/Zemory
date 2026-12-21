---
id: Skill_Doc_Diagram
aka: diagram
name: doc-diagram
version: 1
type: process
checked: [Skill_Doc_WriteStyle, Rule_Gate_02_ReaderText, Rule_Gate_101_SmallCodeNoRepeat, Rule_Gate_01_DoneMeansRun]
description: Vẽ sơ đồ cho người xem - kiến trúc, luồng dữ liệu, luồng nạp DW, ER hay sơ đồ bảng, swimlane, sequence, trạng thái, dòng thời gian - thành một file HTML tự chứa có SVG inline, theo một phong cách biên tập, đặt trong docs_visual/ cùng file markdown sở hữu nó, và kiểm chồng lấn, bị cắt trước khi giao. Mermaid trong markdown vẫn là mặc định; chỉ vẽ HTML khi chữ và Mermaid không tải nổi. Không dùng cho biểu đồ số liệu (bar, line, scatter): những thứ đó theo skill trực quan hoá dữ liệu.
---

# doc-diagram — sơ đồ cho người xem, thành một file HTML

> Cách làm rút từ `cathrynlavery/diagram-design` (MIT). Mẫu, tài liệu từng loại sơ đồ và script kiểm của nó được đọc từ một bản
> clone của repo đó, không bao giờ chép vào harness (`Rule_Gate_101_SmallCodeNoRepeat`: mỗi script của nó dài hơn 1.000 dòng).

## 1. Vẽ hay không

- Mermaid trong `.md` sở hữu là mặc định: diff được và hiện ở mọi chỗ markdown hiện. Chỉ vẽ file HTML khi Mermaid không tải nổi ý
  (nhiều vùng, bố cục chính xác, hình để công bố) — slot `DocsVisual_073_DocsVisual`.
- Một danh sách là bảng. So trước/sau theo thuộc tính là bảng. Một ô có nhãn là một câu.
- Biểu đồ số liệu (bar, line, scatter, heatmap giá trị) không thuộc skill này: theo skill trực quan hoá dữ liệu.
- Hỏi trước: người đọc học được nhiều hơn từ hình này so với một đoạn văn ngắn không? Không ⇒ không vẽ.

## 2. Bản clone tham khảo

- Clone một lần vào `external/diagram-design` của repo (slot `External_077_External`, gitignore, không sửa):
  `git clone https://github.com/cathrynlavery/diagram-design external/diagram-design`. Lần đầu ghi commit của bản clone vào `.md`
  sở hữu.
- Đọc từ đó: `skills/diagram-design/references/type-<loại>.md` cho loại đã chọn, `references/primitives-core.md` cho đường nối,
  `assets/template.html` làm file khởi đầu. Không bao giờ cài nó làm plugin hay skill của host.
- Không có bản clone và không có mạng ⇒ vẽ chỉ theo mục 3-5 và nói trong báo cáo rằng phần kiểm tham khảo chưa chạy.

## 3. Chọn loại, nêu kế hoạch

| Người đọc hỏi | Loại |
|---|---|
| Có những phần nào, nối ra sao | Architecture |
| Dữ liệu đi đâu, ai làm bước nào | Data flow · Process |
| DW xếp tầng thế nào (thô, sạch, phục vụ) | Medallion · Layer stack |
| Có những bảng và khoá nào | ER · Database schema |
| Ai giao gì cho ai | Swimlane · Sequence |
| Có những trạng thái nào, chuyển ra sao | State machine |
| Việc gì xảy ra khi nào | Timeline · Gantt |
| Cái gì phụ thuộc cái gì | Dependency graph · Tree |
| Phần mềm chạy ở đâu | Deployment |

- Trước khi vẽ, nói một dòng: loại, cỡ (`doc-inline` mặc định) và thứ gì bị cắt vì vượt ngân sách.
- Ngân sách mỗi sơ đồ: tối đa 9 nút, 12 mũi tên, 2 phần tô màu nhấn. Vượt ⇒ hai sơ đồ, một tổng quan và một chi tiết.

## 4. Phong cách

- Một màu nhấn cho 1-2 thứ người đọc phải thấy đầu tiên; còn lại màu mực và xám.
- Nét 1 px, không đổ bóng, bo góc 6 px hoặc không bo, mọi toạ độ trên lưới 4 px.
- Đường nối là khuỷu vuông góc, không chéo; mỗi nhãn mũi tên nằm trên nền che, cách đường 6-10 px; các tuyến song song cách
  nhau 12 px; không đường nào đi sau một ô nó không nối vào; vẽ mũi tên trước ô.
- Chữ mono chỉ cho chữ kỹ thuật (cổng, đường dẫn, lệnh); tên dùng chữ sans.
- Nhãn theo ngôn ngữ người đọc; tên bảng, cột và lệnh giữ nguyên.

## 5. File

- Một file `.html` có CSS và SVG inline; **không CDN, không font ngoài, không script**, trừ khi người đọc xin chuyển động hay khám
  phá. Mẫu tham khảo nạp Google Fonts: bỏ dòng đó, dùng font hệ thống.
- SVG có `role="img"`, `aria-labelledby` trỏ tới một `<title>` (con đầu tiên, tối đa 60 ký tự) và một `<desc>` một câu; id là
  `<slug>-title` và `<slug>-desc`.
- SVG nằm trong một khung `overflow-x: auto` với `min-width` bằng chiều rộng viewBox, để điện thoại cuộn sơ đồ chứ không cuộn trang.
- File nằm ở `docs_visual/<slug>.html`. Một `.md` sở hữu nó: một link markdown kèm tóm tắt 1-3 dòng. `.md` thắng về sự thật.
- Sơ đồ sinh từ dữ liệu: script ở `scripts/`, bản render ở `exports/`, không bao giờ commit.

## 6. Kiểm trước khi giao

1. Từ bản clone: `python external/diagram-design/skills/diagram-design/scripts/self_check.py docs_visual/<slug>.html` và
   `python external/diagram-design/skills/diagram-design/scripts/verify_geometry.py docs_visual/<slug>.html` (`python`, không
   phải `python3`, trên Windows). Sửa từng lỗi đúng như nó nói, chạy lại cả hai tới khi không còn báo gì.
2. Tìm trong file chữ `http` và `<script`: không có, trừ khi đã xin chuyển động.
3. Mở trong trình duyệt ở cỡ thật và nêu ít nhất một lỗi, hoặc nói vì sao từng lỗi không có: chữ bị cắt hay đè nhau, nhãn nằm xa
   đường của nó, đường kết thúc ở chỗ trống, khoảng cách không đều, nội dung bị cắt ở mép.
4. Báo những gì đã chạy: hai phép kiểm và kết quả, hoặc "phần kiểm tham khảo chưa chạy" kèm lý do.

## Implements · Thi hành luật
- `Rule_Gate_02_ReaderText` — a picture handed to a reader: business labels, a title and a one-line description, enough to read
  on its own · hình đưa người đọc: nhãn nghiệp vụ, có tiêu đề và một câu mô tả, tự đọc được
