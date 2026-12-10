---
version: 16
lang: vi
---
# Rule_Gate_11_VerifyClaims — Chưa kiểm chứng thì chưa phải sự thật

## Luật là gì
Mọi khẳng định (một con số · một trạng thái · một nguyên nhân · việc đã làm hay chưa) phải lần về được một nguồn kiểm được: đọc
một file · chạy một lệnh · gọi bề mặt thật · tra một tài liệu bên ngoài. Điều không lần được thì nói là chưa kiểm chứng, không bao
giờ đoán để lấp vào.

## Khi nào áp
- Sắp nêu một con số, một kết luận, một nguyên nhân, hay rằng một việc đã làm.
- Sắp xoá một thứ.
- Sắp liệt kê, báo cáo hay hỏi về một mục trong sổ (`04_TODO` · plan · changelog).

## Phải làm gì
1. Lần mỗi khẳng định về một nguồn kiểm được. Không thấy ⇒ nói "chưa kiểm chứng" kèm các cách đã thử.
2. Trước khi báo một con số, một kết luận, hay xoá ⇒ đo lại bằng cách thứ hai có cơ chế khác (công cụ khác · đếm theo chiều ngược ·
   bề mặt thật), và bằng một phép đo đã được kiểm (các bẫy: `Skill_Harness_Audit`).
3. Việc · lỗi · quyết định từ phiên khác ⇒ dò lịch sử quyết định đúng câu hỏi đang trả lời trước khi khẳng định. Không bao giờ viết
   hay khẳng định từ một bản tóm tắt hay kết quả subagent chưa kiểm. Con số hay ngày tìm được như vậy là ảnh chụp lúc nó được
   viết: ghi kèm ngày đó hoặc đo lại.
4. Một mục trong sổ là một khẳng định về trạng thái. Trước khi liệt kê, báo cáo hay hỏi về nó ⇒ đo lại bằng cả ba nguồn: code/file
   · lịch sử quyết định · một lần chạy thật, ở mọi lúc, không chỉ lúc chốt phiên. Ba nguồn khớp ⇒ kết luận; lệch ⇒ nguồn mới hơn
   thắng; một nguồn không với tới ⇒ ghi "chưa kiểm chứng", không bao giờ mặc định "chưa làm". Hỏi lại điều đã chốt là lỗi.
5. Kiểm một file, một sản phẩm giao hay một bảng ⇒ đọc bằng máy MỌI ô, hàng và cột của vùng liên quan, không bao giờ lấy mẫu. Một
   câu gửi ra khỏi repo (mail, báo cáo) chép từ kết quả quét và nêu cột và hàng; câu không lần về được một dòng của kết quả đó
   thì không viết.
6. Một câu cấm điều gì dựa trên một khẳng định kỹ thuật phải kèm phép đo của nó, hoặc nói "chưa đo" và cách đo; một khẳng định
   trơn về sau sẽ bị đọc như một luật đã chốt.
7. Trước khi gán một tiến trình (console, git, tiến trình con) cho chương trình khác, đọc tiến trình cha của nó.
8. Chẩn đoán, hay hỏi một câu thiết kế ⇒ dò bộ nhớ chung trước và dẫn điều đã chốt. Không thấy ⇒ dò các repo đang dùng tìm ca
   tương tự trước khi thiết kế cái mới.
9. Tìm gốc bằng cách đo; không bao giờ vá một triệu chứng đoán ra. Một hệ có tên để học theo thì học trọn trước khi bỏ bất kỳ
   phần nào, và chỉ bỏ một phần vì nó không cần.
10. Một phát hiện về dữ liệu chỉ được nêu sau các phép kiểm phát hiện dữ liệu (`Skill_Harness_Audit` § Phát hiện về dữ liệu);
    không bao giờ đưa ra một nguyên nhân nghe hợp lý trước các số tiền chứng minh nó.

## Ví dụ
- Tình huống: agent kiểm bảng khách hàng và báo "120 khách trùng, đề xuất xoá".
- ✗ Sai: con số lấy từ phép so tên không phân biệt hoa thường; phần lớn là khách khác nhau cùng tên, xoá thì mất dữ liệu thật.
- ✓ Đúng: đếm lại cách khác (mã khách, số điện thoại); chỉ báo con số khi hai cách khớp; chưa chắc ⇒ nói là chưa kiểm chứng.

## Máy kiểm
- Nhắc theo từ khoá: một yêu cầu về việc còn lại, một phiên trước, một báo cáo hay một lượt audit hiện luật này. Phép đo sổ:
  `zemory todo verify`.
- Stop hook: một câu trả lời nêu kết quả như vừa có (đã chạy · qua N/N · test qua · đã kiểm) trong một lượt không chạy công cụ
  nào, và không nêu thời điểm hay commit đã đo, bị chặn một lần kèm luật này.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_Audit` — how to measure and the false-alarm traps · cách đo và bẫy báo oan
- Implements · Thi hành: `Skill_Dev_Debug` — the cause of a bug taken from evidence · nguyên nhân lỗi lấy từ bằng chứng
- Related · Liên quan: `Rule_Gate_01_DoneMeansRun` — done is measured · xong là đã đo
- Related · Liên quan: `Rule_Gate_38_TodoDoor` — the ledger items · các mục trong sổ việc
