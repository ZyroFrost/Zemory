---
version: 25
lang: vi
---
# Rule_Gate_59_ReadFirst — Đọc trước việc đầu tiên

## Luật là gì
Trước mọi việc trong phiên trừ Read — một lệnh, một lần tìm, một lần ghi, một tin nhắn, một câu trả lời — agent đọc trọn các luật không có
máy giữ, hiến pháp repo đã điền và sổ việc. Đọc một phần file không tính. Phiên mới sau đó chạy quy trình mở phiên
(`Skill_Harness_SessionOpen`) tới hết, kể cả báo cáo cho người dùng, rồi mới bắt tay vào việc. Trước một thay đổi, ở bất cứ đâu trên
máy, agent đọc các luật của thay đổi đó và cấu trúc của chỗ sắp đổi, và cho thấy mình đã hiểu cấu trúc.

## Khi nào áp
- Lời gọi công cụ đầu tiên của phiên trong một repo, dù nó làm gì (Read file nào cũng qua), và lúc kết thúc lượt đầu tiên; sau đó là mọi lời gọi trừ Read và mọi lúc kết thúc lượt, cho tới khi đọc xong phần ở Do 1.
- Lần ghi cần đọc riêng: file của một case, việc khớp một skill.
- Một luật được nêu tên cho agent, hoặc sắp đổi một luật hay một phần khác của harness (Do 6).
- Lời gọi có thay đổi thứ gì đó, trong một repo hay bất cứ đâu trên máy: code, một phần của harness, một file hay thư mục được tạo,
  dời, đổi tên, chép hoặc xoá, một phần mềm được cài, cập nhật hoặc gỡ (Do 7).
- Lời gọi đầu tiên của một phiên mới có thay đổi thứ gì đó hoặc bắt đầu việc, dù tin nhắn đầu tiên giao gì (Do 5).
- Lời gọi công cụ đầu tiên sau một lần nén ngữ cảnh, khi luật và hiến pháp ở Do 1 quá dài nên hook không chèn lại được.

## Phải làm gì
1. Đọc trọn: các luật loại `Core` (không hook nào giữ) trong `01_LAW/_Rule`, mọi `Cons.md` có đầu file ghi `status: written`, và điều riêng của repo trong
   `01_LAW/_Cons` (mỗi điều là một file riêng, không phải file `Cons.md`), và cả `04_TODO`.
2. Đọc thứ lần ghi cần: ghi vào `tasks/<case>/` ⇒ spec và mẫu mail của case đó; việc khớp một skill ⇒ skill đó
   (`Rule_Gate_63_SkillTrigger`); luật của thay đổi ⇒ Do 6; cấu trúc của chỗ sắp đổi ⇒ Do 7.
3. `grep`, `head` hay đọc lướt không tính là đã đọc; mở file bằng Read.
4. Sau khi nén ngữ cảnh, luật của thay đổi, skill và cấu trúc (mục lục và slot) được đọc lại trước lần ghi kế tiếp cần tới chúng: bản
   tóm tắt chỉ giữ việc đã đọc, không giữ nội dung. Luật và hiến pháp ở Do 1 cũng trở lại đủ: hook chèn lại nguyên văn, hoặc, khi
   chúng quá dài so với phần host chuyển tiếp từ một hook, thì được đọc lại trọn trước mọi lời gọi khác. Sổ việc, spec và mẫu mail của
   case vẫn tính là đã đọc.
5. Phiên mới chạy quy trình mở phiên tới hết trước lời gọi đầu tiên có thay đổi thứ gì đó hoặc bắt đầu việc: đủ mọi bước của
   `Skill_Harness_SessionOpen`, cuối cùng là báo cáo cho người dùng. Tin nhắn đầu tiên có giao việc cũng không làm quy trình ngắn đi:
   việc đó là mục mà báo cáo nêu, và được làm sau báo cáo.
6. Luật được nêu tên cho agent thì đọc trọn trước lời gọi kế tiếp có thay đổi thứ gì đó, kể cả chính lời gọi làm luật đó được nêu
   tên: luật mà một lời chặn trỏ tới, luật nói về đúng việc lời gọi đó làm, luật mà dòng nhắc nêu theo tin nhắn của người dùng. Trước
   khi đổi một phần của harness (một luật, một điều hiến pháp, một slot, một skill), đọc trọn mọi luật mà phần đó nêu ở `checked:`,
   `## Links` hay `## Implements`; trước khi đổi một luật hay một điều hiến pháp, hook hoặc cổng của nó, đọc thêm các luật về viết luật
   (`Rule_Gate_103_LawSpecFirst`, `Rule_Gate_86_LawLayersAgree`, `Rule_Gate_73_GateEveryRule`; với hook hay cổng thì thêm
   `Rule_Keys_107_LawsGuideHooksCatch`). Luật là sống còn của cả hệ thống: chỗ nào in ra một luật chưa đọc thì nói rõ điều đó, và không
   agent nào được bỏ qua hay làm trái. Dòng nhắc chỉ nêu luật của đúng việc đang làm, không bao giờ nêu một luật chỉ vì trùng một chữ;
   luật đã đọc từ lần nén gần nhất thì chỉ nêu tên.
