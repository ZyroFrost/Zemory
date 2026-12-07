---
version: 11
lang: vi
---
# Rule_Gate_102_HeartbeatEveryRun — Every long or background run beats back to the session on a measured beat

## Luật là gì
Mọi thứ để chạy lâu hoặc chạy nền — deploy, cổng kiểm trình duyệt, build, đo số, server dev, script, agent nền — đều báo về
phiên theo một nhịp đặt trước khi chạy: còn chạy (kèm tiến độ), đã xong (kèm mã thoát), hay đã đứng (không tiến triển quá ngưỡng:
báo động, agent xử lý ngay). Treo không bao giờ được phát hiện nhờ người dùng hỏi. Không có ngoại lệ. Nhịp ghi vào file nhịp;
chat chỉ nghe báo động và lúc xong, không bao giờ nghe "chưa có gì mới" (v5, 05/12: mỗi nhịp một thông báo làm trôi tin của
người dùng).

## Khi nào áp
- Trước mọi lời gọi có `run_in_background`, mọi lời gọi chạy chờ được phép quá năm phút, mọi lần theo dõi dài hơn năm phút.
- Luật áp cho việc chạy có giờ của agent (deploy · build · đo · dev server · script · agent nền). Bộ chờ thư là hook ẩn
  của zemory `zemory hook mail-wake` (SessionStart và Stop, `async` + `asyncRewake`, do `zemory hook install` gắn): có thư
  thì tự đánh thức phiên, ngoài ra không hiện gì, nên agent không tự bật bộ chờ (v7, người dùng 05/12: "loãng session"). Chỉ ở
  máy chưa có hook đó agent mới chạy nền `zemory msg wait` như đường ống cố định của zemory: không bọc, không theo dõi, không tắt.

## Phải làm gì
1. Đo nhịp trước: lần trước cùng việc chạy bao lâu (log, changelog, đo nhanh)? Đặt `--every` khoảng một phần mười thời lượng đó,
   từ 15 đến 600 giây; `--stall` ít nhất hai nhịp, nhiều nhất một giờ. Ghi căn cứ đo vào `--basis`.
2. Chạy nền qua bộ bọc của luật:
   `node docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs --every <s> --stall <s> --label <tên>
   --basis "<căn cứ>" [--kill-on-stall] -- <lệnh>`. Nó chạy lệnh và ghi mỗi nhịp một dòng vào
   `docs/.harness-state/heartbeat/<tên>.beat`: `START` · `HEARTBEAT` (đã chạy bao lâu, CPU của cây tiến trình, thời gian im, dòng
   log cuối) · `STALL ALARM` · `DONE exit=<n>`. Các chữ sau `--` tới shell đúng như đã đưa (v10, 07/12: trước kia chúng bị nối
   trần, nên đường có dấu cách bị tách và tham số `x|y` thành pipe sang chương trình tên `y`): chữ nào có dấu cách hay ký hiệu
   của shell thì được đặt trong ngoặc. Muốn nối nhiều lệnh thì đưa cả chuỗi (`-- "a && b"`); muốn chạy ở thư mục khác thì `cd`
   tới đó trước.
3. Daemon zemory canh mọi việc chạy qua bộ bọc, ở ngoài phiên (v8, người dùng 05/12: code tự thấy vấn đề rồi đá agent): nó
   xét từng file nhịp bằng code và chỉ đánh thức phiên của repo đó khi việc chạy đứng (không log, không CPU, không I/O quá
   `--stall`), chết mà không có `DONE` (phiên tắt, bộ bọc bị kill) hay xong với mã thoát lỗi. Lời đánh thức là một dòng
   `[zemory-watch]`; xử lý ngay (bước 4). Global Memory không giữ dòng đó. Không mở Monitor. Chỉ ở nơi daemon không chạy mới
   mở theo dõi bằng công cụ Monitor: `node …/heartbeat.mjs --watch <tên>`. Theo dõi im lặng: chỉ in `STALL ALARM`,
   mỗi lần đứng một lần tới khi việc chạy nhúc nhích lại; lúc xong do chính thông báo việc nền của host báo (`--done` in thêm
   `DONE` cho host không có thông báo đó; `--beats` in thêm từng nhịp, khi người dùng muốn theo sát) (v7). File nhịp đứng im
   nghĩa là chính việc chạy đã chết.
   Theo dõi hết hạn thì mở lại với `--new`, và agent không viết gì lên chat cho việc đó: hết hạn hay nhịp không có tin mới thì
   không trả lời. Tiến triển là CPU đổi so với
   nhịp trước, tăng hay giảm (một bước xong làm tổng giảm), hoặc có dòng log mới. Theo dõi im lặng không phải là hỏng: muốn xem
   tiến độ thì đọc file `.beat` một lần; không bao giờ dựng theo dõi đọc thẳng file `.beat` hay lọc lại `HEARTBEAT` (v6).
4. Có `STALL ALARM` hay việc chạy đã chết ⇒ báo người dùng ngay, dừng việc chạy, tìm nguyên nhân, sửa, chạy lại. Không bao giờ đợi
   người dùng phát hiện.
5. Bản thân lệnh cũng phải có hạn giờ cho mọi lần chờ bên ngoài (giao thức trình duyệt, HTTP, SSH, cơ sở dữ liệu) và tự thoát,
   không báo xanh, khi đứng im.
