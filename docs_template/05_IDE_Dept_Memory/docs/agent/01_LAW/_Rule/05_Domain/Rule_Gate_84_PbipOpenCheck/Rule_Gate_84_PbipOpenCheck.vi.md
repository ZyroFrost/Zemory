---
version: 14
lang: vi
---
# Rule_Gate_84_PbipOpenCheck — Mở report ngay trong thư mục của nó, và chỉ mở .pbip khi không có gì trong đó làm hỏng file

## Luật là gì
Trước khi mở một file `.pbip`, cổng kiểm mở của nó phải chạy. Lỗi làm hỏng file (Desktop từ chối mở, hoặc mở kèm "issues") chặn
việc mở tới khi sửa xong. File report (`.pbix` · `.pbip`) chỉ được mở ở đúng chỗ của nó: thư mục riêng của report trong repo.

## Khi nào áp
- Một lệnh mở file `.pbix` hay `.pbip`, hoặc `definition.pbir` của một report (`Start-Process` · `Invoke-Item` · `start` · `& "…"`).

## Phải làm gì
1. Trước khi mở một `.pbip` hay `definition.pbir` (cổng không đọc được `.pbix`), chạy
   `scripts/pbi_gate.py <report> --open-check` bằng Python mà repo khai trong `config/runtime.json`
   (`<gốc dữ liệu>\Software\Dev\Python\<bản>\App\python.exe`, slot `Software_149_Program`) — không bao giờ dùng `python` trơn từ PATH.
2. Có lỗi làm hỏng file (cổng in chúng thành các dòng `  X …`) ⇒ không mở; sửa hết rồi mở lại.
3. Lỗi thiết kế và lỗi DW (kho dữ liệu) không chặn việc mở: chúng được in là cần kiểm, và cổng đầy đủ chạy lại khi file đã mở.
4. `config/pbi-gate.json` › `strict_page` chọn trang kiểm nghiêm theo từng report.
5. File report được mở, chuyển và lưu ngay trong thư mục của nó trong repo, không bao giờ ở Downloads, OneDrive, thư mục tạm hay
   thư mục nháp. File chưa nằm trong repo thì dời vào trước (`Skill_PBI_Legacy` §3); riêng file nằm trên OneDrive thì chép vào, bản gốc vẫn ở nguyên chỗ cũ (§1).

## Ví dụ
- Tình huống: vừa sửa model của một report, agent muốn mở Desktop để xem.
- ✗ Sai: mở thẳng file khi model còn một measure khai hai lần — Desktop từ chối, mất một lượt mở.
- ✓ Đúng: lệnh mở bị chặn kèm danh sách lỗi; sửa measure trùng, chạy lại, rồi mở.
- Tình huống: một file `.pbix` nhận về đang nằm ở Downloads, cần chuyển sang `.pbip`.
- ✗ Sai: chép nó ra thư mục nháp, mở ở đó rồi Save As — report bị rã ngoài repo, còn file nhận về vẫn nằm ở Downloads.
- ✓ Đúng: dời nó vào `reports/XY_05_SALES_IP_Legacy/`, mở ở đó, Save As vào đúng thư mục đó.

## Máy kiểm
- Guard chạy `--open-check` cho mọi lệnh mở `.pbip` hay `definition.pbir` của nó (`Start-Process` · `saps` · `Invoke-Item` · `ii` ·
  `start` · `explorer` · `PBIDesktop` · `& "…"`) và chặn khi cổng thoát 1 VÀ in ra dòng lỗi làm hỏng file (`  X …`). Guard chỉ chạy
  Python được khai (không bao giờ `py`, không bao giờ PATH); repo không có `config/runtime.json` thì không được kiểm, và một mã thoát
  không kèm dòng đó (không có trình chạy, lỗi sập) không bao giờ chặn (Do 1, 2).
- Cổng không thấy lỗi làm hỏng file (thoát 0 · 2 · 3) ⇒ cho qua. Chỗ hook không chặn được: lần mở mà phép kiểm không ra kết quả
  (cổng không chạy được, bị sập, hoặc quá 40 giây) vẫn đi qua, nhưng phép kiểm không ra kết quả thì không tính là đã chạy theo
  Do 1. Trần 40 giây giữ guard dưới thời hạn của host: guard bị cắt thì mọi chốt khác của lệnh đó cũng mất.
- Guard chặn lệnh mở một file `.pbix` · `.pbip` · `.pbir` đang nằm ở Downloads, OneDrive, thư mục tạm hay thư mục nháp. Guard lần
  theo `cd` và phép gán đơn giản trong chính lệnh đó, nên lệnh dời file vào repo rồi mở ở đó vẫn qua; một thư mục ngắn ở gốc ổ
  (`Skill_PBI_Pbip`) cũng qua (Do 5).
- Do 3, 4; judgment: Do 3 khoanh cái gì chặn việc mở, còn trang kiểm chặt là một thiết lập của repo; không có gì để chặn.
- Do 3, 4; no duty: hai câu này tả cách phép kiểm chạy.

## Liên kết
- Thi hành: `Skill_PBI_Pbip` — cổng báo cáo và cách sửa lỗi nó tìm ra
- Thi hành: `Skill_PBI_Legacy` — file report nằm ở đâu và cách chuyển ngay tại đó
