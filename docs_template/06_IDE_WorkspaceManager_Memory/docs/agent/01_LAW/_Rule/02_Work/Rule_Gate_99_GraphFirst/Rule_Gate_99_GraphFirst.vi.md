---
version: 10
lang: vi
---
# Rule_Gate_99_GraphFirst — Ask the code graph before grepping the code or changing a file

## Luật là gì
Nơi có zemory, graph code trả lời trong một lần gọi: ai dùng một file, file đó import gì, một thay đổi lan tới đâu. Agent hỏi graph
trước khi sửa một file nguồn đang có và trước khi dò code tìm chỗ phụ thuộc. Dùng nhiều vòng grep và đọc file cho câu hỏi mà graph
trả lời được là lỗi.

## Khi nào áp
- Sắp sửa một file nguồn đang có (`.ts .tsx .js .jsx .mjs .cjs .py .sh .java .go .rs .cs .sql`), không phải file test, cũng không phải đầu ra biên dịch (`dist/` · `build/` · `out/` · thư mục ẩn · thư mục `_scratch_*`), cũng không phải file nháp của chính agent (`_scratch_*`, graph không chứa file nháp).
- Sắp dò code tìm ai gọi, ai import hay ai phụ thuộc vào một thứ.

## Phải làm gì
1. Trước khi sửa một file nguồn, gọi `graph_impact` với đúng file đó (MCP của zemory, trả ngay từ graph đã lưu) hoặc chạy
   `zemory graph impact <file>` (lệnh này dựng lại graph, chậm hơn). Đọc danh sách file import nó, file import gián tiếp, và file
   đó có phải hub không. Với file `.sql`, file import nó là các file đọc, ghi hay gọi một đối tượng nó tạo.
2. Xử đủ mọi file import mà graph liệt kê (`Rule_Keys_80_SharedChangeImpact`).
3. Muốn đi theo cấu trúc thì dùng `graph_neighbors` từng bước một, thay vì mở nhiều file.
4. Giữ grep cho chữ không phải phụ thuộc: một câu thông báo, một chuỗi, một cấu hình, một dòng log.
5. Graph không trả lời được (loại file graph không đọc, repo không có code) ⇒ nói rõ rồi dùng grep.

## Ví dụ
- Tình huống: agent được giao đổi chữ ký một hàm trong `src/db/queries.ts`.
- ✗ Sai: chạy `grep -rn "queries" src/` ba lần, mở năm file, sửa hàm, sót một file import ở thư mục khác.
- ✓ Đúng: `graph_impact {"file": "src/db/queries.ts"}`, đọc danh sách file import, sửa hàm và mọi file import đó.

## Máy kiểm
- Hook: sửa một file nguồn đang có bị chặn cho tới khi phiên đã hỏi graph về đúng file đó — `graph_impact` hay `graph_neighbors`
  với đường dẫn của nó hoặc một đoạn cuối của đường dẫn, hoặc lệnh CLI có đường dẫn đó làm tham số; lời gọi của các subagent
  trong phiên cũng được tính, và bản ghi zemory viết ngay lúc trả lời cũng được tính (`.seen-graph.json` trong thư mục trạng thái
  của guard: lời gọi vừa trả lời vài giây trước có thể chưa kịp vào transcript). Mỗi mục ghi kèm phiên đã hỏi và chỉ tính
  cho phiên đó, trong 2 giờ; mục không có phiên chỉ tính trong 2 phút. Phiên khác hỏi thì phiên này không được qua. Gọi lại y
  hệt không qua, hỏi về file khác cũng không qua. Host mà hook không đọc được transcript thì được cho qua. Sửa bằng lệnh shell
  (`sed -i` · `-replace … | Set-Content` · chuyển hướng đè lên file) cũng tính là sửa (Do 1).
- Hook: grep đệ quy trên code của một repo có code bị chặn một lần mỗi phiên, kèm đúng lệnh cần gọi; gọi lại y hệt thì qua, và
  trong phiên đã có một lần gọi graph thì cũng qua (Do 3, 4).
- Nhắc theo từ khoá: yêu cầu sửa, refactor hay dò code thì hiện luật này.
- Do 2, 5; judgment: mọi nơi import đã được xử lý chưa, và đồ thị có thật không trả lời được không, đọc từ thay đổi và câu trả lời của đồ thị.

## Links · Liên kết
- Related · Liên quan: `Rule_Keys_80_SharedChangeImpact` — the list of places a change reaches · danh sách nơi một thay đổi chạm tới
- Related · Liên quan: `Rule_Keys_81_FollowExistingPattern` — read how the code is used before adding to it · đọc cách code đang được dùng trước khi thêm
