---
version: 11
lang: vi
---

# dev-debug — tìm nguyên nhân trước khi sửa

> Sửa khi chưa biết nguyên nhân là đoán. Một lần đoán làm tắt triệu chứng sẽ giấu lỗi đi và đẻ thêm lỗi thứ hai.
> Skill này là thứ tự làm việc; hiến pháp của repo ghi log, dữ liệu và cổng kiểm của nó nằm đâu.
> Họ `Dev`: cách làm việc với code ở mọi sản phẩm. Skill gắn với một loại sản phẩm ở họ riêng (`App` · `Db` · `PBI`).
> Đã cân: `Rule_Gate_01_DoneMeansRun` và `Rule_Gate_11_VerifyClaims` nói khi nào kết quả được coi là chứng minh, không nói cách
> tìm nguyên nhân; `Skill_Harness_Audit` phá code để thử một phép kiểm, không lần theo một lỗi; `Rule_Keys_80_SharedChangeImpact`
> lo nơi dùng một thay đổi, dùng ở §5. Không phần nào chứa thứ tự đi từ một lỗi tới nguyên nhân của nó.

## 1. Đọc trọn lỗi

- Đọc hết lỗi: thông báo, stack, mã thoát, các dòng log ngay trước đó. Dòng chỉ ra file và giá trị thường đã nằm sẵn ở đó.
- Ghi lại điều mong đợi và điều đã xảy ra, bằng giá trị thật (đầu vào · đầu ra · giờ · máy · phiên bản).
- Lỗi do người khác báo ⇒ lấy nguyên văn hoặc ảnh chụp; lời kể lại không phải bằng chứng.

## 2. Tái hiện

- Tìm lượt chạy nhỏ nhất lần nào cũng lỗi: một lệnh, một đầu vào, một trang.
- Lúc lỗi lúc không ⇒ lỗi phụ thuộc thời gian, thứ tự, tải hoặc trạng thái; ghi lại khi nào lỗi, khi nào qua rồi mới đi tiếp.
- Không tái hiện được ⇒ thêm log ở ranh giới nơi lỗi xảy ra và chờ lượt chạy sau; không bao giờ sửa thứ chưa thấy.

## 3. Khoanh vùng

- Tìm một trường hợp chạy đúng: cùng code với đầu vào khác, bản trước, máy kia, một chức năng anh em.
- Liệt kê mọi khác biệt giữa trường hợp đúng và trường hợp lỗi (code · dữ liệu · cấu hình · phiên bản · môi trường); nguyên
  nhân nằm trong số đó.
- Có thay đổi gần đây ⇒ đọc lịch sử các file liên quan (`git log -p`, sổ việc); được chia đôi các phiên bản để tìm.
- Một chuỗi thành phần ⇒ kiểm giá trị ở từng ranh giới (cái gì vào, cái gì ra) tới ranh giới đầu tiên mà giá trị đã sai;
  thành phần đó chứa nguyên nhân.
- Hệ ngoài báo đã gửi mà phía mình không có ⇒ soi đầu nhận của mình trước; mọi lần từ chối phải log lý do, IP và giữ thân request.
- Dùng chẩn đoán hay self-test của chính sản phẩm trước phép đo tự dựng; phép đo chỉ có nghĩa khi chứng minh được đích có trả lời (số file đã đọc, số dòng, mã trả về). Kết quả rỗng là "đo hụt", không bao giờ là "sạch".
- Ba phép đo xanh liên tiếp mà triệu chứng còn ⇒ đổi tầng, không đổi phép đo; lấy thông báo lỗi đầy đủ trước (thông báo đầu tiên thường là triệu chứng của một nguyên nhân ở tầng dưới).

## 4. Mỗi lần một giả thuyết

