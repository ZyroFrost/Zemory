---
version: 42
lang: vi
---

# session-close — chốt phiên / ghi sổ

> Kích hoạt (luật cứng, `Rule_Gate_11_VerifyClaims`): có yêu cầu "note lại" · "docs lại" · "ghi sổ" ·
> "chốt phiên" · "sắp hết context / đổi session / mở phiên mới" — hoặc bất kỳ cách nói nào mang
> nghĩa **kết sổ phiên này để phiên sau đọc tiếp** — hoặc hook Stop báo phiên đã tới ngưỡng chốt (mục Phiên cạn tự bàn
> giao).

## Trước MỌI lần đóng — ghi sổ trước, và không đóng khi đang giữ việc của repo khác

- **Mọi lần đóng, lúc nào cũng vậy, xong việc hay chưa** (người dùng 25/11: "đóng case hay đóng phiên đều phải docs lại thời điểm lúc
  đó, dù session chưa hết cũng phải docs trước khi đóng"): phiên sắp bị đóng — người tắt cửa sổ, phiên đã mở nó dừng nó (skill
  `session-launch` Bước 8), đổi phiên — và case sắp đóng (skill `task-case`) ⇒ skill này chạy TRƯỚC, trên trạng thái lúc đó.
  Việc chưa xong ghi vào `04_TODO` dạng `[~]`: tới đâu, bước tiếp, file nằm đâu. Xong rồi mới dừng phiên hay đóng case.
- **Được phiên khác báo sắp đóng** (thư từ phiên đã mở nó) ⇒ chạy skill này, commit sổ, rồi trả lời phiên đó mã commit
  sổ và mọi việc của repo khác mà nó còn đang giữ.
- **Bị một phiên mới hơn của repo này thay** (người dùng mở phiên mới, hoặc phiên mới báo nó nhận việc) ⇒ chạy skill này trên trạng
  thái lúc đó, rồi dừng mọi vòng lặp, monitor, bộ chờ thư và lượt hẹn thức của phiên này, để thứ còn chạy chỉ báo về phiên mới; báo
  phiên mới những gì còn chạy và mỗi thứ đang được canh ở đâu. Bản thân việc đang chạy (job, unit, lượt nạp) không bị dừng — chỉ việc
  canh chuyển đi (`Skill_Harness_SessionOpen` bước 3 mục 3).
