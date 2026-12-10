---
version: 13
lang: vi
---
# Rule_Gate_102_HeartbeatEveryRun — Mọi việc chạy dài hay chạy nền đều báo nhịp về phiên theo nhịp đã đo

## Là gì
Mọi thứ để chạy — deploy, kiểm trình duyệt, build, phép đo, dev server, script, agent nền — báo về phiên đã khởi chạy nó theo
nhịp đặt trước khi chạy: còn chạy (kèm tiến độ), xong (kèm mã thoát), hoặc treo (không tiến quá ngưỡng: báo động agent xử lý
ngay). Không bao giờ để người dùng phải hỏi mới biết treo. Không ngoại lệ. Nhịp ghi vào file nhịp; chat chỉ nghe báo động và lúc
kết thúc, không bao giờ "không có gì mới". Tin của một lượt chạy thuộc về phiên đã khởi chạy nó, không bao giờ về phiên khác
của repo.

## Khi nào
- Trước mọi lệnh có `run_in_background`, mọi lệnh tiền cảnh được phép chờ quá năm phút, mọi lần canh dài quá năm phút.
- Trước khi đóng một phiên còn lượt chạy của nó đang sống.
- Luật phủ các lượt chạy có giờ của agent (deploy, build, phép đo, dev server, script, agent nền). Bộ chờ thư là hook ẩn của
  zemory `zemory hook mail-wake` (SessionStart và Stop, `async` + `asyncRewake`, do `zemory hook install` gắn): thư tự đánh
  thức phiên và không gì khác hiện ra, nên agent không tự chạy bộ chờ. Chỉ trên máy không có hook đó agent mới chạy
  `zemory msg wait` ở nền, như ống thường trực của zemory: không bọc, không canh, không dừng.

## Làm
1. Đo nhịp trước: lần trước việc đó chạy bao lâu (log, changelog, đo nhanh)? Đặt `--every` khoảng một phần mười thời gian đó,
   trong 15 s đến 600 s, và `--stall` ít nhất hai nhịp, nhiều nhất một giờ. Ghi điều đã đo vào `--basis`.
2. Chạy ở nền qua wrapper của luật này:
   `node docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs --every <s> --stall <s> --label <name>
   --basis "<đo từ đâu>" [--kill-on-stall] -- <command>`. Nó chạy lệnh, ghi tên phiên đã khởi chạy (phiên chủ) và ghi mỗi nhịp
   một dòng vào `docs/.harness-state/heartbeat/<name>.beat`: `START` · `HEARTBEAT` (thời gian đã chạy, CPU của cây tiến trình,
   thời gian im, dòng cuối) · `STALL ALARM` · `DONE exit=<n>`. Các từ sau `--` đến shell đúng như đưa: từ nào có dấu cách hay
   ký hiệu shell thì đặt trong ngoặc kép. Nối nhiều lệnh thì đưa thành một chuỗi (`-- "a && b"`); chạy ở thư mục khác thì `cd`
   sang đó trước.
3. Daemon zemory canh mọi lượt chạy qua wrapper, ngoài phiên: nó xét từng file nhịp bằng code và đánh thức phiên chủ, không
   phiên nào khác, chỉ khi lượt chạy treo (không output, không CPU, không I/O quá `--stall`), chết mà không có `DONE` (phiên của
   nó đã kết thúc, wrapper bị giết) hoặc kết thúc với mã thoát lỗi. Lời đánh thức là một dòng `[zemory-watch]`; xử lý ngay (Làm 4).
   Global Memory không giữ nó. Không bật Monitor. Chỉ nơi daemon không chạy mới bật canh bằng công cụ Monitor:
   `node …/heartbeat.mjs --watch <name>`. Lần canh im lặng: chỉ in `STALL ALARM`, mỗi lần treo một lần cho tới khi lượt chạy
   nhúc nhích lại; lúc kết thúc đến từ thông báo riêng của host về việc chạy nền (`--done` in cả `DONE`, cho host không có thông
   báo đó; `--beats` thêm mọi nhịp, cho lượt người dùng muốn theo dõi). File nhịp đứng yên nghĩa là chính lượt chạy đã chết.
   Lần canh hết hạn thì bật lại bằng `--new`, và agent không viết gì vào chat cho nó: hết hạn hay nhịp không có tin mới thì
   không trả lời. Tiến độ là CPU đã đổi từ nhịp trước, lên hay xuống (một bước xong làm tổng giảm), hoặc một dòng output mới.
   Canh im lặng không phải canh hỏng: muốn xem tiến độ thì đọc file `.beat` một lần; không bao giờ canh bằng cách đọc thẳng file
   `.beat` hay lọc `HEARTBEAT` vào lại.
4. `STALL ALARM` hay một lượt chạy chết của phiên này ⇒ báo người dùng ngay, dừng lượt chạy, tìm nguyên nhân, sửa, chạy lại.
   Không bao giờ chờ họ tự thấy. Lượt chạy của phiên khác không bao giờ được nhận làm ở đây.
5. Bản thân lệnh cũng giới hạn mọi lần chờ bên ngoài (giao thức trình duyệt, HTTP, SSH, cơ sở dữ liệu) và tự kết thúc, không
   xanh, khi nó đứng yên.
