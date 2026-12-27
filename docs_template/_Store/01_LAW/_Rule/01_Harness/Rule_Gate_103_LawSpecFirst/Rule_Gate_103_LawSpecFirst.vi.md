---
version: 4
lang: vi
---
# Rule_Gate_103_LawSpecFirst — Đọc quy cách luật trước khi đụng vào luật

## Luật là gì
Quy cách luật (`Skill_Harness_RuleGate` §0) nói luật chứa gì và viết thế nào. Mọi agent đọc trọn skill đó trước khi đụng vào
một luật hay một khung hiến pháp. Luật này đứng trên mọi luật khác về việc viết luật.

## Khi nào áp
- Sắp tạo, sửa, gọt, tách, gộp, dịch, dời hay bãi bỏ một luật hoặc một khung hiến pháp, trên HS hay trong repo (`01_LAW/`).
- Phiên chính và mọi subagent, ở mọi repo.

## Phải làm gì
1. Đọc trọn `Skill_Harness_RuleGate`, hoặc nạp nó như skill, trong phiên trước lần ghi đầu vào luật hay khung; đọc lướt hay tìm
   chữ không tính.
2. Viết luật theo quy cách: luật chỉ nêu nghĩa vụ (khi nào áp, điều gì phải đúng, máy kiểm gì); mọi cách làm nằm trong skill mà
   luật nêu ở `Implements`, luật dài hay ngắn cũng vậy.
3. Thấy luật đang chứa cách làm ⇒ chuyển phần đó sang skill của nó, không xoá.

## Ví dụ
- Tình huống: agent được giao rút ngắn một luật dài.
- ✗ Sai: cắt câu thẳng trong file luật mà không đọc quy cách; mất nghĩa vụ và ví dụ.
- ✓ Đúng: đọc quy cách, chuyển cách làm sang skill, giữ mọi nghĩa vụ trong luật, trình bảng mà quy cách yêu cầu trước khi ghi.

## Máy kiểm
- Chốt đọc trước (read-first) chặn lần ghi đầu dưới `docs_template/_Store/01_LAW/` hoặc `docs/agent/01_LAW/` tới khi
  `Skill_Harness_RuleGate` đã được đọc trọn hoặc nạp như skill trong phiên; không có cờ (Do 1).
- Do 2, 3; judgment: luật có chỉ nêu bổn phận không, và đoạn hướng dẫn nào thuộc skill nào, đọc từ chính văn bản.

## Liên kết
- Thi hành: `Skill_Harness_RuleGate` — quy cách luật: luật chứa gì và viết thế nào
- Liên quan: `Rule_Gate_59_ReadFirst` — chốt đọc trước khi ghi
- Liên quan: `Rule_Gate_86_LawLayersAgree` — luật nêu nghĩa vụ, skill dạy cách làm
