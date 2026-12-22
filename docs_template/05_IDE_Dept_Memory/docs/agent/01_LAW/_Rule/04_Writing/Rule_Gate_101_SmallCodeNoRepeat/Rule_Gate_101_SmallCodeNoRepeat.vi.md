---
version: 5
lang: vi
---
# Rule_Gate_101_SmallCodeNoRepeat — Code is cut into small files, and code written twice becomes one function

## Luật là gì
Một file mã nguồn chỉ giữ một thứ: một màn, một mảnh của màn, một hook, một service, một bộ hàm phụ. File không vượt 300 dòng, và
một khối mã không bao giờ viết hai lần: thứ dùng lại được đóng thành một hàm (component, hook, method) rồi gọi. Dữ liệu và lời gọi
ra thiết bị, máy chủ hay cơ sở dữ liệu nằm trong class service, giữ trạng thái của nó sau các method; màn hình chỉ gọi service. Một
file chứa nhiều màn, hay cùng một đoạn chép sang chỗ thứ hai, là chỗ lỗi trốn và bản sửa bị sót.

Đã cân với: `Rule_Gate_29_CodeLanguage` nói mã viết bằng ngôn ngữ nào, không nói cắt mã ra sao; `Rule_Keys_81_FollowExistingPattern`
theo thói quen của repo, mà thói quen có thể là một file dài; `Skill_App_Base` giữ thiết kế bề mặt, không giữ cỡ mã nguồn;
`Rule_Gate_35_OneHome` giữ một điều ở một file harness, không nói về mã. Không phần nào chặn file dài hay đoạn chép, nên đây là
luật riêng.

## Khi nào áp
- Viết hay sửa một file mã nguồn của mọi repo có mã (app, script, pipeline, công cụ).

## Phải làm gì
1. Một file một thứ. File gần 300 dòng thì cắt trước khi vượt: mỗi màn hay trang một file, mảnh dùng lại vào components, trạng thái
   và hiệu ứng vào hooks, dữ liệu và lời gọi thiết bị vào class service, hàm thuần vào util.
2. Cùng 8 dòng mã trở lên ở hai chỗ ⇒ một hàm, component, hook hay method, gọi từ cả hai chỗ.
3. Dữ liệu và lời gọi ra ngoài (thiết bị, máy chủ, cơ sở dữ liệu, file) nằm trong class service: trạng thái giữ bên trong, dùng qua
   method. Khung giao diện chuộng hàm (React) giữ màn hình là function component nhỏ và hook; service vẫn là class.
4. File đã quá trần không cắt hàng loạt: một bản sửa được giữ nguyên hay rút ngắn cỡ file; ai làm file dài thêm thì cắt trước.
5. Không tính: file do công cụ khác sinh (có `@generated` ở mấy dòng đầu), bản build, mã của người khác, file lock, migration, chính
   harness.
6. Một chuỗi if/else vừa chọn màu, vừa đếm, vừa soạn tooltip ⇒ tách mỗi việc ra một hàm thuần.

## Ví dụ
- Tình huống: app điện thoại có bốn màn; agent viết cả bốn vào một `App.tsx` 470 dòng, và tự ghép dòng "ngày · giờ · thời lượng"
  bằng tay ở bốn chỗ.
- ✗ Sai: một file cho mọi màn; bốn bản chép của cùng một cách định dạng; màn hình gọi thẳng plugin thiết bị.
- ✓ Đúng: `pages/Record.tsx`, `pages/Meetings.tsx`, `pages/Settings.tsx`, `components/Wave.tsx`, `hooks/useRecorder.ts`, một class
  `RecorderService` bọc plugin, và một `formatMeta()` trong `util/` mà mọi màn gọi.

## Máy kiểm
- Hook chặn lần Write hay Edit một file mã nguồn khiến file vượt 300 dòng và dài hơn trước, và lần ghi để lại cùng 8 dòng có nghĩa
  (không trống, không chỉ dấu ngoặc, không phải comment hay import) hai lần trong file khi chính lần ghi đó viết một trong hai. Câu
  chặn nêu file, số dòng hay hai chỗ lặp, và cách cắt. Lần ghi viết 8 dòng như vậy mà đã có sẵn trong một file mã nguồn cạnh nó
  (cùng thư mục; đọc tối đa 50 file, bỏ file trên 200 KB) cũng bị chặn (Do 1, 2, 4).
- Do 3, 5; judgment: dữ liệu và lệnh gọi ra ngoài nằm ở đâu, và một file có phải do công cụ sinh hay của người khác, đọc từ mã.
- Do 6; judgment: một chuỗi if/else có gộp nhiều việc không thì đọc từ mã.
- Do 5; no duty: câu này liệt kê file luật không áp.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_29_CodeLanguage` — code and names in English · mã và tên viết tiếng Anh
- Related · Liên quan: `Rule_Keys_81_FollowExistingPattern` — follow the repo's pattern · theo khuôn có sẵn của repo
- Implements · Thi hành: `Skill_App_Mobile` — a phone app cut into small files, native wrapped in services · app điện thoại cắt nhỏ, native bọc trong service
