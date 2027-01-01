---
version: 27
lang: vi
---

# harness-rule-gate — viết luật và dựng chốt máy

> Chỉ chạy khi người dùng đã duyệt (ở bất kỳ phiên nào, trích nguyên văn) việc thêm hoặc sửa luật (`Rule_Gate_79_HarnessEdit`). Quy tắc đặt tên và xếp nhà:
> `docs_template/_Store/README.md`.

## 0. Luật chứa gì — quy cách luật (đọc trọn trước khi đụng vào luật: `Rule_Gate_103_LawSpecFirst`)

- Luật chỉ nêu nghĩa vụ: khi nào áp, điều gì phải đúng, máy kiểm gì. Mọi cách làm (các bước, khuôn, tên cột hay header, luồng,
  lệnh) nằm trong skill mà luật nêu ở `Implements`. Áp cho mọi luật, dài hay ngắn; không phải cách chữa dành riêng cho luật dài.
- Luật không mang ghi chú phiên bản, ngày, lời trích của một người hay chuyện sự cố cũ (`Rule_Gate_27_HarnessLanguage`). Ví dụ chỉ
  giữ khi nó dạy điều phần chữ chưa nói.
- Thấy luật đang chứa cách làm ⇒ chuyển phần đó sang skill, không xoá. Trước hết có một bảng định đoạt từng câu của luật (giữ ·
  chuyển sang skill nào · bỏ, chỉ cho ghi chú, ngày, lời trích hay chuyện sự cố), người giao việc duyệt rồi mới ghi.
- Rồi chứng minh không mất gì: nhiều agent độc lập trả lời bộ câu hỏi dựng từ bản gốc; luật cùng skill trả lời đúng mọi câu,
  riêng luật đúng mọi câu về nghĩa vụ, khi nào áp và máy kiểm. Trước khi cho agent đọc, báo người giao việc cần bao nhiêu agent,
  ước chừng bao nhiêu token, và chờ trả lời.
- Bản tiếng Việt mang đủ mọi ý của bản tiếng Anh, cùng số bước.

