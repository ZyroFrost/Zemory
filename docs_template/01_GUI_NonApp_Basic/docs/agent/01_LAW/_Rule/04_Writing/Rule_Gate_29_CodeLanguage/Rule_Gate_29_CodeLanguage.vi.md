---
version: 23
lang: vi
---
# Rule_Gate_29_CodeLanguage — Mã và tên viết bằng tiếng Anh

## Luật là gì
Mã, script, pipeline và measure viết bằng tiếng Anh: comment, docstring, log kỹ thuật, output CLI. Định danh và tên là ASCII tiếng
Anh. Chữ hiển thị cho người đọc và tên do hệ khác đặt thì không dịch.

## Khi nào áp
- Viết hay sửa mã · script · pipeline · measure.
- Đặt tên biến · hằng · hàm · lớp · kiểu · tham số · khoá config/JSON · test · file · thư mục · nhánh git.

## Phải làm gì
1. Comment · docstring · log kỹ thuật · output của CLI và script phụ ⇒ tiếng Anh. Một file một ngôn ngữ: tiếng Anh. Commit message: tiếng Anh,
   hoặc tiếng Việt có đủ dấu.
2. Định danh và tên ⇒ ASCII tiếng Anh.
3. Không dịch: chuỗi hiển thị cho người đọc (nhãn giao diện · nhãn báo cáo · mô tả bảng/cột sinh vào docs) · tên do hệ khác đặt
   (cột nguồn · trường API · tên file nguồn), giữ từng ký tự · thuật ngữ chuyên ngành, giữ nguyên trong đoạn chữ tiếng Anh; tên do agent đặt vẫn theo Do 2.
4. Comment tiếng Việt cũ: sửa khi đang đụng file đó; không mở đợt dịch hàng loạt.

## Ví dụ
- Tình huống: sửa một hàm tính doanh thu trong script nạp dữ liệu.
- ✗ Sai: thêm comment "tinh doanh thu theo thang", đặt file `thieu-dong-dim.csv`, đổi tên cột nguồn `Ma_KH` thành `customer_code`
  cho đẹp.
- ✓ Đúng: comment "Compute monthly revenue", file `missing-dim-row.csv`; cột do hệ nguồn đặt tên giữ nguyên.

## Máy kiểm
- Hook chặn dòng comment mới viết bằng tiếng Việt (`//` · `/* */` · `#` trong .py .ps1 .sh · `--` trong .sql), log kỹ thuật viết
  tiếng Việt (`console.*` · `logger.*` · `log.*` · `print` · `Write-Host` …), và tên file hay định danh mới không phải ASCII
  tiếng Anh; dòng do lệnh shell ghi cũng được xét y như vậy (Do 1, 2). Comment thuộc ngôn ngữ của những từ nối trong nó: comment
  tiếng Anh có nêu nhãn, tên món, tên người hay số tiền đồng thì qua; comment tiếng Việt chen nhiều tên bảng thì không (Do 3).
- Soát cả repo: `node docs/agent/03_SKILLS/Skill_Harness_Audit/scripts/lang_scan.mjs .`
- Do 3, 4; judgment: chuỗi nào người đọc thấy, và chú thích cũ của file đang sửa đã được sửa chưa, đọc từ mã.
- Do 3; no duty: câu này liệt kê thứ luật không áp.

## Liên kết
- Liên quan: `Rule_Gate_31_NoBrokenVietnamese` — tiếng Việt đã viết thì đủ dấu
- Liên quan: `Rule_Gate_27_HarnessLanguage` — ngôn ngữ của tài liệu harness
