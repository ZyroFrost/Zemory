---
version: 31
lang: vi
---
# Rule_Gate_83_HarnessFromStore — Repo dùng bản chép harness của mình; thay đổi trên HS do phiên của loại luật đó làm

## Luật là gì
Harness của một repo — luật, khung hiến pháp, slot cấu trúc và skill — được làm trong harness store (HS) của zemory rồi chép vào
repo. Repo không bao giờ sửa bản chép của mình: sửa ở đó thì không tới repo nào khác, và lần sync sau gặp một bản chép khác HS.
Thay đổi được làm ngay trên HS, khi người dùng duyệt, bởi phiên mà loại luật đó thuộc về (bước 7): luật của một loại repo do repo
đó làm, luật chung do phiên zemory làm, kế đến một phiên đang rảnh, cuối cùng là chính phiên hỏi. Repo điền vào các chỗ trống
mà khung chừa cho nó.

## Khi nào áp
- Agent làm việc trong một repo muốn đổi một file dưới `docs/agent/01_LAW`, `docs/agent/02_STRUCTURE`, `docs/agent/03_SKILLS`
  hay `.claude`.
- Repo cần một luật, slot hay skill đang thiếu, sai, hoặc phải khác cho riêng nó.

## Phải làm gì
1. Việc hằng ngày đọc bản chép harness của chính repo; HS chỉ đọc khi sắp làm một thay đổi.
2. Điền chỗ khung chừa trống, ngay trong repo: `Cons.md` của một khung hiến pháp, một skill của repo dựng trên khung skill
   (`Skill_Own_<Name>`), giá trị của các khoá đánh dấu. Không bao giờ thêm, bỏ hay đổi tên một mục của khung. Mọi thay đổi
   `Cons.md` của một khung — một lệnh cấm, một lần nới, một bài học trong sổ — được viết ra cho người dùng kèm chính câu của người dùng mà nó
   lấy từ đó, và chỉ làm khi họ duyệt (lời họ tính ở mọi phiên, `Rule_Gate_61_HookSafetyNet` mục 6; cờ dùng một lần `.allow-docs-write`); agent không bao giờ ghi vào hiến pháp
   một luật do mình tự đặt. Keeper của harness giải quyết dấu máy đo được ở đó mà không phải hỏi, và viết phần từ khoá nhắc còn thiếu
   của một skill do repo tự làm, ngay trong thư mục của chính skill đó (`Rule_Gate_79_HarnessEdit` mục 1).
3. Cần thay đổi? Tìm phần đó trên HS trước (`Rule_Gate_85_ProposeChecked`), rồi:
   a. phần đó sai hay thiếu cho mọi repo dùng nó ⇒ hỏi người dùng (một câu hỏi viết rõ thay đổi, `Rule_Gate_79_HarnessEdit`).
      Được duyệt ⇒ phiên mà bước 7 chỉ ra sửa phần đó trên HS và nâng `version`, commit chỉ các đường dẫn của mình, dựng lại các bộ
      đã tụt sau, và đưa mọi repo mang phần đó lên bản mới, nhắn các phiên đang mở ở đó (`Skill_Harness_RuleGate` §7); luật hoặc khung thì đi
      qua cổng chấm, và khi đạt thì app, không phải phiên, gộp nó, dựng lại các bộ và đưa các repo lên bản mới (`Rule_Gate_79_HarnessEdit` mục 6). Một lần
      sync báo một bộ chờ đường dẫn HS của phiên khác ⇒ phiên đó commit hoặc nộp chúng; các đường dẫn đó không bao giờ bị một phiên
      không viết chúng commit, hoàn lại hay lắp.
   b. chỉ repo này cần khác ⇒ một phần của riêng nó: một điều hiến pháp riêng nằm ở `01_LAW/_Cons/Cons_<Gate|Keys|Core>_1NN_<Name>/`
      (đánh số từ 101, không có dòng `from:`); repo viết nó khi người dùng duyệt điều đó (lời họ tính ở mọi phiên, `Rule_Gate_61_HookSafetyNet` mục 6; cờ dùng một lần
      `.allow-docs-write`). Bản chép của một phần chung không bao giờ bị sửa ở đây.
