---
version: 22
lang: vi
---
# Rule_Gate_04_ScratchFiles — File nháp phải có đường ra

## Luật là gì
Thứ tạo ra để làm việc mà không giao đi (script dò · dữ liệu đo · dữ liệu trung gian · model tải về · ảnh chụp · bản nháp · bản thử
· bản sao để so) nằm trong thư mục nháp của phiên, ngoài repo, và xoá khi dùng xong. Một phiên giữ tối đa 5 file nháp cùng lúc.

## Khi nào áp
- Sắp tạo một file không thuộc thứ repo giao đi.
- Viết mã (test · script · công cụ) có tạo thư mục tạm.

## Phải làm gì
1. Đặt file trong thư mục nháp của phiên (thư mục host chỉ cho phiên), ngoài repo.
2. Công cụ ép nằm trong repo (đòi đúng đường dẫn · script cần đúng thư mục làm việc) ⇒ đặt tên `_scratch_*` và xoá trong cùng
   lượt; xoá đường `_scratch_*` không cần cờ (`Rule_Gate_10_DestructiveOps`).
3. Công cụ hỏng với đường dài (giới hạn độ dài đường dẫn của Windows cắt file lặng lẽ) ⇒ bản sao được đặt ở thư mục ngắn ở gốc ổ,
   ngoài mọi repo; hỏi trước (`Rule_Gate_44_RepoScope`) và xoá khi xong.
4. Dùng xong một file nháp ⇒ xoá ngay. Sắp vượt 5 ⇒ xoá file cũ trước khi tạo file mới. Chỉ giữ lại file còn cần dùng; file đó phải nhỏ và nói rõ giữ vì gì.
5. Thêm pattern vào `.gitignore` không tính là đã dọn: file vẫn nằm trên đĩa và vẫn lớn lên.
6. Mã tạo thư mục tạm đặt tên `_scratch_<tên>-` và tự xoá ở `finally` / `after`, kể cả khi lỗi hay bị huỷ. Bộ chạy test gom thư mục tạm của mọi tiến trình con
   vào một thư mục cha của lượt chạy và xoá khi xong.
7. File nháp của chính phiên thì xoá không cần hỏi, bằng đường tuyệt đối: không bao giờ hỏi người dùng có xoá không. Của chính phiên = phiên này
   tạo ra (có lệnh của phiên này cho thấy). Không biết ai tạo ⇒ không phải của phiên, theo `Rule_Gate_10_DestructiveOps`.
8. Lượt thử ghi ra ngoài (file tải lên SharePoint, bản chép trên VM, mail mẫu, file trạng thái) được dọn ngay trong lượt ở mọi chỗ nó đã ghi; liệt kê lại các chỗ đó để chứng minh đã sạch.

## Ví dụ
- Tình huống: một phiên thử nghiệm mô hình: tải mô hình về, chụp ảnh màn hình, xuất vài bảng số đo để so.
- ✗ Sai: để mọi thứ lại "biết đâu cần", hoặc thêm thư mục vào `.gitignore` cho `git status` sạch; vài tuần sau ổ đĩa đầy mà không
  ai biết các file đó đến từ đâu.
- ✓ Đúng: mọi file nháp nằm trong thư mục nháp của phiên, dùng xong file nào xoá ngay file đó, không bao giờ quá năm file cùng lúc.

## Máy kiểm
- Hook chặn tạo file mới trong thư mục nháp của phiên khi thư mục đó đã có 5 file (không có cờ vượt): ghi, chuyển hướng,
  đích chép hay dời, tải về (`-OutFile`, hoặc `-o` của chương trình có ghi file: `curl` · `wget` …),
  đường dẫn nêu ở phần sau của dòng lệnh (`-Path`) (Do 4).
- Pre-commit chặn `_scratch_*` (Do 2).
- Số thư mục trong thư mục tạm của hệ thống trước và sau một lượt chạy test bằng nhau.
- Hook của guard `hook_tmp.cjs`: dòng mới của một file mã (`.js` `.ts` `.mjs` `.cjs` `.py` …) tạo thư mục tạm (`mkdtemp(` ·
  `mkdtempSync(` · `tempfile.mkdtemp(` · `TemporaryDirectory(`) với tiền tố không có `_scratch_` thì bị chặn; dòng chú thích không
  bị xét (Do 6).
- Do 1, 3, 5; judgment: file là sản phẩm giao hay nháp, công cụ có ép đường dẫn không, và vì sao thêm một mẫu vào `.gitignore`, đọc từ mục đích của việc, không từ lệnh gọi công cụ.
- Cửa trả lời: một dòng agent tự viết hỏi có xoá file nháp không (nêu file tạm, `_scratch_` hoặc thư mục nháp, cùng việc xoá và câu
  hỏi) bị chặn ở lệnh công cụ kế tiếp, và ở cuối lượt bởi hook Stop, một lần, kèm luật này. Dòng nói file do người khác tạo, hoặc không biết
  ai tạo, thì qua. Guard của `Rule_Gate_10_DestructiveOps` cho qua việc xoá thư mục nháp của phiên và các đường `_scratch_*` (Do 7).
- Do 8; judgment: lượt chạy thử ghi ra ngoài có được dọn ở mọi chỗ nó ghi không thì đọc từ các chỗ đó, liệt kê lại.
- Do 5; no duty: câu này chỉ nói thế nào chưa phải là dọn.

## Liên kết
- Liên quan: `Rule_Gate_10_DestructiveOps` — xoá phải được duyệt; file nháp của chính phiên thì không cần (Do 2, 7)
- Liên quan: `Rule_Gate_44_RepoScope` — thư mục ngoài repo
- Liên quan: `Skill_PBI_Pbip` — ca đường dài của file báo cáo
