---
version: 24
lang: vi
---
# Rule_Gate_11_VerifyClaims — Chưa kiểm chứng thì chưa phải sự thật

## Luật là gì
Mọi khẳng định (một con số · một trạng thái · một nguyên nhân · việc đã làm hay chưa) phải lần về được một nguồn kiểm được: đọc
một file · chạy một lệnh · gọi bề mặt thật · tra một tài liệu bên ngoài. Điều không lần được thì nói là chưa kiểm chứng, không bao
giờ đoán để lấp vào.

## Khi nào áp
- Sắp nêu một con số, một kết luận, một nguyên nhân, hay rằng một việc đã làm.
- Sắp nói dữ liệu đã đủ, đã nạp, đúng.
- Sắp xoá một thứ.
- Sắp liệt kê, báo cáo hay hỏi về một mục trong sổ (`04_TODO` · plan · changelog).

## Phải làm gì
1. Lần mỗi khẳng định về một nguồn kiểm được. Không thấy ⇒ nói "chưa kiểm chứng" kèm các cách đã thử.
2. Trước khi báo một con số hay một trạng thái, hay xoá ⇒ đo lại bằng cách thứ hai có cơ chế khác (công cụ khác · đếm theo chiều ngược ·
   bề mặt thật), và bằng một phép đo đã được kiểm (các bẫy: `Skill_Harness_Audit`). Nguyên nhân không cần cách thứ hai: đủ các bước
   dành cho nguyên nhân (mục 7, 9 và 10) thì nói.
3. Việc · lỗi · quyết định từ phiên khác ⇒ dò lịch sử quyết định đúng câu hỏi đang trả lời trước khi khẳng định. Không bao giờ viết
   hay khẳng định từ một bản tóm tắt hay kết quả subagent chưa kiểm. Con số hay ngày tìm được trong lịch sử quyết định là ảnh chụp lúc nó được
   viết: nêu nó kèm ngày đó, như giá trị của ngày ấy (không cần đo mới), hoặc đo lại ngay bây giờ theo bước 2.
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
11. Chỉ được nói dữ liệu đủ, đã nạp hay đúng sau khi đã kiểm GIÁ TRỊ của nó. Đếm số dòng, số khoá hay số file chỉ chứng minh
    hình dạng, không bao giờ chứng minh nội dung. Mọi chỉ tiêu của kỳ hay phạm vi liên quan đều được kiểm bằng máy, không sót
    cái nào, so với một nguồn thứ hai hoặc các kỳ trước; chỉ tiêu nào rơi về 0 hay lệch xa mức thường thì báo là thiếu; phép kiểm của bước này là đủ để báo. Một
    phép kiểm tự động canh một lượt nạp cũng kiểm giá trị, không chỉ đếm. Cách làm: `Skill_Harness_Audit` § Dữ liệu đủ chưa.

## Ví dụ
- Tình huống: agent kiểm bảng khách hàng và báo "120 khách trùng, đề xuất xoá".
- ✗ Sai: con số lấy từ phép so tên không phân biệt hoa thường; phần lớn là khách khác nhau cùng tên, xoá thì mất dữ liệu thật.
- ✓ Đúng: đếm lại cách khác (mã khách, số điện thoại); chỉ báo con số khi hai cách khớp; chưa chắc ⇒ nói là chưa kiểm chứng.
- Tình huống: được hỏi dữ liệu lãi lỗ tháng trước đã đủ chưa, agent đếm được 6.912 dòng = 128 chỉ tiêu × 54 đơn vị, bằng tháng
  trước.
- ✗ Sai: trả lời "đủ"; giá vốn chỉ 19 triệu so với 17,9 tỷ tháng trước và lương bằng 0, vì lượt nạp chạy trước khi khoá sổ.
- ✓ Đúng: cộng từng chỉ tiêu của tháng, đặt cạnh các tháng trước và một nguồn thứ hai, báo các chỉ tiêu bị sụt là thiếu.

## Máy kiểm
- Nhắc theo từ khoá: một yêu cầu về việc còn lại, một phiên trước, một báo cáo hay một lượt audit hiện luật này; câu hỏi dữ liệu
  đủ chưa, có thiếu không cũng vậy. Phép đo sổ: `zemory todo verify`.
- Stop hook: một câu trả lời nêu kết quả như vừa có (đã chạy · qua N/N · test qua · đã kiểm) trong một lượt không chạy công cụ
  nào, và không nêu thời điểm hay commit đã đo, bị chặn một lần kèm luật này (Do 1, 2).
- Hook của guard `hook_complete.cjs` (bước 11): một dòng hiện ra từ sau kết quả công cụ gần nhất, hay phần mô tả của lệnh, nói dữ
  liệu đủ, đã nạp đủ hay không thiếu gì thì chặn lệnh đó khi chưa lệnh nào trong lượt so giá trị (SUM hay trung bình, một tổng đặt
  cạnh kỳ khác hay một nguồn); chỉ đếm dòng không tính. Dòng báo thiếu thì cho qua. Không có cờ.
- Do 3-10; judgment: khẳng định đã truy nguồn chưa, đã tra lịch sử đúng câu hỏi chưa, đã đọc mọi ô chưa, câu cấm có kèm số đo chưa, đã đọc tiến trình cha chưa, đã tra bộ nhớ trước khi thiết kế chưa, gốc có tìm bằng đo không và đã qua các phép kiểm phát hiện dữ liệu chưa, đọc từ việc đã làm và lập luận; không một lệnh gọi công cụ nào cho thấy.

## Liên kết
- Thi hành: `Skill_Harness_Audit` — cách đo, bẫy báo oan và phép kiểm độ đủ
- Thi hành: `Skill_Dev_Debug` — nguyên nhân lỗi lấy từ bằng chứng
- Liên quan: `Rule_Gate_01_DoneMeansRun` — xong là đã đo
- Liên quan: `Rule_Gate_38_TodoDoor` — các mục trong sổ việc
