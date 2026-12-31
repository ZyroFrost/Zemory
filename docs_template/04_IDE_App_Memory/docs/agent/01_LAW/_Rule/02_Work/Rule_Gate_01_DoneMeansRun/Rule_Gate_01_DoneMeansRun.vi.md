---
version: 23
lang: vi
---
# Rule_Gate_01_DoneMeansRun — "Xong" nghĩa là đã chạy thật

## Luật là gì
Agent chỉ báo "xong" khi việc đã chạy thật và đã đo. Riêng cổng xanh không phải bằng chứng.

## Khi nào áp
- Sắp báo một việc là xong.

## Phải làm gì
Chỉ báo "xong" khi mọi bước dưới đây có áp dụng đều giữ được (bước 1 đến 6):
1. Có sửa mã ⇒ sau lần sửa cuối phép kiểm của repo đã chạy và xanh (gate · test · type check · lint · lệnh kiểm khai trong marker).
2. Có viết phép kiểm mới (test · script · công thức đối chiếu · bảng so số) ⇒ đã phá đúng thứ nó canh và thấy nó báo đỏ; vẫn
   xanh ⇒ sửa phép kiểm. Hai lỗ hay gặp: phép kiểm không chạy tới nhánh nguy hiểm; một bản sao logic ở chỗ khác gánh thay.
3. Thứ vừa dựng được dùng ở máy khác (lớp lưu · chỉ mục · bí mật · tài sản giao đi) ⇒ đã khai đường sang máy đó và đo ở đầu nhận.

Thiếu một trong các bước 1 đến 6 ⇒ việc còn dở, kể cả khi cổng xanh. Cách phá mã:
`docs/agent/03_SKILLS/Skill_Harness_Audit/Skill_Harness_Audit.md`. Đường sang máy thứ hai:
`docs/agent/03_SKILLS/Skill_Harness_SyncPath/Skill_Harness_SyncPath.md`.
4. Mã thoát của một cổng đọc từ chính file log của nó (`> gate.log 2>&1; echo EXIT=$?`), không bao giờ qua ống nối thiếu `pipefail` hay
   `PIPESTATUS`, vì ống đó trả mã thoát của lệnh cuối trong ống.
5. Ba loại lỗi không cổng nào bắt: đua giữa trạng thái đã ghi và một lời gọi mạng đang chờ · một làn hỏng mà không báo gì · một vòng
   đời không tự phục hồi. Sửa bất kỳ đoạn mã nào của một phần có dùng mạng hoặc chạy nền, dù nhỏ, chỉ xong khi app thật đã chạy và log của nó đã được đọc.
6. Nhánh nguy hiểm (bật hay tắt tiến trình, xoá, ghi đè) phải chạy thật từ đầu đến cuối; bản vá thứ hai trong cùng phiên phải soát chỗ nó giao với bản thứ nhất.

## Ví dụ
- Tình huống: agent viết công thức đối chiếu để canh tổng doanh thu báo cáo khớp với DW.
- ✗ Sai: chạy lần đầu thấy khớp thì báo xong; thực ra công thức đang so tổng với chính nó, đổi số ở DW vẫn báo khớp.
- ✓ Đúng: cố ý sửa sai một con số ở nguồn rồi chạy lại; phép đối chiếu phải báo lệch, không báo thì sửa công thức rồi mới báo xong.

## Máy kiểm
- Hook kết thúc lượt chặn lượt có sửa mã mà không chạy lệnh kiểm nào, hoặc lượt có lần kiểm cuối báo đỏ mà câu trả lời không
  nói ra (đọc số đếm của trình chạy test, hoặc mã thoát của lệnh kiểm đứng cuối); lệnh bị hook chặn không tính là sửa cũng không
  tính là kiểm (Do 1).
- Hook nhắc một lần mỗi phiên khi ghi file test mới và khi mã mới tạo bảng lưu hay mở cơ sở dữ liệu.
- Do 2, 3, 5; judgment: phép kiểm có bị phá đúng chỗ nó canh không, máy thứ hai có dùng sản phẩm không, và app thật đã chạy, log đã đọc chưa, đọc từ việc đã làm, không từ một lệnh gọi công cụ.
- Hook của guard `hook_pipe.cjs`: một lệnh kiểm hay dựng đẩy qua ống sang lệnh khác (`| tail` · `| head` · `| grep`) trên dòng sau đó dùng mã thoát (`&&` · `||` sau ống, `$?`, `EXIT=`) thì bị chặn, trừ khi dòng đặt `pipefail` hoặc đọc `PIPESTATUS`; `$LASTEXITCODE` của PowerShell và thân heredoc thì qua (Do 4).
- Do 6; judgment: nhánh nguy hiểm có chạy thật trọn đường chưa, và lần sửa thứ hai có được kiểm ở chỗ gặp lần sửa đầu chưa, đọc từ lần chạy và log của nó.

## Liên kết
- Thi hành: `Skill_Harness_Audit` — cách phá mã để thử phép kiểm
- Thi hành: `Skill_Harness_SyncPath` — đường sang máy thứ hai
- Thi hành: `Skill_Harness_RepoMove` — repo đã dời chỉ xong khi đo đủ bảng nghiệm thu
- Thi hành: `Skill_Dev_Debug` — bản sửa lỗi ghim bằng test đã thấy đỏ rồi xanh
- Liên quan: `Rule_Gate_11_VerifyClaims` — mọi khẳng định phải đo
