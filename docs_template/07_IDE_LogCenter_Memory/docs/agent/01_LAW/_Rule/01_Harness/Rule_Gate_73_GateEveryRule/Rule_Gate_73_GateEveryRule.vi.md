---
version: 14
lang: vi
---
# Rule_Gate_73_GateEveryRule — Mọi bổn phận trong harness có chốt máy ngay trong folder của nó; chữ không bao giờ là chốt

## Luật là gì
Mọi phần của harness có nêu bổn phận — luật, điều hiến pháp, slot, skill — có chốt mạnh nhất mà máy nhìn thấy được, ngay trong
folder của phần đó: chặn (hook · gate · conform · act · read) khi máy thấy được lúc vi phạm, và tối thiểu một câu nhắc theo từ khoá
(`prompt`) khi máy không thấy. Chữ một mình không bao giờ là chốt, và một chữ trong luật nhắc tên một phép kiểm cũng không phải
là chốt: `## Check` nào hứa máy kiểm thì ghi tên đúng mã làm việc đó, và mã đó có thật. Luật được đếm theo từng bước: mỗi bước
của `## Do` được một dòng của `## Check` gọi tên, nên một chốt cho một bước không bao giờ làm các bước khác được tính là có chốt.
Trường hợp chốt bỏ sót được bổ sung vào chính chốt đó ngay trong phiên. Cổng của chính luật này là `zemory gates`: nó đếm mọi
phần, và mọi bước của luật, có bổn phận mà chưa có chốt chạy thật.

## Khi nào áp
- Viết, nhận hoặc sửa một luật, một điều hiến pháp, một slot hay một skill.
- Lời người giao việc nói về chủ đề của một phần mà không câu nhắc nào bắn.
- Một bổn phận bị vi phạm trong phiên mà không hook nào lên tiếng.

## Phải làm gì
1. Phân loại theo câu hỏi "lúc vi phạm, máy thấy gì?" rồi dựng chốt (`Skill_Harness_RuleGate` §2–3).
2. Sàn: `gate.json` của mọi luật có một chốt chặn (`hook` · `gate` · `conform` · `read`) hoặc, khi không có chốt chặn, ít nhất một
   `prompt` mà `re` phủ cách người ta nói — tiếng Việt có dấu và không dấu, tiếng Anh,
   và đúng những từ người giao việc đã dùng. Luật mà không từ nào báo trước được thì ghi `"core": "<vì sao>"`; đó là lối duy nhất
   xuống dưới sàn.
3. Người giao việc dùng một từ cho chủ đề của một phần mà câu nhắc bỏ sót ⇒ thêm từ đó vào `re` của phần đó ngay trong phiên, kèm
   câu của người giao việc làm ca `block` (từ repo nào thì đây cũng là một lần sửa HS, tức harness store:
   nói một dòng rồi thêm — `zemory gates learn`).
4. Một bổn phận bị vi phạm mà không hook nào bắn ⇒ trước khi đóng việc, dựng hoặc siết chốt của nó (`zemory gates learn`); lần lọt
   chính là phép đo.
5. Slot hay skill: thứ máy thấy được (món nằm sai chỗ, phần mà luật đòi, một lệnh, một file được ghi) vào `gate.json` của phần đó
   hoặc vào một mã có tên của `zemory conform`; `## Check` ghi tên mã đó trong dấu backtick. Thứ máy không thấy được thì `## Check`
   nói thẳng là chủ phần tự phán. "Chưa có chốt máy" là một lỗ đang mở, không phải câu trả lời.
6. Không chừa nợ cũ: phần nào còn thiếu là một lỗ phải đóng, không bao giờ là một con số chỉ cần giữ dưới mức.
7. Một bước Do mới của luật đi cùng chốt của nó trong cùng một lần đổi: một hook hay một cửa hành động trong `gate.json` của luật,
   kèm một ca chặn và một ca cho qua của một lệnh gọi công cụ, dựng và chạy trước khi viết bước đó. Câu nhắc theo từ khoá là sàn
   cho vi phạm máy không thấy, không bao giờ là chốt cho vi phạm máy thấy được (một dòng agent viết, một lệnh nó gọi, một file nó
   lưu). Bước thật sự ngoài tầm máy thì gắn nhãn phán đoán (bước 8); cả một luật ngoài tầm máy mà không từ nào
   báo trước được (bước 2) thì ghi `"core": "<vì sao>"`.
