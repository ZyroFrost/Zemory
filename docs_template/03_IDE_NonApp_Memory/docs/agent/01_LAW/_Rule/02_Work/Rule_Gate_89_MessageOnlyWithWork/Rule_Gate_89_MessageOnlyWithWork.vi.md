---
version: 4
lang: vi
---
# Rule_Gate_89_MessageOnlyWithWork — A message to another repo's session carries work for it, or answers it

## Luật là gì
Agent của repo khác đang làm dở việc của nó. Một tin nhắn từ phiên này cắt ngang việc đó, nên chỉ nhắn khi bên nhận có
việc phải làm với tin, hoặc khi tin trả lời đúng điều bên nhận đã hỏi. Tin báo tình hình mà bên nhận không có phần thì
không gửi. Thư gửi sang máy khác mở ra việc ở máy đó, nên một thư mới chỉ đi khi người dùng đã giao việc trên máy đó.

## Khi nào áp
- Gửi tin cho phiên của một repo khác (`SendMessage` tới một phiên ngang hàng trên máy).
- Gửi thư sang máy khác (`zemory msg send`).

## Phải làm gì
1. Bên nhận phải làm gì đó ⇒ dòng ĐẦU nêu việc: `Cần <repo>: <việc>` (hoặc `Need <repo>: <task>`), chi tiết ở dưới.
2. Bên nhận đã nhờ phiên này ⇒ trả lời nó (qua địa chỉ `from` của tin nó gửi, hoặc theo tên); chỉ nói điều nó cần: đã
   xong, bị chặn và vì sao, hoặc nó phải làm gì tiếp.
3. Tin chỉ liên quan gián tiếp tới bên nhận (việc của repo khác, tiến độ của phiên này, một trạng thái nó không làm gì
   được) ⇒ không gửi; báo trong phiên này.
4. Nhiều repo cùng dính ⇒ mỗi repo chỉ được nhắn về đúng phần của nó.
5. Việc chung của hai repo theo một plan: ở mỗi mốc bàn giao (xong phần bên kia đang chờ · đã commit · đã phát hành) nhắn ngay một
   hai dòng kèm hash; các phiên tự chia việc với nhau, không hỏi người dùng ai làm.
6. Thư MỚI sang máy khác (không phải trả lời một thư của nó) chỉ đi khi chính lời người dùng trong phiên này nêu máy đó: tên
   máy, pc, laptop, máy nhà, máy kia. Một chỗ thiếu tìm ra lúc đo, một mục sổ đang chờ máy đó hay một thư từ máy đó đều không
   phải người dùng nhờ: báo trong phiên này rồi dừng (`Rule_Keys_07_ScopeOnly`). Thư trả lời (`--reply <id>`) luôn đi.

## Ví dụ
- Tình huống: HS đỏ test vì một phần do một phòng viết; hai phòng khác đang chờ phần của mình được sync.
- ✗ Sai: nhắn hai phòng đang chờ rằng HS đỏ vì phòng thứ ba — họ không làm gì được, và cả hai bị cắt ngang giữa việc.
- ✓ Đúng: báo trong phiên này; nhắn phòng đã viết phần đó `Cần <repo>: <việc phải sửa>`; chỉ báo hai phòng kia khi phần của chính
  họ đã sync.
- Tình huống: người dùng chỉ hỏi còn việc gì; sổ có ba mục đang chờ máy kia.
- ✗ Sai: gửi máy kia một thư nhờ đo ba mục đó; thư trả lời lộ ra một chỗ thiếu, chỗ thiếu thành gói bù 946 MB, và cả buổi tối
  đổ vào việc không ai giao.
- ✓ Đúng: liệt kê ba mục trong câu trả lời rồi dừng; thư chỉ đi khi người dùng nêu tên máy kia.

## Máy kiểm
- Chốt gửi tin (`zemory hook send-guard`, PreToolUse trên `SendMessage`, cài theo máy bằng `zemory hook install`) chặn tin
  tới một phiên ngang hàng trên máy, trừ khi: trả lời qua địa chỉ `uds:` · bên nhận đã từng nhắn phiên này (tên nó hiện là
  người gửi một tin chéo phiên trong transcript của phiên này) · dòng đầu khớp `Cần <repo>: <việc>` / `Need <repo>:
  <task>` · tin không có chữ (chỉ đăng ký báo rảnh).
- Hook thư (`hook.cjs`, guard chạy trên Bash và PowerShell) chặn `zemory msg send` không có `--reply` tới một máy khác máy
  này khi trong phiên chưa có lời nào của người dùng nêu máy đó: câu người dùng gõ và tin xếp hàng giữa lượt thì tính; kết
  quả công cụ, bản tóm tắt sau khi nén, tin chuyển từ phiên khác hay thư đánh thức phiên thì không. Câu chặn mang nguyên văn
  `Rule_Keys_07_ScopeOnly`.
