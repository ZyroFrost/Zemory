---
version: 5
lang: vi
---

# app-export — dữ liệu rời app thành tệp: có phạm vi, có chọn, có nhật ký

> Thi hành `Rule_Gate_75_ScopedExport`. Là skill riêng vì: `Skill_App_Base` nói cách dựng bề mặt, `Skill_App_Report` cách đọc
> một trang báo cáo, `Skill_App_CrossFilter` cách các hình lọc lẫn nhau, `Skill_Db_Base` cách dựng bảng - không skill nào nói
> thứ gì được rời app thành tệp, ai chọn, và nhật ký giữ gì.

## 1. Một danh sách cột
- Backend giữ MỘT danh sách những gì một lần xuất được mang: khoá → (SQL của cột, có phải dữ liệu cá nhân không). Tệp hiện cột
  theo thứ tự của danh sách, dù yêu cầu gửi theo thứ tự nào.
- Khoá không có trong danh sách bị từ chối (422). SQL của cột chỉ lấy từ danh sách, không bao giờ từ yêu cầu.
- `GET /api/export/columns` trả danh sách (khoá, cá nhân) cho hộp thoại; chữ hiện cho từng khoá là của app.

## 2. Ba route
- `GET /api/export/columns` - danh sách cột.
- `POST /api/<thực thể>/export/preview` - số dòng phạm vi đang có; không có phạm vi thì từ chối.
- `POST /api/<thực thể>/export` - body: bộ lọc theo tên API của trang · `columns` · `purpose` · `format` (`csv` · `xlsx`) ·
  nhóm đã lưu nếu xuất từ nhóm.
- Mọi route kiểm bậc vai trên máy chủ: từ manager trở lên (v4: xuất dữ liệu là việc nguy hiểm, trước đó ai mở được trang cũng xuất
  và chỉnh được mọi thứ; chỉ bậc cao được xuất - manager trở lên, chỉ bậc vai quyết định, không cấp riêng cho từng người).

## 3. Các phép kiểm của route xuất, theo thứ tự
1. Bậc vai: vai của người đó trong app là manager hoặc admin, không thì 403 `export.rank` (viewer, operator, không có vai).
2. Phạm vi: ít nhất một bộ lọc; một khoảng thời gian tính là một. Không có ⇒ 422 `export.no_filter` - không bao giờ cả bảng
   bằng một cú bấm. Ngày đầu và ngày cuối của khoảng thời gian nằm trong cùng một năm dương lịch (v4: cột giữ như từng app thiết
   kế, nhưng dữ liệu chỉ xuất trong phạm vi một năm), không thì 422 `export.period_year`; năm cũ vẫn xuất được, hai năm trong một
   tệp thì không bao giờ.
3. Cột: ít nhất một, cột nào cũng có trong danh sách ⇒ không thì 422.
4. Có cột cá nhân ⇒ mục đích từ 5 tới 200 ký tự, không thì 422.
5. Định dạng có trong danh mục (`csv`, `xlsx`), không thì 422.
6. Đọc dòng; ghi dòng nhật ký (mã xuất của app, mức warn, Detail `<số dòng> · <phạm vi> · cols <khoá> · purpose <chữ> ·
   <định dạng>`); không ghi được ⇒ 503, không có tệp.
7. Dựng tệp trong bộ nhớ: CSV UTF-8 có BOM (Excel đọc đúng tên có dấu); Excel một sheet trong workbook chỉ-ghi, cố định dòng
   tiêu đề, số giữ là số, ngày giữ là ngày. Trả kèm `Content-Disposition: attachment; filename="<app>-<thực thể>-<yyyymmdd-hhmm>.<đuôi>"`
   và `Cache-Control: no-store`. Không ghi gì xuống đĩa máy chủ.

## 4. Hộp thoại
- Nút xuất chỉ vẽ cho vai được xuất. Trong một hệ, khung nói điều đó một lần: `useCanExport(<mã app>)` (shell 1.76.0, lấy từ
  `me.roles`), kèm `canExport(role)` và `exportPeriodOk(from, to)` cho khoảng thời gian; trang không bao giờ giữ bậc riêng của nó.
  Backend vẫn từ chối lần nữa (§3): nút bị ẩn không phải là bảo mật.
- Mở từ nút xuất của trang (id của nút là chỗ bài kiểm trình duyệt bấm) hoặc từ menu dòng của một nhóm đã lưu; cú bấm đầu không
  bao giờ ra tệp.