4. Khung thiếu một mục repo cần ⇒ thêm mục đó vào khung trên HS, như bước 3a.
5. Bỏ một phần thì giữ số của nó và đánh dấu đã bỏ; sync mang trạng thái đó tới mọi repo.
6. Hai sổ (`04_TODO.md`, `05_CHANGES.md`) là trí nhớ của repo, không phải harness: repo tự viết, theo `Rule_Gate_38_TodoDoor` với
   mục TODO mới.
7. Ai làm việc trên HS, theo thứ tự:
   a. luật phục vụ loại việc của chính repo hỏi (mọi luật `05_Domain` và mọi skill không phải `Skill_Harness_*`) - phiên của repo đó tự làm
      (bước 3a), không bao giờ giao cho phiên zemory;
   b. luật chung, cấp cao (`01_Harness` tới `04_Writing`, guard và các hook của nó, khung hiến pháp, `Skill_Harness_*`) - phiên
      zemory làm;
   c. phiên zemory đang bận - một phiên không có việc đang chạy nhận làm ("rảnh" là phiên không có việc đang chạy);
   d. không phiên nào rảnh - phiên hỏi xếp lịch và tự làm.
   Mọi lần giao cần lời của người dùng giao việc cho phiên nhận bằng tên (`Rule_Gate_61_HookSafetyNet` Do 6); tin nhắn xin việc
   không bao giờ bị chặn, và phiên nhận được tin mà không có lời đó thì trả lại ngay. Lỗi trong code của chính zemory là việc của
   zemory.
8. Một luật cho mọi repo mà phiên khác chuyển lời người dùng tới ⇒ phiên của repo giữ HS làm (bước 7b; khi phiên đó bận thì theo bước 7c và 7d); thay đổi chỉ phục vụ một repo thì ở
   lại repo đó.
9. Phiên của repo giữ HS không bao giờ sync hay commit một bộ vào repo khác thay cho nó, và không bao giờ ghi "repo X chưa sync"
   vào sổ của mình: mỗi repo tự sync.
10. `.claude` của repo là bản chép zemory làm cho host, không bao giờ là bản chính: mọi thứ trong đó (skill, agent, cài đặt)
   do zemory dựng hay chép sang, và không ai ghi vào đó, kể cả ở repo giữ HS. Skill được viết ở bản gốc của nó: skill chung trên
   HS, skill riêng của repo ở `docs/agent/03_SKILLS/Skill_Own_<Name>/` với `gate.json` nằm cạnh file của nó; agent dựng từ mẫu của
   nó; bản checkout đặt cạnh bản chính thì nằm ở `data/worktrees/`. Skill của repo chỉ có trong `.claude/skills` là chưa có bản
   gốc: dời nó về `Skill_Own_<Name>` theo khung, còn skill do hãng khác viết thì về `external/skills/`.

## Ví dụ
- Tình huống: phiên OPS tìm ra một bước tốt hơn cho skill dựng báo cáo.
- ✗ Sai: sửa `.claude/skills/pbi-white/SKILL.md` trong repo OPS — các phòng khác không bao giờ nhận được bước đó, và lần sync sau
  gặp một bản chép khác HS. Sai nữa: gửi cho phiên zemory - skill của các phòng là của các phòng.
- ✓ Đúng: xem trên HS mọi phòng dựng báo cáo đó có cần bước này không. Có ⇒ hỏi người dùng; được duyệt ⇒ phiên OPS thêm bước vào
  `Skill_PBI_White` trên HS với `version` +1, chạy `zemory impact Skill_PBI_White`, chạy `zemory sync` trong OPS (các bộ mang skill
  được dựng lại trước), rồi ở từng repo phòng mà impact liệt kê, nhắn các phiên phòng đang mở, và commit skill cùng các bộ dựng
  lại trong zemory.

