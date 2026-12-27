---
version: 23
lang: vi
---
# Rule_Gate_102_HeartbeatEveryRun — Việc đã xong không chạy lại; không lượt nào chạy quá một giờ; mọi lượt chạy nền đều báo nhịp về phiên

## Luật là gì
Mọi thứ để chạy — deploy, kiểm trình duyệt, build, phép đo, dev server, script, agent nền — báo về phiên đã khởi chạy nó theo
nhịp đặt trước khi chạy: còn chạy (kèm tiến độ), xong (kèm mã thoát), đang hỏng (dòng đỏ đầu tiên, báo khi nó còn chạy),
quá giờ (lâu hơn hẳn thời gian thường chạy), hoặc treo (không tiến quá ngưỡng). Ba cái sau là báo động,
agent xử lý ngay. Không bao giờ để người dùng phải hỏi mới biết treo. Không ngoại lệ. Nhịp ghi vào file nhịp; chat chỉ nghe báo động và lúc
kết thúc, không bao giờ "không có gì mới". Tin của một lượt chạy thuộc về phiên đã khởi chạy nó, không bao giờ về phiên khác
của repo. Không lượt nào chạy quá một giờ, bất kể việc gì: lượt sẽ quá giờ thì phải làm cho ngắn lại trước. Việc đã xong
không làm lại khi chưa có gì đổi, trong vòng lặp cũng vậy.

## Khi nào áp
- Trước mọi lệnh có `run_in_background`, mọi lệnh tiền cảnh được phép chờ quá năm phút, mọi lần canh dài quá năm phút.
- Trước khi đóng một phiên còn lượt chạy của nó đang sống.
- Trước khi chạy lại một bài kiểm, build, phép đo hay script đã chạy rồi, và ở mỗi vòng của một vòng lặp.
- Luật phủ các lượt chạy có giờ của agent (deploy, build, phép đo, dev server, script, agent nền). Bộ chờ thư là hook ẩn của
  zemory `zemory hook mail-wake` (gắn ở SessionStart và Stop, chỉ chờ từ Stop; `async` + `asyncRewake`, do `zemory hook install` gắn): thư tự đánh
  thức phiên và không gì khác hiện ra, nên agent không tự chạy bộ chờ. Chỉ trên máy không có hook đó agent mới chạy
  `zemory msg wait` ở nền, như ống thường trực của zemory: không bọc, không canh, không dừng.

## Phải làm gì
1. Đo nhịp trước, từ thời gian lần trước cùng việc đó đã chạy: `--every` khoảng một phần mười, trong 15 s đến 600 s; `--stall`
   ít nhất hai nhịp, nhiều nhất một giờ; `--expect` là thời gian thường chạy, tính bằng giây; điều đã đo ghi vào `--basis`. Chưa đo bao giờ ⇒
   đo thử một phần nhỏ trước; con số đoán thì ghi rõ là đoán.
2. Chạy ở nền qua wrapper của luật này,
   `docs/agent/01_LAW/_Rule/02_Work/Rule_Gate_102_HeartbeatEveryRun/heartbeat.mjs`, wrapper ghi tên phiên đã khởi chạy (phiên
   chủ) và ghi nhịp vào `docs/.harness-state/heartbeat/<name>.beat`. Cách làm: `Skill_Dev_LongRun` §1–§2. Lượt chạy cần hơn năm phút cũng chạy theo cách này, không bao giờ chạy bằng lệnh tiền cảnh.
3. Daemon zemory canh mọi lượt chạy qua wrapper và đánh thức phiên chủ, không phiên nào khác, chỉ khi lượt chạy treo, in ra
   lỗi đầu tiên, chạy quá 1,5 lần `--expect`, chết không
   có `DONE` hoặc kết thúc với mã thoát lỗi; lời đánh thức là một dòng `[zemory-watch]`, xử lý ngay (mục 4). Nơi daemon không
   chạy, agent tự bật lần canh im lặng (`Skill_Dev_LongRun` §3). Nhịp hay lần canh hết hạn không có tin mới thì không trả lời
   trong chat. Global Memory không bao giờ giữ thông báo canh.
4. `STALL ALARM`, `RED`, `OVERDUE`, một lượt chạy chết hay kết thúc với exit code lỗi của phiên này ⇒ báo người dùng ngay, tìm nguyên nhân, sửa, chạy lại.
   Lượt treo hay quá giờ thì dừng bằng `heartbeat.mjs --stop <tên>`, để một lần dừng chủ ý không bị báo là chết; lượt đỏ cũng
   dừng như vậy, trừ khi cần phần kết quả còn lại.
   Không bao giờ chờ họ tự thấy. Lượt chạy của phiên khác không bao giờ được nhận làm ở đây.