- Nói một nguyên nhân trong một câu: "X sai vì Y".
- Thử bằng thay đổi hoặc phép dò nhỏ nhất chứng minh hay bác được nó; mỗi lần đổi một thứ.
- Bị bác ⇒ gỡ phép dò, lấy giả thuyết kế; không chồng thay đổi thứ hai lên một thay đổi đã hỏng.
- Không giả thuyết nào khớp ⇒ quay lại §3 với thêm bằng chứng; nói rõ chỗ chưa hiểu thay vì đoán.

## 5. Sửa nguyên nhân và ghim lại

- Viết một test (hoặc một phép kiểm) đỏ trên lỗi trước, và thấy nó đỏ.
- Một thay đổi gỡ nguyên nhân, không gỡ triệu chứng; không kèm cải tiến phụ trong cùng thay đổi.
- Chạy test xanh, rồi cổng kiểm của repo; phá bản sửa một lần và thấy test đỏ lại (`Rule_Gate_01_DoneMeansRun`).
- Tìm cùng nguyên nhân ở chỗ khác: cùng mẫu trong file khác, nơi dùng file vừa đổi (`Rule_Keys_80_SharedChangeImpact`, graph code).
- Bản sửa không giữ được ⇒ quay lại §1 với điều bản sửa hỏng cho thấy.
- Ba lần sửa cùng một lỗi đều hỏng ⇒ ngừng đổi code; vấn đề nằm ở thiết kế. Báo đã thử gì và mỗi lần cho thấy gì, rồi đề xuất
  thay đổi thiết kế với người yêu cầu.

## Cấm

- Đổi code trước §2 (tái hiện được) và §4 (đã nói giả thuyết).
- Đổi nhiều thứ một lúc rồi giữ cả bộ vì triệu chứng đã hết.
- Tắt một phép kiểm, bắt lỗi rồi im lặng, thêm thử lại hay chờ để lỗi im đi.
- Gọi lỗi là đã sửa khi chưa có lượt chạy đỏ trước bản sửa và xanh sau bản sửa.

## Ví dụ

- Tình huống: trang xuất dữ liệu ra 0 dòng cho tháng trước, nhưng cơ sở dữ liệu có dòng.
- ✗ Sai: nới bộ lọc ngày trong truy vấn, thấy có dòng, báo đã sửa; lệch múi giờ vẫn làm rơi ngày cuối.
- ✓ Đúng: tái hiện với tháng trước; so với tháng này, vốn chạy đúng; kiểm giá trị ở từng ranh giới — API nhận ngày cuối là
  `2026-11-30T17:00Z` thay vì cuối ngày theo giờ địa phương, nên nguyên nhân là phép đổi ngày ở client. Viết test cho ngày cuối
  tháng, sửa phép đổi, chạy cổng, kiểm các trang khác dùng cùng phép đổi.

## Kiểm skill này

- `tests/` chứa các ca chứng minh skill bật khi cần và im khi không cần: `fires_vi_export` (trang xuất file lỗi, hỏi bằng
  tiếng Việt, phải gọi skill) · `no_fire_email` (sửa câu chữ email, không được gọi).
- Chạy sau khi sửa skill: `claude plugin eval docs/agent/03_SKILLS/Skill_Dev_Debug/Claude/dev-debug --eval-dir tests
  --no-publish --runs 1 --output-dir <thư mục nháp>` — bản dựng cho host mà zemory giữ trong thư mục của skill này, không dùng
  bản chép trong `.claude`; `--no-publish` giữ báo cáo trên máy; mỗi ca là một lượt agent tốn tiền.
- Một yêu cầu lẽ ra skill phải bật mà không bật ⇒ thêm thành một ca mới cạnh các ca này.

## Thi hành luật
- `Rule_Gate_01_DoneMeansRun` — a fix pinned by a test seen red, then green (§5) · bản sửa ghim bằng test đã thấy đỏ rồi xanh
- `Rule_Gate_11_VerifyClaims` — the cause taken from evidence, not from a guess (§1–§4) · nguyên nhân lấy từ bằng chứng, không đoán

## Liên kết
- Liên quan: `Rule_Keys_80_SharedChangeImpact` — nơi dùng file vừa đổi
