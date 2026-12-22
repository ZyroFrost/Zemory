---
id: Skill_Dev_LongRun
name: dev-long-run
version: 4
type: process
---

# dev-long-run — lượt chạy dài biết báo về

> Nghĩa vụ là `Rule_Gate_102_HeartbeatEveryRun`: mọi lượt chạy dài hay chạy nền đều báo nhịp về phiên đã khởi chạy nó. Skill
> này là cách làm.
> Họ `Dev`: cách làm việc với code ở mọi sản phẩm.
> Đã cân: `Rule_Gate_100_NoDeferral` nói việc dài chạy ngay, không nói cách canh; `Skill_Dev_Debug` tìm vì sao lượt chạy hỏng,
> không nói cách báo; `Skill_Harness_SessionClose` đóng phiên, và §4 ở đây là việc nó làm với lượt còn sống.

## 1. Đo nhịp
- Tìm lần trước cùng việc đó chạy bao lâu: log của nó, `zemory changelog search "<việc>"`, file `.beat` của lượt trước, hoặc
  đo nhanh một phần nhỏ.
- `--every` khoảng một phần mười thời gian đó, trong 15 s đến 600 s; `--stall` ít nhất hai nhịp, nhiều nhất một giờ. `--basis`
  ghi điều đã đo ("hai lần kiểm gần nhất chạy 40-55 phút").
- `--expect` là thời gian thường chạy, tính bằng giây: quá 1,5 lần thì phiên được báo `OVERDUE`, và báo lại mỗi khi gấp đôi.
- `--red <regex>` là dòng in ra cho biết đã hỏng (mặc định: `✖`, `not ok`, `FAIL` của trình chạy test, traceback của Python):
  dòng đầu tiên được báo ngay là `RED`, trong khi lượt vẫn chạy.
- `--kill-on-stall` tự dừng lượt chạy khi treo, cho lượt chỉ có thể treo một khi đã kẹt (cổng kiểm trình duyệt).

## 2. Chạy qua wrapper
- `node docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs --every <s> --stall <s> --expect <s>
  --label <name> --basis "<đo từ đâu>" [--kill-on-stall] -- <command>`, với `run_in_background`.
- Wrapper ghi tên phiên đã khởi chạy (`CLAUDE_CODE_SESSION_ID`, phiên chủ) và ghi mỗi nhịp một dòng vào
  `docs/.harness-state/heartbeat/<name>.beat`: `START` (kèm `session=<id>`) · `HEARTBEAT` (thời gian đã chạy, CPU của cây tiến
  trình, thời gian im, dòng cuối) · `RED` · `OVERDUE` · `STALL ALARM` · `DONE exit=<n>`.
- Dừng một lượt bằng `heartbeat.mjs --stop <tên>`: cả cây tiến trình dừng và file ghi `DONE exit=stopped`. Dừng kiểu khác thì bị
  báo là chết.
- Các từ sau `--` đến shell đúng như đưa: từ có dấu cách hay ký hiệu shell thì đặt trong ngoặc kép. Nhiều lệnh thì đưa thành
  một chuỗi (`-- "a && b"`); chạy ở thư mục khác thì `cd` sang đó trước.

## 3. Canh
- Daemon zemory canh mọi lượt chạy qua wrapper, ngoài phiên, và chỉ đánh thức phiên chủ khi treo, có lỗi đầu tiên,
  quá giờ thường chạy, chết không có `DONE` hoặc
  mã thoát lỗi. Không phải bật gì cho nó.
- Nơi daemon không chạy thì bật canh bằng công cụ Monitor: `node …/heartbeat.mjs --watch <name>`. Lần canh im lặng, chỉ in
  `STALL ALARM`, mỗi lần treo một lần cho tới khi lượt chạy nhúc nhích lại. Lúc kết thúc đến từ thông báo riêng của host về
  việc chạy nền; `--done` in cả `DONE`, cho host không có thông báo đó; `--beats` thêm mọi nhịp, cho lượt người dùng muốn theo
  dõi. Lần canh hết hạn thì bật lại bằng `--new`, không viết gì vào chat.
- Tiến độ là CPU đã đổi từ nhịp trước, lên hay xuống (một bước xong làm tổng giảm), hoặc một dòng output mới. Muốn xem thì đọc
  file `.beat` một lần. Không bao giờ canh bằng cách đọc thẳng file `.beat` hay lọc `HEARTBEAT` vào lại.
- File nhịp đứng yên nghĩa là chính lượt chạy đã chết.

## 4. Lượt chạy sống lâu hơn phiên
- Lượt chạy nhiều giờ thì tách ngay từ đầu: scheduled task (`Register-ScheduledTask`, `schtasks /Create`) hay service, wrapper
  nằm bên trong, để nó không chết theo phiên.
- Task chạy ẩn (`Rule_Gate_104_NoVisibleConsole`): action của nó là `wscript.exe` với một file `.vbs` khởi chạy wrapper ở kiểu cửa
  sổ 0, không bao giờ gọi thẳng `node`, vì `node` mở một cửa sổ console suốt lượt chạy:
  `CreateObject("WScript.Shell").Run "node <wrapper> --every … --label … -- <lệnh>", 0, False`, file `.vbs` nằm trong thư mục tạm của
  lượt chạy, thư mục làm việc của task là repo.
- Trước khi đóng phiên, liệt kê các lượt của chính phiên chưa có `DONE` (`START … session=<mã phiên này>` trong
  `docs/.harness-state/heartbeat/`). Với mỗi lượt: chờ tới khi xong; hoặc dừng hẳn và ghi vào sổ nó đã làm được gì, còn lại gì;
  hoặc tách nó ra như trên.

## 5. Tin của lượt chạy khi phiên mở lại
- Phiên bị đóng khi còn lượt chưa xong sẽ nhận tin của lượt đó khi được mở lại, cùng tin nhắn đầu tiên của người dùng. Nó báo
  người dùng một dòng và làm tiếp việc của mình: tìm nguyên nhân trước (`Skill_Dev_Debug`), rồi chạy lại qua wrapper.
- Lượt chạy của phiên khác không bao giờ được nhận làm. Lượt không ghi phiên chủ (cũ hơn trường phiên chủ) chỉ đến một thông
  báo Windows.

## Ví dụ
- Tình huống: một lần deploy mà cổng kiểm trình duyệt trước đây chạy 40 đến 55 phút.
- ✗ Sai: chạy deploy với `run_in_background` rồi chờ thông báo kết thúc; cổng kiểm treo vì trình duyệt kẹt, ba giờ sau người
  dùng hỏi sao không thấy gì.
- ✓ Đúng: `heartbeat.mjs --every 300 --stall 900 --expect 3000 --label deploy --basis "hai lần kiểm gần nhất chạy 40-55 phút" -- <deploy>`;
  tới phút 15 im lặng, phiên nhận `STALL ALARM`, báo ra, dừng lượt chạy và sửa nguyên nhân.

## Implements · Thi hành luật
- `Rule_Gate_102_HeartbeatEveryRun` — measuring the beat, the wrapper, the watch, a run that outlives the session · đo nhịp, wrapper, canh, lượt chạy sống lâu hơn phiên

## Links · Liên kết
- Related · Liên quan: `Skill_Dev_Debug` — why a run failed · vì sao lượt chạy hỏng
- Related · Liên quan: `Skill_Harness_SessionClose` — closing a session with a run still alive · đóng phiên khi còn lượt chạy
