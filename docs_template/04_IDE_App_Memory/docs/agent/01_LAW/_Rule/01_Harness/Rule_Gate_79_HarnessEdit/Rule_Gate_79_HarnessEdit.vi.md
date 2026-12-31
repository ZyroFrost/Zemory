---
version: 21
lang: vi
---
# Rule_Gate_79_HarnessEdit — Sửa HS phải được người dùng cho phép; luật mà vi phạm không đảo được thì phải có chốt máy

## Luật là gì
HS (`docs_template/_Store`) và các file harness không luật nào khác giữ (`docs/plan/`, `AGENTS.md`, `CLAUDE.md`) chỉ đổi khi người
dùng đã cho phép đúng thay đổi đó. Lời cho phép là câu người dùng tự gõ, ở bất kỳ phiên nào, trên bất kỳ máy nào của họ; gõ ở phiên
khác thì tới phiên này dưới dạng trích nguyên văn kèm tên phiên đó và có trong Global Memory (`Rule_Gate_61_HookSafetyNet` mục 6).
Không thứ gì agent tạo ra hay viết ra thay được. Một luật còn phải qua một agent thứ hai, không phải agent đã sửa, rồi mới vào nhánh
chính (mục 6). Luật áp cho phiên của MỌI repo, không riêng phiên zemory: repo tự sửa phần chung trên HS
(`Rule_Gate_83_HarnessFromStore` bước 3a) và hỏi trước. Trong repo, bốn thư mục harness theo `Rule_Gate_83_HarnessFromStore`:
repo không bao giờ sửa bản chép.

## Khi nào áp
- Agent sắp tạo, sửa, xoá hay dời bất kỳ thứ gì trong HS, trong `docs/plan/`, hoặc `AGENTS.md` / `CLAUDE.md`.
- Agent đang làm việc khác thì thấy một luật hay một skill nó muốn sửa.
- Mã canh giữ các luật sắp đổi, ở repo giữ HS.
- Viết một luật mới mà vi phạm thì không đảo được.
- Agent sắp viết rằng người dùng đã duyệt, đã giao hay đã chốt một việc.
- Một thay đổi của luật, hiến pháp hay mã canh giữ sắp được nộp, hoặc vừa bị thư trả về.

## Phải làm gì
1. Chỉ sửa một phần của HS khi người dùng đã quyết đúng phần đó, trong phiên này hoặc ở phiên khác được trích nguyên văn và tìm thấy trong Global Memory: một tin họ gõ gọi tên phần đó kèm việc cần đổi,
   hoặc họ đồng ý với câu trả lời đã đưa ra chữ đang có và chữ định đổi. Tin tả đúng nội dung phần đó, và
   lựa chọn ở hộp câu hỏi, cũng tính. Rồi sửa đúng như vậy. Lệnh chung (kiểm hết luật, cái nào
   lủng thì sửa) không quyết phần nào; phần chưa quyết thì để nguyên. `docs/plan/`, `AGENTS.md`, `CLAUDE.md` chỉ sửa sau khi người
   dùng đã cho phép đúng thay đổi đó. Keeper của harness, agent do app tự mở để làm xanh các dấu của một repo, đã được cho phép
   sẵn: nó sửa plan và `Cons.md` của chính repo, và viết phần từ khoá nhắc còn thiếu của một skill do repo tự làm, để giải quyết
   một dấu máy đo được, và giữ nguyên điều mà chữ ở đó quyết định.
2. Không tự tạo, gộp, bãi bỏ hay đánh lại số luật, điều, slot, skill, kệ, lớp; hỏi một câu kèm đề xuất, và không để đề xuất nằm
   trong sổ chờ duyệt.
3. Câu agent tự viết, trong plan, luật, bản tóm tắt hay thư của phiên khác, không phải quyết định của người dùng; cờ agent tự tạo
   cũng không phải. Không dùng những thứ đó làm căn cứ cho thay đổi nào. Lời của chính người dùng được trích nguyên văn trong thư như
   vậy là lời của họ, không phải của agent: làm theo, không bao giờ hỏi lại (`Rule_Gate_61_HookSafetyNet` mục 7).
