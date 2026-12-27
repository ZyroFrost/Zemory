---
version: 16
lang: vi
---
# Rule_Gate_85_ProposeChecked — Dò HS trước khi đề xuất phần mới; sửa một phần có sẵn khi nó nhận được

## Luật là gì
Trước khi bất kỳ ai đề xuất một luật, điều hiến pháp, slot, khung hay skill mới, họ dò HS (harness store) tìm một phần đã nói điều đó hoặc chứa
được nó. Phần mới chỉ được đề xuất khi không phần nào có sẵn nhận được. Thêm một luật vào một phần có sẵn cũng phải dò như vậy.
Một luật hay một cổng còn được cân với các ca thật trong Global Memory, để nó đáp đúng chuyện đã xảy ra và không chặn điều gì
người dùng đã yêu cầu.

## Khi nào áp
- Một repo hay một phiên muốn có luật, điều, slot, khung hay skill mới — dùng chung hay cho riêng một repo.
- Một yêu cầu nói "thêm luật", "skill mới", "đề xuất luật" hay tương tự, và ý nói một luật, điều, slot, khung hay skill của
  harness; một quy tắc trong code của một app thì không tính.
- Một luật, khung hay skill có sẵn được sửa để nhận thêm một luật: một dòng 🔴, một khoá mới trong `gate.json`, một phép kiểm có
  nhãn mới trong script của nó.

## Phải làm gì
1. Dò HS tìm một phần đã nói đúng điều đó ⇒ có thì không thêm gì.
2. Có phần nhận được (thêm một điểm, một ca, một phép kiểm) ⇒ đề xuất sửa phần đó.
3. Chỉ khi không phần nào nhận được ⇒ đề xuất phần mới.
4. Đề xuất nêu các phần đã cân và vì sao từng phần không nhận được. Phần mới liệt chúng trong phần đầu file:
   `checked: [<phần có sẵn>, …]`.
5. `Rule_Gate_83_HarnessFromStore` vẫn áp, cho phần mới cũng như cho thay đổi một phần có sẵn (Do 2, Do 7): người dùng duyệt, và phiên mà bước 7 của luật đó chỉ ra viết nó.
6. Slot hay template structure mới ⇒ cân các slot có sẵn theo ĐƯỜNG DẪN và theo LOẠI FILE, không theo tên
   (`Skill_Harness_Structure` §5). Slot mới nói trong chữ của nó luật riêng nào tách nó khỏi từng slot nó chồng lên, dù theo đường dẫn hay theo loại file.
7. Thêm một luật vào một phần có sẵn ⇒ dò như trên trước, qua các luật và các skill gắn với phần đó. Rồi, trong phần đó:
   `checked:` nêu thứ đã cân · `version` tăng · skill nêu dưới `## Implements` luật hay khung nó thi hành (chưa luật nào giữ
   nghĩa vụ mới ⇒ đề xuất nó thành một luật, `Rule_Gate_86_LawLayersAgree`) · mọi phép kiểm có nhãn trong script của skill được
   nêu tên trong chữ của một skill.
8. Luật mới, thay đổi điều một luật đòi hỏi hoặc chặn, hay cổng mới ⇒ dò Global Memory và sổ trước khi đề xuất, tìm các ca thật nó đụng tới (cách dò:
   `Skill_Harness_RuleGate` §1). Đề xuất liệt các ca đó kèm repo và ngày. Cổng sẽ chặn một ca người dùng đã yêu cầu thì không đề
   xuất; ca mà một thay đổi đã ghi sổ đóng rồi thì không cần thêm gì mới.

## Ví dụ
- Tình huống: một repo phòng ban muốn có luật "không bao giờ sửa stored procedure trong DB nguồn".
- ✗ Sai: tạo ngay một điều hiến pháp mới cho repo đó.
- ✓ Đúng: dò HS; `Cons_Gate_11_WriteBoundary` đã giữ chuyện được ghi gì và ghi ở đâu ⇒ đề xuất thêm một ca vào khung đó; không
  cần điều mới.

## Máy kiểm
- Guard chặn một lần Write tạo phần mới trên HS (file chính `<part>.md` chưa có, kể cả khi file khác đã tạo thư mục) khi phần đầu
  file không có `checked:` hoặc nêu một phần không có trên HS; lời chặn liệt các phần có sẵn gần nhất (Do 4).
- Một lời nhắc theo từ khoá bật khi yêu cầu nói về thêm hay đề xuất luật, điều, skill hay slot.
- Cổng (`npm run check`) báo đỏ một slot mới so với HEAD mà chồng lên slot có sẵn theo đường dẫn hay loại file, trừ khi
  `checked:` của nó nêu slot đó và chữ của nó nói khác thế nào. Cổng thấy cả các phần do script ghi (Do 6).
- Guard chặn thay đổi thêm luật vào một phần có sẵn (một dòng 🔴 trong file chính, một khoá cổng mới trong `gate.json`) tới khi
  `checked:` nêu các phần có sẵn, `version` cao hơn của commit trước và, với skill, `## Implements` không trống. Nó tìm HS từ
  đường dẫn tuyệt đối, nên repo ghi vào HS bị chính guard của nó giữ (Do 7).
- Cổng (`npm run check`) báo đỏ một phép kiểm có nhãn trong script của skill mà chữ của không skill nào nêu tên (các phép cũ được
  liệt kê, danh sách chỉ giảm) (Do 7).
- Do 1, 2, 3, 5, 8; judgment: HS đã nói điều đó chưa, phần nào nhận được, ai đã duyệt, và đề xuất chạm tới những ca thật nào, đọc từ HS, Global Memory và lời trao đổi.
- Do 5; no duty: câu này nhắc lại nghĩa vụ của luật khác.

## Liên kết
- Thi hành: `Skill_Harness_RuleGate` — viết luật và dựng chốt máy
- Thi hành: `Skill_Harness_Structure` — đề xuất slot hay template cấu trúc
- Liên quan: `Rule_Gate_83_HarnessFromStore` — ai được sửa harness
- Liên quan: `Rule_Gate_35_OneHome` — một thứ một nhà
- Liên quan: `Rule_Gate_86_LawLayersAgree` — luật trong skill phải treo vào luật
