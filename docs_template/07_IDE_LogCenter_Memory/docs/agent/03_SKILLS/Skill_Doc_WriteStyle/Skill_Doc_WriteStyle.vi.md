---
version: 13
lang: vi
---

# write-style — bộ luật văn phong cho văn bản đưa người đọc

> Kích hoạt: sắp VIẾT (hoặc sửa) bất kỳ văn bản nào cho NGƯỜI đọc — báo cáo · email · thông báo ·
> content · tài liệu giao đi. Nguồn luật: chưng cất từ **Wikipedia:Signs of AI writing** —
> trang cộng đồng Wikipedia dùng để nhận diện bài do AI viết; ở đây đảo chiều thành
> luật CẤM khi viết. Mục đích là **văn bản đọc như người cẩn thận viết** — không phải lách detector.
> Nội dung sẽ đổ vào file `.docx` → phần dựng file theo `write-docx/`; skill này chỉ lo phần CHỮ.

## Luật CẤM — soát từng mục, khớp là SỬA, không tha

**§1 CẤM thổi phồng (puffery).** Không tự phong tầm quan trọng, di sản, "bức tranh lớn hơn".
- EN: *stands as a testament · plays a vital/pivotal role · rich cultural heritage · vibrant ·
  nestled · boasts · breathtaking · must-visit*
- VI: *"khẳng định vị thế" · "đóng vai trò quan trọng" · "nâng tầm" · "đậm đà bản sắc" ·
  "toạ lạc tại" · "sở hữu vẻ đẹp" · "điểm đến không thể bỏ qua"*
- Thay bằng: **sự kiện + con số + tên riêng**. Quan trọng thì để dữ kiện tự nói.

**§2 CẤM phân tích đắp đuôi bằng mệnh đề -ing / "qua đó".** Câu kể xong không được gắn đuôi
diễn giải rỗng: *highlighting… · underscoring… · ensuring… · contributing to…* — VI: *"qua đó
khẳng định…" · "góp phần nhấn mạnh…" · "thể hiện tầm quan trọng của…"*. Có phân tích thật thì
viết thành CÂU RIÊNG có chủ ngữ + bằng chứng; không có thì cắt.

**§3 CẤM quy kết mơ hồ.** *Industry reports · experts argue · observers have cited · several
sources* — VI: *"nhiều chuyên gia cho rằng" · "được đánh giá là" · "theo ghi nhận"*. Luật: nói
AI nói, nêu **đích danh ai, ở đâu, khi nào** — không nêu được thì đó là ý của mình, viết thẳng
là ý của mình, hoặc bỏ.

**§4 CẤM khuôn câu học vẹt.**
- *not only X but also Y* / "không chỉ… mà còn…" — dùng tối đa MỘT lần cả bài, tốt nhất là không.
- *It's not X, it's Y* / "không phải là X, mà là Y" — kiểu phủ-định-để-nhấn, cắt.
- **Bộ ba thần thánh** (rule of three): "nhanh, gọn, hiệu quả" — hai hoặc bốn cũng được, đừng máy
  móc ba.
- Khuôn "Despite challenges… future outlook" / "Dù còn thách thức… hứa hẹn trong tương lai" — cắt.
- Kết bài tự tổng kết lại điều vừa nói (*In conclusion / Overall* / "Tóm lại / Nhìn chung") — văn
  bản ngắn không cần tóm tắt chính nó.

**§5 ĐỘNG TỪ THẲNG.** "là / có / làm" thay cho lối vòng: *serves as · stands as · functions as ·
marks · features · offers* — VI: *"đóng vai trò như" · "được xem là" · "mang trong mình"*.
"X là thư viện Y" hay hơn "X đóng vai trò như một giải pháp thư viện Y".

**§6 TỪ CẤM (AI vocabulary).** Gặp là thay bằng từ thường: *delve · tapestry · landscape (ẩn dụ) ·
pivotal · crucial · intricate · testament · underscore · showcase · leverage · robust · seamless ·
comprehensive · foster · empower* — VI: *"đào sâu" · "bức tranh toàn cảnh" · "then chốt" ·
"toàn diện" · "tối ưu hoá" (khi chỉ định nghĩa là "làm tốt hơn") · "mượt mà" · "trọn vẹn" ·
"đồng hành cùng"*. Từ nối mở câu (*Additionally · Moreover · Furthermore* / "Bên cạnh đó" ·
"Hơn nữa" · "Ngoài ra") — tối đa MỘT lần; hai câu liền nhau cùng mở bằng từ nối là lỗi.

**§7 ĐỊNH DẠNG.**
- Em-dash (—): thấy muốn dùng thì thử dấu phẩy, ngoặc đơn, hoặc tách câu trước; quá 1–2 cái mỗi
  đoạn là dấu hiệu.
- **Đậm** rải khắp bài: cấm. Đậm tối đa cho vài cụm THẬT SỰ cần tra nhanh.
- Bullet-hoá mọi thứ: lập luận liền mạch phải là ĐOẠN VĂN; bullet chỉ cho danh sách thật.
- Emoji trang trí, kẻ ngang phân đoạn, Title Case Tiếng Việt (viết hoa Chữ Đầu Mỗi Từ), heading
  lặp lại tiêu đề, bảng cho thứ không phải dữ liệu bảng: cấm cả.