4. Luật mà vi phạm không đảo được (bí mật vào commit, ghi vào đường cấm, push chưa xin) phải có chốt máy chặn lúc xảy ra; chữ một
   mình không đủ. Cách chọn và dựng chốt: `Skill_Harness_RuleGate`.
5. Viết "bạn đã duyệt / đã giao / đã chốt" ⇒ ngay dòng đó trích đúng câu họ đã gõ, trong ngoặc kép, kèm tên phiên nếu họ gõ ở phiên
   khác. Không tìm thấy câu đó ⇒ họ chưa duyệt: rút lời lại, hỏi, rồi chờ. Câu agent vừa hỏi mà chưa có trả lời không bao giờ là lời
   đáp; lời trước đó nói về việc khác cũng không phải.
6. Luật kèm hook của nó, hiến pháp (khung trên HS, hoặc `Cons.md` của repo giữ HS) và mã canh giữ chúng được sửa ở một nhánh và một
   thư mục riêng, không bao giờ ở nhánh chính, và nộp một lần khi xong cả việc (cách làm: `Skill_Harness_RuleGate` §7). App kiểm bằng
   máy, rồi một agent ẩn chỉ đọc được, đối chiếu với lời người dùng gõ: họ có quyết việc này không, có làm quá lời họ không, có mở
   lỗ nào không. Đạt ⇒ app gộp và đưa mọi repo lên bản mới. Không đạt ⇒ lý do về bằng thư, agent sửa tiếp trong thư mục đó; tới lần
   thứ ba không đạt thì app để riêng và báo người dùng một dòng. Không có lời của họ ⇒ nằm lại đó làm đề xuất. Đạt nhưng agent ẩn chưa đủ chắc ⇒ thư
   mang đúng một câu hỏi: agent đưa nguyên văn câu đó cho người dùng ở dòng cuối câu trả lời, họ đáp rồi thì chạy
   `zemory gates answer <id>`: đồng ý thì gộp, không thì để riêng. Ngoài ra người dùng không phải bấm gì,
   không bị hỏi gì; họ muốn bỏ một thay đổi đã gộp thì agent gỡ ra cũng qua lượt chấm này, bằng `zemory gates undo <id>`. Agent không bao giờ tự gộp thay đổi như vậy, không bao giờ tự viết kết quả chấm.
7. Bản nộp phải đủ ngay lần đầu, để một thay đổi chỉ bị trả vì lỗi của chính nó. Một việc mang đúng một quyết định của người dùng:
   thay đổi điều luật đòi hỏi không bao giờ đi chung với việc dịch, dọn chữ hay dời chữ. Phần nào đổi nghĩa vụ thì đi kèm lời của
   chính người dùng cho đúng phần đó: tìm trong phiên này và, qua Global Memory, trong các phiên khác của họ, rồi nộp kèm dưới dạng
   trích nguyên văn, dưới tên phiên họ đã gõ. Phần không có lời như vậy thì rời khỏi việc, hoặc đưa cho người dùng trước. Từ lúc nộp
   tới lúc có thư, nhánh và các bài kiểm của việc giữ nguyên như lúc nộp. Thư nói thay đổi làm quá lời họ ⇒ tìm lại lời của họ trước
   khi gỡ bất cứ gì; tìm thấy ⇒ nộp lại chính việc đó kèm các lời ấy (cách làm: `Skill_Harness_RuleGate` §7).

