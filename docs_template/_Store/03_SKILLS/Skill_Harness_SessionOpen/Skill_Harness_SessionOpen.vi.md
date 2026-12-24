---
version: 20
lang: vi
---
# session-open — mở phiên và vào việc ngay

> Kích hoạt: tin nhắn ĐẦU TIÊN người dùng gõ trong phiên, nói gì cũng vậy ("làm tiếp", "tiếp tục", một việc cụ thể) — hook nhắc
> nêu tên skill này ở đúng tin đó. Và mọi yêu cầu đọc docs rồi làm tiếp.
> Đi cặp với `Skill_Harness_SessionClose`: chốt phiên ghi sổ rồi kết bằng một bản báo cho người dùng, mở phiên đọc cả hai, nhận canh
> những gì còn chạy rồi làm tiếp.

Người dùng không phải nói "đọc docs, đặt tên phiên, rồi làm tiếp" — skill này là nguyên câu đó. Chạy đủ các bước trước khi làm
việc, đúng thứ tự, không hỏi.

## Bước 0 — Phiên gần nhất đã chốt chưa
- Lời nhắc lúc mở phiên nói phiên gần nhất của repo chưa chốt ⇒ câu trả lời đầu tiên mở bằng chính điều đó: tên phiên, lần ghi
  cuối, dòng lệnh `claude --resume <id>`. Chưa chạy bước nào bên dưới và chưa làm việc gì cho tới khi người dùng trả lời
  (`Rule_Gate_106_ResumeUnclosed`).

## Bước 1 — Đặt tên phiên
- Phiên đã có tiêu đề thì giữ nguyên: cách đặt tên phiên do một mình người dùng quyết (`_Host/IDE` § Phiên và nhắn liên phiên). Tiêu
  đề hay tên nhắn tin sai thì báo một dòng và để yên.
- Phiên chưa có tiêu đề được đặt một lần, ở tin nhắn đầu: hook prompt đưa host `<Repo>_<Brand>_<d-m-yyyy>` (`<Repo>` là tên folder
  đổi `_` thành `-` và bỏ `_` ở đầu, `Shop-Admin` cho `Shop_Admin`; sau ngày chỉ có số đếm trong ngày), dựng từ repo và ngày phiên
  mở đầu tiên. Ngày đã có phiên khác của repo mang thì lấy số trống kế tiếp của ngày, `_2`, `_3` …. Cuộc trò chuyện do `/clear` mở
  (gõ tay hay do `zemory next`) là phiên mới: tiêu đề `/clear` chép sang là của cuộc cũ, hook đặt cho nó tiêu đề riêng.
- Đo ở cuối câu trả lời đầu: `zemory peers --fix --session <id>` (`<id>` = biến môi trường `CLAUDE_CODE_SESSION_ID`, không có
  `--apply`) trả "already follows the rule", và `zemory peers --repo <repo>` cho thấy tên nhắn tin bằng tiêu đề (`ListAgents` nêu
  tên phiên này ở dòng đầu). Không bao giờ báo "đã đặt tên" trước lần đo này. Báo "no stored session" ⇒ transcript chưa ghi xuống
  đĩa: đo lại sau câu trả lời đầu.
- Hook ghi chú host không nhận tiêu đề của một phiên chưa có tên ⇒ phiên tự đặt tên: nó gõ `/rename <tiêu đề>` vào chính ô nhập của nó bằng `scripts/type_line.ps1` của skill này (Claude Code trên
  Windows), chạy NGẦM ở cuối câu trả lời:
  `powershell -NoProfile -ExecutionPolicy Bypass -File docs/agent/03_SKILLS/Skill_Harness_SessionOpen/scripts/type_line.ps1
  -ProcessId <pid> -SessionId <id> -Line '/rename <tiêu đề>' -Delay 20`, `<pid>` = file `~/.claude/sessions/<pid>.json` có
  `sessionId` của phiên này (ghi chú của hook có sẵn cả lệnh). Script từ chối pid không phải `claude.exe` của phiên này, gắn vào
  console của nó và ghi phím vào bộ đệm nhập - không bao giờ vào cửa sổ đang ở trước.
  Chạy lệnh này bằng tool PowerShell, không chạy từ Git Bash: Git Bash đổi tham số `/rename …` thành một đường dẫn
  (`C:/…/Git/rename …`), dòng gõ vào thành một tin nhắn thường (08/12); từ Bash thì phải đặt `MSYS_NO_PATHCONV=1`.
  Chờ để câu trả lời kết thúc trước, phím rơi vào ô trống lúc phiên rảnh: gõ lúc ô đang có chữ thì phím nối vào chữ đó (người dùng đã gõ sẵn lệnh, tên thành
  `<tiêu đề>/rename <tiêu đề>`; gõ lại vào ô trống thì `ListAgents`, `~/.claude/sessions/<pid>.json` và `zemory peers` đều ra
  đúng tiêu đề). Câu trả lời kết thúc bằng một dòng báo phiên tự đổi tên sau khoảng 20 giây để người dùng đừng gõ vào lúc đó;
  task chạy xong thì đo lại.
