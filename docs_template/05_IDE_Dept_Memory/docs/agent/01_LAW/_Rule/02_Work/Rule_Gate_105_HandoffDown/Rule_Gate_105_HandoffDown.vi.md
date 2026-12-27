---
version: 6
lang: vi
---
# Rule_Gate_105_HandoffDown — Một nút chỉ giao việc xuống một cấp, bằng lời giao có khuôn và có trần

## Luật là gì
Các repo trên một máy làm thành một cây quản lý: zemory ở gốc, mỗi repo nằm dưới repo mà marker của nó khai là `owner`, và các
agent của repo (bản agent) là lá dưới repo đó. Một nút (một repo trên cây) được giao một việc cho nút ngay dưới nó bằng
`zemory agent give`. Nút nhận chạy thành một phiên trong chính repo của nó, có luật, sổ và nhớ của riêng nó; đó là chỗ một lời
giao khác một subagent (`Rule_Gate_93_SubagentSmallOnly`). Khác biệt đó chỉ đứng được khi lời giao ngắn, chỉ xuống một cấp, kết
quả được đo lại, và mỗi lượt có ngân sách cùng lời duyệt của người dùng.

## Khi nào áp
- Trước `zemory agent give`, và trước khi nhận một kết quả gửi lên.
- Trước `zemory agent approve`, việc chỉ người dùng quyết.

## Phải làm gì
1. Chỉ giao việc thuộc trọn repo nhận: phép thử là repo nhận làm được việc từ docs của chính nó cộng một lời giao ngắn. Không ⇒
   việc ở lại cấp trên.
2. Lời giao có đúng bốn mục — mục tiêu · đầu vào · xong khi · gửi về — cộng ngân sách tính bằng đô la. Bối cảnh chỉ đưa con trỏ
   (mã tin Global Memory · khoá `05_CHANGES` · đường plan); phiên nhận tự mở bản gốc.
3. Chỉ giao xuống một cấp, tới repo con trực tiếp theo `owner`. Lá (bản agent) không giao tiếp xuống nữa. Công cụ `Agent` của
   host vẫn chịu `Rule_Gate_93_SubagentSmallOnly` ở mọi tầng.
4. Kết quả gửi về kèm số đo; cấp trên đo lại (`Rule_Gate_11_VerifyClaims`) rồi mới nhận. Không có số đo, hoặc đo không khớp ⇒
   trả lại.
5. Mỗi lượt có ngân sách; chạm trần ngân sách thì lượt dừng và báo lên.
6. Mỗi lời giao chờ người dùng duyệt rồi mới chạy. Nới mức tự chủ đó phải qua một cổng đo.
7. Đo trước khi bật cây: thử ở một phòng ban, so token và độ đúng với việc phiên chính tự làm cùng việc đó; không thắng ⇒ không bật.

## Ví dụ
- Tình huống: zemory được nhờ đối soát doanh thu tháng của `Dept_Finance`, repo có marker khai `owner` là `DW_Hub`.
- ✗ Sai: zemory chạy `zemory agent give --to Dept_Finance --goal "check revenue"` không đầu vào, không điều kiện xong, không
  ngân sách, và dán sáu file plan vào mục tiêu — xuống hai cấp, không trần, lời giao mà phiên nhận phải đọc lại.
- ✓ Đúng: zemory giao `DW_Hub` lời giao `--goal "revenue check of 2026-11" --inputs "GM msg 48213" --done "the
  three totals agree with the ledger" --return "the totals and the query used" --budget 2`; người dùng duyệt; kết quả về kèm
  các tổng, zemory đếm lại rồi mới báo.

## Máy kiểm
- Hook guard `hook.cjs` trên Bash · PowerShell: lệnh `zemory agent give` thiếu một trong `--goal` · `--inputs` · `--done` ·
  `--return` · `--budget`, nêu từ 5 nguồn trở lên, hoặc dài từ 4.000 ký tự bị chặn (Do 2); cùng lệnh đó chạy trong lượt của một
  lá (biến môi trường `ZEMORY_AGENT_LEAF`) bị chặn (Do 3).
- Cùng hook đó: `zemory agent approve`, cùng lệnh gọi qua `cli.js`, và lời gọi tới `/agents/approve` của app bị chặn trừ khi có cờ một lần `.allow-handoff`, chỉ tạo theo lời người dùng, gõ ở đây hoặc trích nguyên văn từ phiên khác
  (Do 6; `Rule_Gate_61_HookSafetyNet` Do 6).
- `zemory agent give` từ chối đích không phải con trực tiếp của repo hiện tại theo `owner`, và từ chối trong lượt của lá (Do 3);
  runner không mở lượt nào chưa có `approvedAt` (Do 6), dừng lượt chạm ngân sách với trạng thái `budget` (Do 5), và ghi
  `verify: returned` cho kết quả không có số đo (Do 4).
- Ví dụ cổng trong `gate.json` chạy lại từng ca theo cả hai chiều.
- Do 1; judgment: việc có thuộc trọn repo nhận hay không được cân trước khi viết lời giao.
- Do 4; judgment: số đo lại của cấp trên có khớp không do cấp trên cân.
- Do 7; judgment: lần thử ở một phòng ban được đo trước khi bật cây.

## Liên kết
- Liên quan: `Rule_Gate_93_SubagentSmallOnly` — cùng trần lời giao; công cụ Agent của host vẫn bị chặn
- Liên quan: `Rule_Gate_11_VerifyClaims` — cấp trên đo lại kết quả
- Liên quan: `Rule_Gate_102_HeartbeatEveryRun` — mọi lượt báo nhịp
- Liên quan: `Rule_Gate_61_HookSafetyNet` — lời của người dùng tính ở mọi phiên
