---
version: 9
lang: vi
---
# Rule_Gate_89_MessageOnlyWithWork — Tin gửi phiên của repo khác phải mang việc cho nó, hoặc trả lời nó

## Luật là gì
Agent của repo khác đang làm dở việc của nó. Một tin nhắn từ phiên này cắt ngang việc đó, nên chỉ nhắn khi bên nhận có
việc phải làm với tin, hoặc khi tin trả lời đúng điều bên nhận đã hỏi. Tin báo tình hình mà bên nhận không có phần thì
không gửi. Các phiên nhắn nhau bằng thư, chỉ qua hộp thư zemory, để phòng chat dự án giữ đủ mọi lời hai bên nói với nhau.

## Khi nào áp
- Gửi tin cho phiên của một repo khác, trên máy này hay máy khác.

## Phải làm gì
1. Bên nhận phải làm gì đó ⇒ dòng ĐẦU nêu việc: `Need <repo>: <task>`, chi tiết ở dưới.
2. Bên nhận đã nhờ phiên này ⇒ trả lời đúng lá thư của nó (`zemory msg send --reply <id>`); chỉ nói điều nó cần: đã
   xong, bị chặn và vì sao, hoặc nó phải làm gì tiếp.
3. Tin bên nhận không hỏi và chỉ liên quan gián tiếp tới nó (việc của repo khác, tiến độ của phiên này, một trạng thái nó không làm gì
   được) ⇒ không gửi; báo trong phiên này.
4. Nhiều repo cùng dính ⇒ mỗi repo chỉ được nhắn về đúng phần của nó.
5. Việc chung của hai repo theo một plan: ở mỗi mốc bàn giao (xong phần bên kia đang chờ · đã commit · đã phát hành) nhắn ngay một
   hai dòng kèm hash, theo dạng của Do 1 (bên kia phải làm gì đó) hoặc Do 2 (bên kia đã nhờ phần đó); các phiên tự chia việc với nhau, không hỏi người dùng ai làm.
6. Kênh gửi là `zemory msg send` (`Skill_Harness_Message`). `SendMessage` của Claude Code chỉ gửi tới subagent hoặc teammate do
   chính phiên này mở, không bao giờ tới phiên khác.

## Ví dụ
- Tình huống: HS đỏ test vì một phần do một phòng viết; hai phòng khác đang chờ phần của mình được sync.
- ✗ Sai: nhắn hai phòng đang chờ rằng HS đỏ vì phòng thứ ba — họ không làm gì được, và cả hai bị cắt ngang giữa việc.
- ✓ Đúng: báo trong phiên này; nhắn phòng đã viết phần đó `Need <repo>: <what to fix>`; chỉ báo hai phòng kia khi phần của chính
  họ đã sync.

## Máy kiểm
- Chốt gửi tin (`zemory hook send-guard`, PreToolUse trên `SendMessage`, cài theo máy bằng `zemory hook install`) chặn mọi
  `SendMessage` tới phiên khác, dù gọi bằng tên, tiêu đề, mã phiên hay địa chỉ `uds:`, và nêu lệnh gửi thư (Do 6).
- `zemory msg send` từ chối thư tới một repo trên máy này, trừ khi có một trong các điều sau: trả lời một lá thư (`--reply <id>`) · dòng đầu khớp
  `Need <repo>: <task>` · một phiên của repo đó đã từng viết cho phiên này, nên máy coi thư là lời trả lời repo đó (Do 1, 2).
- Do 3, 4, 5; judgment: tin có liên quan tới bên nhận không, phần nào của ai, và lúc nào tới điểm bàn giao, đọc từ việc đã làm.

## Liên kết
- Thi hành: `Skill_Harness_Message` — cách viết, chờ và trả lời một lá thư
- Liên quan: `Rule_Keys_07_ScopeOnly` — chỉ làm đúng việc được giao
- Liên quan: `Rule_Keys_06_HandoffInline` — bàn giao mang theo gì