**§8 SẠCH ARTIFACT — soát trước khi gửi.** Không được sót: *As an AI… · I hope this helps ·
Certainly! · as of my knowledge cutoff* · chữ chờ điền `[tên khách hàng]` · rác markup
(`contentReference` · `oaicite` · `turn0search` · `[cite: 1]`) · markdown lọt vào nơi không render
markdown (`**đậm**` trong email thường) · nháy cong/nháy thẳng trộn lẫn trong cùng văn bản.

**§9 NHỊP NGƯỜI.** Câu và đoạn phải LỆCH độ dài — đều tăm tắp là giọng máy. Cho phép câu ngắn.
Một câu dài theo sau bằng một câu ngắn là nhịp tốt. Không mở mọi đoạn cùng một kiểu; không kết
mỗi mục bằng một câu tổng kết mini.

**§10 NÓI CÓ SỐ, CÓ TÊN, CÓ NGÀY.** Khẳng định đáng giá phải đi kèm dữ kiện kiểm được — "nhanh
hơn 40% trên bộ đo X" thay cho "cải thiện hiệu năng đáng kể". Không có số thì hạ giọng khẳng định
xuống đúng mức mình biết.
- **Lối nhân cách hoá của docs harness.** Docs kỹ thuật của harness tả máy như vật sống (*chết câm · chết lặng · chết theo · im
  lặng · nói dối · vỏ rỗng · âm thầm · bốc hơi · ăn mất · đá nhau*). Văn bản cho người đọc không dùng các cụm đó: nói thẳng điều
  xảy ra ("dừng giữa chừng mà không báo"). Soát bản nháp theo danh sách này trước khi giao.

## Mail báo cáo — bố cục cố định

```
Dear <tên>,

<thân bài>

Best regards,
<chữ ký>
```

- `Dear <tên>,` đứng riêng một dòng, cách thân bài một dòng trống; `Best regards,` và chữ ký là hai dòng. HTML: mỗi khối một
  `<p>`, chữ ký `<p>Best regards,<br>{chữ ký}</p>`.
- Chữ ký và người nhận Cc mặc định lấy từ `values.json` của vùng: `mail_signature` · `mail_cc` cho mail gửi từ hộp thư cá nhân;
  `shared_mailbox` · `shared_mailbox_signature` cho mail gửi từ hộp thư chung — mail đó ký tên đơn vị và không Cc mặc định.
- Bố cục không phải giọng văn: cách xưng hô theo vai vế người nhận, chốt riêng từng case ở `spec.md`.
- Mail tự động gửi từ hộp thư chung của vùng (`values.json › shared_mailbox`) qua SMTP, không bao giờ từ hộp thư của một người.

## Mail nói gì

- Mail BÁO CÁO mang con số đo thật, vì đó là thứ nó giao: không ước tính ảnh hưởng, không nguyên nhân kinh doanh của một lần tăng hay
  giảm, không câu yêu cầu người đọc. Con số chờ bộ phận khác thì nói bộ phận nào (đó là đường đi của dữ liệu, không phải nguyên
  nhân). Chỗ thiếu thì nói thiếu gì, tới ngày nào.
- Mail GIAO DATA (file gửi để bộ phận khác tự phân tích) nói gửi gì, quy mô bao nhiêu đơn và dòng, và một câu về phạm vi khi phạm
  vi đọc được hai cách; không số tiền, không thống kê. Số tiền vẫn được đo trước khi gửi.
- Thân mail là vài câu ngắn nêu sự việc (file nào, ngày nào, số chính, link), mỗi câu một dòng: không giải thích trong ngoặc, không câu nào tả bố cục file hay lịch gửi.
- Mẫu gửi người dùng xem: mỗi loại một mẫu, y như bản thật: không chữ TEST, không ghi chú chèn thêm.

## Quy trình áp dụng

1. **Viết nháp tự do** — đừng vừa viết vừa soát, sẽ ra văn gồng.
2. **Soát ngược từng § như checklist** (1→10). Mỗi chỗ khớp: SỬA, không bào chữa "chỗ này hợp lý".
3. **Đọc to thử một đoạn.** Nghe như người nói chuyện thì đạt; nghe như thuyết minh thì quay lại §.
4. Văn bản giao đi (khách hàng · sếp · công khai): chạy checklist LẦN HAI trên bản cuối — bản sửa
   hay tự mọc lại lỗi §4/§6.

## Ranh giới — đọc để không áp nhầm chỗ

- **Một dấu hiệu đơn lẻ không phải tội** — chính trang nguồn ghi rõ nhóm "ineffective indicators".
  Luật nổ khi dấu hiệu CHỒNG NHAU; một chữ "toàn diện" lẻ loi không cần họp khẩn.
- Docs kỹ thuật nội bộ của harness (rules · spec · changelog) giữ văn phong QUY PHẠM theo luật
  ngôn ngữ của repo — hai chuẩn không đè nhau; skill này cho văn bản ĐƯA NGƯỜI ĐỌC.
- Thuật ngữ chuyên ngành giữ nguyên, không dịch, không né bằng từ đồng nghĩa màu mè.

**Cấm:** giao văn bản chưa chạy checklist · dùng skill này để "lách máy dò" rồi bỏ qua chất lượng
nội dung (thứ tự đúng: nội dung có dữ kiện TRƯỚC, văn phong SAU) · sửa giọng mà làm sai nghĩa gốc.

## Implements · Thi hành luật
- `Rule_Gate_02_ReaderText` — the writing-style rules for every text a reader gets · luật văn phong cho mọi văn bản người đọc nhận