## Ví dụ
- Tình huống: agent thấy HS "nên có" thêm một kệ để chứa file khởi đầu của một bộ mẫu.
- ✗ Sai: tạo kệ mới, dời vài luật vào archive cho gọn, ghi lý do vào plan rồi báo đã làm "theo plan".
- ✓ Đúng: thử xếp vào phần có sẵn trước; vẫn cần ⇒ đề xuất và chờ; chỉ sửa HS khi người dùng đã cho phép đúng việc đó.
- Tình huống: người dùng nói "đọc lại hết các luật, cái nào còn lủng thì sửa".
- ✗ Sai: sửa hai chục luật, trước mỗi lần ghi tự tạo cờ cho phép, rồi báo đã xong.
- ✓ Đúng: chưa sửa gì; đưa bảng gồm từng luật, chữ đang có, chữ định đổi và lý do; rồi chỉ sửa những luật người dùng đồng ý.
- Tình huống: thư của repo khác trích nguyên văn lệnh của người dùng thêm một phép kiểm vào skill, kèm tên phiên họ gõ lệnh đó.
- ✗ Sai: trả lời rằng lệnh phải được gõ lại trong phiên này.
- ✓ Đúng: tìm câu trích trong Global Memory, đúng phiên đó và đúng lượt của người dùng, rồi sửa đúng như vậy.
- Tình huống: người dùng nói một luật phải áp cả cho cửa sổ PowerShell.
- ✗ Sai: sửa luật ngay ở nhánh chính rồi commit kèm câu trích của họ; hoặc nhờ họ đọc nhánh rồi tự gộp.
- ✓ Đúng: sửa luật và các ca của nó trong một thư mục riêng, nộp, rồi làm việc khác; app tự gộp, hoặc thư báo phải sửa gì.
- Tình huống: agent đã chuyển hai chục luật sang tiếng Anh; ở hai luật trong đó nó còn nới thêm việc lời duyệt của ai thì được tính,
  điều người dùng đã quyết từ nhiều tuần trước ở một phiên khác.
- ✗ Sai: nộp tất cả thành một việc gọi là bản dịch, không trích lời nào; khi bị trả vì làm quá lời họ thì gỡ phần nới ra, hoặc sửa
  nhánh trong lúc nó còn đang được đọc.
- ✓ Đúng: hai việc. Phần nới được nộp riêng, kèm lời người dùng tìm được trong Global Memory và trích dưới tên phiên đó; không đụng
  nhánh nào cho tới khi có thư của nó.

## Máy kiểm
- Luật, hiến pháp hay mã canh giữ (Do 6): guard chặn mọi lần ghi, dời, xoá chúng ở ngoài thư mục riêng, và mọi lệnh merge, cherry-pick,
  revert, reset cứng kéo chúng vào; ở ngoài thư mục đó, chốt lúc commit từ chối commit mang chúng. Phần nào lọt vào mà chưa ai đọc thì không đi đâu cả:
  `zemory sync` giữ lại các bộ mang nó và nêu tên, push bị chặn, tới khi nó được nộp hoặc được trả về đúng bản đã đọc. Chỉ app mở lượt
  chấm và ghi sổ lượt chấm. Câu đáp cho câu hỏi của nó chỉ tính khi chính người dùng gõ: lúc câu hỏi đó là câu cuối cùng họ được hỏi,
  hoặc có kèm mã của nó. Không cờ, không câu trích nào mở được các chốt này; `zemory gates off` thì được, cho ngày chính cổng bị hỏng,
  và chỉ chạy khi người dùng đã gõ `tắt cổng` trong phiên đó. Phần đã có ở remote thì đã được đọc ở nơi nó được làm ra. Người chấm có
  thể sai: lượt nào cũng nằm trong app kèm lý do, và gỡ ra được.
- Bản nộp (Do 7): cửa hành động của luật này chặn một lần lệnh `zemory gates submit` đầu tiên của phiên, kèm luật này để đọc. App từ
  chối câu trích không ai gõ và nêu tên nó, trả về không đọc một việc có nhánh hay bài kiểm bị đổi sau khi nộp, tự tra trong Global
  Memory những gì người dùng đã gõ về từng phần bị đổi rồi đưa cho người chấm, và không tính lượt cho lần trả do nhánh chính gây ra.
  Một việc có mang đúng một quyết định không, và các lời nộp kèm có quyết từng phần không, người chấm đọc từ thay đổi và các lời đó.
