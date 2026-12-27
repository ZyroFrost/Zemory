---
version: 9
lang: vi
---
# Rule_Gate_86_LawLayersAgree — Các tầng luật không bao giờ nói ngược nhau, và luôn nối với nhau

## Luật là gì
Một quy định sống ở ba tầng: luật hay khung hiến pháp (trên HS) nêu nghĩa vụ · `Cons.md` của repo nêu quyết định riêng của repo · skill
dạy cách thi hành. Tầng dưới không bao giờ nói ngược tầng trên, và mỗi tầng nêu tên các tầng nó gắn với.

## Khi nào áp
- Viết hay sửa một luật, một khung, một `Cons.md` hay một skill.
- Thấy hai tầng nói khác nhau.

## Phải làm gì
1. Thứ bậc: khung hiến pháp và luật > `Cons.md` của repo > skill. `Cons.md` không nới nghĩa vụ của khung; skill không dạy trái luật
   nó thi hành. Tầng dưới được chặt hơn tầng trên: chặt hơn không phải là mâu thuẫn.
2. Thấy mâu thuẫn ⇒ sửa tầng dưới theo tầng trên, hoặc đề xuất sửa tầng trên qua HS (`Rule_Gate_83_HarnessFromStore`); skill lấy từ HS cũng được sửa qua HS.
3. Liên kết viết trong thân: luật hay khung kết thúc bằng `## Links` (`Implements` · `Repo declares` · `Related`); skill
   nêu các luật nó thi hành ở `## Implements`. Hai chiều khớp nhau.
4. Sửa một tầng ⇒ soát mọi tầng nối với nó (`zemory impact <phần>` liệt kê).
5. Điền một khung (hiến pháp, chữ riêng của repo) ⇒ mỗi câu khẳng định sự thật (nói sự việc đang ra sao: khoá nằm ở đâu, một việc dùng công cụ nào, dữ liệu được đọc thế nào) được đối chiếu với skill và chuẩn đang áp trước khi ghi; chữ
   cũ chép sang cũng đối chiếu như vậy. Tên máy, đường dẫn hay máy chủ lấy từ phép đo, không bao giờ chép từ phần điền của repo khác.

## Ví dụ
- Tình huống: luật về bí mật nói giá trị không bao giờ vào git; skill của một phòng ghi "để mật khẩu trong `config.json` cho job
  định kỳ".
- ✗ Sai: làm theo skill vì nó cụ thể hơn; mật khẩu lọt vào git.
- ✓ Đúng: luật thắng; skill được sửa để đọc giá trị từ két, và việc sửa đi qua HS.

## Máy kiểm
- `conform` và test của HS: mọi tên trong `## Links` và `## Implements` là phần còn sống, và hai chiều khớp nhau.
- `conform`: mục của khung mà `Cons.md` của repo bỏ đi hoặc còn dấu mẫu `<…>` thì đỏ (Do 1).
- App hiện cùng các phát hiện đó (dùng chung engine conform).
- Hook `hook.cjs`: ghi vào file chính của một phần ở HS mà thêm tên
  dưới `## Links` hay `## Implements` không có trên HS thì bị chặn trước khi ghi, đọc bằng chính `law-links.ts`; không có cờ gỡ.
  Hai chiều của liên kết cần sửa hai file nên vẫn để conform (Do 3).
- Do 2, 4, 5; judgment: hai tầng có mâu thuẫn không, mọi tầng liên kết đã kiểm chưa, và câu đã điền có đứng được trước các skill không, đọc từ văn bản; `zemory impact` liệt kê các tầng.

## Liên kết
- Thi hành: `Skill_Harness_Conform` — phép kiểm tìm liên kết gãy và mâu thuẫn
- Liên quan: `Rule_Gate_83_HarnessFromStore` — sửa luật, khung hay skill lấy từ HS thì đi qua HS
- Liên quan: `Rule_Gate_35_OneHome` — mỗi nội dung một nhà
- Liên quan: `Rule_Keys_80_SharedChangeImpact` — sửa phần dùng chung