6. Lượt chạy, wrapper và lần canh của nó chết theo phiên đã khởi chạy, nên không đóng phiên khi còn lượt của chính nó đang sống:
   mỗi lượt được chờ tới khi xong, dừng hẳn và ghi vào sổ, hoặc tách khỏi phiên (scheduled task hay service, wrapper nằm bên
   trong). Lượt dài hơn mức một phiên giữ được (nhiều giờ) thì tách ngay từ đầu.
7. Phiên bị đóng khi còn lượt của chính nó chưa xong sẽ nhận tin của lượt đó khi được mở lại, cùng với tin nhắn đầu tiên của
   người dùng, và làm tiếp việc của mình. Không gì đến một phiên trước khi người dùng đã viết vào phiên đó.

## Ví dụ
- Tình huống: một lần deploy mà cổng kiểm trình duyệt trước đây chạy 40 đến 55 phút.
- ✗ Sai: chạy deploy với `run_in_background` rồi chờ thông báo kết thúc; cổng kiểm treo vì trình duyệt kẹt, ba giờ sau người
  dùng hỏi sao không thấy gì.
- ✓ Đúng: chạy qua wrapper với `--every 120 --stall 900 --basis "hai lần kiểm gần nhất chạy 40-55 phút"`; tới phút 15 im lặng,
  phiên nhận `STALL ALARM`, báo ra, dừng lượt chạy và sửa nguyên nhân.

## Kiểm
- Hook gác trên Bash · PowerShell: lệnh có `run_in_background` mà không phải wrapper với `--every`, `--stall`, `--label` và
  `--basis` bị chặn; nhịp ngoài khoảng cũng bị chặn, và `timeout` tiền cảnh quá 300000 ms.
- Cùng hook đó, ở lệnh khác kế tiếp của phiên: lượt chạy qua wrapper mà chưa bật canh (chưa có `<name>.watched` do `--watch`
  ghi) nhận một lời nhắc, hiện một lần (chạy lại thì qua). Không bao giờ khoá: lệnh Monitor bật canh luôn qua.
  `hook_test.cjs` chạy lại luồng đó và đỏ nếu có khoá.
- Trên Monitor (khi matcher của host có tên nó): lần canh dài quá năm phút mà không chạy wrapper bị chặn; lần canh đọc thẳng
  file `.beat` cũng vậy, và lần canh của wrapper lọc `HEARTBEAT` mà không có `--beats`.
- Hook gác: `zemory msg wait` do agent chạy trên máy có `zemory hook mail-wake` trong settings bị chặn.
- heartbeat.mjs: phiên chủ (`CLAUDE_CODE_SESSION_ID`) được ghi vào dòng `START` (`session=<id>`) và vào mục của lượt chạy trong
  `<tmp>/zemory-heartbeat/registry`.
- Daemon zemory: mỗi 30 s xét từng lượt chạy trong sổ; đổi sang treo, chết hay lỗi thì ghi một sự kiện vào `heartbeat/events/`
  mang tên phiên chủ. Chỉ hook ẩn của phiên đó nhận nó: bộ chờ thư đánh thức phiên khi phiên đang mở; phiên đã đóng thì sự kiện
  nằm chờ và hook prompt trao nó cùng tin nhắn đầu tiên của người dùng khi phiên đó được mở lại. Phiên khác của repo không bao
  giờ nhận. Lượt chạy không ghi phiên chủ chỉ được báo bằng thông báo Windows, không phiên nào nhận. Đã đo: sự kiện của một
  wrapper bị giết mang tên phiên chủ và đánh thức đúng phiên đó trong vòng một phút.
- Daemon zemory: sự kiện mà phiên chủ không nhận trong 90 s thành một thông báo Windows; sự kiện vẫn chờ phiên chủ. Màn hình
  System của app zemory có dòng "Background runs": những gì daemon đang canh, màu hổ phách khi có lượt treo.
- Daemon zemory: hook nhận mọi sự kiện đang chờ của chính phiên nó, nên một loạt là một lần đánh thức; tin được xét quá 10 phút
  sau nhịp cuối của lượt chạy thì nói nhịp đó lúc nào, và nêu một lượt sau của cùng lệnh đã xong ổn.
- Hook SessionStart: bộ chờ thư không làm gì lúc SessionStart, nên phiên chưa ai gõ không bao giờ bị đánh thức. Mỗi
  `<label>.beat` của phiên này không có `DONE` mà file đứng yên quá `--stall` được nêu một lần (`<label>.told` giữ cái chết nào
  đã báo), kèm nhịp cuối; file nhịp của phiên khác không bao giờ được nêu.
- Hook Stop: lượt chỉ bị đánh thức bởi thông báo canh không có tin mới (một nhịp, hay lần canh hết hạn) mà câu trả lời viết vào
  chat bị chặn một lần với Làm 3; lượt dùng lời đánh thức cho việc khác thì qua.
- Chưa có máy kiểm: đóng phiên khi còn lượt của chính nó đang sống (Làm 6).
- Không cờ nào mở nó. Ví dụ cổng trong `gate.json` chạy lại từng trường hợp cả hai chiều.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_100_NoDeferral` — a long run starts now and is watched · việc dài chạy ngay và được canh
- Related · Liên quan: `Rule_Keys_03_ShowSteps` — the work shows its steps · làm việc phải hiện từng bước
- Related · Liên quan: `Rule_Keys_22_FailLoud` — a failure is never hidden · lỗi không bao giờ bị giấu
- Related · Liên quan: `Rule_Gate_01_DoneMeansRun` — done means it ran · xong nghĩa là đã chạy
