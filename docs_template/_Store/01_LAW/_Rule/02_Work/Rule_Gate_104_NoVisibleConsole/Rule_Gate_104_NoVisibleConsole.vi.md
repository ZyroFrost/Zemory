---
version: 7
lang: vi
---
# Rule_Gate_104_NoVisibleConsole — Thứ tự chạy tiếp đều chạy ẩn: không cửa sổ console nào nằm lại trên màn hình người dùng

## Luật là gì
Mọi chương trình tự chạy tiếp trên máy người dùng đều chạy không có cửa sổ riêng: việc để chạy tiếp sau lời gọi đã khởi chạy nó,
scheduled task, việc tách khỏi phiên, tiến trình con do code của sản phẩm mở. Không cửa sổ PowerShell, cmd, Node, Python hay console
nào bật lên trước mặt người dùng vì nó, lúc này hay về sau. Cửa sổ console chiếm màn hình và tiêu điểm, lỡ tay đóng là giết luôn
thứ đang chạy trong đó. Lượt kiểm agent khởi chạy khi đang thêm hay thử một chức năng, và chờ tới khi xong, thì được hiện cửa sổ. Chương trình người dùng cần nhìn thấy (trình duyệt, Windows Terminal cho một phiên, report trong Desktop,
Explorer) không phải console và không cần chạy ẩn; Do 4 nói cách mở chúng.

## Khi nào áp
- Agent khởi chạy một chương trình chạy nền hay trong tiến trình mới (Start-Process, lệnh `start` của cmd).
- Agent đăng ký một scheduled task.
- Agent viết code khởi chạy tiến trình con (`spawn`, `exec`, `execFile`, `fork` của `child_process` trong Node).

## Phải làm gì
1. Chương trình console để chạy tiếp thì khởi chạy ẩn: `Start-Process … -WindowStyle Hidden` hay `-NoNewWindow`; lệnh `start`
   của cmd chỉ dùng kèm `/b`. Lượt kiểm khởi chạy rồi chờ xong (`Start-Process … -Wait`, `start /wait`) thì được hiện cửa sổ.
2. Scheduled task chạy qua một trình khởi chạy ẩn: `wscript` với file `.vbs`, `pythonw`, `conhost --headless`. Không bao giờ gọi
   thẳng PowerShell, kể cả có `-WindowStyle Hidden` (do task khởi chạy, PowerShell hiện cửa sổ trước khi đọc tham số đó; ở Do 1 thì `-WindowStyle Hidden` là tham số của chính Start-Process nên ẩn được), cũng không gọi thẳng `cmd`, `python`,
   `node` hay file `.bat`, kể cả qua một biến giữ chúng.
3. Code của sản phẩm khởi chạy tiến trình con truyền `windowsHide: true` trong tuỳ chọn của lời gọi, ở mọi lời gọi. Test chạy trong
   shell của agent nên không thuộc luật này.
4. Cửa sổ người dùng cần nhìn (một phiên trong Windows Terminal, một trang trong trình duyệt, một file mở cho họ) được mở bằng chính
   chương trình đó, không qua một console để mở.

## Ví dụ
- Tình huống: agent khởi chạy một script canh cần chạy tiếp sau khi hết lượt.
- ✗ Sai: `Start-Process powershell -ArgumentList "-File watch.ps1"`; một cửa sổ xanh bật lên đè lên việc của người dùng và nằm đó.
- ✓ Đúng: `Start-Process powershell -WindowStyle Hidden -ArgumentList "-File watch.ps1"`, đầu ra ghi vào log để agent đọc.

## Máy kiểm
- Hook của guard `hook.cjs` trên Bash · PowerShell: chặn Start-Process (`start` · `saps`) một chương trình console hay script mà không có
  `-WindowStyle Hidden` hay `-NoNewWindow`, lệnh `start` của cmd mở chương trình console mà không có `/b`, và scheduled task
  (`New-ScheduledTaskAction` · `schtasks /create`) chạy PowerShell (ẩn hay không) hay gọi thẳng chương trình console
  khác, kèm cách viết đúng (Do 1, 2). Chương trình hay tham số giữ trong biến PowerShell được xét theo giá trị lệnh gán cho biến
  (`$node = (Get-Command node).Source`); task có chương trình là một biến lệnh không gán thì bị chặn. Chương trình có giao diện, URL,
  file, `-Wait` và `start /wait` thì qua.
- Cùng hook trên Write · Edit · MultiEdit: chặn lời gọi `spawn` · `spawnSync` · `exec` · `execSync` · `execFile` · `execFileSync` ·
  `fork` mới trong file JavaScript hay TypeScript có dùng `child_process` mà lời gọi không có `windowsHide`; lời gọi đã có sẵn trong
  file và file test (`test/` · `tests/` · `*.test.*` · `*.spec.*`) không bị xét (Do 3).
- Không cờ nào mở. Ví dụ trong `gate.json` chạy lại từng ca theo cả hai chiều.
- Do 4; phán đoán: cửa sổ nào người dùng cần nhìn thì đọc từ công việc.

## Liên kết
- Liên quan: `Skill_App_Base` §B2 — tiến trình nền của app không mở console
- Liên quan: `Rule_Gate_102_HeartbeatEveryRun` — việc chạy ẩn vẫn báo nhịp về phiên