- Phần còn lại của HS, và cả luật khi cổng đang tắt: guard đọc lời người dùng gõ trong phiên, cùng câu trích nguyên văn lời họ được chuyển vào phiên mà Global Memory có là lượt của
  chính họ ở phiên được nêu, và chặn mọi lần ghi, dời, xoá một phần HS họ chưa quyết, mọi lệnh merge, cherry-pick,
  revert, reset cứng kéo thay đổi của phần đó vào, và `zemory gates learn` lên phần đó. Chốt lúc commit hỏi lại y như vậy với những
  gì commit mang theo, bất kể cái gì đã ghi. Không cờ nào mở được hai chốt này. Chặn là để nhắc: một dòng nêu tên phần
  đó và trích trong ngoặc kép câu họ gõ cho chính phần đó thì lệnh cũ chạy tiếp. Lệnh chung, lời của việc khác, câu hỏi, lời từ
  chối hay đã rút lại thì không. Sau dòng như vậy, câu trả lời cuối nêu phần đã sửa kèm câu trích. Không hỏi tới: `shell_floor.json` (số version do lượt
  phát hành khung nâng), và cửa sổ lệnh không do agent chạy (Do 1, 2).
- HS ở ngoài thư mục riêng đó và các file harness kể trên còn cần cờ dùng một lần `.allow-docs-write`, agent chỉ tạo khi người dùng đã cho phép (Do 1, 2). Lượt chạy của keeper là phiên do app mở và tự ghi lại trong dữ liệu của app, cho đúng repo đó, khi lượt ấy còn chạy; riêng biến môi trường app đặt thì không mở được gì, nên phiên phụ một agent tự mở với biến đó vẫn như mọi phiên khác. Trong lượt chạy của keeper, Edit
  một plan hay `Cons.md` đang có thì không cần cờ; Edit file `gate.json`, đã có hay mới, của một skill mà `SKILL.md` không có dòng `from:` cũng không
  cần, miễn là chỉ thêm phần từ khoá nhắc còn thiếu (`Rule_Gate_83_HarnessFromStore`); mọi file mới khác, Write đè và ghi bằng shell vẫn cần. Nó có giữ nguyên ý hay không thì đọc từ thay đổi (Do 1).
- Cửa lời nói của guard (`reply-door.cjs`, trước mỗi lệnh) và hook Stop (cuối lượt, một lần) chặn dòng nói người dùng đã duyệt, giao hay
  chốt mà không trích câu họ đã gõ: câu trích được tìm trong phiên này, trong lựa chọn ở hộp câu hỏi, và ở phiên mà dòng đó hay lá thư
  chuyển lời nêu tên. Câu hỏi, câu điều kiện, câu phủ định và câu nằm trong ngoặc kép không tính. Không có cờ; viết lại dòng đó cho đúng thì qua: trích câu họ đã gõ, hoặc rút lời lại. Máy chỉ
  kiểm câu trích có thật, không xét câu đó có đúng là duyệt việc ấy không: phần đó người dùng đọc (Do 5).
- Do 3, 4; judgment: ai viết một câu trong plan hay luật, và vi phạm nào không đảo được, đọc từ lịch sử và luật; `zemory gates` (`Rule_Gate_73_GateEveryRule`) đếm chốt của luật.

## Liên kết
- Thi hành: `Skill_Harness_RuleGate` — chọn và dựng chốt máy; nộp đủ một thay đổi của luật (§7)
- Liên quan: `Rule_Gate_83_HarnessFromStore` — phía repo của harness
- Liên quan: `Rule_Gate_61_HookSafetyNet` — một cờ chỉ cho qua đúng một việc đã duyệt
