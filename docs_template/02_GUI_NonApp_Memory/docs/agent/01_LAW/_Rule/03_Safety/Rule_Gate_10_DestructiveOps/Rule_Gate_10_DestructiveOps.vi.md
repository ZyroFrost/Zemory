---
version: 27
lang: vi
---
# Rule_Gate_10_DestructiveOps — Phá huỷ bất cứ thứ gì cần được duyệt; dữ liệu gốc chỉ đọc

## Luật là gì
Xoá hay ghi đè được coi là việc không đảo được: agent nêu đích và lý do, rồi chờ duyệt trước khi làm. Dữ liệu gốc nhận từ bên ngoài
chỉ được đọc, không bao giờ bị đổi.

## Khi nào áp
- Sắp xoá một file · code · một hàm · một lệnh · một tính năng · một sản phẩm đã giao (sản phẩm giao · measure) · một script · nội
  dung docs · một thư mục.
- Sắp ghi đè một thứ đang có.
- Làm việc với dữ liệu gốc (file ai đó gửi · dữ liệu kéo từ nguồn).
- Bỏ một luật.

## Phải làm gì
1. Ghi đè cũng là xoá. Ghi đè = ghi lên cả một file đang có, hoặc đặt hàm · lệnh · tính năng · nội dung docs mới vào chỗ cái đang
   có; sửa dòng bên trong thứ được yêu cầu sửa không phải ghi đè. Thêm tính năng ⇒ mở rộng cái cũ, không thay nó; chỉ thay khi
   yêu cầu nói vậy.
2. Trước khi xoá hay ghi đè ⇒ nêu đích và lý do, chờ duyệt, rồi mới làm; không bao giờ làm rồi mới báo.
3. Thứ không dùng hay thừa ⇒ đề xuất; không bao giờ tự xoá. Thêm · mở rộng không cần duyệt; xoá · thu hẹp luôn cần. File agent tự
   tạo để làm việc (nháp, `Rule_Gate_04_ScratchFiles`) không thuộc diện này: agent tự xoá, không cần hỏi.
4. Dữ liệu gốc ⇒ chỉ đọc: không sửa, ghi đè hay xoá; làm sạch trên một bản chép. Mất dữ liệu gốc là mất hẳn, phải xin lại. Bản gốc
   và bản trung gian nằm ở đâu: các slot của `02_STRUCTURE`.
5. Bỏ một luật ⇒ giữ số của nó và đánh dấu *retired* (trong một repo: `retired: true` ở phần đầu file của nó).

## Ví dụ
- Tình huống: đội bán hàng gửi file Excel doanh số tháng có vài cột sai định dạng; thư mục còn ba file cũ trông như không dùng.
- ✗ Sai: sửa file gốc rồi lưu đè, xoá ba file cũ và ghi "đã dọn file thừa"; một trong ba là bản một phòng khác mở mỗi tuần.
- ✓ Đúng: chép bản gốc sang chỗ làm việc để làm sạch, giữ nguyên bản gốc; liệt ba file cũ kèm lý do và chờ duyệt từng file trước
  khi xoá.

## Máy kiểm
- Guard chặn lệnh xoá trong repo (`rm` · `del` · `Remove-Item` · `git rm` · một lệnh xoá trong script) và lần sửa làm mất một số
  luật, tới khi có cờ `.allow-delete`. Miễn, không cần cờ: nháp của chính agent - thư mục nháp của phiên và mọi đường dẫn có đoạn
  `_scratch_*`, cả xoá đệ quy và glob - và các đích khác trong một thư mục tạm. Đích được đọc như shell đọc: một `cd` đứng trước,
  dấu nháy dính vào chữ, `$TEMP` / `$env:TEMP`, một biến gán trong lệnh, một `Get-ChildItem` lọc bằng `-Filter`, hoặc bằng `Where-Object`
  theo tên bắt đầu bằng `_scratch_`, nối ống vào `Remove-Item $_`.
  Một lệnh bọc ngoài (`timeout 60 rm …`), một phép gán (`o=$(rm …)`) hay code đưa thẳng cho trình thông dịch (`node -e`,
  `python - <<X`) không che được lệnh xoá nào.
  Một đích không phải nháp trên cùng dòng vẫn phải hỏi (Do 2, 3, 5).
- Một FILE script được đọc trước khi chạy: file mà trình thông dịch nêu, mọi file `node --test` nêu, mọi script dưới một thư mục nó
  nêu, và lệnh sau dấu `--` của wrapper heartbeat. Script repo đang theo dõi trong git là công cụ đã biết và không bị đọc; không có
  git thì mọi script đều bị đọc. Một lần kiểm cú pháp không chạy gì và không bị đọc (Do 2).
- Script JS được đọc như code. Mỗi lời gọi xoá phải nhắm vào một thư mục tạm chính script tạo (`mkdtempSync` · `tempDir(` ·
  `tmpdir()` · một tên `_scratch_`), lần theo qua mọi lần nối, hàm phụ cục bộ và đối số truyền vào chúng, thành viên của object và
  destructuring; một đích có `..` ở bất kỳ đâu không bao giờ được tính, dù nó đứng ở chỗ nào trong lời gọi
  (`rmSync(join(d, "..", ".."))`). Chuỗi và comment của nó chỉ bị đọc khi file có thể chạy một chuỗi (`execSync` · `exec` · `eval`
  · spawn qua shell), và một chương trình xoá được spawn (`rm` · `git` · `find`) bị đọc như dòng lệnh của nó. Mọi script khác bị đọc
  như văn bản: `xargs … rm` chỉ là quét trong một lệnh; dòng comment trọn dòng không bị đọc; comment sau code trên cùng dòng vẫn bị
  đọc.
- Một lệnh đứng sau từ khoá shell (`do` · `then` · `else` · `if` · `while` · `!`) hay bên trong `( … )` · `{ … }` · `$( … )` bị đọc
  như mọi lệnh khác (`for d in data; do rm -rf "$d"; done` · `if (Test-Path data) { Remove-Item data -Recurse }`). Script được nêu
  tên lúc chạy thì được dựng tên như shell sẽ dựng trước khi đọc: một biến gán trong lệnh, danh sách `for … in`, một biến môi
  trường, một glob trong tên file (`node --test test/kit*.test.mjs`); tên vẫn không dựng được (`$(…)`, một biến không gán ở đâu)
  thì hỏi.
- Dữ liệu gốc: khoá đánh dấu `protected` (glob, ví dụ `data/*/01_raw`).
- Bộ Basic (không guard): quyền riêng của host từ `gate.json › native` hỏi trước `rm -r` · `Remove-Item` · `git reset --hard` ·
  `git clean` · `git checkout --`; lệnh xoá giấu trong script thì ở đó không thấy, phần chữ của luật quyết.
- Guard chặn một lần Write đè lên file đã có cho tới khi có cờ `.allow-overwrite`; Edit một vùng thì không bị chặn, ở đó phần chữ của luật quyết (Do 1). Guard chặn ghi vào đường mà khoá `protected` của marker nêu (Do 4).

## Liên kết
- Repo khai: `Cons_Gate_10_ReadOnlySources` — repo khai nguồn chỉ đọc
- Liên quan: `Rule_Gate_61_HookSafetyNet` — cờ cho qua đúng một việc đã duyệt
