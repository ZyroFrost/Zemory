---
version: 15
lang: vi
---

# fill — điền template, xuất deliverable

> Kích hoạt: có template trống + đã có số → xuất bản deliverable/exports. Slot: `02_STRUCTURE`.

## Quy trình

1. **Lấy file mẫu từ `templates/`** (bản TRỐNG). **KHÔNG sửa template gốc** — làm việc trên bản sao.
2. **Đổ số** từ `data/` · `measures/` · `queries/` vào đúng ô/sheet, theo **từ điển dữ liệu trong
   `02_STRUCTURE`** — định nghĩa metric ở đó là **nguồn sự thật**, chống mỗi lần điền một kiểu.
3. **Xuất ra:**
   - bản chính đem giao → thư mục deliverable (`reports/` · `models/` · `content/`)
   - bản render lại được → `exports/` (gitignore)
   Giữ tên theo convention của task: `YYYYMMDD_..._REPORT.xlsx` — **tên nghiệp vụ, KHÔNG prefix số
   stage**.
4. **Đối chiếu trước khi báo xong:** mở file vừa xuất ra, kiểm vài ô mốc so với nguồn. Một phép đo
   chưa kiểm chéo thì chưa phải sự thật (`Rule_Gate_11_VerifyClaims`).
- "Tách theo X" của người dùng này là một file, mỗi X một sheet, trừ khi họ nói "file"; đầu ra hằng tháng là mỗi tháng một file. Trước lượt chạy dài hay lượt tải lên, nhắc lại đúng hình dạng đầu ra trong một dòng.
- Case dựng từ spec hay brief của phòng thì dựng đúng thứ nó đòi (từng cột: tên, thứ tự, kiểu, giá trị cho phép) và báo khoảng trống theo từng cột (có / thiếu / của ai); không giải thích mục đích nghiệp vụ, không tự audit hay đổi bộ lọc.

## Ranh giới quan trọng

| Việc | Được tự làm? |
|---|---|
| Điền số vào mẫu có sẵn | ✅ cứ làm |
| Thêm/bớt cột · đổi biểu đồ · đổi layout · đổi theme | ❌ **TRÌNH DUYỆT TRƯỚC** (`Rule_Keys_62_DesignChangeApproval`) |

Đổi **hình hài/bố cục** sản phẩm giao đi là quyết định TRÌNH BÀY, không phải việc kỹ thuật — người
nhận báo cáo quen mắt với bố cục cũ. Cần ý tưởng biểu đồ → tham khảo rồi **đề xuất**, không tự áp.

## File là bản gốc với data mới

- File pipeline ghi hay đè giống hệt bản gốc, chỉ khác data: tên, cột, độ rộng, cột ẩn, ô gộp, chiều cao dòng, style và tập part
  trong gói.
- Thư viện dựng lại workbook từ object model của nó làm rơi im lặng thứ nó không mô hình hoá (độ rộng cột không dời theo cột
  chèn, part `customXml` và content type của chúng). File Excel mở được vẫn có thể bị Power BI từ chối. Vì vậy script fill kết
  thúc bằng một cổng so cấu trúc và part với template, lệch là thoát mã khác 0.
- Điểm người dùng chốt khi đối chiếu phải vào chính file giao trong cùng lượt: dựng lại, và trước khi gửi so lại với bản đối chiếu tới khi chỉ còn những chỗ lệch đã thống nhất.

## Cấm

- Sửa đè lên file template gốc.
- Tự đổi công thức metric khác với từ điển dữ liệu trong `02_STRUCTURE` vì "thấy hợp lý hơn".
- Báo "xong" khi chưa mở file ra nhìn.
