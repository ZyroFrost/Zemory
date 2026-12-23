---
version: 1
lang: vi
---
# Rule_Keys_107_LawsGuideHooksCatch — A law tells the agent how to do the work right; a hook only keeps it from acting alone

## Luật là gì
Luật là bản mô tả chính xác một việc, viết để agent đọc xong tự làm đúng việc đó. Hook phục vụ luật: nhắc agent về luật đúng lúc
luật áp, và chỉ chặn một thứ: agent tự làm ở chỗ luật cần lời người dùng mà người dùng chưa nói. Chặn không phải là tường: lời
người dùng mở nó và việc đi tiếp. Hook không bao giờ bắt người dùng gõ đúng một câu, không đoán thay agent ý người dùng, và không
chặn việc người dùng đã giao. Luật này đứng trên mọi luật khác.

## Khi nào áp
- Viết hoặc sửa một luật, hook hay cổng chặn của nó.
- Hook chặn một lệnh, hoặc người dùng nói hook chặn việc họ đã giao, hay không mở khi họ đã trả lời.

## Phải làm gì
1. Viết luật sao cho agent mới đọc lần đầu làm đúng chỉ nhờ chữ của luật: khi nào áp, làm gì, kiểm gì - bản tiếng Anh cho agent,
   bản tiếng Việt cho người dùng.
2. Hook nhắc trước; nó chỉ chặn việc agent tự làm ở chỗ luật cần lời người dùng mà chưa có: lời xin chưa được trả lời, xoá, push,
   sửa HS (nơi chứa luật và skill dùng chung), nhắn người ngoài.
3. Mỗi lần chặn nêu tên luật và cái gì mở được nó; lời của chính người dùng mở nó. Người dùng đã viết rồi thì agent tự đọc lời họ
   và làm đúng điều họ nói; hook không quyết thay họ có đồng ý hay không.
4. Hook chặn việc người dùng đã giao, hoặc lời trả lời bình thường của người dùng không mở được, là hook hỏng: sửa nó trước mọi
   việc khác.
5. Luật chỉ được sửa sau khi đã hỏi người dùng và họ đồng ý đúng thay đổi đó; chưa có lời họ thì cổng chặn của
   `Rule_Gate_79_HarnessEdit` chặn mọi lần ghi vào luật.

## Ví dụ
- Tình huống: câu trả lời của agent kết bằng "Bạn đồng ý thì mình làm luôn." (không có dấu hỏi), và ngay trong lượt đó agent gọi
  Edit vào `backend/src/docs/held-word.ts`.
- ✗ Sai: lệnh Edit qua được vì dòng đó không có "?"; hoặc người dùng trả lời rằng họ đã duyệt rồi, bằng chữ không có trong danh
  sách chữ đồng ý của hook ("đã duyệt" thay vì "duyệt"), mà lệnh Edit kế tiếp vẫn bị chặn.
- ✓ Đúng: lệnh Edit bị chặn vì người dùng chưa viết gì sau lời xin; khi họ viết, lệnh Edit kế tiếp đi qua, agent tự đọc lời họ và
  làm đúng điều họ nói.

## Máy kiểm
- Nhắc theo từ khoá (`gate.json › prompt`): lời người dùng nói về hook hay chặn làm hiện luật này.
- Do 1-5; judgment: luật có làm theo được chỉ nhờ chữ của nó không, và hook có chặn quá phần agent tự làm không, đọc từ luật và
  từ những gì hook đã chặn; lần ghi vào luật mà người dùng chưa quyết (Do 5) bị guard của `Rule_Gate_79_HarnessEdit` chặn.

## Links · Liên kết
- Related · Liên quan: `Rule_Gate_27_HarnessLanguage` — the English header for the agent, the Vietnamese copy for the person · bản tiếng Anh cho agent, bản tiếng Việt cho người dùng
- Related · Liên quan: `Rule_Gate_61_HookSafetyNet` — a hook is a safety net, not the one who decides · hook là lưới đỡ, không phải bên quyết
- Related · Liên quan: `Rule_Gate_73_GateEveryRule` — every duty has a machine check · mọi nghĩa vụ có chốt máy
- Related · Liên quan: `Rule_Gate_79_HarnessEdit` — changing HS needs the person's approval · sửa HS cần người dùng duyệt
