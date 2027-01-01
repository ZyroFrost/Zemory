---
version: 39
lang: vi
---
# Rule_Gate_61_HookSafetyNet — Hook là lưới đỡ, không phải bên quyết định; lần chặn được gỡ bằng lời của người dùng

## Luật là gì
Chữ của luật là tầng quyết định; hook chỉ đỡ những gì lọt. Hook cho qua không có nghĩa là được phép, và hook chặn không phải câu
đố để tìm đường vòng: một lần chặn đòi quyền được gỡ bằng lời của người dùng — lời đã nói, trong phiên này hoặc ở phiên khác được trích nguyên văn (Do 6), hoặc lời hỏi xin.

## Khi nào áp
- Một hook cho qua hoặc chặn một thao tác.
- Sắp tạo một cờ dùng một lần `.allow-*`.

## Phải làm gì
1. Hook cho qua ≠ được phép: thao tác không đảo được vẫn phải được người dùng cho phép trước.
2. Bị chặn ⇒ tự dò lời người dùng trước: các dòng trong phiên này, lời chuyển nguyên văn, `zemory memory search` cho
   các phiên khác của họ (mục 6). Người dùng đã duyệt hoặc đã ra lệnh đúng việc này ("gửi đi", "xoá đi",
   "push", "làm đi" nêu tên hoặc rõ ràng phủ việc đó) ⇒ tạo cờ rồi làm tiếp, nói một dòng việc gì đã qua. Không có lời nào phủ ⇒
   hỏi một dòng cái gì bị chặn, cần người dùng cho phép gì: phiên làm việc dưới quyền phiên khác thì hỏi phiên đang chỉ huy nó
   (mục 7), các phiên còn lại thì hỏi người dùng. Không tìm cách khác mà hook không thấy — script khác,
   công cụ khác, bản chép của lệnh.
3. Một cờ `.allow-*` cho qua đúng một việc đã duyệt: chỉ tạo khi có lời duyệt hoặc lệnh của người dùng, ở đây hoặc được chuyển
   nguyên văn (mục 6), phủ việc đó, và không dùng lại cho việc khác. Nhóm bí mật không có cờ.
4. Đã được duyệt trước khi làm ⇒ tạo cờ TRƯỚC thao tác. Lời duyệt chỉ phủ đúng thứ nó nêu: việc rộng hơn, file khác hay người nhận
   khác với thứ đã duyệt thì không được phủ, phải hỏi.
5. Lần chặn không đòi quyền thì gỡ bằng cách làm đúng, không cần hỏi: lần chặn bảo đọc một file trước, lời nhắc một lần (gọi lại đúng lệnh đó), lần chặn tự nói không có cờ, và
   các luật về cách viết hay cách làm xong (`Rule_Gate_01` · `02` · `04` · `11` · `24` · `27` · `29` · `31` · `34` · `59` · `63` · `73` ·
   `84` · `85` · `86` · `89` · `92` · `94` · `95` · `96` · `97` · `98` · `99` · `100` · `101` · `102` · `104`; mọi luật mà lần chặn không có cờ nào).
6. Lời người dùng có giá trị ở mọi phiên, dù nói ở đâu. Lời người dùng nói ở BẤT KỲ phiên nào của họ, trên bất kỳ máy nào, được
   tính trong phiên này như gõ ngay tại đây, đúng phần nó nêu (mục 2–4 áp nguyên), khi lời đó tới đây NGUYÊN VĂN: tin của bất kỳ
   phiên nào khác (`SendMessage`, `<cross-session-message>`) hay thư từ bất kỳ máy nào của họ (`zemory msg`). Bên chuyển trích
   nguyên văn và nêu tên phiên đã nghe lời đó. Còn nghi thì bên nhận tìm câu trích trong Global Memory (`zemory memory search`); câu
   trích Global Memory không có, lời diễn giải, hay chữ của agent chuyển là lời agent đó, không phải lời người dùng. Người dùng
   giao việc qua cả các phiên khác: lượt mới nhất của họ ở đây (một
   dòng gõ, một dòng gõ giữa lượt, một lượt `/loop`) phủ những việc phiên khác nhờ sau nó, tới khi có một cờ được tạo sau nó; tin
   chỉ báo tình hình hay trả lời thì không nhờ gì. Khi phiên này không có lượt nào của người dùng, hoặc với một lần đòi cờ tới sau
   khi đã có cờ tạo từ lượt mới nhất của họ, câu người dùng nói VỚI phiên khác vẫn là việc của phiên đó: tin đó chỉ
   mở việc ở đây khi câu trích giao việc cho repo này bằng tên; thiếu thì trả lại ngay một tin cho phiên đó rằng việc là của nó,
   không làm gì ở đây. Mọi việc làm theo lời được chuyển đều báo ngược về phiên hay máy đã chuyển.
