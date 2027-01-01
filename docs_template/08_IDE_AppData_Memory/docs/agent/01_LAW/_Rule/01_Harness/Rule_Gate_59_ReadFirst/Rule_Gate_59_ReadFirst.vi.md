---
version: 24
lang: vi
---
# Rule_Gate_59_ReadFirst — Đọc trước việc đầu tiên

## Luật là gì
Trước mọi việc trong phiên trừ Read — một lệnh, một lần tìm, một lần ghi, một tin nhắn, một câu trả lời — agent đọc trọn các luật không có
máy giữ, hiến pháp repo đã điền và sổ việc. Đọc một phần file không tính. Phiên mới sau đó chạy quy trình mở phiên
(`Skill_Harness_SessionOpen`) tới hết, kể cả báo cáo cho người dùng, rồi mới bắt tay vào việc.

## Khi nào áp
- Lời gọi công cụ đầu tiên của phiên trong một repo, dù nó làm gì (Read file nào cũng qua), và lúc kết thúc lượt đầu tiên; sau đó là mọi lời gọi trừ Read và mọi lúc kết thúc lượt, cho tới khi đọc xong phần ở Do 1.
- Lần ghi cần đọc riêng: file của một case; file hay thư mục được tạo, dời, đổi tên, chép hoặc xoá; code làm những việc đó hay
  nhắc tới một chỗ mới; việc khớp một skill.
- Lời gọi đầu tiên của một phiên mới có thay đổi thứ gì đó hoặc bắt đầu việc, dù tin nhắn đầu tiên giao gì (Do 5).
- Lời gọi công cụ đầu tiên sau một lần nén ngữ cảnh, khi luật và hiến pháp ở Do 1 quá dài nên hook không chèn lại được.

## Phải làm gì
1. Đọc trọn: các luật loại `Core` (không hook nào giữ) trong `01_LAW/_Rule`, mọi `Cons.md` có đầu file ghi `status: written`, và điều riêng của repo trong
   `01_LAW/_Cons` (mỗi điều là một file riêng, không phải file `Cons.md`), và cả `04_TODO`.
2. Đọc thứ lần ghi cần: ghi vào `tasks/<case>/` ⇒ spec và mẫu mail của case đó; mọi việc đụng tới cấu trúc của repo — tạo, dời,
   đổi tên, chép hay xoá một file hoặc thư mục, hay viết code làm những việc đó hoặc nhắc tới một chỗ mới ⇒
   `02_STRUCTURE/INDEX.md` và slot có đường dẫn dài nhất chứa chỗ đó; việc khớp một skill ⇒ skill đó (`Rule_Gate_63_SkillTrigger`).
3. `grep`, `head` hay đọc lướt không tính là đã đọc; mở file bằng Read.
4. Sau khi nén ngữ cảnh, skill và cấu trúc (mục lục và slot) được đọc lại trước lần ghi kế tiếp cần tới chúng: bản tóm tắt chỉ
   giữ việc đã đọc, không giữ nội dung. Luật và hiến pháp ở Do 1 cũng trở lại đủ: hook chèn lại nguyên văn, hoặc, khi chúng quá
   dài so với phần host chuyển tiếp từ một hook, thì được đọc lại trọn trước mọi lời gọi khác. Sổ việc, spec và mẫu mail của case
   vẫn tính là đã đọc.
5. Phiên mới chạy quy trình mở phiên tới hết trước lời gọi đầu tiên có thay đổi thứ gì đó hoặc bắt đầu việc: đủ mọi bước của
   `Skill_Harness_SessionOpen`, cuối cùng là báo cáo cho người dùng. Tin nhắn đầu tiên có giao việc cũng không làm quy trình ngắn đi:
   việc đó là mục mà báo cáo nêu, và được làm sau báo cáo.

## Ví dụ
- Tình huống: phiên mới mở repo báo cáo, được giao sửa mẫu email gửi hằng tuần.
- ✗ Sai: chạy `cat` file mẫu và `git status` rồi trả lời luôn lượt đó, chưa đọc luật lõi, hiến pháp, sổ việc và spec của case.
- ✓ Đúng: đọc đủ phần bắt đọc bằng Read trước, rồi spec của case, rồi mới làm; trước đó mọi lời gọi khác và câu trả lời đều bị
  chặn, lời chặn nêu rõ còn thiếu gì.
- Tình huống (Do 2, 4): sau một lần nén, agent viết code lấy một nhánh ra một thư mục của repo.
- ✗ Sai: lấy tên thư mục theo trí nhớ, `join(root, ".claude", "worktrees")`, một chỗ không slot nào của cấu trúc nêu.
- ✓ Đúng: đọc lại mục lục và slot chứa chỗ đó, rồi đặt thư mục vào nơi có slot nhận, hoặc đề xuất slot trước.
- Tình huống (Do 4): một phiên bị nén ngữ cảnh trong repo có luật không hook và hiến pháp dài 19.000 ký tự; hook liệt kê các
  file đó, vì host chuyển tiếp từ một hook ít hơn chừng ấy.
- ✗ Sai: làm tiếp theo bản tóm tắt và theo mấy dòng đầu của các luật đó mà host còn hiện.
- ✓ Đúng: đọc lại bằng Read mọi file hook liệt kê rồi mới làm tiếp; trước đó mọi lời gọi khác và câu trả lời đều bị chặn.
- Tình huống (Do 5): tin nhắn đầu tiên của phiên mới bảo thêm cột doanh thu vào báo cáo bán hàng.
- ✗ Sai: đọc luật và sổ việc rồi sửa báo cáo ngay. Không ai xem thư, xem phiên trước để lại gì, xem còn ai đang làm trong repo, và
  người dùng không nhận được báo cáo nào.
