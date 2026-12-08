---
version: 17
lang: vi
---
# Rule_Gate_10_DestructiveOps — Destroying anything needs approval; original inputs are read-only

## Luật là gì
Xoá hay ghi đè đều coi là không đảo được: agent nêu đối tượng và lý do, chờ chấp thuận rồi mới làm. Đầu vào gốc nhận từ bên ngoài
chỉ được đọc, không bao giờ bị sửa.

## Khi nào áp
- Sắp xoá file · code · hàm · lệnh · chức năng · sản phẩm giao đi (deliverable · measure) · script · nội dung docs · thư mục.
- Sắp ghi đè một thứ đang có.
- Làm việc với đầu vào gốc (file được gửi tới · bản kéo từ nguồn).
- Bãi bỏ một luật.

## Phải làm gì
1. Ghi đè cũng là xoá: thêm chức năng ⇒ mở rộng cái cũ, không thay cái cũ; chỉ thay khi yêu cầu nói rõ.
2. Trước khi xoá hoặc ghi đè ⇒ nêu đối tượng và lý do, chờ chấp thuận rồi mới làm; không làm rồi báo sau.
3. Thứ dư thừa hoặc không còn dùng ⇒ đề xuất; không tự xoá. Bổ sung · mở rộng không cần xác nhận; xoá · thu hẹp luôn cần.
   File agent tạo ra để làm việc (nháp, `Rule_Gate_04_ScratchFiles`) không thuộc loại này: agent tự xoá.
4. Đầu vào gốc ⇒ chỉ đọc: không sửa, không ghi đè, không xoá; làm sạch trên bản chép. Mất đầu vào là mất hẳn, phải xin lại bên
   gửi. Chỗ đặt đầu vào gốc và bản trung gian: các slot của `02_STRUCTURE`.
5. Bãi bỏ một luật ⇒ giữ số, ghi *bãi bỏ*.

## Ví dụ
- Tình huống: bên kinh doanh gửi file Excel doanh số tháng có vài cột sai định dạng; trong thư mục còn ba file cũ có vẻ không ai
  dùng.
- ✗ Sai: sửa thẳng file gốc rồi lưu đè, xoá luôn ba file cũ và ghi "đã dọn file thừa"; một file là bản phòng khác vẫn mở hằng tuần.
- ✓ Đúng: chép file gốc sang chỗ xử lý để làm sạch, giữ nguyên bản gốc; liệt kê ba file cũ kèm lý do, chờ đồng ý từng file rồi mới
  xoá.

## Máy kiểm
- Guard chặn lệnh xoá file trong repo (`rm` · `del` · `Remove-Item` · `git rm` · xoá trong script) và lần sửa làm mất số luật, khi
  chưa có cờ `.allow-delete`. Miễn, không cần cờ: nháp của chính agent — thư mục nháp của phiên và mọi đường có một đoạn
  `_scratch_*`, kể cả xoá đệ quy và mẫu `*` — cùng đích khác nằm trong thư mục tạm. Đích được đọc như shell đọc: `cd` đứng trước,
  dấu nháy dính vào chữ, `$TEMP` / `$env:TEMP`, biến gán trong cùng lệnh, `Get-ChildItem -Filter` nối sang `Remove-Item $_`. Một
  đích không phải nháp trên cùng dòng vẫn phải hỏi.
- File script được đọc trước khi chạy (v12, 07/12): file mà trình thông dịch gọi, mọi file `node --test` nêu, mọi script dưới
  thư mục nó nêu (v16, 07/12: `node --test suite/` chạy chúng mà không đọc; `node_modules` và thư mục ẩn thì không), và lệnh đứng sau
  `--` của wrapper heartbeat. Script repo đã theo dõi trong git là công cụ đã biết, không đọc; không có git thì đọc mọi script.
  Lệnh chỉ kiểm cú pháp không chạy gì nên không đọc (v17, 08/12: `node --check x.mjs` và `bash -n x.sh` từng bị chặn).
- Script JS được đọc như mã (v17, 08/12: 12 trong 71 file test có lệnh xoá bị chặn, vì lệnh xoá nhắm thư mục tạm của chính nó
  qua một hàm phụ hay một thuộc tính đối tượng, hoặc vì một chuỗi chỉ nhắc tới lệnh xoá). Mỗi lệnh xoá phải nhắm thư mục tạm do
  chính script tạo (`mkdtempSync` · `tempDir(` · `tmpdir()` · tên `_scratch_`), lần qua bao nhiêu tầng `join` cũng được, qua
  hàm phụ trong file và đối số truyền vào nó, thuộc tính đối tượng và phép tách biến; đích có `..` ở bất kỳ đâu không bao giờ
  được tính (v16 chỉ đọc đích tới dấu phẩy đầu, nên `rmSync(join(d, "..", ".."))` lọt). Chuỗi và chú thích chỉ được đọc khi file
  có thể chạy một chuỗi (`execSync` · `exec` · `eval` · spawn qua shell), và chương trình xoá được spawn (`rm` · `git` · `find`)
  được đọc như dòng lệnh của nó. Script khác đọc như chữ: `xargs … rm` chỉ tính là quét khi nằm trong cùng một lệnh; dòng chỉ có
  chú thích thì không đọc (v13, 07/12: một file test bị chặn vì hai dòng chú thích nhắc tới lệnh xoá); chú thích đứng sau mã trên
  cùng dòng thì vẫn đọc.
- Lệnh đứng sau từ khoá shell (`do` · `then` · `else` · `if` · `while` · `!`) hoặc trong `( … )` · `{ … }` · `$( … )` được
  đọc như mọi lệnh khác (v14, 07/12: `for d in data; do rm -rf "$d"; done` lọt qua vì chữ lệnh của nó là `do`; v15:
  khối PowerShell `if (Test-Path data) { Remove-Item data -Recurse }` cũng lọt). Tên script dựng lúc chạy được dựng
  như shell dựng rồi mới đọc: biến gán trong cùng lệnh, danh sách `for … in`, biến môi trường, mẫu glob ở tên file
  (`node --test test/kit*.test.mjs`); tên vẫn không dựng được (`$(…)`, biến không gán ở đâu) thì phải hỏi.
- Đầu vào gốc: khoá `protected` của marker (glob, ví dụ `data/*/01_raw`).
- Bộ Basic (không có guard): quyền gốc của host lấy từ `gate.json › native` hỏi trước `rm -r` · `Remove-Item` ·
  `git reset --hard` · `git clean` · `git checkout --`; lệnh xoá giấu trong script thì không thấy, chữ của luật quyết.
