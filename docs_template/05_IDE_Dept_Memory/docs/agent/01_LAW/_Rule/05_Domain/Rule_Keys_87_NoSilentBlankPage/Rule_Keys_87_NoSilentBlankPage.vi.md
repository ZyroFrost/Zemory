---
version: 7
lang: vi
---
# Rule_Keys_87_NoSilentBlankPage — Trang báo cáo không bao giờ trống vì bộ lọc mặc định của chính nó mà không phép kiểm nào bắt được

## Luật là gì
Bộ lọc mặc định của chính một trang (lựa chọn khai sẵn trong slicer) không bao giờ được giao nhau ra rỗng. Một slicer mặc định
giá trị/khoảng CỐ ĐỊNH đứng cùng trang với một slicer khác mặc định giá trị DI ĐỘNG ('Current Year' / 'Current Month' /
'Current Week') thì cái cố định sẽ cũ dần theo thời gian và trang lặng lẽ hiện rỗng — không có lỗi nào hiện ra, chỉ có người
đọc thấy trang trống. Cổng máy tĩnh phải bắt được lỗi này trước khi tới tay người đọc.

## Khi nào áp
- Dựng hay sửa lựa chọn mặc định của một slicer trên trang White / Red.
- Gộp slicer của một trang vào trang khác (mặc định của slicer đi theo nó).
- Chạy cổng tĩnh trên report White / Red.

## Phải làm gì
1. Mặc định của một slicer là giá trị/khoảng CỐ ĐỊNH (một ngày ghi cứng, một tên cụ thể) ⇒ kiểm mọi slicer khác trên cùng trang
   xem có mặc định DI ĐỘNG
   ('Current Year' / 'Current Month' / 'Current Week' hay tương tự) không; mặc định cố định đứng cạnh mặc định di động là
   lỗi, không phải lựa chọn thiết kế — bỏ mặc định cố định; chỉ bỏ cả slicer khi giữ mặc định đó là việc duy nhất của nó.
2. Gộp trang ⇒ mang theo nội dung, không mang theo mặc định cố định của một slicer ẩn nếu nó đứng cạnh một mặc định di động; kiểm lại từng slicer vừa dời so với mặc
   định của chính trang nhận.
3. Phép kiểm `stale-default` của cổng tĩnh phải chạy trên mọi report White / Red trước khi gọi là xong; lỗi của nó chặn cổng
   như một lỗi làm hỏng file.
4. Hai mặc định cố định trên cùng trang mà ghép lại không ra dòng nào cũng là lỗi: xem dữ liệu trước khi lưu, rồi đổi hoặc bỏ một cái.

## Ví dụ
- Tình huống: một trang được ráp từ hai trang gộp lại; một trang mang theo slicer DateKey ẩn mặc định khoảng cố định
  tháng 3/2025, trang kia có Year/Month mặc định 'Current Year'/'Current Month'.
- ✗ Sai: giao đi; từ tháng 4/2025 trở đi phần giao nhau rỗng, mọi visual trên trang hiện không có dữ liệu, chỉ phát hiện khi
  người đọc chụp màn hình trang trống nhiều tháng sau.
- ✓ Đúng: phép kiểm `stale-default` trong `scripts/pbi_gate.py` bắt lỗi ngay lúc dựng; bỏ slicer mặc định khoảng cố định
  trước khi publish.

## Máy kiểm
- `check_stale_default_filter` (phép kiểm `stale-default`) của `scripts/pbi_gate.py` chạy trong lớp tĩnh của mọi report
  White và báo lỗi khi một trang vừa có slicer mặc định cố định vừa có slicer mặc định di động.
- Do 1-3; judgment: cổng tĩnh `pbi_gate.py` của chính báo cáo chạy `stale-default`; guard của zemory không chạy nó, còn việc mang nội dung khi gộp trang đọc từ báo cáo.
- Do 4; judgment: `stale-default` không kiểm hai mặc định cố định; chúng có cùng ra dòng hay không thì đọc từ dữ liệu.
- Do 1, 3; repo gate: `pbi_gate.py` báo hỏng trang có slicer mặc định cố định đứng cạnh slicer mặc định trôi (`stale-default`).

## Liên kết
- Thi hành: `Skill_PBI_Pbip` — phép kiểm stale-default và cách sửa