7. Trước lời gọi có thay đổi thứ gì đó, cấu trúc của chỗ đó được đọc trọn, và agent cho thấy mình đã hiểu. Trong một repo, đó là
   `02_STRUCTURE/INDEX.md` và slot có đường dẫn dài nhất chứa chỗ đó; ngoài mọi repo, và với phần mềm thì dù lệnh chạy ở đâu, đó là
   chuẩn ổ đĩa trên HS (`Struc_Disk_Data`) và slot chứa chỗ đó trong cây của chuẩn. Agent tự tìm ra slot và in một dòng,
   `Structure: <chỗ> -> <slot>`, máy đem so với cấu trúc; mỗi slot một lần, tới lần nén kế tiếp. Tài liệu có sẵn chỉ thêm chữ (sổ
   việc, một plan) thì không cần gì trong số này.

## Ví dụ
- Tình huống: phiên mới mở repo báo cáo, được giao sửa mẫu email gửi hằng tuần.
- ✗ Sai: chạy `cat` file mẫu và `git status` rồi trả lời luôn lượt đó, chưa đọc luật lõi, hiến pháp, sổ việc và spec của case.
- ✓ Đúng: đọc đủ phần bắt đọc bằng Read trước, rồi spec của case, rồi mới làm; trước đó mọi lời gọi khác và câu trả lời đều bị
  chặn, lời chặn nêu rõ còn thiếu gì.
- Tình huống (Do 4, 7): sau một lần nén, agent viết code lấy một nhánh ra một thư mục của repo.
- ✗ Sai: lấy tên thư mục theo trí nhớ, `join(root, ".claude", "worktrees")`, một chỗ không slot nào của cấu trúc nêu.
- ✓ Đúng: đọc lại mục lục và slot chứa chỗ đó và cho thấy đã hiểu, rồi đặt thư mục vào nơi có slot nhận, hoặc đề xuất slot trước.
- Tình huống (Do 6): agent viết một điều trong hiến pháp của repo cùng hook của nó; điều đó gắn với luật về ngôn ngữ trong code, và
  giữa chừng luật về git được nêu tên cho agent.
