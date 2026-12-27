---
version: 7
lang: vi
---
# Rule_Gate_71_LogNeverDeleted — Log không bao giờ bị xoá; log cũ chỉ được nén

## Luật là gì
Mọi log đều được giữ: file log của app, bảng log trong cơ sở dữ liệu, log hệ thống của máy chủ, lịch sử lượt chạy, nhật ký thao
tác, các dòng log một trang đang hiện từ bộ nhớ. Không ai xoá, làm rỗng, cắt bớt hay xoay vòng bỏ một log, kể cả admin.
Log cũ chiếm chỗ thì nén, không bao giờ vứt. Ngoại lệ duy nhất: dòng log ghi sai hoặc dữ liệu trùng được xoá khi người dùng
cho phép, bằng cờ dùng một lần `.allow-log-delete` (mục 7).

## Khi nào áp
- Sắp xoá, dời đi hay làm rỗng một file log hoặc thư mục log.
- Sắp viết SQL xoá, cắt bớt hay bỏ dòng hoặc bảng của một log.
- Sắp đặt xoay vòng log hay giới hạn thời hạn giữ (logrotate, journald, file log riêng của app).
- Sắp làm nút, lệnh hay route API xoá một log.
- Người dùng nhờ xoá hay dọn một log.

## Phải làm gì
1. Không nút, lệnh hay route API nào xoá log; trang log chỉ đọc.
2. Bảng log chỉ ghi thêm: không UPDATE, DELETE, TRUNCATE hay DROP, và login của app bị từ chối các quyền đó; dòng sai thì ghi
   một dòng mới đính chính. Dòng ghi sai hay dòng trùng chỉ được xoá theo mục 7.
3. Log cần chỗ ⇒ nén: gzip file đã đóng, nén trang hoặc partition nén của bảng, journald `Compress=yes` và không vacuum. Xoay
   vòng thì giữ mọi file (logrotate `rotate -1` cùng `compress`); không giới hạn dung lượng hay tuổi nào làm rơi dòng.
4. Log chỉ nằm trong bộ nhớ, hoặc ở nơi tự bỏ dòng cũ ⇒ ghi thêm vào một nơi giữ được.
5. Người dùng nhờ xoá log ⇒ nêu luật này và đề xuất nén; dòng ghi sai hay dữ liệu trùng ⇒ mục 7.
6. File không phải log (output nháp, báo cáo test) không đặt tên `*.log`, để dọn được theo `Rule_Gate_04_ScratchFiles`.
7. Dòng log ghi sai (do lỗi ghi ra) hoặc dữ liệu trùng (một sự việc ghi hai lần) được xoá, ngoài ra không gì khác: hỏi
   người dùng một dòng, nêu rõ xoá dòng nào và vì sao; được đồng ý thì tạo cờ dùng một lần `.allow-log-delete` cho đúng lệnh hay lần
   sửa đó. Giới hạn thời hạn giữ, vacuum hay route xoá vẫn cấm.

## Ví dụ
- Tình huống: trang Nhật ký của một app có nút "Xoá log", và journal của máy chủ tự bỏ dòng cũ khi đầy.
- ✗ Sai: giữ nút cho admin và đặt `SystemMaxUse=500M` để đĩa không bao giờ đầy.
- ✓ Đúng: bỏ nút cùng route DELETE của nó; ghi dòng log của app vào một bảng log chỉ ghi thêm; nén file journal cũ thay vì đặt
  trần cho journal.

## Máy kiểm
- Hook guard (cờ `.allow-log-delete` cho một lệnh hay một lần sửa, mục 7; không cờ nào cho giới hạn journald, vacuum,
  số file logrotate hay route xoá): lệnh shell xoá hay làm rỗng một log (`rm` · `del` · `Remove-Item` · `unlink` · `git rm` ·
  `truncate` · `Clear-Content` trên file `*.log`, thư mục `logs/` hay `/var/log/`), lệnh ghi đè file `*.log` (một dấu `>`, `Set-Content` hay `Out-File` không `-Append`, chép thiết
  bị rỗng đè lên), `journalctl --vacuum-*`, hoặc SQL (cả bảng tên `*Log` như `AuditLog`) `UPDATE … SET` · `DELETE` ·
  `TRUNCATE` · `DROP TABLE` trên bảng log (`Log_*`, `*_log`) bị chặn. Một lần Write đè lên file `*.log` đang có,
  hay một lần Edit làm mất chữ của nó, cũng bị chặn (Do 2, 7).
- Cùng hook chặn một lần sửa file thêm SQL như vậy, một route DELETE trên đường log, một giới hạn journald (`SystemMaxUse` ·
  `SystemMaxFiles` · `MaxRetentionSec` · `RuntimeMaxUse` · `RuntimeMaxFiles`) hay số file / tuổi của logrotate (`rotate N` với
  N ≥ 0 · `maxage`). File test không bị xét: test được phép chứng minh cơ sở dữ liệu từ chối lệnh xoá (Do 1, 2, 3).
- Cho qua: nén (`gzip`, `DATA_COMPRESSION`), đọc, ghi thêm, `DENY DELETE ON` một bảng log, trigger từ chối lệnh xoá, xoá file
  không phải log.
- Ví dụ cổng trong `gate.json` chạy lại từng loại bị chặn và từng loại cho qua.
- Do 4, 5; judgment: log nằm ở đâu ngoài bộ nhớ, và lời đề nghị khi người dùng xin xoá, đọc từ việc đã làm và lời trao đổi.
- Cùng hook đó chặn lệnh shell ghi bằng một dấu `>` vào bất kỳ đường `*.log` nào, kể cả file mới, nên đầu ra nháp không mang được tên của log (Do 6); log thật thì ghi thêm (`>>`), cách này được cho qua.

## Liên kết
- Liên quan: `Rule_Gate_10_DestructiveOps` — xoá thứ khác thì cần duyệt
- Liên quan: `Rule_Gate_04_ScratchFiles` — file nháp không đặt tên như log
