---
version: 7
lang: vi
---
# Rule_Gate_73_GateEveryRule — Mọi bổn phận trong harness có chốt máy ngay trong folder của nó; chữ không bao giờ là chốt

## Luật là gì
Mọi phần của harness có nêu bổn phận — luật, điều hiến pháp, slot, skill — có chốt mạnh nhất mà máy nhìn thấy được, ngay trong
folder của phần đó: chặn (hook · gate · conform · act · read) khi máy thấy được lúc vi phạm, và tối thiểu một câu nhắc theo từ khoá
(`prompt`) khi máy không thấy. Chữ một mình không bao giờ là chốt, và một chữ trong luật nhắc tên một phép kiểm cũng không phải
là chốt: `## Check` nào hứa máy kiểm thì ghi tên đúng mã làm việc đó, và mã đó có thật. Trường hợp chốt bỏ sót được bổ sung vào
chính chốt đó ngay trong phiên. Cổng của chính luật này là `zemory gates`: nó đếm mọi phần có bổn phận mà chưa có chốt chạy thật.

## Khi nào áp
- Viết, nhận hoặc sửa một luật, một điều hiến pháp, một slot hay một skill.
- Lời người giao việc nói về chủ đề của một phần mà không câu nhắc nào bắn.
- Một bổn phận bị vi phạm trong phiên mà không hook nào lên tiếng.

## Phải làm gì
1. Phân loại theo câu hỏi "lúc vi phạm, máy thấy gì?" rồi dựng chốt (`Skill_Harness_RuleGate` §2–3).
2. Sàn: `gate.json` của mọi luật có ít nhất một `prompt` mà `re` phủ cách người ta nói — tiếng Việt có dấu và không dấu, tiếng Anh,
   và đúng những từ người giao việc đã dùng. Luật mà không từ nào báo trước được thì ghi `"core": "<vì sao>"`; đó là lối duy nhất
   xuống dưới sàn.
3. Người giao việc dùng một từ cho chủ đề của một phần mà câu nhắc bỏ sót ⇒ thêm từ đó vào `re` của phần đó ngay trong phiên, kèm
   câu của người giao việc làm ca `block` (là một lần sửa HS: nói một dòng rồi thêm).
4. Một bổn phận bị vi phạm mà không hook nào bắn ⇒ trước khi đóng việc, dựng hoặc siết chốt của nó (`zemory gates learn`); lần lọt
   chính là phép đo.
5. Slot hay skill: thứ máy thấy được (món nằm sai chỗ, phần mà luật đòi, một lệnh, một file được ghi) vào `gate.json` của phần đó
   hoặc vào một mã có tên của `zemory conform`; `## Check` ghi tên mã đó trong dấu backtick. Thứ máy không thấy được thì `## Check`
   nói thẳng là chủ phần tự phán. "Chưa có chốt máy" là một lỗ đang mở, không phải câu trả lời.
6. Không chừa nợ cũ: phần nào còn thiếu là một lỗ phải đóng, không bao giờ là một con số chỉ cần giữ dưới mức.
7. Một bước Do mới của luật đi cùng chốt chặn của nó trong cùng một lần đổi: một hook hay một cửa hành động trong `gate.json` của
   luật, kèm một ca chặn và một ca cho qua của một lệnh gọi công cụ, dựng và chạy trước khi viết bước đó. Câu nhắc theo từ khoá là
   sàn cho vi phạm máy không thấy, không bao giờ là chốt cho vi phạm máy thấy được (một dòng agent viết, một lệnh nó gọi, một file
   nó lưu). Vi phạm thật sự ngoài tầm máy ⇒ `"core": "<vì sao>"`.

## Ví dụ
- Tình huống: một slot ghi "repo dùng Python chung không bao giờ có `.venv/`", và `## Check` của nó ghi `conform` báo đỏ; không mã
  nào làm việc đó, và test HS đếm chữ `conform` trong luật như là chốt.
- ✗ Sai: để slot như cũ vì chữ của nó có nhắc `conform`; mười hai ngày sau một agent dựng `.venv` theo README cũ và không gì chặn.
- ✓ Đúng: thêm `conform › forbid` và một cửa hành động vào `gate.json` của slot, kèm ca chặn và ca cho qua; `## Check` ghi tên chúng;
  `zemory gates` chỉ tính slot là có chốt khi các ca chạy được.
- Tình huống: một luật được thêm bước "chỉ được nói dữ liệu đủ sau khi đã kiểm giá trị".
- ✗ Sai: thêm bước và một từ khoá vào câu nhắc; câu trả lời kế tiếp vẫn nói "đủ" sau khi chỉ đếm dòng, và không gì chặn.
- ✓ Đúng: trước hết một hook đọc dòng hiện ra và các lệnh của lượt, kèm một ca nó chặn và một ca nó cho qua, chạy đỏ rồi xanh; rồi
  mới viết bước đó.

## Máy kiểm
- Test HS: mọi luật có `gate.json` chứa `hook` · `gate` · `conform` · `read` · `prompt`, hoặc một lý do `core`.
- Test HS: mã mà `## Check` của slot ghi trong backtick có thật trong các phép kiểm của zemory; slot được tính là có chốt theo các
  khoá trong `gate.json` và các mã nó ghi tên, không bao giờ theo chữ trong luật.
- `zemory gates` ở repo giữ HS: mọi slot có `## Check` hứa máy kiểm mà không có mã đứng sau, và mọi slot tự khai còn lỗ, đều được
  liệt kê theo tên như một lỗ đang mở; cũng như luật thiếu dấu cổng, luật lõi mang dấu, lõi vượt trần.
- Hook của guard `hook-newdo.cjs` (bước 7): một lần ghi vào file đầu của luật trên HS làm `## Do` có nhiều bước đánh số hơn commit
  gần nhất thì bị chặn, trừ khi `gate.json` của luật có `hook` hay `prompt.act` và nhiều ca chặn kiểu lệnh gọi công cụ hơn commit
  gần nhất, hoặc có lý do `core`. Không có cờ.