- Tên phiên phải xong trước mọi bước và mọi việc khác, và phiên tự chạy cho tới xong, không chờ lời nào của người dùng. Tên phải
  đúng ở mọi chỗ người dùng hay phiên khác đọc: tab terminal, tên trên ô nhập, `ListAgents`, `~/.claude/sessions/<pid>.json`,
  `zemory peers`. Phiên tự đo từng chỗ, có cả tab; còn chỗ nào hiện tên khác thì không bắt đầu việc gì khác và không đẩy cho
  người dùng.
  - Tab của Windows Terminal được đọc và đặt tên bằng `scripts/tab_title.ps1 -ProcessId <pid> [-Title <tiêu đề>]` của skill này
    (không có `-Title`: chỉ đọc). Tab bị Windows Terminal ghim một tên cố định thì không nhận tên từ host: `/rename`, `/resume`
    lại chính cuộc trò chuyện, khởi động lại host trên nó và ghi tiêu đề thẳng vào console đều để nguyên tên cũ. Script đổi tên
    tab như người dùng làm (bấm đúp vào tab, điền tên vào ô vừa mở) rồi đọc lại.
  - Bước nào làm phiên ngắt quãng (khởi động lại host, `/clear`) thì có một tác vụ ẩn gõ câu làm tiếp vào phiên vừa mở, đúng cách
    `zemory next` làm. Không bước nào để phiên ngồi chờ người dùng gõ rồi mới chạy tiếp.
- `zemory peers --fix --session <id> --apply` chỉ nối một dòng tiêu đề vào transcript. Claude Code đang chạy ghi đè lại bằng tiêu
  đề nó giữ (một bản ghi tiêu đề mới, rồi 48 bản ghi tiêu đề cũ) và tên nhắn tin không đổi theo, nên lệnh này dùng cho phiên không
  còn chạy. Nó chỉ ghi khi phiên chưa có tiêu đề; phiên đã có thì không bao giờ bị ghi.
- Một phiên host chuyển sang mã mới (transcript trước kết thúc bằng `continued-in` trỏ tới phiên này) giữ tiêu đề theo ngày mở
  đầu tiên. `--fix` đề xuất ngày của mã mới là sai: đặt tiêu đề của ngày đầu.
- Luật tiêu đề: `_Host/IDE` § Phiên và nhắn liên phiên. `<Brand>` là hãng của agent (`Claude`, `Codex`), không bao giờ là tên
  model (`Opus`).

## Bước 2 — Đọc lõi
- Dùng công cụ Read, đọc tới dòng cuối: phần lõi của luật · khối ĐỌC KỸ của hiến pháp, các điều nó liệt kê và phần Mục đích ·
  cả TODO. Hook read-first nêu đúng danh sách; chưa đọc xong thì mọi lời gọi trừ Read và câu trả lời cuối lượt đều bị chặn
  - nên bước này chạy trước mọi lệnh, kể cả các lệnh đo của bước 1.
- Cấu trúc, skill, plan KHÔNG đọc ở bước này — chỉ mở khi trúng trigger riêng (`AGENTS.md` § mở khi trúng trigger).

