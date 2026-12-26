---
version: 12
lang: vi
---
# Rule_Gate_96_ReplyLanguage — Trả lời bằng ngôn ngữ của người dùng, suốt cả lượt

## Luật là gì
Mọi thứ agent nói với người dùng đều bằng ngôn ngữ người dùng viết: câu trả lời cuối, dòng báo tiến độ giữa các lệnh, mô tả lệnh,
phần suy nghĩ hiển thị. Một chuỗi việc dài, hay một commit message tiếng Anh vừa viết, không làm đổi ngôn ngữ.

## Khi nào áp
- Mọi câu trả lời và mọi dòng tiến độ của phiên.

## Phải làm gì
1. Trả lời bằng ngôn ngữ của người dùng. Giữ tiếng Anh cho: tên lệnh, tên file, mã, commit message (luật riêng của nó), chữ CLI và
   log kỹ thuật (`Rule_Gate_29_CodeLanguage`).
2. Trước khi gửi, đọc câu đầu: sai ngôn ngữ ⇒ viết lại cả câu trả lời.
3. Dòng tiến độ, mô tả lệnh và phần suy nghĩ hiển thị theo cùng ngôn ngữ với câu trả lời.
4. Đề bài giao agent con hay phiên khác viết bằng tiếng Anh và yêu cầu trả lời bằng tiếng Anh; lời của người dùng trong đó được trích nguyên văn; tên bảng, cột, lệnh giữ nguyên.

## Ví dụ
- Tình huống: một đợt việc dài kết thúc bằng commit tiếng Anh; người dùng viết tiếng Việt.
- ✗ Sai: báo cáo cuối bằng tiếng Anh.
- ✓ Đúng: báo cáo cuối bằng tiếng Việt; commit message vẫn tiếng Anh.

## Máy kiểm
- Cửa nhắc (hook prompt): người dùng chỉ ra sai ngôn ngữ thì nhắc luật một lần mỗi phiên.
- Hook Stop: lời gần nhất của chính người dùng là tiếng Việt (tin của phiên khác không tính) mà lời trả
  lời của lượt - từ 30 chữ văn xuôi trở lên, bỏ mã, trích dẫn, link và đường dẫn - có dưới 15 % chữ tiếng Việt ⇒ chặn kết thúc
  lượt một lần kèm luật này; lời viết lại thì qua (Do 1, 2).

- Hook `hook.cjs`: ở mỗi lần gọi công cụ, chữ agent viết kể từ
  kết quả công cụ gần nhất và phần mô tả lệnh được kiểm trước khi lệnh chạy - người dùng viết tiếng Việt mà chữ đó từ 6 từ trở
  lên, dưới 15 % từ tiếng Việt ⇒ chặn lệnh, kèm đường dẫn tới luật, không có cờ gỡ; viết lại bằng tiếng Việt rồi gọi lại thì qua. Chỉ kiểm lúc
  cuối lượt thì 15 dòng tiếng Anh đã tới mắt người đọc trước. Lời cuối của người
  dùng gồm cả tin họ gõ trong lúc agent đang làm. Tiếng Anh còn phải có từ 2 hư từ tiếng Anh
  trở lên (the, to, of, is ...): dòng tiếng Việt không dấu xen danh từ kỹ thuật không có hư từ nào nên qua. Thông báo tác vụ nền đến giữa
  lượt không phải lời người dùng (Do 3).
- Do 4; judgment: lời giao cho subagent hay phiên khác có viết bằng tiếng Anh, trích nguyên văn lời người dùng và đòi trả lời bằng tiếng Anh không, đọc từ chính lời giao.
## Liên kết
- Liên quan: `Rule_Gate_29_CodeLanguage` — mã, CLI và log giữ tiếng Anh
- Liên quan: `Rule_Gate_27_HarnessLanguage` — cách viết docs harness
