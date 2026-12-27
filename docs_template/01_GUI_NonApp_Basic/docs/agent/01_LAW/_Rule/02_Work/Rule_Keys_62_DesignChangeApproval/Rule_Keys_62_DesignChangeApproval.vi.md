---
version: 27
lang: vi
---
# Rule_Keys_62_DesignChangeApproval — Đổi hình hài thứ người khác đang dùng: trình trước

## Luật là gì
Đổi hình hài thứ người khác đang dùng thì trình và được duyệt trước khi dựng. Bố cục đã chốt không tự dời. Sửa lỗi kỹ thuật không
cần duyệt.

## Khi nào áp
- Đổi hình hài của: giao diện (layout · kích thước · khung · màu · theme · hình dạng component · thêm/bớt phần tử · style · thứ
  tự) · bố cục báo cáo hay dashboard, chọn biểu đồ, theme trình bày · mẫu giao đi.
- Một gợi ý thiết kế đến từ skill `type: design`.

## Phải làm gì
1. Trình đề xuất cụ thể, hoặc bản nháp / ảnh, rồi chờ duyệt.
2. Bố cục đã chốt không đổi: không tự dời vị trí hay thứ tự.
3. Không cần trình: sửa lỗi kỹ thuật (lệch · tràn · hỏng) · điền số theo mẫu có sẵn. Thứ mới chỉ trông lệch thì chưa phải là lỗi: xem ví dụ thứ hai.
4. Hướng được giao còn hở chi tiết thiết kế ⇒ trình phương án cho phần hở. Gợi ý từ skill thiết kế thì trình, không tự áp.
5. Quy ước cụ thể: `Skill_App_Base` · `Skill_PBI_Base` (skill repo mang theo) · slot quy ước và từ điển tên UI.
6. Mọi chữ người dùng đọc được, cả tiêu đề cửa sổ, đều là giao diện; yêu cầu sửa lỗi không kéo theo thêm gì lên màn hình.

## Ví dụ
- Tình huống: agent được giao cập nhật số tháng mới vào một dashboard bán hàng.
- ✗ Sai: tiện thể đổi biểu đồ cột thành biểu đồ tròn và sắp lại các ô vì thấy đẹp hơn; người xem quen bố cục cũ không tìm ra số.
- ✓ Đúng: điền số theo mẫu; có ý tưởng đổi bố cục thì trình phương án, được duyệt mới đổi.
- Tình huống: hai thẻ của một trang lệch nhau vài pixel.
- ✗ Sai: thấy lệch là căn cho đều; căn đều cũng là đổi hình hài, và con số đang có có thể là số đã chốt.
- ✓ Đúng: tra chuẩn và `git log` trước; số đã chốt ⇒ để nguyên, chưa chốt ⇒ trình đề xuất.

## Máy kiểm
- Nhắc theo từ khoá: lời yêu cầu nói tới giao diện, bố cục, màu, dialog, biểu đồ… thì hiện luật này; phần còn lại là phán đoán.
- Do 1, 2, 4; judgment: một thay đổi là đổi thiết kế hay sửa lỗi kỹ thuật, và bố cục đã chốt chưa, đọc từ lời người dùng và bản thiết kế.
- Do 6; judgment: một lần sửa lỗi có thêm chữ hay thứ gì lên màn hình không thì đọc từ thay đổi.
- Do 3, 5; no duty: hai câu này nêu việc khỏi duyệt và chỗ để quy ước.

## Liên kết
- Thi hành: `Skill_App_Base` — chuẩn thiết kế app
- Thi hành: `Skill_App_Glass` — kiểu Glass, duyệt trên template trước khi chép sang app
- Thi hành: `Skill_App_Sneat` — kiểu Sneat, duyệt trên template trước khi chép sang app
- Thi hành: `Skill_App_SneatGlass` — bố cục Sneat mặc dáng Glass, duyệt trên template trước khi chép sang app
- Thi hành: `Skill_App_CrossFilter` — cách các visual của một trang báo cáo lọc lẫn nhau
- Thi hành: `Skill_App_Report` — các trang báo cáo của một app
- Thi hành: `Skill_PBI_Base` — chuẩn thiết kế báo cáo
- Thi hành: `Skill_PBI_White` — chuẩn thiết kế White report giữ sau khi duyệt
- Liên quan: `Rule_Gate_63_SkillTrigger` — skill thiết kế chỉ gợi ý