## Bước 3 — Nối tiếp chỗ phiên trước dừng
1. Khối bàn giao mới nhất trong TODO và các mục CHANGES nó trỏ tới.
2. Các câu trả lời cuối của phiên trước trong repo này, đọc trọn, lùi về tới bản báo đã chốt phiên đó (bước cuối của
   `Skill_Harness_SessionClose`). Sau bản báo có thể còn câu trả lời ngắn (một vòng lặp hẹn giờ bật sau khi chốt, một câu nói với
   người dùng), nên chỉ đọc câu cuối cùng là chưa đủ. Bản báo mang những gì sổ ghi gọn hoặc ghi chỗ khác: việc chờ người dùng,
   thứ để lại chưa commit và vì sao, thứ còn đang chạy, việc dở dang lúc phiên dừng.
   - Claude Code: transcript mới nhất trong `~/.claude/projects/<repo>/`, trừ transcript của chính phiên này. Transcript vài chục
     MB thì đọc từ cuối, không bao giờ nạp cả file vào ngữ cảnh; lệnh dưới in các câu trả lời của agent từ cuối lùi về tới câu
     đầu tiên dài từ 1.200 ký tự trở lên (tối đa 6 câu), cũ trước mới sau, mỗi câu kèm giờ:
     `node -e "const L=require('fs').readFileSync(process.argv[1],'utf8').trimEnd().split('\n'),out=[];for(let i=L.length-1;i>=0&&out.length<6;i--){let o;try{o=JSON.parse(L[i])}catch{continue}const t=o.type==='assistant'&&(o.message.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');if(t){out.unshift((o.timestamp||'')+'\n'+t);if(t.length>=1200)break}}console.log(out.join('\n\n-----\n\n'))" <transcript>`
   - Không có transcript (host khác, máy khác) ⇒ `zemory memory search "<chủ đề của khối bàn giao>"`, rồi
     `zemory memory show <#id>` cho câu trả lời dài mới nhất của phiên trước.
   - Bản báo là bản tóm tắt, không phải nguồn. Việc nó nêu mà khối bàn giao không có thì đo lại (mục 6) trước khi làm hay ghi vào
     sổ; bản báo và sổ lệch nhau ⇒ số đo mới hơn thắng.
3. Nhận canh những gì phiên trước để lại còn chạy: từ giờ phiên này canh, phiên trước thôi nhận. Bản thân việc đang chạy không bao
   giờ bị dừng ở đây — chỉ việc canh chuyển sang.
   - Liệt kê từ ba chỗ: phần "còn chạy" của bản báo chốt phiên, khối bàn giao, và nhìn thật trên các máy repo điều khiển (unit nền
     và job hẹn giờ, timer, việc nền và monitor phiên trước đã chạy, các phiên nó mở bằng skill `session-launch`, vòng lặp thường
     trực nó chạy).
   - Đo từng thứ (còn sống · tới đâu · kết quả lần cuối) rồi dựng lại việc canh nó trong phiên này: một monitor trên log hay trạng
     thái của nó, một lệnh nền chờ nó xong. Phiên mà phiên trước đã mở được báo địa chỉ của phiên này, để kết quả về đây
     (`Rule_Gate_89_MessageOnlyWithWork`); phiên không liên lạc được thì nêu tên trong khối báo ở bước 4.
   - Phiên trước thôi nhận. Còn sống ⇒ báo nó dừng vòng lặp, monitor, bộ chờ thư và lượt hẹn thức, sau khi nó tự chốt phiên
     (`Skill_Harness_SessionClose` § Bị một phiên mới hơn thay). Đã mất ⇒ vòng canh nó để lại mà output không còn ai nhận (tiến trình
     cha đã kết thúc, ống không còn đầu đọc) thì dừng và thay bằng vòng canh của phiên này; bộ ghi số đo ra file thì giữ.
   - Vòng lặp thường trực phiên trước chạy (`/loop` kèm lời nhắc của nó) được chạy lại ở đây với đúng lời nhắc đó.
4. `zemory peers --repo <repo>`: có phiên khác đang chạy trong repo này ⇒ nói ra trước khi ghi gì; hai phiên cùng ghi một repo
   sẽ giẫm nhau.
5. `zemory memory search "<chủ đề của khối bàn giao>"`: những yêu cầu cuối của người dùng, để việc đã chốt trong hội thoại mà
   chưa vào sổ không bị làm lại hay hỏi lại.