6. Việc chạy, bộ bọc và theo dõi chết cùng phiên đã mở chúng (v7, một repo phòng ban 05/12: một lần chép 5 giờ tắt theo lần khởi
   động lại phiên, file nhịp dừng ở "HEARTBEAT 3h4m" mà không có báo động). Việc chạy lâu hơn mức tin được một phiên (nhiều giờ)
   thì tách khỏi phiên: một scheduled task hay một service, bộ bọc nằm bên trong. Lần mở phiên kế tiếp zemory nêu tên mọi file
   nhịp không có `DONE` đã đứng im quá `--stall`: chạy lại việc đó ngay.

## Ví dụ
- Tình huống: một lần deploy mà cổng kiểm trình duyệt các lần trước chạy 40 đến 55 phút.
- ✗ Sai: chạy deploy bằng `run_in_background` rồi chờ thông báo kết thúc; cổng kiểm treo vì trình duyệt kẹt, ba giờ sau người
  dùng hỏi sao không thấy gì.
- ✓ Đúng: chạy qua bộ bọc với `--every 120 --stall 900 --basis "hai lần gần nhất chạy 40-55 phút"`, mở theo dõi; tới phút thứ 15
  im lặng phiên nhận `STALL ALARM`, báo ra, dừng việc chạy và sửa nguyên nhân.

## Máy kiểm
- Hook guard trên Bash · PowerShell: lời gọi có `run_in_background` mà không phải bộ bọc với đủ `--every`, `--stall`, `--label`
  và `--basis` bị chặn; nhịp ngoài khoảng cho phép cũng bị chặn, và lời gọi chạy chờ có `timeout` quá 300000 ms cũng vậy.
- Cùng hook đó, ở lời gọi kế tiếp trong phiên: việc đã chạy qua bộ bọc mà chưa mở theo dõi (chưa có file `<tên>.watched` do
  `--watch` ghi) nhận một lời nhắc, hiện một lần (gọi lại thì qua). Không bao giờ khoá: lệnh Monitor mở theo dõi luôn được qua
  (bản 1 chặn mọi lời gọi tới khi có theo dõi, chặn cả lệnh mở theo dõi, nên khoá cứng phiên). `hook_test.cjs` chạy lại luồng
  đó và báo đỏ khi có khoá.
- Trên Monitor (khi danh sách công cụ của guard có nó): theo dõi dài hơn năm phút mà không chạy bộ bọc bị chặn; theo dõi đọc thẳng
  file `.beat`, hay theo dõi của bộ bọc lọc lại `HEARTBEAT` mà không có `--beats`, cũng bị chặn (v6, một repo phòng ban 05/12:
  lệnh tail như vậy đưa một nhịp lên chat mỗi mười phút suốt mấy giờ).
- Hook guard (v7): `zemory msg wait` do agent tự bật trên máy có `zemory hook mail-wake` trong cài đặt bị chặn.
- Daemon zemory (v8): mỗi 30 giây xét từng việc chạy heartbeat.mjs đã ghi vào `<tmp>/zemory-heartbeat/registry`; chuyển sang
  đứng, chết hay lỗi thì ghi một tin vào `heartbeat/events/`, hook ẩn của một phiên còn sống trong repo nhận tin đó và đánh thức
  phiên (không còn phiên nào: phiên kế tiếp nhận lúc mở). Đo trên laptop 05/12: một việc lỗi, một việc treo và một bộ bọc bị
  kill đều đánh thức phiên trong vòng một phút.
- Daemon zemory (v9, người dùng 06/12): tin nào sau 90 giây chưa phiên nào nhận (hook của phiên còn sống nhận trong 5 giây) thì
  thành một thông báo Windows; tin vẫn chờ phiên kế tiếp. Màn Hệ thống của app zemory có hàng "Việc chạy nền": những việc daemon
  đang canh, chuyển vàng khi có việc treo. Đo 06/12: script toast thoát mã 0; hàng liệt kê ba việc đang chạy của ba repo, rồi
  chuyển vàng khi một việc treo.
- Daemon zemory (v11, 07/12): hook nhận một lần mọi tin đang chờ của repo, nên một loạt tin chỉ đánh thức phiên một lần; tin
  được xét muộn hơn 10 phút sau nhịp cuối của việc thì ghi nhịp đó lúc nào, và nêu lượt chạy sau cùng lệnh đã kết thúc tốt.
  Đo 07/12: daemon lên lại sau 26 giờ tắt, lượt xét đầu báo tám việc của repo này như tin mới, mỗi tin một lần đánh thức,
  tin mới nhất đã cũ 11 giờ và đã được chạy lại.
- Hook SessionStart (v7): mọi `<tên>.beat` không có `DONE` mà file đứng im quá `--stall` được nêu một lần (`<tên>.told` giữ
  lần chết nào đã báo), kèm nhịp cuối.
- Hook Stop (v6): lượt chỉ do một thông báo theo dõi không có tin mới đánh thức (một nhịp, hay theo dõi hết hạn) mà lời trả lời
  có chữ trên chat thì bị chặn một lần kèm Do 3; lượt dùng lúc thức dậy để làm việc khác thì qua.
- Không có cờ nào mở. Các ca trong `gate.json` chạy lại từng trường hợp cả hai chiều.

## Liên kết
- Liên quan: `Rule_Gate_100_NoDeferral` — việc dài chạy ngay và được canh
- Liên quan: `Rule_Keys_03_ShowSteps` — làm việc phải hiện từng bước
- Liên quan: `Rule_Keys_22_FailLoud` — lỗi không bao giờ bị giấu
- Liên quan: `Rule_Gate_01_DoneMeansRun` — xong nghĩa là đã chạy