- ✓ Đúng: chạy trọn quy trình mở phiên, kết bằng một khối báo cáo nêu cột đó là mục sẽ làm, rồi mới sửa báo cáo bán hàng.

## Máy kiểm
- Chốt read-first giữ mọi lời gọi công cụ trừ Read tới khi đọc đủ: mọi lệnh (cả lệnh chỉ xem: `cat`, `git status`,
  `zemory peers`), Grep, Glob, subagent, tin nhắn sang phiên khác, tải trang web, công cụ MCP. Hook Stop giữ lúc kết thúc lượt
  theo cùng cách, nhưng mỗi lượt chỉ chặn một lần: lần dừng thứ hai trong cùng lượt thì hook cho qua. Phần phải đọc vẫn phải đọc xong trước câu trả lời. Chỉ Read mới tính là đọc; Read file nào cũng qua. Đọc đủ rồi, lệnh có tác động vẫn cần các file
  của riêng nó (Do 2). Không có cờ vượt. Cách hoạt động (so theo dòng, nén ngữ cảnh, khoá marker `readFirst`, fail-open): ghi chú
  guard ở `02_STRUCTURE/_Host/IDE` (Do 1, 2, 3); test `read-first.test.mjs` của zemory.
- Thứ một lần ghi cần đọc (Do 2) được đòi như nhau dù ghi bằng công cụ ghi file hay bằng lệnh shell, và cả khi file thuộc repo
  khác: skill bị đòi là skill mà repo chứa file đó khai; test `read-first-host.test.mjs` của zemory.
- Cấu trúc (Do 2) được đòi theo việc lời gọi làm, qua công cụ ghi file, lệnh shell hay đoạn code nó chạy: file hoặc thư mục được
  tạo, dời, đổi tên, chép, giải nén, clone, checkout hay xoá; trong code mới, một chỗ repo chưa có, và trong code tạo hay xoá thì
  từng chỗ mà không slot nào nêu. Chốt đòi mục lục và slot có đường dẫn dài nhất chứa chỗ đó, không slot nào chứa thì đòi slot của
  gốc. Chỗ không đọc ra được (tên ghép trong vòng lặp) ⇒ chỉ đòi mục lục. Đường dẫn ngoài repo, file đã có mà chỉ sửa, chữ trong
  bài test, cờ của guard ⇒ không đòi gì. Đường dẫn của repo khác ⇒ cấu trúc của repo đó. Thứ một công cụ tự sinh (build, cài đặt)
  thì chốt không thấy. Test `read-first-folder.test.mjs` của zemory.
- Chốt chỉ tính một skill, mục lục và một slot là đã đọc kể từ lần nén ngữ cảnh gần nhất: thứ đọc trước đó bị đòi lại, và lần ghi
  cần nó bị chặn tới khi đọc xong (Do 4); test `read-first-compact.test.mjs` và `read-first-folder.test.mjs` của zemory.
- Sau một lần nén ngữ cảnh, hook `SessionStart` chèn lại nguyên văn luật và hiến pháp ở Do 1 khi các file đó cộng lại còn nằm
  trong phần host chuyển tiếp từ một hook (ngưỡng: ghi chú guard ở `02_STRUCTURE/_Host/IDE`). Dài hơn ⇒ hook nêu tên các file
  thay cho nội dung, và chốt chỉ tính chúng là đã đọc kể từ lần nén đó: mọi lời gọi trừ Read và lúc kết thúc lượt bị giữ tới khi
  đọc lại xong (Do 4); test `read-first-compact.test.mjs` và `rule-core.test.mjs` của zemory.
- Hook `hook_opening.cjs` giữ lời gọi đầu tiên có làm việc của một phiên mới, tới khi bản ghi phiên cho thấy quy trình mở phiên đã
  chạy trọn: đọc skill (tệp gốc của nó trong `docs/agent/03_SKILLS`, hoặc host tự nạp; đọc bản chép mà host mặc định đọc trong
  `.claude` thì không tính), đo tên phiên, xem còn ai làm trong repo, đọc thư, đọc các câu trả lời cuối của phiên trước, tìm trong
  bộ nhớ, rồi một báo cáo dài từ 300 ký tự. Một đoạn chữ dài viết giữa hai lời gọi có khi host chỉ giữ bản tóm tắt của nó (phần
  `thinking` có chữ): bản tóm tắt đó tính là báo cáo khi chữ ký đi kèm dài bằng chữ ký của một báo cáo; bản tóm tắt của một dòng
  tiến độ và suy nghĩ thật thì không bao giờ tính. Lời chặn nêu rõ còn thiếu gì; không có cờ vượt. Làm việc là: ghi, dời hay xoá một file
  của repo, commit, merge, build, deploy, chạy một job, gọi subagent, thay đổi thứ gì đó trên máy khác. Đọc, tìm, script chỉ đo,
  chạy test, chờ, gửi thư và thử trong thư mục nháp thì không bị giữ. Lời gọi guard không đoán được thì cho qua, lời gọi rõ ràng kế
  tiếp mới bị giữ. Không đòi: repo không có tệp gốc của skill đó, lượt chạy không có người ngồi trước, phiên đã làm việc rồi hoặc được mở lại
  (Do 5); test `read-first-open.test.mjs` của zemory.

## Liên kết
- Liên quan: `Skill_Harness_SessionOpen` — các bước của quy trình mở phiên (Do 5)
- Liên quan: `Rule_Gate_63_SkillTrigger` — mở skill trước khi làm
- Liên quan: `Rule_Gate_86_LawLayersAgree` — các tầng đọc ở đây phải khớp nhau
- Liên quan: `Rule_Gate_106_ResumeUnclosed` — phiên trước chưa chốt thì nói việc đó trước