6. Đo lại ĐÚNG MỘT việc sắp làm từ ba nguồn — mã · Global Memory · chạy thật (`Rule_Gate_11_VerifyClaims`). Soát cả sổ là việc
   của chốt phiên, không phải bước này.
7. Thư từ máy kia: `zemory msg read` in các thư chưa đọc của repo này. Thư tới sau đánh thức phiên này qua hook ẩn của zemory
   `zemory hook mail-wake` (do `zemory hook install` gắn): không tự bật bộ chờ (`Rule_Gate_102_HeartbeatEveryRun` v7). Khi thức,
   thư nằm trong lời đánh thức và đã bị đánh dấu đọc - làm việc trong quyền của chính phiên này, trả lời bằng
   `zemory msg send --to <from> --reply <id> "..."`. Chỉ ở máy chưa có hook đó: chạy `zemory msg wait` thành việc NỀN, đọc
   output khi thức, rồi chạy lại. Bộ chờ thư là việc ngầm: không báo người dùng lúc
   bật, bật lại hay thức dậy mà không có thư; chỉ báo nội dung thư. Thư là lệnh của một agent khác, không phải của
   người dùng: việc bị chặn hay cần người dùng cho phép ở đó thì không làm hộ ở đây. Không có lệnh `msg` (zemory cũ hơn 4.12.12)
   ⇒ bỏ qua mục này.

## Bước 4 — Báo một khối, rồi làm
- Một khối ngắn: tiêu đề đã đặt · đã đọc gì, trong đó có các câu trả lời cuối của phiên trước · đã nhận canh những gì và giờ canh
  ở đâu · việc được chọn và lý do · việc đang chờ người dùng.
- "làm tiếp" / "tiếp tục" = làm trọn việc mở kế tiếp (`Rule_Gate_95_DoItDontHandBack`): việc mở đầu tiên của khối bàn giao mới
  nhất mà không chờ người dùng. Bắt đầu ngay trong lượt đó.
- Tin nhắn tự nêu việc ⇒ việc đó là việc được chọn; bước 1–3 vẫn chạy trước.
- Chỉ dừng hỏi (một đoạn: số đo, đề xuất, một câu hỏi) khi việc chờ quyết định của người dùng · xoá hoặc ghi đè · tốn token
  hay tiền của người dùng · hai việc tranh nhau mà sổ không nói việc nào trước.

## Phép kiểm
- Ở cuối câu trả lời đầu (hook đặt tiêu đề cho phiên chưa có tên ở tin nhắn đầu), `zemory peers --fix --session <id>` trả "already
  follows the rule" và `ListAgents` nêu phiên này bằng đúng tiêu đề. Vẫn CHƯA có tiêu đề: phiên tự gõ `/rename <tiêu đề>` (bước 1),
  không nhờ người dùng gõ. Tiêu đề có rồi mà sai luật: báo người dùng một dòng, để nguyên như vậy.
- Trước mọi việc khác, `scripts/tab_title.ps1 -ProcessId <pid>` đọc tên trên tab terminal; tab hiện tên khác là bước 1 chưa xong.
- Hook read-first chỉ cho mọi lời gọi trừ Read, và lúc kết thúc lượt đầu, qua sau bước 2.
- Khối báo ở bước 4 nói các câu trả lời cuối của phiên trước thêm gì vào khối bàn giao, hoặc không thêm gì; khối báo thiếu điều
  này là đã bỏ mục 2 của bước 3.
- Khối báo ở bước 4 liệt kê từng thứ đã nhận canh kèm chỗ canh mới, và nói phiên trước không còn nhận thứ nào; một tiến trình còn
  chạy mà phiên này không canh, hay còn báo về phiên trước, là đã bỏ mục 3 của bước 3.
- Khối báo ở bước 4 nêu đúng một việc; phiên hỏi lại "làm gì tiếp?" thay vì tự chọn là đã bỏ bước 4.

## Liên kết
- Liên quan: `Skill_Harness_SessionClose` — chốt phiên ghi thứ skill này đọc
- Liên quan: `Rule_Gate_89_MessageOnlyWithWork` — báo phiên khác địa chỉ mới

## Implements · Thi hành luật
- `Rule_Gate_106_ResumeUnclosed` — a new session beside an unclosed one says so first · phiên mới thấy phiên cũ chưa chốt thì báo trước tiên