- ✗ Sai: viết tiếp qua cả hai cái tên, rồi sửa luôn skill và view đi theo điều đó; chưa luật nào được đọc.
- ✓ Đúng: đọc trọn hai luật đó và các luật về viết luật trước, rồi mới viết.
- Tình huống (Do 7): cần cài phần mềm `jq` lên một máy có cây dữ liệu bắt đầu ở `D:\`.
- ✗ Sai: chạy `winget install --id jqlang.jq`, lệnh này đặt nó vào ổ hệ thống; hoặc hỏi người dùng nó thuộc slot nào.
- ✓ Đúng: đọc chuẩn ổ đĩa, tìm slot trong đó, đọc cả slot, in `Structure: jq in D:\Software\Dev\jq -> Software_149_Program`, rồi cài với
  `--location "D:\Software\Dev\jq\App"`.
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
- Các luật của một thay đổi (Do 6) nằm chung trong một lời chặn, một danh sách: luật mà phần sắp đổi nêu ở đầu file và ở mục liên
  kết, luật về viết luật, luật có cửa hành động (`gate.json › prompt.act`) khớp lời gọi, luật mà dòng nhắc đã nêu. Luật mà một lời chặn
  trỏ tới giữ mọi lời gọi trừ Read chính nó (`Rule_Gate_61_HookSafetyNet` Do 8). Tin nhắn nêu một luật theo mô hình đã học cho luật đó,
  hoặc theo từ khoá nếu luật không có cổng nào giữ; từ khoá không bao giờ đem so với lời gọi. Xem, tìm, chạy test và đo thì không đòi
  luật nào. Không có cờ vượt. Test `read-first-laws.test.mjs` của zemory.
- Cấu trúc (Do 7) được đòi theo việc lời gọi làm, qua công cụ ghi file, lệnh shell hay đoạn code nó chạy: file hoặc thư mục được
  tạo, dời, đổi tên, chép, giải nén, clone, checkout hay xoá; file có sẵn bị sửa; trong code mới, một chỗ repo chưa có, và trong code
  tạo hay xoá thì từng chỗ mà không slot nào nêu. Lời chặn nêu chỗ đó và nơi cần tra, in sẵn từng dòng với chỗ trống dành cho slot,
  không bao giờ nêu slot. Dòng `Structure:` được
  tính khi agent in nó bằng một lệnh hoặc tự viết nó kể từ lần nén gần nhất, và nó nêu đúng slot có đường dẫn dài nhất chứa chỗ đó,
  không slot nào chứa thì là slot của gốc; một chỗ có nhiều dòng thì chỉ dòng cuối được tính, nên nêu lần lượt từng slot không chứng
  minh được gì. Chỗ chốt không đọc ra được (tên ghép trong vòng lặp) ⇒ chỉ đòi mục lục. Chỗ được nhắc trong chữ của bài test, cờ của
  guard ⇒ không đòi gì. Đường dẫn của repo khác ⇒ cấu trúc của repo đó. Thứ một công cụ tự sinh (build) thì chốt không thấy. Không có
  cờ vượt. Test `read-first-folder.test.mjs` và `read-first-proof.test.mjs` của zemory.
- Ngoài mọi repo và với phần mềm (Do 7), dòng đó nêu một chỗ của chuẩn ổ đĩa. Dòng cho phần mềm nêu tên phần mềm và thư mục nó nằm
  (không ghi thì là thư mục chính lệnh cài đã nêu), trong `Software` của cây hoặc nơi chính chuẩn nêu trên ổ hệ thống; thư mục khác trên ổ hệ thống bị từ chối, và lệnh cài của `winget`
  hay `msiexec` phải ghi sẵn thư mục. Phiên không có guard nào giữ (mở ở thư mục không phải repo, hoặc ở repo có guard cũ hơn) được giữ
  y như vậy bằng hook mà mọi phiên trên máy đều chạy, `zemory hook memory-guard`. Không đòi: thư mục tạm, máy chưa khai cây dữ liệu. Thứ
  người dùng tự tay cài thì chốt không thấy. Không có cờ vượt. Test `read-first-machine.test.mjs` của zemory.
- Chốt chỉ tính một luật của thay đổi, một skill, mục lục và một slot là đã đọc kể từ lần nén ngữ cảnh gần nhất: thứ đọc trước đó bị
  đòi lại, và lần ghi cần nó bị chặn tới khi đọc xong (Do 4); test `read-first-compact.test.mjs` và `read-first-laws.test.mjs` của zemory.
- Sau một lần nén ngữ cảnh, hook `SessionStart` chèn lại nguyên văn luật và hiến pháp ở Do 1 khi các file đó cộng lại còn nằm
  trong phần host chuyển tiếp từ một hook (ngưỡng: ghi chú guard ở `02_STRUCTURE/_Host/IDE`). Dài hơn ⇒ hook nêu tên các file
  thay cho nội dung, và chốt chỉ tính chúng là đã đọc kể từ lần nén đó: mọi lời gọi trừ Read và lúc kết thúc lượt bị giữ tới khi
  đọc lại xong (Do 4); test `read-first-compact.test.mjs` và `rule-core.test.mjs` của zemory.
- Hook `hook_opening.cjs` giữ lời gọi đầu tiên có làm việc của một phiên mới, tới khi bản ghi phiên cho thấy quy trình mở phiên đã
  chạy trọn: đọc skill (tệp gốc của nó trong `docs/agent/03_SKILLS`, hoặc host tự nạp; đọc bản chép mà host mặc định đọc trong
  `.claude` thì không tính), đo tên phiên, xem còn ai làm trong repo, đọc thư, đọc các câu trả lời cuối của phiên trước, tìm trong
  bộ nhớ, rồi một báo cáo dài từ 300 ký tự. Một đoạn chữ dài viết giữa hai lời gọi có khi host chỉ giữ bản tóm tắt của nó (phần
  `thinking` có chữ): bản tóm tắt đó tính là báo cáo khi chữ ký đi kèm dài bằng chữ ký của một báo cáo; bản tóm tắt của một dòng
  tiến độ thường không tính, suy nghĩ thật thì không bao giờ tính. Lời chặn nêu rõ còn thiếu gì; không có cờ vượt. Làm việc là: ghi, dời hay xoá một file
  của repo, commit, merge, build, deploy, chạy một job, gọi subagent, thay đổi thứ gì đó trên máy khác. Đọc, tìm, script chỉ đo,
  chạy test, chờ, gửi thư và thử trong thư mục nháp thì không bị giữ. Lời gọi guard không đoán được thì cho qua, lời gọi rõ ràng kế
  tiếp mới bị giữ. Không đòi: repo không có tệp gốc của skill đó, lượt chạy không có người ngồi trước, phiên đã làm việc rồi hoặc được mở lại
  (Do 5); test `read-first-open.test.mjs` của zemory.

## Liên kết
- Liên quan: `Skill_Harness_SessionOpen` — các bước của quy trình mở phiên (Do 5)
- Liên quan: `Rule_Gate_63_SkillTrigger` — mở skill trước khi làm
- Liên quan: `Rule_Gate_86_LawLayersAgree` — các tầng đọc ở đây phải khớp nhau
- Liên quan: `Rule_Gate_61_HookSafetyNet` — lời chặn nêu luật của nó, và luật đó phải đọc (Do 6)
- Liên quan: `Rule_Gate_103_LawSpecFirst` — đọc khuôn viết luật trước khi đụng tới một luật
- Liên quan: `Rule_Gate_106_ResumeUnclosed` — phiên trước chưa chốt thì nói việc đó trước