- Hai ô ngày giữ khoảng thời gian trong một năm dương lịch: khoảng vắt qua hai năm thì báo ngay tại ô và nút Xuất vẫn tắt.
- Đặt NGOÀI page card: ô ngày của khung đặt trong page card tự đăng ký thành bộ lọc của thanh trang và hiện nút ghim.
- Các mục, mỗi mục một vạch ngăn: phạm vi bằng chữ (đổi ở thanh trang, không đổi trong hộp thoại) · thời gian (hai ô ngày của
  khung) · cột là các ô tick theo nhóm, cột cá nhân có nhãn, mở ra không tick cột cá nhân · mục đích, hiện khi tick cột cá nhân ·
  định dạng (Excel hoặc CSV) và tệp đi đâu · số dòng.
- Bấm Xuất mở hộp "Lưu thành" của trình duyệt trước (`showSaveFilePicker`, Edge và Chrome), ngay trong cú bấm, trước khi dựng
  tệp; huỷ thì dừng hết - không đọc, không ghi nhật ký. Trình duyệt không có hộp đó thì tệp vào thư mục tải xuống, và hộp thoại
  nói rõ.
- Nút Xuất tắt cho tới khi có phạm vi, có cột và (khi có cột cá nhân) có mục đích.

## 4b. Cột lấy từ nhiều bảng (v3)
Bảng chỉ là nơi chọn cột, không bao giờ là một cột của tệp; người dùng trộn cột của nhiều bảng tuỳ ý.
- Tệp không bao giờ mang cột ghi tên bảng mà dòng đó đến từ.
- Cột chọn từ nhiều bảng của một trang được nối theo khoá dòng chung của các bảng (thứ mà mỗi dòng nói về: một cửa hàng, một người,
  một ngày). Mỗi dòng của tệp là một khoá, mang các cột đã chọn của mọi bảng. Bảng không có dòng cho khoá đó thì ô của nó để trống.
  Không bao giờ xếp dòng của bảng này nối dưới bảng kia.
- Bảng không có khoá dòng chung thì không trộn được. Hộp thoại nói rõ, và cho xuất từng bảng một.
- Cột trùng tên ở hai bảng thì giữ cả hai, tiêu đề là `<bảng> · <cột>`, trừ khi chúng là cùng một chỉ số.

## 4c. Mẫu xuất lưu lại và chia sẻ (v3)
Một mẫu xuất lưu và đặt tên được, giữ trong cài đặt của từng người ở database, và chia sẻ được cho tài khoản khác của hệ, cũng giữ
trong database của hệ.
- Mẫu là những gì hộp thoại đang giữ: tên mẫu, app, trang, các cột theo thứ tự, bộ lọc, định dạng. Mẫu không bao giờ giữ các dòng.
- Mẫu nằm trong database của hệ, qua API của system-manager (app không có database riêng): mỗi mẫu một dòng, chủ là người đã lưu; mỗi
  lượt chia sẻ là một dòng cho mỗi tài khoản được chia.
- Đầu hộp thoại đưa ra các mẫu của trang này (mẫu của chính người đó, rồi mẫu được chia cho họ, mỗi mẫu kèm tên chủ), Lưu, Lưu thành
  (tên mới), Đổi tên và Xoá cho chủ mẫu, và Chia sẻ.
- Chia sẻ liệt kê các tài khoản có vai trong cùng app. Người được chia thì dùng được mẫu và lưu thành bản sao của mình; chỉ chủ mẫu
  được sửa, đổi tên, ngừng chia hay xoá.
- Mở một mẫu thì hộp thoại được điền theo mẫu; cột mà app không còn đưa ra thì bỏ, và hộp thoại nói rõ cột nào.
- Lưu, chia sẻ và xoá mẫu đều ghi nhật ký bằng mã nhật ký của hệ.
- Trong một hệ, khung dựng phần đầu này một lần: `<ExportForms spec onOpen known/>` (shell 1.74.0) trên `/api/export-forms` của
  system-manager. App đưa những gì hộp thoại đang giữ và các khoá cột nó có, rồi nhận lại mẫu vừa mở. App không tự dựng nơi chứa mẫu,
  danh sách hay hộp chia sẻ.

## 5. Test
- Test backend: từng bậc vai (viewer và operator nhận 403, manager và admin qua) · khoảng thời gian vắt qua hai năm nhận 422 · không phạm vi · không cột · cột lạ · cột cá nhân thiếu mục đích · định dạng không có · dòng nhật
  ký ghi trước với Detail của nó · nhật ký hỏng thì 503 và không lộ nội dung tệp · thứ tự cột · đọc lại tệp Excel (số, ngày,
  tiêu đề).
- Phá từng phép kiểm: một test đỏ; trả lại: xanh.
- Bài kiểm trình duyệt mở hộp thoại từ nút xuất và đo nó bằng các luật hộp thoại.

## Implements · Thi hành luật
- `Rule_Gate_75_ScopedExport` — the dialog, the routes and the checks of an export · hộp thoại, route và phép kiểm của một lần xuất