5. Bản thân lệnh cũng giới hạn mọi lần chờ bên ngoài (giao thức trình duyệt, HTTP, SSH, cơ sở dữ liệu) và tự kết thúc, không
   xanh, khi nó đứng yên.
6. Lượt chạy, wrapper và lần canh của nó chết theo phiên đã khởi chạy, nên không đóng phiên khi còn lượt của chính nó đang sống:
   mỗi lượt được chờ tới khi xong, dừng hẳn và ghi vào sổ, hoặc tách khỏi phiên. Lượt dài hơn mức một phiên giữ được (nhiều giờ)
   thì tách ngay từ đầu (`Skill_Dev_LongRun` §4).
7. Phiên bị đóng khi còn lượt của chính nó chưa xong sẽ nhận tin của lượt đó khi được mở lại, cùng với tin nhắn đầu tiên của
   người dùng, và làm tiếp việc của mình. Không gì đánh thức hay chạy trong một phiên trước khi người dùng đã viết vào phiên đó; ghi chú trong ngữ cảnh mở phiên chỉ được xử lý cùng tin nhắn đầu tiên ấy.
8. Không bao giờ mở lượt chạy mất hơn một giờ, và không mở lượt chưa ước thời gian. Lượt sẽ lâu hơn ⇒ làm ngắn lại trước (chỉ phần
   thay đổi đụng vào, bớt chờ, chia nhỏ) rồi ước lại. Lượt chạm một giờ thì bị dừng, không chờ, và không mở lại y như cũ. Chỉ lời của
   chính người dùng đòi lượt dài đó mới mở được. Vòng lặp người dùng cho chạy không phải một lượt: nó chạy tới khi việc xong, mỗi
   lượt bên trong nằm trong một giờ.
9. Việc đã chạy xong ổn thì không chạy lại khi chưa có gì nó dựa vào thay đổi: dùng kết quả đã có. Kết quả dài thì ghi ra file ngay
   lần đầu, cần đọc dòng khác thì đọc ở đó. Sau một thay đổi, chỉ chạy lại phần mà thay đổi đụng vào. Mỗi vòng của vòng lặp chỉ làm
   phần còn lại, và vòng lặp dừng khi không còn gì. Có điều khác mà file không cho thấy ⇒ ghi ngay trong lệnh:
   `# again: "<điều gì đã khác>"`.

## Ví dụ
- Tình huống: một lần deploy mà cổng kiểm trình duyệt trước đây chạy 40 đến 55 phút.
- ✗ Sai: chạy deploy với `run_in_background` rồi chờ thông báo kết thúc; cổng kiểm treo vì trình duyệt kẹt, ba giờ sau người
  dùng hỏi sao không thấy gì.
- ✓ Đúng: chạy qua wrapper với `--every 300 --stall 900 --expect 3000 --basis "hai lần kiểm gần nhất chạy 40-55 phút"`; tới phút 15 im lặng,
  phiên nhận `STALL ALARM`, báo ra, dừng lượt chạy và sửa nguyên nhân.

- Tình huống: lượt kiểm trình duyệt sau một chỗ sửa nhỏ được ước 82 trang, 9 lượt, 105 giây một trang: khoảng 21 giờ.
- ✗ Sai: vẫn mở vì nó nằm dưới mức cắt 24 giờ của script.
- ✓ Đúng: kiểm hai trang mà chỗ sửa đụng vào, bốn phút, rồi dừng ở đó.

- Tình huống: một vòng lặp sửa 12 trang; tới vòng 3 thì chín trang xanh, ba trang đỏ.
- ✗ Sai: vòng nào cũng kiểm lại cả 12 trang, hoặc chạy lại bài kiểm đã xanh chỉ để đọc phần khác của kết quả.
- ✓ Đúng: sửa ba trang đỏ, kiểm đúng ba trang đó, hết đỏ thì dừng vòng lặp.

## Máy kiểm
- Hook gác trên Bash · PowerShell: lệnh có `run_in_background` mà không phải wrapper với `--every`, `--stall`, `--expect`, `--label` và
  `--basis` bị chặn; nhịp ngoài khoảng cũng bị chặn, và `timeout` tiền cảnh quá 300000 ms (Do 1, 2).
