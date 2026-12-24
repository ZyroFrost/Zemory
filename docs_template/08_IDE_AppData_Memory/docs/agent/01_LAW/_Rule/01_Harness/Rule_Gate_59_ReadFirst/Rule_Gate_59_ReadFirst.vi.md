---
version: 17
lang: vi
---
# Rule_Gate_59_ReadFirst — Read before the first action

## Luật là gì
Trước mọi việc trong phiên — một lệnh, một lần tìm, một lần ghi, một tin nhắn, một câu trả lời — agent đọc trọn các luật không có
máy giữ, hiến pháp repo đã điền và sổ việc. Đọc một phần file không tính.

## Khi nào áp
- Lời gọi công cụ đầu tiên của phiên trong một repo, dù nó làm gì, và lúc kết thúc lượt đầu tiên.
- Lần ghi cần đọc riêng: file của một case, thư mục mới, việc khớp một skill.

## Phải làm gì
1. Đọc trọn: các luật loại `Core` (không hook nào giữ) trong `01_LAW/_Rule`, mọi `Cons.md` đã điền và điều riêng của repo trong
   `01_LAW/_Cons`, và cả `04_TODO`.
2. Đọc thứ lần ghi cần: ghi vào `tasks/<case>/` ⇒ spec và mẫu mail của case đó; tạo thư mục ⇒ cấu trúc đã ráp của repo
   (`02_STRUCTURE/INDEX.md`, rồi tới slot); việc khớp một skill ⇒ skill đó (`Rule_Gate_63_SkillTrigger`).
3. `grep`, `head` hay đọc lướt không tính là đã đọc; mở file bằng Read.
4. Sau khi nén ngữ cảnh, skill được đọc lại trước lần ghi kế tiếp vào phần nó lo: bản tóm tắt chỉ giữ việc đã đọc skill, không
   giữ luật trong đó. Luật, hiến pháp, sổ việc và spec của case vẫn tính là đã đọc.

## Ví dụ
- Tình huống: phiên mới mở repo báo cáo, được giao sửa mẫu email gửi hằng tuần.
- ✗ Sai: chạy `cat` file mẫu và `git status` rồi trả lời luôn lượt đó, chưa đọc luật lõi, hiến pháp, sổ việc và spec của case.
- ✓ Đúng: đọc đủ phần bắt đọc bằng Read trước, rồi spec của case, rồi mới làm; trước đó mọi lời gọi khác và câu trả lời đều bị
  chặn, lời chặn nêu rõ còn thiếu gì.

## Máy kiểm
- Chốt read-first giữ mọi lời gọi công cụ trừ Read tới khi đọc đủ: mọi lệnh (cả lệnh chỉ xem: `cat`, `git status`,
  `zemory peers`), Grep, Glob, subagent, tin nhắn sang phiên khác, tải trang web, công cụ MCP. Hook Stop giữ lúc kết thúc lượt
  theo cùng cách, mỗi lượt một lần. Chỉ Read mới tính là đọc; Read file nào cũng qua. Đọc đủ rồi, lệnh có tác động vẫn cần các file
  của riêng nó (Do 2). Không có cờ vượt. Cách hoạt động (so theo dòng, nén ngữ cảnh, khoá marker `readFirst`, fail-open): ghi chú
  guard ở `02_STRUCTURE/_Host/IDE` (Do 1, 2, 3); test `read-first.test.mjs` của zemory.
- Thứ một lần ghi cần đọc (Do 2) được đòi như nhau dù ghi bằng công cụ ghi file hay bằng lệnh shell, và cả khi file thuộc repo
  khác: skill bị đòi là skill mà repo chứa file đó khai; test `read-first-host.test.mjs` của zemory.
- Chốt chỉ tính một skill là đã đọc kể từ lần nén ngữ cảnh gần nhất: skill đọc trước đó bị đòi lại, và lần ghi mà cửa của nó cần bị chặn tới khi đọc xong (Do 4); test `read-first-compact.test.mjs` của zemory.