## Máy kiểm
- Guard của repo chặn mọi Write / Edit dưới bốn thư mục harness, không cờ (đường dẫn so không phân biệt hoa thường trên Windows),
  và mọi lệnh shell ghi vào đó (`sed -i` · chuyển hướng · `Set-Content` · chép); một lần điền khung giữ nguyên các mục của khung và
  chỉ qua với cờ dùng một lần `.allow-docs-write` của người dùng; một điều riêng của repo (`Cons_*_1NN`, không `from:`) qua với cờ
  dùng một lần `.allow-docs-write` của người dùng. Ghi vào HS cũng cần cờ đó (`Rule_Gate_79_HarnessEdit`) (Do 3).
- Guard chặn mọi Write, Edit và lệnh shell ghi vào `.claude` của repo, không cờ, ở mọi repo, kể cả repo giữ HS và lượt chạy của
  chính keeper, và lệnh shell dù đích đầu tiên nó ghi là gì; lời chặn nêu bản gốc phải ghi thay vào đó. `.claude` nằm ngoài repo
  thì không xét (Do 10).
- `zemory conform` báo đỏ skill chỉ có trong `.claude/skills` của repo, không có bản gốc trong `03_SKILLS` (`skill-no-source`, Do 10).
- conform `harness-edited-here`: bản chép khác với bản đã lắp là đỏ (Do 3).
- Không máy nào chặn tin nhắn xin phiên zemory làm việc HS. Khi một tin như vậy tới (tên một phần kèm một từ chỉ thay đổi, hay xin
  sync), dòng in dưới lá thư ở `zemory msg wait` và `zemory msg read`, hoặc prompt hook khi tin được dán vào, báo phiên zemory
  việc đó của ai (bước 7): luật `05_Domain` hay skill không thuộc harness => trả lại; luật chung
  => của zemory khi có lời người dùng gọi tên nó; bận => một phiên không có việc đang chạy, không thì phiên hỏi xếp lịch.
  `Rule_Gate_61` chặn cờ mà một tin chuyển thiếu lời đó định mở.
- `zemory impact <part>` liệt mọi repo mang phần đó và trạng thái (`current` · `behind` · `edited` · `absent`); thoát 1 khi một
  bản chép bị sửa trong một repo.
- `zemory sync` dựng lại mọi thư mục bộ tụt sau HS trước khi lắp repo, và nói bộ nào; ca "every set folder is up to date with the
  store" của cổng đỏ khi một bộ tụt sau.
- Hai lần sync không bao giờ cùng ghi một thư mục: lần dựng bộ và mỗi lượt repo giữ một khoá trong `.harness-state/`; lần sync gặp
  lần khác đang ghi thì chờ, rồi dừng và nêu tên bên giữ, không ghi gì.
- Do 1, 2, 4, 7, 8; judgment: phiên đọc bản nào, khung để trống chỗ nào, khung thiếu gì, và phiên nào làm việc HS, đọc từ việc đã làm và lời người dùng.
- Guard của `Rule_Gate_10_DestructiveOps` chặn lần sửa xoá số của một luật, nên phần đã rút vẫn giữ số (Do 5); guard của `Rule_Gate_44_RepoScope` chặn lệnh zemory ghi vào repo khác từ phiên này, kể cả một lần sync làm hộ repo đó (Do 9).
- Do 6; no duty: câu này nói sổ việc nằm ngoài luật.

## Liên kết
- Thi hành: `Skill_Harness_RuleGate` — các bước sửa trên HS và đưa xuống các repo
- Thi hành: `Skill_Harness_Reshape` — áp HS xuống một repo
- Liên quan: `Rule_Gate_85_ProposeChecked` — dò HS trước khi sửa
- Liên quan: `Rule_Gate_79_HarnessEdit` — sửa chính HS cần người dùng cho phép
- Liên quan: `Rule_Gate_89_MessageOnlyWithWork` — nhắn các repo phải sync
