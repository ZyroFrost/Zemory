---
version: 8
lang: vi
---
# Rule_Gate_93_SubagentSmallOnly — Phiên chính làm việc; subagent chỉ nhận việc vặt nhỏ

## Luật là gì
Phiên mà người dùng đang trò chuyện tự làm việc. Subagent (công cụ Agent, agent chạy nền, workflow) chỉ nhận việc vặt nhỏ, tốn ít
token và không cần ngữ cảnh lớn. Subagent không bao giờ đọc lại thứ phiên chính đã nạp: template, chuẩn, spec, file lớn. Đọc lại là
trả lại trọn ngữ cảnh đó một lần nữa, còn người dùng ngồi chờ mà không thấy tiến độ.

## Khi nào áp
- Trước khi gọi một subagent, một agent chạy nền hay một workflow.

## Phải làm gì
1. Tự hỏi trước: việc này có cần đọc nhiều file, đọc trọn một file, hay một brief dài mới hiểu được không? Có ⇒ phiên chính tự làm.
2. Subagent hợp với: một lần tra có đích đã biết · một lệnh ra output dài mà chỉ cần kết luận · các phép kiểm nhỏ độc lập, không cần
   thứ phiên chính đang giữ.
3. Brief giao subagent chỉ nêu đích và câu hỏi; không bao giờ bảo subagent đọc chuẩn, template hay spec mà phiên chính đã có.
4. Người dùng gọi đích danh subagent hay workflow cho một việc lớn ⇒ được chạy một lần: cờ một lần `.allow-agent`, chỉ tạo sau lời
   yêu cầu đó, gõ ở đây hoặc trích nguyên văn từ phiên khác (`Rule_Gate_61_HookSafetyNet` Do 6).
5. Lời giao xuống cây quản lý theo `Rule_Gate_105_HandoffDown` (`zemory agent give`) không phải subagent: nó chạy thành một
   phiên trong repo nhận, có sổ, ngân sách, heartbeat và lời duyệt của người dùng. Công cụ `Agent` của host vẫn chịu luật này ở
   mọi tầng của cây.

## Ví dụ
- Tình huống: chép giao diện từ một template đã duyệt; phiên chính đã đọc template 180 KB và chuẩn thiết kế.
- ✗ Sai: gọi một agent chạy nền với brief nêu 18 file và bảo nó chép giai đoạn 1 — nó đọc lại template và chuẩn, chạy một giờ
  mà không hiện gì.
- ✓ Đúng: phiên chính tự chép giai đoạn 1, hiện từng bước; subagent nhiều nhất là đo một trang bằng bộ kiểm rồi trả về con số.

## Máy kiểm
- Hook guard: lời gọi `Agent` · `Task` · `Workflow` mà brief nêu từ 5 nguồn trở lên (file, thư mục, skill, và chuẩn · mẫu · đặc
  tả · plan nó giao, chỉ tính khi nêu từ hai thứ trở lên), bảo đọc trọn file, hoặc dài từ 4.000 ký tự bị
  chặn; cờ một lần `.allow-agent` cho qua một lần (Do 1, 3, 4).
- Matcher của guard phủ `Agent|Task|Workflow` (`zemory doctor` báo đỏ repo có cấu hình host thiếu chúng).
- Ví dụ cổng trong `gate.json` chạy lại một brief lớn (bị chặn) và một việc vặt nhỏ (cho qua).
- Do 2; judgment: việc vặt nào hợp được cân trước lệnh gọi; hook của Do 1 giữ cỡ của nó.
- Do 3; judgment: hook không thấy được phiên chính đã nạp gì; brief dưới ngưỡng của hook vẫn phạm Do 3 khi bảo subagent đọc dù
  chỉ một chuẩn, template hay spec mà phiên chính đã có.
- Do 5; judgment: một quyền, không phải bổn phận - lời giao mang chốt kiểm riêng theo `Rule_Gate_105_HandoffDown`.
- Do 5; no duty: câu này nói thứ nào không phải subagent.

## Liên kết
- Liên quan: `Rule_Keys_07_ScopeOnly` — chỉ làm đúng việc được giao
- Liên quan: `Rule_Gate_11_VerifyClaims` — kết quả của subagent phải kiểm trước khi dùng
- Liên quan: `Rule_Keys_03_ShowSteps` — làm việc phải hiện từng bước
- Liên quan: `Rule_Gate_105_HandoffDown` — lời giao xuống cây không phải subagent
- Liên quan: `Rule_Gate_61_HookSafetyNet` — lời của người dùng tính ở mọi phiên