- Một luật có năm mục: What · When · Do · Example (✗ sai / ✓ đúng, với tên và số thật) · Check (máy chặn gì, hoặc "không có chốt
  máy, agent tự giữ"). Câu ngắn; thuật ngữ nội bộ giải thích ở lần đầu. Trước khi xong, luật được đọc lại như người mới và giải ví
  dụ của nó; hiểu sai ⇒ viết lại (`Rule_Gate_27_HarnessLanguage` Do 3).

## 1. Xếp nhà trước khi viết

- Câu nói về cách agent làm việc ở mọi repo ⇒ luật chung (`01_LAW/_Rule`).
- Câu nói về chính sản phẩm của repo ⇒ `Cons.md` của khung tương ứng, hoặc điều riêng từ số 101.
- Câu là cách làm một loại việc ⇒ skill. Câu là chỗ đặt file ⇒ slot (đề xuất slot hay template mới: `Skill_Harness_Structure`
  §5). Câu là cơ chế công cụ theo hệ ⇒ `_Host`.
- Hai món nói cùng một điều ⇒ gộp vào món có sẵn; không đẻ món mới.
- Mọi việc đụng tới một tập luật (thêm ví dụ, sửa chữ, đẩy chuẩn) bắt đầu bằng một bảng xếp nhà cho từng luật: luật chung (đúng ở
  mọi repo) · luật nhóm (`applies`) hoặc điều hiến pháp gợi ý · skill (cách làm một loại việc) · cấu trúc kèm cổng `conform` · gộp
  hoặc bỏ. Trình bảng rồi mới sắp lại; không trau chuốt một luật đang nằm sai nhà.

- Cân một luật mới, một thay đổi luật hay một cổng mới với các ca thật (`Rule_Gate_85_ProposeChecked` Do 8): chính lời người dùng
  về loại việc đó và các lời gọi của agent đã làm nó (`zemory memory search "<loại việc>" --all`; với một cửa, `zemory gates
  misses`), và sổ để tìm một lần sửa đã làm (`zemory changelog search`).
- Các ca (`Rule_Gate_85_ProposeChecked`):
  · Template workspace manager cần `requirements.txt` và các chuẩn chung của nó trong một thư mục nội dung của repo ⇒ không phải
    slot mới `Root_142_Requirements` và `Content_141_WorkspaceStandard`: `requirements.txt` là file khai phụ thuộc, nên mở rộng
    đường dẫn của `Root_059_PackageJson`; chuẩn chung thuộc về các phần của HS (luật, skill, khung), nên tan thư mục đó vào chúng.
  · Mọi slicer của một báo cáo phải có Select all ⇒ không phải một dòng 🔴 trong `Skill_PBI_White` và một phép kiểm trong script
    cổng của nó mà không cân gì: dò các luật và các skill PBI tìm nghĩa vụ đó, nêu chúng trong `checked:`, nâng `version`, nêu luật
    skill thi hành dưới `## Implements`, và nêu tên phép kiểm `select-all` trong chữ của skill.
  · Một agent tự gửi thư sang máy kia và mạch thư phình thành cả buổi tối làm việc không ai giao ⇒ không phải một cổng chặn mọi thư
    mới trừ khi người dùng gọi tên máy đó trong phiên: Global Memory ghi người dùng nhiều lần bảo các agent tự làm và tự nói chuyện
    với nhau, và cổng đó sẽ chặn đúng điều ấy. Dò Global Memory và sổ trước — các ca người dùng cho agent làm việc với nhau, và lần
    sửa đã ghi cho agent bắt tay làm khi chỉ được hỏi còn gì — rồi không đề xuất gì mới.

## 2. Phân loại theo câu hỏi: lúc vi phạm, máy thấy gì?

1. **Hành động trên công cụ** (xoá · push · ghi ngoài repo · SQL vào máy chủ · sửa đường cấm · lệnh git huỷ việc) ⇒ nhánh
   guard `PreToolUse` soi tên công cụ và lệnh/đường dẫn. Việc được phép một lần ⇒ cờ `.allow-*`.
2. **Nội dung đang ghi** (kiểu xuống dòng · tên · chính tả · lời trích · mục mới trong sổ · SQL tại chỗ) ⇒ hook `PreToolUse`
   trên Write/Edit, chỉ soi phần thêm; file vào git ⇒ pre-commit; khuôn docs ⇒ `zemory validate`; cây thư mục ⇒
   `zemory conform`; bất biến của mã ⇒ test trong cổng của repo.
3. **Vi phạm hiện ra trong chữ agent viết** (khẳng định mà không kèm phép đo · nói "đủ" sau khi chỉ đếm dòng · trả lời sai ngôn
   ngữ · đẩy việc lại cho người) ⇒ máy thấy được: một hook của guard trong folder luật đọc chữ hiện ra từ sau kết quả công cụ gần
   nhất và phần mô tả của lệnh, cùng các lệnh của lượt (mẫu: `Rule_Gate_96_ReplyLanguage/hook.cjs`,
   `Rule_Gate_11_VerifyClaims/hook_complete.cjs`); câu trả lời cuối lượt đi qua `zemory hook stop`. Không bao giờ chỉ là từ khoá
   (`Rule_Gate_73_GateEveryRule` bước 7: guard chặn một bước Do mới mà cổng không có ca chặn mới).
4. **Phán đoán, lời nói** (hỏi khi chưa rõ · chưa xác minh · trình thiết kế) ⇒ không có lời gọi công cụ để móc: sàn của
   `Rule_Gate_73_GateEveryRule` vẫn giữ — ít nhất một `prompt` (Keys) theo những từ báo trước nó, hoặc `read` (đòi đọc skill) trong `gate.json`.
   Từ khoá chỉ đem so với tin nhắn của người dùng, không bao giờ so với lời gọi của agent: một chữ có mặt trong nhiều lời gọi làm việc
   khác. Chỉ luật không từ nào báo trước được mới ở `Core`, kèm `"core": "<vì sao>"` ghi rõ.
5. **Phán đoán mà một hành động báo trước** (đặt giới hạn lên login · sửa file `.tmdl` · tạo bảng · ghi file vào HS) ⇒ cửa hành
   động cạnh từ khoá: `gate.json › prompt.act`, một mẫu dò nội dung lời gọi công cụ của chính agent — lệnh Bash hay PowerShell,
   hoặc đường dẫn (dòng đầu) và nội dung của Write hay Edit, hoặc mẫu Grep/Glob. Lời gọi khớp cửa của một luật và làm nhiều hơn là xem
   thì bị giữ tới khi luật đó được đọc trọn kể từ lần nén ngữ cảnh gần nhất (`Rule_Gate_59_ReadFirst` Do 6); lời gọi đầu tiên khớp cửa
   của một skill thì bị dừng một lần trong phiên kèm đường dẫn của skill, gọi lại đúng lệnh thì qua. Mẫu nêu chính việc làm, không nêu
   một chữ nói về nó: mỗi lần khớp tốn một lần đọc. Cửa này cần ca mẫu dạng lời gọi công cụ cả hai
   chiều (`{"tool_name": "Edit", "tool_input": {"file_path": …, "new_string": …}}`).
- Luật mà vi phạm là không đảo được (bí mật vào commit · ghi đường cấm · push chưa xin) ⇒ phải có chốt máy; chữ một mình
  không đủ.

## 3. Dựng chốt

- Hook nằm trong folder luật: `hook.cjs`; luật nhận thêm luật khác ⇒ thêm `hook-<tên>.cjs`, `gate.json › hook` liệt kê đủ.
- Câu chặn nêu tên đầy đủ của luật, thứ vừa bắt được (file · dòng · lệnh) và Lối đúng nếu luật quy định cách viết.
- `gate.json` có ca chặn (`block`) và ca phải cho qua (`pass`: thứ trông giống mà đúng). Phá mã hook rồi chạy lại: ca chặn
  phải đỏ (`Rule_Gate_01_DoneMeansRun`).
- Chính hook lỗi ⇒ cho qua (fail-open).
- Loại trong tên (`Gate` · `Keys` · `Core`) phải khớp thứ `gate.json` thật sự làm; phép kiểm tên của HS báo khi lệch.

## 4. Khung hiến pháp mới

- Một khung = một loại bất biến nhiều sản phẩm cùng có. Folder `Cons_Gate_<NN>_<Tên>/`: file luật (`frame: true`, "repo
  phải khai …", ví dụ đã viết) · `Cons.md` mẫu (`status: template`, chỗ trống `<…>`, lối `n/a`) · `gate.json` `{"gate": "conform"}`.
- Bất biến chỉ một sản phẩm có ⇒ không làm khung; để repo viết điều riêng.

## 5. Điều phủ cả một tập ⇒ sổ đăng ký + cổng

- Điều hiến pháp đòi MỌI phần tử của một tập cùng có một thứ ("mọi loại bất thường phải giữ được bằng chứng", "mọi endpoint
  phải qua guard") ⇒ chữ một mình không giữ được: phần tử mới sinh ra mà không ai nhớ điều đó.
- Dựng một sổ máy đọc được (`register.json`) đặt trong skill riêng của repo (`Skill_Own_<Tên>`, `Skill_Frame_Own`): mỗi phần
  tử một mục, khai nghĩa vụ được giữ ở đâu, kèm `why` một câu.
- Cổng của repo so hai chiều: tập trong code (đọc từ nơi khai duy nhất, ví dụ một registry) == tập trong sổ; rồi soát từng mục
  — tên câu truy vấn có thật, hàm ghi được gọi ở đủ mọi đường sổ khai, hàm đọc có ở mọi lớp lưu.
- Tự kiểm bằng đột biến trên bản sao trong bộ nhớ (bỏ một mục · thêm một phần tử · gỡ một chỗ gọi · đổi một tên): mỗi đột
  biến phải làm cổng đỏ (`Rule_Gate_01_DoneMeansRun`). Build gọi cổng; điều hiến pháp nêu tên skill và cổng.
- Ví dụ: một app đối soát có điều "không để mất bất thường đã phát hiện" ⇒ sổ khai mỗi loại bất thường (11 loại) tính lại từ
  nguồn hay giữ trong nhật ký của app; cổng soát 11 = 11 và đỏ với 6 đột biến.

## 6. Cửa bị sót ⇒ cửa học ca đó, từ repo nào cũng được, một bước

- Cửa bị sót khi lời nhắc lẽ ra phải hiện mà không hiện: người dùng chỉ ra chỗ sót (hook khi đó thêm một dòng "Late door" nêu
  tên phần), một hook bắt được tác hại sau khi việc đã xảy ra, hoặc agent tự thấy mình vi phạm luật hay bỏ qua skill.
- Tìm lời gọi hay câu yêu cầu lẽ ra phải mở cửa, trong các lượt gần đây của chính phiên, rồi ghi lên HS:
  - một câu yêu cầu, kể lại bằng lời thường mà cửa phải bắt được, không chép đúng câu đã gõ (`Rule_Gate_27_HarnessLanguage`
    bước 4): `zemory gates learn <part> "<câu yêu cầu kể lại>"`;
  - một lệnh: `zemory gates learn <part> --act "<lệnh>"`;
  - một file được ghi: `zemory gates learn <part> --file <đường dẫn> "<nội dung đã ghi>"`.
- Cửa chưa bắt được ⇒ thêm `--keyword "<mẫu>"`; không có thì lệnh đề xuất từ và không ghi gì. Phần chưa có cửa hành động thì
  cần trước một ca phải cho qua: cùng lệnh đó kèm `--pass`.
- Lệnh tự chứng minh mọi ca mẫu của phần, từ chối tên riêng, e-mail, đường dẫn hồ sơ người dùng hay địa chỉ IP, ráp các set
  và commit phần đó cùng các set. Mọi repo nhận ở lượt `zemory sync` kế tiếp. Với một luật, lệnh tự mở một thư mục riêng và tự nộp ca đó
  (§7); thư trả lời tới sau.
- Câu có tên thật thì viết lại bằng tên chung trước khi ghi (`report_reader`, `dw-server`, `Dept_XY`).
- Một skill không bật với một yêu cầu ⇒ ngoài ca từ khoá, thêm yêu cầu đó thành một ca eval trong `tests/<ca>/` của chính
  skill (`prompt.md` + `graders/skill_fired.md`, bộ chấm `tool_used: Skill` với `min: 1`; yêu cầu skill phải để yên thì
  `min: 0, max: 0`; khuôn: `Skill_Dev_Debug/tests/`). Chạy `claude plugin eval <thư mục của skill>/Claude/<tên-host> --eval-dir tests --no-publish --runs 1`
  trước và sau khi sửa: trước đỏ, sau xanh. Mỗi ca là một lượt agent tốn tiền, nên cổng test không chạy chúng.

## 7. Sửa một phần trên HS và đưa xuống các repo (`Rule_Gate_83_HarnessFromStore` bước 3a)

Khi người dùng đã duyệt thay đổi, phiên mà `Rule_Gate_83_HarnessFromStore` bước 7 chỉ ra làm việc đó.

Luật kèm hook của nó, hiến pháp hay mã canh giữ thì đi qua cổng chấm (`Rule_Gate_79_HarnessEdit` mục 6, 7), từ repo nào cũng được:
1. `zemory gates open <việc>` cho một thư mục trên nhánh `law/<việc>` trong bản clone zemory. Một việc mang đúng một quyết định của
   người dùng, cùng mọi phần của nó. Thay đổi điều luật đòi hỏi không bao giờ đi chung với việc dịch, dọn chữ hay dời chữ: nó có
   một việc riêng;
2. sửa ở đó, nâng từng `version`, thêm các ca chứng minh. Rồi, ngay trong thư mục đó: dựng mã
   (`node ../../../node_modules/typescript/bin/tsc -p .`), dựng lại các bộ từ HS (`node dist/cli.js store assemble`) và commit, nêu
   rõ đường dẫn: sync giữ lại bộ nào mang một phần chưa commit, nên các bài kiểm của nó đỏ khi chưa commit. Rồi chạy đúng những
   gì máy sẽ chạy (`node --test backend/test/<file>`; cách chọn là `testsFor` trong
   `backend/src/modules/review/machine-checks.ts`): mọi file bài kiểm có nêu tên một phần hay một module mà việc đụng tới và, với
   luật hay mã canh giữ, các file bài kiểm của HS, của các bộ và của luật, với mã canh giữ thì thêm các file của guard. Bài kiểm
   không nằm trong git: lúc nộp máy lấy chúng từ thư mục. Bài nào đỏ thì sửa trước khi nộp, không đợi thư. Luật đang chạy không
   đổi;
3. trước khi nộp, tìm lời người dùng cho từng phần đổi nghĩa vụ: trong phiên này, và trong các phiên khác của họ bằng
   `zemory memory search "<tên phần, hoặc chủ đề của nó>" --all`. Phần không có lời như vậy ⇒ gỡ khỏi việc, hoặc đưa cho người
   dùng trước;
4. xong cả việc ⇒ `zemory gates submit <việc> --what "<một dòng, bằng tiếng của người dùng>"`, một lần, mỗi lời tìm được một
   `--words`: `--words "<nguyên văn lời họ>"` khi gõ ở phiên này, `--words "<tên phiên>: <nguyên văn lời họ>"` khi gõ ở phiên
   khác. Máy tự đọc phiên này và tự tra trong Global Memory những gì họ đã gõ về từng phần; lời nộp kèm thì luôn nằm trước mắt
   người chấm. Từ đó tới lúc có thư, không đổi nhánh và không đổi các bài kiểm của nó: việc đã bị đổi thì bị trả về không đọc;
5. làm việc khác, trả lời tới bằng thư. Đạt ⇒ app đã gộp, dựng lại các bộ và đưa các repo lên: không còn gì phải làm. Không đạt ⇒
   thư nêu phép kiểm đang đỏ, hoặc phần và câu của từng chỗ không đạt: sửa chỗ đó trong cùng thư mục, commit, nộp lại. Thư nói thay đổi làm quá lời họ ⇒
   tìm lại lời của họ trước (bước 3): tìm thấy ⇒ nộp lại chính việc đó kèm các lời ấy; không có ⇒ gỡ câu đó ra, hoặc hỏi. Bị trả
   vì nhánh chính đổi ⇒ lượt đó không tính: chạy `git merge main` trong thư mục, xử chỗ hai bên cùng sửa, commit, nộp lại; chỗ
   trùng chỉ nằm ở bản do máy sinh từ HS thì app tự xử. Đạt nhưng người chấm chưa đủ chắc ⇒ thư mang đúng một câu hỏi: đưa ngay
   nguyên văn câu đó cho người dùng ở dòng cuối câu trả lời, họ đáp rồi thì chạy `zemory gates answer <mã>`: đồng ý thì gộp,
   không thì để riêng;
6. `zemory gates reviews` liệt kê bản nào đã nộp, vì sao đạt hay không; `zemory gates close <việc>` bỏ một việc;
   `zemory gates undo <mã> --words "<lời họ>"` gỡ một thay đổi đã gộp khi người dùng muốn bỏ.

Phần khác (skill, slot, khung thư mục), phiên đó:
1. sửa phần đó trên HS (`docs_template/_Store` trong bản clone zemory) và nâng `version`;
2. chạy `zemory impact <part>` để liệt mọi repo mang nó;
3. commit phần đó trong repo zemory, chỉ nêu các đường dẫn của mình (`git commit --only <paths>`): nhiều phiên cùng ghi HS một lúc,
   và sync giữ lại mọi bộ mang một phần chưa commit — nó không dựng lại bộ đó, không ghi repo dùng nó, và nêu các đường dẫn nó
   đang chờ;
4. chạy `zemory sync` trong repo của mình: nó dựng lại mọi thư mục bộ đã tụt sau HS, rồi đưa repo lên; commit các thư mục bộ nó
   dựng lại, chỉ nêu các đường dẫn đó;
5. chạy `zemory sync` trong mọi repo khác mà impact liệt kê, và nhắn các phiên đang mở ở đó (`Rule_Gate_89_MessageOnlyWithWork`).

## Thi hành luật
- `Rule_Gate_73_GateEveryRule` — classifying a law and building its machine check · phân loại luật và dựng chốt máy
- `Rule_Gate_79_HarnessEdit` — giving a law whose breach cannot be undone its machine check; handing a change of a law in whole (§7) · gắn chốt máy cho luật mà vi phạm không đảo được; nộp đủ một thay đổi của luật (§7)
- `Rule_Gate_85_ProposeChecked` — proposing a new part after the store was searched · đề xuất phần mới sau khi đã dò HS
- `Rule_Gate_103_LawSpecFirst` — the law spec read before touching a law · quy cách luật đọc trước khi đụng vào luật
- `Rule_Gate_27_HarnessLanguage` — the five-parts format of a law and how a newcomer reads it (§0) · khuôn năm phần của luật và cách người mới đọc
- `Rule_Gate_83_HarnessFromStore` — changing a part on HS and carrying it to the repos (§7) · đổi một phần trên HS và đưa về các repo