- **Đang giữ việc của repo khác** (việc nhận qua thư mà kết quả chưa gửi về; người dùng 25/11: "lỡ nó có đang nhận
  việc từ repo khác thì bạn ko dc đóng") ⇒ KHÔNG đóng: gửi kết quả, hoặc trạng thái và phần còn lại, cho phiên đã giao, và nói rõ
  với bên đòi đóng.
- **Được bảo docs ⇒ làm xong nốt việc đang dở, rồi ghi sổ, rồi nhắc người dùng đóng phiên** (người dùng 05/12: "t kiu docs nhièu
  lần rồi nhưng có việc m đéo biết tự ngưng tự nhắc t đóng ses nên quên quài" · "t kp kiu dừng khi docs, phải làm cho xong nốt việc
  rồi nhắc t"). Việc đang làm được làm tới cùng (có số đo), không mở thêm việc mới bên cạnh; rồi ghi sổ và commit; rồi báo cáo KẾT
  THÚC bằng một dòng nói với người dùng là đóng phiên được rồi, và thứ gì còn chạy sẽ dừng khi đóng. Không bao giờ dừng nửa chừng vì
  chữ "docs", và không bao giờ làm tiếp việc khác sau khi ghi sổ mà không nói dòng đó.
- **Mỗi lần ghi sổ đều rà cả phiên và đóng những gì phiên đã làm xong.** Chốt phiên, ghi sổ cho một case, một mục sổ viết giữa
  phiên: lần nào cũng đọc lại phiên từ tin nhắn đầu (transcript, hoặc `zemory memory digest`), liệt kê mọi việc phiên đã LÀM XONG,
  rồi với từng việc tìm các mục `04_TODO` mà nó giải quyết — ở mọi khối, cả khối bàn giao của các phiên trước — và đóng chúng ngay
  trong lượt đó (`[x]`; khối có mọi mục đã xong thành `## [x]`), rồi chạy `zemory archive`. Một mục `05_CHANGES` cho việc đã giải
  quyết một mục TODO mà mục đó vẫn mang `[ ]` hay `[~]` là lỗi của lần ghi sổ đó; phiên sau không bao giờ phải nhận lại.
- *Đo được: một khối bàn giao vẫn ghi việc của plan và một bước đo là còn mở, hai phiên sau các mục changelog đã làm xong cả hai;
  hai phiên ở giữa chỉ ghi mục của riêng mình và không đọc lại khối đó.*
- **Phiên mình mở chỉ là đã đóng khi đo thấy đã đóng** (người dùng 05/12: "t nói thì kiểm từ đầu đi"): cây tiến trình, bộ chờ thư VÀ
  cửa sổ terminal của nó. Diệt tiến trình vẫn để cửa sổ mở với dòng `[process exited with code 1]`; đóng cửa sổ đó theo tiêu đề rồi
  liệt kê lại mọi cửa sổ — còn một cửa sổ mang tên phiên là CHƯA đóng. Người dùng báo còn thứ gì mở ⇒ đo mọi cửa sổ và tiến trình
  trước, rồi mới trả lời.
- *Đo được 04/12: phiên system-manager diệt `Infrastructure_Claude_5-12-2026` và `Reconcile_Claude_5-12-2026` rồi báo đã đóng; hai
  cửa sổ của chúng đứng ở `process exited` từ chiều tới quá nửa đêm, tới khi người dùng nói lần thứ bốn, thứ năm.*
- *Đo được 25/11: phiên system-manager dừng ba phiên nó mở (CRM · Infrastructure · Harvest) ngay khi việc của chúng đã commit; không phiên nào
  kịp ghi mục `05_CHANGES`, và transcript của chúng không có trên đĩa (mỗi thư mục chỉ còn output của một hook), nên phiên sau
  của các repo đó chỉ còn `git log` để đọc.*

**TUYỆT ĐỐI không ghi docs theo trí nhớ tóm tắt.** Ghi theo tóm tắt = mất chi tiết, và cái mất luôn
là cái phiên sau cần nhất.

**Global Memory là NGUỒN THẬT của phiên — trí nhớ trong context thì KHÔNG.** Khi context bị tóm
tắt/trim, chi tiết phiên vẫn còn NGUYÊN trong episodic memory (DB); cái bạn "nhớ" trong context đã
bị lược. Đây là GỐC của "đổi session là sót/lệch". Nên **mọi lần ghi docs / audit / báo cáo — nhất
là khi ĐỔI SESSION — BẮT BUỘC dò Global Memory + đối chiếu code / deliverable / pipeline / file THẬT
để verify TRƯỚC khi khẳng định bất cứ điều gì.**

> **Không có `zemory` CLI** (không có Global Memory): đọc lại phiên hiện tại là nguồn duy nhất — càng
> phải ghi sớm, đừng để trôi. Các bước `zemory …` dưới đây thì làm tay đúng luật đi kèm.
- Trước khi ghi sổ, trả lời hết câu người dùng còn hỏi dở và báo phần đã xong, phần còn lại.

## Bước 0 — DÒ GLOBAL MEMORY + VERIFY (bắt buộc, KHÔNG skip, làm TRƯỚC Bước 1)

0. **`zemory memory scan` TRƯỚC `digest`** — phiên ĐANG CHẠY chưa nằm trong GM tới khi được scan;
   bỏ bước này thì `digest` trả thiếu/rỗng và phần đầu phiên đã bị nén khỏi context mất luôn. Scan
   xong GM vẫn thiếu ⇒ đọc thẳng transcript gốc của phiên (Claude Code:
   `~/.claude/projects/<repo>/<session>.jsonl`). *Đo được: bỏ bước này, một quyết định chốt giữa
   phiên rơi mất, sổ chỉ còn câu nói vài phút trước đó — câu đã bị chính quyết định kia thay.*
1. `zemory memory digest <session> --facts` + `zemory memory search "<chủ đề phiên>" [--all]` → dựng lại ĐẦY
   ĐỦ việc/đổi/quyết định/lỗi của phiên, kể cả đoạn đã trôi khỏi context. Bảng việc liệt kê, mỗi dòng kèm dòng transcript
   nó dựa vào: lời người dùng nguyên văn, thư, commit, file đã ghi, skill và lượt chạy nền; transcript chỉ mở ở những dòng
   bảng việc nêu, không bao giờ đọc cả.
2. **Verify từng mục sắp ghi vào docs với NGUỒN THẬT** = GM (điều đã thực sự làm/nói/quyết) +
   code / deliverable / measure / pipeline / file THẬT (đọc lại dòng/chỗ liên quan). Chỉ mục SỐNG
   SÓT verify mới được ghi; claim chưa verify = KHÔNG ghi.
3. **SOÁT `04_TODO` = ĐO LẠI, KHÔNG đọc rồi chép** (`Rule_Gate_11_VerifyClaims`, luật áp **MỌI LÚC** — chốt
   phiên chỉ là một trường hợp; kích hoạt cả khi giữa chừng có câu *"check todo"* · *"còn gì chưa
   làm"*): mỗi mục là một **KHẲNG ĐỊNH VỀ TRẠNG THÁI**, mà khẳng định phải truy được về nguồn kiểm
   được — file `.md` là nguồn của NỘI DUNG, **không phải nguồn của sự thật**. **BA NGUỒN, chạy ĐỦ
   CẢ BA cho MỌI mục được đo — lúc chốt phiên là mọi mục phiên này đụng tới hay làm xong và mọi mục của khối bàn giao mới nhất
   (3b); được bảo soát todo là mọi mục được hỏi — không chọn nguồn theo loại mục**:
   ① **mã / nguồn** (grep/đếm · mở file/số liệu ra đếm) ·
   ② **Global Memory / lịch sử quyết định** (`memory search --all`, lọc tin vai `user` — quyết định
   hay nằm ở phiên khác, thậm chí **repo khác**; không có CLI thì đọc `archive/`) ·
   ③ **chạy thật** (gọi endpoint · truy nguồn sống · mở app nhìn · đọc log tiến trình đang chạy ·
   mở chính bản giao nhìn tận mắt · làm mới dữ liệu rồi đối chiếu số).
   Chỉ khi **cả ba khớp** mới kết luận; lệch ⇒ **cái mới hơn thắng** (lời chốt CÓ HẠN DÙNG, có thể bị
   chính việc làm sau đó supersede). Nguồn nào không chạm được ⇒ ghi "chưa xác minh được" kèm nguồn
   đã thử, KHÔNG mặc định "chưa làm", KHÔNG lấy 2 nguồn còn lại làm đủ. **Mục quá 7 ngày không ai đụng
   = NGHI NGỜ.** **Hỏi lại một việc đã chốt là LỖI**, không phải cẩn thận. *Đo được: soát 58 mục ra
   11 sai (~19%)* — mục đã build vẫn mang `[ ]`, mục agent tự bịa vì thấy triệu chứng rồi phán nguyên nhân.
3b. **ĐÓNG NHỮNG GÌ PHIÊN ĐÃ LÀM XONG Ở MỌI KHỐI, KHÔNG CHỈ KHỐI MỚI NHẤT.** Mỗi việc trên bảng việc được
   đối chiếu với các mục nó giải quyết, dù nằm ở đâu — cả khối bàn giao của các phiên trước ("▶ PHIÊN SAU ĐỌC TRƯỚC…") và
   khối cũ nhiều tuần (`05_CHANGES` + `archive/05_CHANGES` qua `zemory changelog search`, GM qua
   `zemory memory search --all`, lọc tin vai `user`). Xong ⇒ **đánh dấu ĐÚNG DẠNG máy nhặt** (Bước 3); cả khối xong ⇒ sửa tiêu đề thành
   `## [x] …`. Khối bàn giao của phiên trước: phiên NHẬN nó soát xong thì ĐÓNG — mục còn mở nhấc sang
   khối bàn giao MỚI, khối cũ thành `## [x]` (làm tay: dời vào archive) — không để khối bàn giao chồng
   lên nhau. Đo lại mọi mục của cả sổ chỉ khi người dùng yêu cầu hoặc khi audit (`Skill_Harness_Audit`). *Đo được: một
   sổ 1.328 dòng mang hơn 10 khối bàn giao chưa ai đóng; một lần chốt đo lại mọi mục của một sổ dài mất gần một giờ.*
4. **Áp CẢ cho audit / báo cáo lỗi:** mỗi finding phải đối chiếu code/file THẬT + GM trước khi gọi là
   "lỗi thật" — phần lớn false-positive đến từ đọc code thiếu ngữ cảnh hoặc không biết quyết định
   lịch sử. Bẫy điển hình: tên file cũ trong entry changelog CŨ là **BẢN GHI LỊCH SỬ**, KHÔNG phải
   link gãy cần sửa (sửa = vi phạm luật supersede); chuỗi tiếng Anh (ngôn ngữ gốc) có thể là **thuật
   ngữ kỹ thuật GIỮ NGUYÊN**, KHÔNG phải leak i18n; số liệu trong report cũ có thể là snapshot
   đúng-tại-thời-điểm. KHÔNG tin kết quả subagent chưa tự kiểm lại.

## Bước 1 — ĐỌC LẠI ĐỦ các nguồn TRƯỚC khi ghi

1. **FULL phiên hiện tại** — từ ĐẦU hội thoại, kể cả đoạn đã bị tóm tắt/trôi khỏi context: bảng việc
   (`zemory memory digest <session> --facts`) và các dòng transcript nó nêu, không bao giờ đọc cả transcript; `memory search`
   cho thứ bảng việc không có. Rút ra: đã LÀM gì · đã ĐỔI gì · QUYẾT ĐỊNH gì · còn DỞ gì · phát hiện LỖI gì chưa sửa.
2. **FULL `docs/plan/*`** — mọi file, để biết việc vừa làm có đụng/lệch spec nào không (định nghĩa
   metric thì soi khung HP `Cons_Gate_12_SourceOfTruth`, mục Định nghĩa).
3. **FULL `docs/agent/*`** — `01_LAW/_Cons` · `01_LAW/_Rule` · `02_STRUCTURE` · `03_SKILLS` ·
   `04_TODO` · `05_CHANGES`, để biết chỗ nào phải cập nhật và không ghi trùng cái đã có.
4. **FULL spec của MỌI case/task đã đụng trong phiên** (vd `tasks/<case>/spec.md`) — cả thân lẫn khối
   khai báo đầu file (`status` · `updated` · `evidence` · `run_at`…). Quyết định riêng của một case
   sống ở đó, KHÔNG ở `docs/plan`. *Đo được: bỏ qua file này ⇒ spec còn ghi "chưa dựng pipeline" sau
   khi pipeline đã chạy, giữ bảng lịch đã huỷ, ghi sai máy chạy.*

## Bước 2 — định tuyến từng thứ về đúng file, KHÔNG BỎ SÓT

| Thứ phát sinh trong phiên | Ghi vào |
|---|---|
| Việc đã xong / đã sửa code / sản phẩm (deliverable · measure · pipeline) đã sửa | `05_CHANGES.md` (sau khi được duyệt) **và xoá khỏi** `04_TODO.md` |
| Việc còn dở (ĐANG làm, đã báo) | `04_TODO.md` — nêu rõ `[~]`, **đã tới đâu, bước kế tiếp là gì** |
| Việc PHÁT SINH / ý cho phiên sau | **BÁO trong phiên, hỏi trước khi ghi** — cửa vào ở `Rule_Gate_38_TodoDoor`. Không gật ⇒ không có dòng nào |
| Thiết kế / quyết định thay đổi (gồm định nghĩa metric) | `docs/plan/NN_*.md` · định nghĩa metric → khung HP `Cons_Gate_12_SourceOfTruth` mục Định nghĩa, cách tính → skill riêng `Skill_Own_<Tên>` (+ supersede ở changelog nếu đảo quyết định cũ) |
| Quyết định / trạng thái của MỘT case | spec của case đó (vd `tasks/<case>/spec.md`) — thân + khối khai báo (`updated` đổi cùng lượt); câu cũ bị thay thì sửa/gạch, KHÔNG để hai câu ngược nhau cùng sống |
| Luật / bất biến riêng phát sinh | **HỎI ngay trong phiên**, gật thì ghi thẳng vào đúng nhà (`01`/`02`) — KHÔNG tự sửa `01_LAW/_Cons/`, và KHÔNG đậu vào `04_TODO` chờ duyệt |

**Chuẩn "không bỏ sót":** mọi việc ĐÃ LÀM trong phiên phải tìm được ở `05_CHANGES` **hoặc**
`04_TODO` — không việc nào chỉ nằm trong đầu rồi mất theo phiên. Chẩn đoán sai · đường cụt · thứ đã
thử mà không xong **cũng phải ghi** (để phiên sau khỏi đâm lại chỗ đó): gộp vào **entry CHANGES của
chính việc đó** (một hai dòng "đã loại X vì Y"), KHÔNG đẻ mục `04_TODO` riêng. *"Không bỏ sót" nói về
việc ĐÃ LÀM — nó KHÔNG phải giấy phép ghi mọi thứ nghĩ ra vào sổ; cửa vào của sổ ở
`Rule_Gate_38_TodoDoor`.*

## Bước 2b — format changelog

- Mới nhất ở **trên cùng**, ngay sau header. Format: `## [YYYY-MM-DD] — tiêu đề`.
- **Đảo một quyết định cũ?** Entry mở đầu bằng
  `> 🔄 **Supersede:** thay [YYYY-MM-DDx] — "[đề mục]" — [lý do].`
  Mệnh đề đó phải nêu **ĐÚNG khoá ngày của entry bị thay** (ngày + chữ cái hậu tố, y như trong heading
  của nó) — máy chỉ nối được khi có khoá đó, và nối rồi thì ai tra trúng entry CŨ mới thấy nhãn
  “⚠ ĐÃ BỊ THAY”. Viết trống ngày ⇒ quyết định chết vẫn hiện như đang sống (`Docs_005_Agent`).
  Ngày trần khi hôm đó có nhiều entry ⇒ **bị bỏ qua**, không đoán. **Không sửa/xoá entry cũ.**
- **Entry NGẮN — trần ~30 dòng (luật, không phải gợi ý).** Một entry chỉ cần ba thứ: **đổi gì · vì
  sao · số đo**. Chi tiết thiết kế → `docs/plan/`; tường thuật quá trình → bỏ. *Lý do là số học: vùng
  active chỉ ~180 dòng, bốn entry 50 dòng là chiếm trọn, tức viết dài làm chính cơ chế archive thành
  vô nghĩa.*

## Bước 3 — TỰ DỌN hai file sổ (bắt buộc, đừng chờ ai nhớ gõ lệnh)

Hai file sổ **lớn dần mãi**, mà chuẩn bắt đọc `04_TODO` ở đầu mỗi phiên. Không dọn thì mỗi phiên phải
nạp lại toàn bộ lịch sử — càng dùng lâu càng tốn, tới lúc không còn chỗ cho việc thật.

Chạy `zemory archive` ngay sau khi ghi. Nó làm hai việc KHÁC NHAU, đúng bản chất từng file — đừng
áp chung một ngưỡng:

- **`04_TODO.md` — KHÔNG có ngưỡng.** Mọi mục đã xong — dấu `[x]` **hoặc** `✅`, `archive` nhận cả
  hai (bản chỉ-biết-`[x]` từng làm lệnh **chưa bao giờ nhặt được mục nào** ở repo viết `✅`, trong
  khi sổ phình tới 2.327 dòng và lệnh báo *"nothing to do"* mỗi lần) — chuyển sang
  `docs/archive/04_TODO.md` ngay, vì một mục đã xong là **đặt sai chỗ kể từ giây nó xong** —
  không liên quan file dài hay ngắn. (Đo được: gác bằng ngưỡng kích thước là lý do 107 mục đã xong nằm
  lại chiếm **46%** một file vốn được nạp MỌI phiên.) Mục còn mở `[ ]`/`[~]` giữ nguyên toàn bộ.
  **Dạng dấu máy dời (zemory ≥ 3.6.0):** dòng `- [x]` · `- ✅` · `N. [x]`, và khối có tiêu đề `## [x]`
  (dời NGUYÊN khối tới tiêu đề cùng cấp kế tiếp). `✅` trên mục đánh số / tiêu đề, và khối đóng mà bên
  trong còn `[ ]`/`[~]`, thì máy CHỈ BÁO (danh sách *"NOT moved"*), không dời — `✅` hay được dùng để
  trang trí khối còn nợ. Đọc từng dòng báo: xong thật thì đổi sang `[x]` rồi chạy lại. Viết "xong"
  kiểu khác (gạch `~~…~~`, chữ XONG trong đoạn văn) thì máy KHÔNG thấy. **Đối số:** số mục vừa đóng ở
  Bước 0.3b phải bằng số `archive` báo dời; danh sách báo phải về 0 và số khối bàn giao `archive` đếm
  phải về 1 (chỉ khối của phiên này) — lệch ⇒ sửa dấu/đóng khối rồi chạy lại; KHÔNG coi "nothing to
  do" là sạch.
- **`05_CHANGES.md` — có trần.** Entry **cũ nhất** chuyển sang `archive/05_CHANGES.md`, giữ bản mới
  nhất tại chỗ. Ngưỡng khai trong `docs/.harness.json` (`thresholds.changes_lines`/`changes_keep`).

**Chép NGUYÊN VĂN, KHÔNG tóm tắt** — tầng archive là để TRA LẠI, không phải để nén; cả hai tầng được
reindex nên mục vừa chuyển tra được ngay (`zemory changelog search` · `zemory memory search`).

**Không chạy được `zemory`?** Làm tay đúng hai luật trên, đích `docs/archive/<tên file>.md`
(tạo nếu chưa có), rồi báo đã chuyển bao nhiêu mục:

- `04_TODO.md` — KHÔNG chờ ngưỡng nào. Mục xong dời NGUYÊN VĂN sang archive ngay; dọn cả mục **đã
  huỷ / hoãn vô hạn** + ghi chú cũ; mục còn mở giữ **toàn bộ**. File vẫn to vì quá nhiều việc đang mở
  ⇒ **BÁO để cắt phạm vi**, KHÔNG tự xoá việc.
- `05_CHANGES.md` — trần theo **KÍCH THƯỚC, không phải số dòng.** Đếm bằng `wc -c`; vượt **40.000 ký
  tự** (~10k token) thì chuyển các entry **cũ nhất** đi, giữ lại ~**25.000 ký tự** mới nhất. *Vì sao
  không đếm dòng: dòng ở sổ dày mỏng rất khác nhau (đo được 20–34 token/dòng) nên "300 dòng" có thể là
  6k hay 10k token — đếm dòng là đo sai thứ.*

## Bước 3b — DỌN NHỮNG GÌ PHIÊN BỎ LẠI (bắt buộc; luật `01_LAW/_Rule` *".gitignore là GIẤU, không phải DỌN"*)

Chốt phiên là chỗ DUY NHẤT chắc chắn chạy cuối phiên, nên phép dọn đặt ở đây. Agent để rác ra xa ngoài repo: script trong thư
mục nháp, thư mục tạm tạo trên ổ dữ liệu, bản sao lưu chụp trước khi sửa, cờ duyệt, tiến trình đã mở, chỗ sửa ở repo khác.
*Đo 28/10 trong một phiên: một thư mục tạm ở cấp workspace, một file compose override và hai bản sao lưu phiên nằm ngoài repo,
thư mục nháp chạm trần hai lần, hai cờ đã dùng sót ở repo khác, một lượt cổng tự chạy lại ở nền, 44 chỗ sửa chưa commit ở 17 repo
khác — phép quét ba mục cũ không thấy cái nào.*

**Chạy `zemory tidy` trước.** Lệnh đo đủ 14 dòng dưới đây (① tới ⑫ từ transcript của phiên, ⑬ ⑭ từ đĩa) và in
số của từng dòng;
`zemory tidy --apply` xoá phần chắc chắn an toàn — thư mục nháp của phiên, cờ duyệt của repo này, khoá cũ quá 15 phút, và rác
chính phiên tạo trong repo (`_scratch_*` · `.tmp*` · `*.bak` · `*.orig` · `*.rej`). Các dòng còn lại tự xử lý theo bảng. Bảng
cũng là đường làm tay khi không có `zemory`.

**Biết thứ nào là của phiên:** dựa vào chính bản ghi của phiên, không đoán theo tên file. Liệt kê các đường phiên đã ghi hay tạo:
transcript của phiên (`~/.claude/projects/<repo>/<session>.jsonl`: mọi Write · Edit · `New-Item` · `mkdir` · `Copy-Item` · đích
của `tar`/`cp`, và mọi tác vụ `run_in_background`) hoặc `zemory memory digest <session>`. Đường do phiên tạo thì phiên dọn; thứ
khác trông như rác thì BÁO, không xoá theo phỏng đoán.

Chạy đủ mọi dòng, in số của từng dòng — **0 là một kết quả, im lặng thì không**:

| # | Thứ gì | Đo thế nào | Rồi làm gì |
|---|---|---|---|
| ① | file lạ trong repo | untracked ngoài các đường gitignore hợp lệ (`data/` · `exports/` · két bí mật); mọi `_scratch_*` · `.tmp*` · `*.bak` · `*.orig` · `*.rej` ở bất kỳ đâu | của phiên ⇒ xoá; trông như sản phẩm ⇒ hỏi |
| ② | thư mục nháp của phiên | `<tmp>/claude/<repo>/<session>/scratchpad`: đếm và liệt kê | xoá mọi thứ đã dùng xong; file giữ lại ghi một dòng vì sao (`Rule_Gate_04_ScratchFiles`) |
| ③ | thứ phiên tạo NGOÀI repo | các đường trong transcript nằm ngoài repo (thư mục tạm · compose override · bản chép · file tải về) mà còn tồn tại | xoá; cái đang giữ bản sao lưu mà phép nghiệm thu còn cần (phiên chưa mở lại, bản đối chiếu) thì giữ và nêu tên trong báo cáo kèm điều kiện để xoá |
| ④ | bản sao lưu chụp trước khi sửa | các bản `*.tar` · `*.zip` · `*.bak` phiên tạo (sao lưu file phiên khi dời repo, file chép trước khi vá) | nghiệm thu đã qua ⇒ xoá; chưa ⇒ giữ và nêu tên |
| ⑤ | cờ duyệt | `docs/.harness-state/.allow-*` ở repo này và ở mọi repo phiên đã ghi vào | xoá mọi cờ đã dùng hoặc hết hạn (`conform` báo là `dead-flag`) |
| ⑥ | tiến trình và tác vụ nền | mọi tác vụ `run_in_background` và monitor phiên mở · dev server · lượt test · container chạy một lần (`docker ps -a`) · phiên nó mở ở repo khác (skill `session-launch`) | dừng cái đã xong; cái còn cần thì nêu tên và nó đang chờ gì; phiên nó mở chỉ đóng sau khi phiên đó đã ghi sổ (mục *Trước MỌI lần đóng*) |
| ⑦ | chỗ sửa còn ở repo khác | `git status --short` ở mọi repo phiên đã ghi vào | file của chính phiên ⇒ commit ở đó bằng `--only <đường>` sau khi kiểm diff chỉ chứa chỗ sửa của phiên; lẫn với việc của repo đó ⇒ báo phiên của repo đó |
| ⑧ | rác git | nhánh · stash · worktree phiên tạo (`git branch` · `git stash list` · `git worktree list`) | đã gộp hay bỏ ⇒ gỡ; còn việc trên đó ⇒ nêu tên |
| ⑨ | khoá cũ | `.harness-state/*.lock` (sync · assemble) mà tiến trình đã mất | xoá (khoá của tiến trình còn sống thì giữ) |
| ⑩ | ghi vào ổ bị cấm | các đường trong transcript nằm trên ổ mà luật của máy cấm ghi (ví dụ `C:` khi chỉ được ghi ổ dữ liệu) | dời hoặc xoá; báo từng chỗ |
| ⑪ | thư mục gitignore phình | dung lượng từng thư mục dữ liệu; vượt ngưỡng repo tự đặt (gợi ý **2 GB**) | BÁO kèm 3 thư mục con to nhất — *đo thật: 3 GB (một venv 13.830 file + một `.rar` 1,34 GB trùng folder cạnh nó) dưới đường đã gitignore, không cổng nào thấy* |
| ⑫ | file thực thi ở gốc repo | `.cmd` · `.sh` · `.bat` ở gốc | sai chuẩn ⇒ vào `bin/` (`02_STRUCTURE` mục *Gốc repo sạch*) — *đo thật: cơ chế launcher để lại 5 file rỗng 0 byte ở gốc, 2 file lọt vào git* |
| ⑬ | nháp của công cụ trong thư mục temp của hệ thống | thư mục `_scratch_*` trong temp cũ hơn một ngày: không transcript nào nêu chúng, nên ② ③ không thấy | `--apply` xoá — *đo 13/11 ở một máy làm việc: 1.538 thư mục, 59 GB, ổ C: còn dưới 1% trong khi mọi dòng đều đọc 0* |
| ⑭ | dữ liệu của task VM còn trên máy làm việc | `zemory conform` › `vm-task-local-data`: `data/<task>/01_raw` · `03_output` còn thứ khác ngoài `_SharePoint*.url` và `reference/`, hoặc `02_processing` còn bất cứ gì (`Skill_Task_VmAutomation`) | dời kết quả tới nơi skill quy định (SharePoint, VM) và xoá nháp của lần chạy thử; `--apply` không bao giờ xoá — *đo 07/12 ở một repo phòng: hai task VM chạy tay để lại kết quả và đầu vào trên máy, validate xanh và phiên đóng như sạch* |

Không bao giờ xoá: dữ liệu người yêu cầu tạo hay tải về · việc chưa commit của chính repo đó · thứ phiên không tạo — những thứ đó chỉ báo.
Xoá ngoài repo vẫn cần cờ duyệt của `Rule_Gate_44_RepoScope`.

Gợi ý lệnh (Windows PowerShell — đổi theo repo):
```
git status --porcelain | Select-String '^\?\?'                                   # ① file lạ
Get-ChildItem -Recurse -File -Include '_scratch_*','.tmp*','*.bak','*.orig','*.rej' # ① sót lại
Get-ChildItem "$env:TEMP\claude\<repo>\<session>\scratchpad"                      # ② thư mục nháp
Get-ChildItem -Recurse -Force -Filter '.allow-*' docs                             # ⑤ cờ
docker ps -a --filter "status=exited"                                             # ⑥ container chạy một lần
git branch; git stash list; git worktree list                                     # ⑧ rác git
Get-ChildItem data -Directory | ForEach-Object { '{0,8:N0} MB  {1}' -f ((Get-ChildItem $_ -Recurse -File | Measure-Object Length -Sum).Sum/1MB), $_.Name }  # ⑪
Get-ChildItem -File | Where-Object Extension -in '.cmd','.bat','.sh'              # ⑫ gốc
```
Báo cáo nêu từng dòng kèm số và việc đã làm: `② nháp 5 → 0 · ③ ngoài repo xoá 2, giữ 1 (bản sao lưu tới khi mở lại phiên) ·
⑦ 17 repo đã commit (--only) · …`.

## Bước cuối

**Cây làm việc kết thúc sạch, không hỏi** — lệnh chốt phiên chính là phê duyệt:
- commit việc của phiên; phần harness `zemory sync` để lại chưa commit thì commit riêng một commit;
- xoá rác: file theme Power BI Desktop tự thêm khi Save (file mới dưới `StaticResources/SharedResources/BaseThemes/`,
  `BuiltInThemes/`) mà không `report.json` nào trỏ tới (grep trước), cờ đã dùng, file tạm của chính phiên;
- trước khi add một file chưa track, soát nó không chứa bí mật.

Rồi `zemory validate` (đọc file trực tiếp — xanh mới coi là chốt xong; nó không đọc `data/`, nên dòng ⑭ của
`zemory tidy` cũng phải bằng 0) → BÁO CÁO. **Không tự `git push`**
(`Rule_Gate_50_Git`). Bản báo liệt kê những gì còn chạy, mỗi thứ kèm chỗ đang canh (unit · job · log · phiên nó đã mở): phiên sau
nhận canh từ danh sách đó (`Skill_Harness_SessionOpen` bước 3 mục 3).

## Phiên cạn tự bàn giao (`zemory next`)

Người dùng không bao giờ phải tự tay mở hay đóng phiên: phiên cạn tự /clear ngay trong cửa sổ của nó rồi bắt đầu lại từ khối
bàn giao.
- Các bước máy của skill này (quét ở Bước 0, dời sổ và commit ở Bước 3, dọn ở Bước 3b, validate và cây sạch ở Bước cuối) được kê
  trong `flow.json` nằm cạnh skill; `zemory next` chạy đúng các bước đó, y như chạy tay. Sửa skill thì sửa cùng `flow.json`: chữ
  của skill nêu một lệnh `zemory` mà flow không chạy cũng không để cho agent, hoặc flow có bước mà chữ không nêu, thì `zemory next`
  từ chối và nêu chỗ lệch.
- Qua ngưỡng chốt — phần trăm cài đặt của điểm nén thật của model, chừa 80k token cho việc chốt — hook Stop bảo phiên chốt: làm
  nốt việc đang dở, chạy skill này, rồi `zemory next`. Nó nói một lần mỗi chuỗi dừng và nhắc lại sau 20 phút khi phiên còn nợ
  việc chốt (cả khi lần nén tới trước), không bao giờ nói vào lượt kết thúc bằng câu hỏi cho người dùng; lời người dùng dừng
  được nó.
- Không bao giờ cắt ngang việc: việc đang làm được làm tới cùng và đo xong trước khi ghi sổ, không mở thêm việc mới bên cạnh; lượt
  chạy của chính phiên còn sống thì chờ nó xong. Chỉ việc đang chờ thứ ngoài phiên (người dùng, repo khác, lượt chạy theo lịch)
  mới ghi `[~]` kèm nó đang chờ gì và bước tiếp theo. `zemory next` từ chối khi còn lượt chạy có wrapper của phiên này đang sống.
- Sau bản báo cáo, chạy `zemory next --check`. Lệnh cho biết phiên này đã cạn chưa (đã nén và đã chốt phiên từ đó, hoặc context
  tới ngưỡng chốt), chốt phiên đã đủ chưa (skill này đã chạy sau lần nén cuối, cây sạch) và repo còn phiên nào khác đang sống không.
- Cạn và đủ ⇒ chạy ngay `zemory next --next "<mục mở đầu tiên>"`, không hỏi, rồi kết thúc lượt bằng một dòng, không gọi thêm công
  cụ nào. Lệnh để lại một tác vụ ẩn chạy một lần: chờ lượt kết thúc, gõ `/clear` vào ô nhập của chính phiên này rồi gõ tin đầu
  ("làm tiếp …" chỉ tới khối bàn giao): vẫn cửa sổ đó, vẫn chỗ đó, một cuộc trò chuyện mới chạy `harness-session-open`. Kết quả ghi
  vào `docs/.harness-state/next.log`.
- Việc repo khác giao sang (skill `session-launch`) được ghi vào `04_TODO.md` trước khi đóng, để phiên sau khi /clear làm; bản báo
  nêu địa chỉ phải báo kết quả về.
- Lệnh từ chối ⇒ làm đúng điều nó nêu (chốt nốt, commit) rồi chạy lại. Repo còn phiên khác đang sống ⇒ không bao giờ mở phiên thứ
  hai: việc gửi cho phiên đó bằng thư (`Skill_Harness_Message`).
- Chưa cạn ⇒ phiên làm tiếp.

## Bảng soát tài liệu đi cùng thay đổi (`Rule_Gate_34_DocsFollowChange`)

| Đã đổi | Phải sửa trong cùng thay đổi |
|---|---|
| việc trong sổ | `04_TODO`: đóng hoặc thêm mục theo `Rule_Gate_38_TodoDoor` |
| bất kỳ thứ gì đã được xác nhận | `05_CHANGES`: một entry, khuôn ở slot `Docs_005_Agent` |
| cấu trúc (slot) | đề xuất lên HS (`Rule_Gate_83_HarnessFromStore` · `Rule_Gate_85_ProposeChecked`); `02_STRUCTURE/INDEX.md` máy sinh lại khi sync |
| định nghĩa nghiệp vụ | khung HP `Cons_Gate_12_SourceOfTruth` (mục Định nghĩa) · cách tính: skill riêng `Skill_Own_<Tên>` |
| skill (thêm · bớt) | skill chung: đề xuất lên HS · skill riêng: thư mục `03_SKILLS/Skill_Own_<Tên>/`; `03_SKILLS/INDEX.md` máy sinh lại khi sync |
| thiết kế | spec trong `docs/plan` (sửa tại chỗ thành hướng mới) |
| chức năng có hướng dẫn trong sản phẩm | trang hướng dẫn của sản phẩm |

Sửa `.md` xong, muốn `plan search` · `changelog search` thấy ngay ⇒ `zemory reindex` (dựng lại chỉ mục từ file, không
ghi ngược file).

## Implements · Thi hành luật
- `Rule_Gate_106_ResumeUnclosed` — the close that lets a new session open · lần chốt cho phép mở phiên mới
- `Rule_Gate_34_DocsFollowChange` — the documents brought up to date before the session ends · tài liệu được cập nhật trước khi hết phiên
- `Rule_Gate_38_TodoDoor` — closing finished items and archiving the ledger · đóng mục đã xong và dời sổ
