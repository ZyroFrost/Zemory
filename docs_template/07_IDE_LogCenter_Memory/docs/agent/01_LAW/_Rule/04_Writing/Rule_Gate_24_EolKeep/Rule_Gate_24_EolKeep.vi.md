---
version: 20
lang: vi
---
# Rule_Gate_24_EolKeep — Sửa file thì giữ nguyên kiểu xuống dòng

## Luật là gì
File được sửa giữ nguyên kiểu xuống dòng (CRLF vẫn là CRLF). Sửa theo từng đoạn, không đọc cả file rồi ghi lại cả file.

## Khi nào áp
- Sửa một file đã có.
- Máy ghép một file từ các file khác.
- Thấy kiểu xuống dòng của một file bị lẫn hay lệch.

## Phải làm gì
1. Kiểu xuống dòng của repo khoá ở `.gitattributes` (slot gốc của `02_STRUCTURE`).
2. Chưa khoá ⇒ file được sửa giữ kiểu xuống dòng của chính nó; đã khoá ⇒ git tự đặt kiểu xuống dòng. Khoá hay chưa thì vẫn sửa theo từng đoạn.
3. Không đọc cả file rồi ghi lại cả file: cách đó đổi cả file (mọi dòng thành diff, mất blame) và làm rơi phần phiên khác vừa chèn.
4. File ghép từ file khác lấy kiểu xuống dòng của file nguồn.
5. Đang lệch ⇒ chuyển dứt điểm cả file một lần (ngoại lệ duy nhất của Do 3) trong một commit riêng có nhãn, chứng minh bằng `git diff --ignore-cr-at-eol` rỗng; không
   nắn ngược.

## Ví dụ
- Tình huống: hai phiên cùng sửa một file chuẩn dùng xuống dòng kiểu Windows.
- ✗ Sai: phiên thứ hai đọc cả file từ bản cũ rồi ghi đè; diff báo cả file đổi, ba dòng phiên kia vừa thêm biến mất.
- ✓ Đúng: chỉ sửa đúng đoạn cần sửa, giữ kiểu xuống dòng sẵn có.

## Máy kiểm
- Guard chặn lần ghi đổi CRLF sang LF (hay ngược lại), và lệnh shell ghi lại file làm y như vậy: `Set-Content` · `Out-File` ·
  `>` của PowerShell ghi đè file LF trên Windows (nó ghi CRLF; `Get-Content -Raw … | Set-Content -NoNewline` thì không bị chặn, lần ghi
  `-NoNewline` mà `-Value` không có CR cũng không bị chặn, vì nó ghi đúng chữ được đưa), `unix2dos` · `dos2unix` (Do 2, 3, 4). Guard chỉ xét kiểu xuống dòng: lần ghi nó không chặn vẫn phải theo Do 3.
- Do 1, 5; judgment: `.gitattributes` có chốt kiểu xuống dòng không là lựa chọn của repo, và commit chuyển đổi một lần đọc từ lịch sử.

## Liên kết
- Liên quan: `Rule_Gate_10_DestructiveOps` — ghi đè là phá dữ liệu