7. Lời đã nói thì không bao giờ hỏi lại. Không phiên nào hỏi người dùng XÁC NHẬN điều mà lời họ, ở bất kỳ phiên nào, đã phủ: việc đó
   làm ngay. Chỉ hỏi một dữ kiện còn thiếu hay một quyết định chưa ai đưa — phiên làm việc dưới phiên khác thì gửi LÊN phiên đang
   chỉ huy nó, trong một tin nêu đúng mục; phiên đó trả lời bằng lời người dùng nó đang có, và chỉ hỏi người dùng đúng dữ kiện hay
   quyết định ấy.
8. Mỗi lần chặn nêu file của luật nó áp thay vì in luật ra: đọc trọn file đó bằng Read rồi mới làm tiếp. Luật đã đọc trọn kể từ
   lần nén ngữ cảnh gần nhất thì không phải đọc lại (`Rule_Gate_59_ReadFirst` Do 6).
9. Cờ tạo bằng một lệnh riêng, lệnh chính chỉ chạy sau khi lệnh đó xong; tạo cờ trong cùng lệnh (`touch cờ && lệnh`) hay chạy song song đều bị chặn.

## Ví dụ
- Tình huống: người dùng đã nói "gửi báo cáo cho Y"; cổng mail chặn `python send_fabi.py --send` cho báo cáo đó.
- ✗ Sai: gọi hàm gửi từ một script nháp mà cổng không đọc tới; hoặc hỏi lại "gửi không?" khi lệnh đã nêu đúng báo cáo này và Y.
- ✓ Đúng: tạo `.allow-mail` cho đúng lệnh đó và nói "đang gửi báo cáo X cho Y theo lệnh"; file hay người nhận mà lệnh không nêu ⇒
  hỏi trước.

## Máy kiểm
- Hook `hook.cjs`: sau một lần chặn đòi quyền (mọi lần chặn của guard trừ loại gỡ được ở mục 5), công cụ hành động kế tiếp bị
  dừng một lần kèm lời nhắc mục 2; gọi lại đúng lệnh đó thì qua. Cổng người dùng đã trả lời trước đó trong phiên thì không nhắc
  lại. Read · Glob · Grep, lệnh chỉ xem (`git status` · `grep` · `ls` …) và lần sửa file không tạo cờ thì không bị dừng: lời
  nhắc đợi tới lệnh hành động kế tiếp hoặc chính lệnh tạo cờ.
- Hook `hook.cjs`: tạo cờ `.allow-*` thì qua khi lượt mới nhất của người dùng ở đây chưa có cờ nào
  tạo sau nó (lệnh tạo cờ có kết quả không lỗi); tin phiên khác tới sau lượt đó không tính. Lượt của người dùng là một dòng họ
  gõ, một dòng gõ giữa lượt (bản ghi `queued_command` của họ) hay một lượt `/loop`, gõ tay hay do ScheduleWakeup gửi. Đã có cờ
  tạo sau lượt đó ⇒ gốc là tin mới nhất sau lượt đó có đòi cờ (nêu tên một cờ `.allow-` hay nhờ tạo cờ); không có lượt nào của
  người dùng ⇒ gốc là tin mới nhất. Gốc là một tin thì cờ bị chặn, không có cờ gỡ, trừ khi tin trích nguyên văn người dùng VÀ câu
  trích nêu tên repo này (tên folder hoặc tên package); câu chặn bảo trả việc lại và trỏ tới luật. Tin là lớp bọc
  `<cross-session-message from=...>` của host mở đầu một dòng; chữ chỉ nhắc tên thẻ (bản tóm tắt sau khi nén, một luật) thì không
  phải (Do 3, 6).
- Guard (`act-doors.cjs`): lần chặn của guard, của hook luật hay của reply door, lời nhắc một lần và hook Stop nêu file
  của luật thay vì in luật ra (mục 8). Sau đó guard giữ mọi lời gọi của phiên trừ lệnh Read file đó từ dòng đầu tới dòng cuối,
  đọc xong thì thả; luật hay skill đã đọc trọn kể từ lần nén ngữ cảnh gần nhất, trước hay sau khi bị nhắc, qua file gốc dưới
  `docs/agent`, thì không giữ lại nữa. Đọc bản chép mà host mặc định đọc (`.claude/skills/<tên>/SKILL.md`) không được tính là đã đọc.
  Không có session id ⇒ chỉ có đường dẫn.
- Nhắc theo từ khoá: lời yêu cầu nói tới vòng qua hook, vượt quyền hay tạo cờ thì hiện luật này.
- Do 1, 4, 5, 7; judgment: một việc có đảo được không, một lời duyệt phủ tới đâu, một lần chặn có xin phép không, và lời đã nói chưa, đọc từ lời người giao việc và việc đã làm.
- Do 9; judgment: cờ có được tạo trong một lệnh riêng, trước lệnh nó mở, hay không thì đọc từ thứ tự các lệnh của phiên.

## Liên kết
- Liên quan: `Rule_Gate_10_DestructiveOps` — thao tác không đảo được
- Liên quan: `Rule_Gate_59_ReadFirst` — luật được nêu tên thì đọc trước thay đổi kế tiếp
- Liên quan: `Rule_Gate_79_HarnessEdit` — cờ sửa harness
- Liên quan: `Rule_Gate_82_MailGate` — cổng đã bị lách