- Cùng hook đó, ở lệnh khác kế tiếp của phiên: lượt chạy qua wrapper mà chưa bật canh (`<name>.watched` chưa có hoặc còn rỗng: wrapper ghi vào khi lượt chạy đã vào sổ cho
  daemon canh, `--watch` ghi vào khi agent bật canh) nhận một lời nhắc, hiện một lần (chạy lại thì qua). Không bao giờ khoá: lệnh Monitor bật canh luôn qua.
  `hook_test.cjs` chạy lại luồng đó và đỏ nếu có khoá.
- Trên Monitor (khi matcher của host có tên nó): lần canh dài quá năm phút mà không chạy wrapper bị chặn; lần canh đọc thẳng
  file `.beat` cũng vậy, và lần canh của wrapper lọc `HEARTBEAT` mà không có `--beats`.
- Hook gác: `zemory msg wait` do agent chạy trên máy có `zemory hook mail-wake` trong settings bị chặn.
- heartbeat.mjs: phiên chủ (`CLAUDE_CODE_SESSION_ID`) được ghi vào dòng `START` (`session=<id>`) và vào mục của lượt chạy trong
  `<tmp>/zemory-heartbeat/registry`.
- Daemon zemory: mỗi 30 s xét từng lượt chạy trong sổ; đổi sang treo, chết hay lỗi, và mỗi dòng `RED` hay `OVERDUE` mới, thì ghi một sự kiện vào `heartbeat/events/`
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
- Hook Stop (bước 6): host không có sự kiện nào giữ được phiên mở, nên ở mỗi cuối lượt của một phiên còn lượt chạy của chính nó
  đang sống (đang chạy hay treo trong sổ đăng ký, phiên này là chủ) thì câu trả lời không nêu tên từng lượt đó bị chặn một lần,
  kèm các tên. Đã đo: một lượt chạy qua wrapper còn sống mà không được nêu tên thì bị chặn, cùng câu trả lời có nêu tên thì qua.
- Cùng hook đó chặn lượt chạy qua wrapper có `--expect` quá 3600 s, trừ khi `--asked "<lời>"` chứa lời người dùng đã gõ trong
  phiên này: lời đó được tìm trong bản ghi của phiên. heartbeat.mjs dừng lượt do một phiên khởi chạy khi nó chạm một giờ mà không có
  `--asked`, cùng cả cây tiến trình (`DONE exit=over-an-hour`); lượt không thuộc phiên nào, như tác vụ hẹn giờ của một repo, thì không bị
  dừng (Do 8).
- Hook gác `hook_repeat.cjs` trên Bash · PowerShell (Do 9): lệnh bị chặn khi mọi chương trình nó chạy đều đã xong ổn trước đó và không file
  nào trong repo của thư mục đó đổi từ lúc ấy. Nó biết các lượt qua wrapper trong 24 giờ gần nhất, của mọi phiên trong repo, và các lệnh
  của phiên này chạy từ một phút trở lên; sổ việc không tính là thay đổi. `# again: "<lý do>"` mở được. Điều nó không xét được thì cho qua.
- Do 9; judgment: một vòng lặp có chỉ làm phần còn lại hay không, khi lệnh khác lần trước, đọc từ việc đã làm.
- Không cờ nào mở nó. Ví dụ cổng trong `gate.json` chạy lại từng trường hợp cả hai chiều.
- Do 4, 7; judgment: báo người dùng và sửa sau một cảnh báo đọc từ câu trả lời và việc đã làm; Do 7 là việc của hook và daemon zemory, không phải của agent.
- Do 5; judgment: mọi lần chờ bên ngoài của một lệnh có giới hạn hay không là tính chất của luồng điều khiển; mẫu chữ không phân biệt được lần chờ có giới hạn với không giới hạn, còn cảnh báo kẹt của wrapper bắt được lần treo lọt qua.

## Liên kết
- Thi hành: `Skill_Dev_LongRun` — đo nhịp, wrapper, canh, tách khỏi phiên
- Liên quan: `Rule_Gate_100_NoDeferral` — việc dài chạy ngay và được canh
- Liên quan: `Rule_Keys_03_ShowSteps` — làm việc phải hiện từng bước
- Liên quan: `Rule_Keys_22_FailLoud` — lỗi không bao giờ bị giấu
- Liên quan: `Rule_Gate_01_DoneMeansRun` — xong nghĩa là đã chạy