8. Mỗi bước của `## Do` được `## Check` gọi tên là `Do N` (`Do 3-5` và `Do 3, 4` gọi nhiều bước) trên một dòng hoặc nói máy chặn
   hay báo đỏ cái gì, có mã đứng sau trong `gate.json`, hoặc mang một nhãn: `no duty: <lý do>` (bước chỉ giới hạn, định nghĩa hay chỉ đường),
   `repo gate: <báo hỏng cái gì>` (script kiểm riêng của repo báo hỏng bước đó) hay `judgment: <vì sao máy không thấy được vi phạm>`. Bước không
   dòng nào gọi tên là một lỗ đang mở. Chặn đứng trên nhãn: bước máy thấy được thì không bao giờ gắn nhãn phán đoán.

## Ví dụ
- Tình huống: một slot ghi "repo dùng Python chung không bao giờ có `.venv/`", và `## Check` của nó ghi `conform` báo đỏ; không mã
  nào làm việc đó, và test HS đếm chữ `conform` trong luật như là chốt.
- ✗ Sai: để slot như cũ vì chữ của nó có nhắc `conform`; mười hai ngày sau một agent dựng `.venv` theo README cũ và không gì chặn.
- ✓ Đúng: thêm `conform › forbid` và một cửa hành động vào `gate.json` của slot, kèm ca chặn và ca cho qua; `## Check` ghi tên chúng;
  `zemory gates` chỉ tính slot là có chốt khi các ca chạy được.
- Tình huống: một luật 11 bước có một hook, cho bước 6; bước 11 ghi "chỉ được nói dữ liệu đủ sau khi đã kiểm giá trị".
- ✗ Sai: tính luật là có cổng vì nó có hook; câu trả lời kế tiếp nói "đủ" sau khi chỉ đếm dòng và không gì chặn.
- ✓ Đúng: `zemory gates` liệt kê luật với `Do 1,…,5,7,…,11` còn hở; bước 11 có một hook đọc dòng hiện ra và các lệnh của lượt,
  dòng Check của nó ghi `(Do 11)`; bước không ai nhìn thấy được thì gắn `judgment: <vì sao>`.

## Máy kiểm
- Test HS: mọi luật có `gate.json` chứa `hook` · `gate` · `conform` · `read` · `prompt`, hoặc một lý do `core` (Do 2); judgment:
  từ người ta dùng cho một chủ đề chỉ tìm được bằng cách đọc lời của họ, test chỉ thấy là có `prompt`.
- Test HS: mã mà `## Check` của slot ghi trong backtick có thật trong các phép kiểm của zemory; slot được tính là có chốt theo các
  khoá trong `gate.json` và các mã nó ghi tên, không bao giờ theo chữ trong luật (Do 5).
- `zemory gates` ở repo giữ HS báo đỏ mọi slot có `## Check` hứa máy kiểm mà không có mã đứng sau, mọi slot tự khai còn lỗ, luật
  thiếu dấu cổng, luật lõi mang dấu, lõi vượt trần (Do 5, 6).
- `zemory gates` (`step-coverage.ts`) báo đỏ mọi bước của `## Do` mà không dòng `## Check` nào gọi tên bằng một chốt chặn hay nhãn
  `judgment:`, `no duty:` hay `repo gate:`, và luật có Check nói là chặn trong khi `gate.json` không có hook · act · gate · conform · read (Do 8, 6).
- Hook của guard `hook_newdo.cjs` (Do 7, 8): một lần ghi vào file đầu của luật trên HS làm `## Do` có nhiều bước đánh số hơn commit
  gần nhất thì bị chặn, trừ khi mọi bước mới được `## Check` gọi tên với `judgment:` trong khi `gate.json` còn `prompt`, hoặc
  `gate.json` có `hook` hay `prompt.act` và nhiều ca chặn kiểu lệnh gọi công cụ hơn commit gần nhất, hoặc có lý do `core`. Không có cờ.
- Câu nhắc của luật này theo các từ về luật, cổng hay chốt bị sót (Do 1, 3, 4); judgment: vi phạm có lọt vào mắt máy không, và
  có lần sót nào không, phải đọc từ việc đã làm, không từ một lệnh gọi công cụ.
- Do 2: test của HS báo hỏng luật mà `gate.json` không có khoá nào ở trên và cũng không có lý do `core`.
- Hai nhãn bên cạnh `judgment:` cho một dòng của phần này: `no duty: <lý do>` cho bước chỉ giới hạn, định nghĩa hay chỉ đường (không có gì để làm
  sai), và `repo gate: <báo hỏng cái gì>` cho bước mà script kiểm riêng của repo báo hỏng. `zemory gates` đếm hai loại này tách khỏi
  phán đoán (Do 8).

## Liên kết
- Thi hành: `Skill_Harness_RuleGate` — cách phân loại luật và dựng chốt
- Liên quan: `Rule_Gate_61_HookSafetyNet` — hook đỡ, chữ quyết
- Liên quan: `Rule_Gate_86_LawLayersAgree` — các tầng luật nối với nhau
