---
version: 34
lang: vi
---
# Rule_Gate_27_HarnessLanguage — Docs harness viết thế nào, và dùng từ gì

## Luật là gì
Mỗi phần harness (luật, khung hiến pháp, slot, structure, skill) có MỘT file gốc `<phần>.md` viết tiếng Anh: file duy nhất agent
đọc, và là nguồn sự thật. Bản dịch cho mỗi ngôn ngữ người đọc nằm cạnh nó thành file riêng `<phần>.<mã ISO 639-1>.md`
(`Rule_Gate_27_HarnessLanguage.vi.md`). Docs harness viết bằng giọng đặc tả trơn, mỗi thứ một từ cố định, và không bao giờ ghi
ngày một quyết định. Mọi thứ repo đẩy lên đều không trích lời người: tài liệu, ví dụ, code, script, lời commit.

## Khi nào áp
- Viết hay sửa bất kỳ doc harness nào.
- Gọi tên một thứ của harness trong bất kỳ văn bản nào agent đọc, hoặc HS hay DW ở mọi chỗ agent viết (Do 7).
- Viết bất kỳ file nào git giữ, và bất kỳ lời commit nào (Do 4).

## Phải làm gì
1. Viết file gốc chỉ bằng tiếng Anh. Ngôn ngữ của người đọc nằm trong các file dịch bên cạnh, mỗi ngôn ngữ một file; thêm một
   ngôn ngữ là chép file gốc sang `<phần>.<mã>.md` rồi dịch. Phần không có bản dịch vẫn đủ.
2. Bản dịch có cùng các mục và cùng số bước với file gốc, và `version:` bằng version của file gốc mà nó dịch từ. Sửa file gốc
   trước, rồi đưa từng bản dịch lên version đó.
3. Luật viết theo quy cách luật (`Skill_Harness_RuleGate` §0, `Rule_Gate_103_LawSpecFirst`); slot viết theo quy cách slot
   (`Skill_Harness_Structure` § Viết một slot). Agent ở máy khác làm theo được mà không phải hỏi.
4. Không trích lời ai đã nói, ở mọi thứ repo đẩy lên: mọi file git giữ (file gốc, bản dịch, ví dụ trong `gate.json`, hook, script,
   comment trong code) và mọi lời commit. Ý của người đó được viết thành lời mô tả giữ đúng ý họ: điều kiện và cách làm. Ví dụ cần
   một câu gõ thì đặt ra một câu cho nó, bằng lời thường. Docs harness còn không ghi ngày quyết định, không tên người hay e-mail,
   không đường dẫn mang tên người. Lời, ngày và sự cố ghi vào `05_CHANGES` và Global Memory; repo mở cho người ngoài thì giữ hai chỗ
   đó ngoài git.
5. Dùng các từ ở bảng dưới; không bao giờ viết "kho" đứng một mình — viết DW hoặc HS.
6. Gọi một thứ có tên trong hệ (vai, lệnh, phần, khoá) bằng định danh tiếng Anh của nó, ở mọi ngôn ngữ: `workspace-manager`,
   `dept`, `zemory sync`. Một tên viết trọn một ngôn ngữ: không bao giờ một nhãn nửa Anh nửa Việt cho một thứ có tên ("repo con").
   Câu chữ xung quanh trơn và chuyên nghiệp.

| Từ | Nghĩa |
|---|---|
| HS (harness store) | `docs_template/_Store` trong zemory — nơi duy nhất làm ra luật, khung, slot, structure và skill |
| DW | data warehouse của vùng ("kho dữ liệu") |
| bộ (set) | một thư mục `docs_template/0N_*` lắp từ HS |
| phần (part) | một thư mục trên HS: một luật, một khung, một slot, một structure hay một skill |
| luật (law) | một phần trong `01_LAW/_Rule`, dùng chung cho mọi repo của một bộ |
| khung (frame) | một phần trong `01_LAW/_Cons` buộc repo khai một loại bất biến trong `Cons.md` của nó |
| bộ luật · chương | thư mục gom luật (`01_Harness` …) · khung (`01_Scope` …) theo chủ đề |
| sổ (ledger) | `04_TODO.md` · `05_CHANGES.md` — trí nhớ của repo, không phải harness |
| tổng quản (owner) | repo quyết định khung và chuẩn của repo khác (`Struc_Region_Workspace`) |
| `workspace-manager` · `dept` | vai của repo quản một workspace và của các repo phòng ban nó quản (`role.name` trong structure của chúng) |
| bộ truy vấn · thư viện icon · từ điển | các truy vấn có tên · icon của vùng · từ điển nghiệp vụ của vùng |
| hàng tồn ("tồn kho" · "nhập kho" · "kho hàng") | hàng trong kho hàng — từ nghiệp vụ, không phải DW |
7. Tên ngắn HS (harness store) và DW (data warehouse) dùng ở mọi chỗ agent viết: câu trả lời, plan, sổ, lời commit, tin nhắn
   sang phiên khác.

## Ví dụ
- Tình huống: thêm một luật mới sau một sự cố mất dữ liệu.
- ✗ Sai: luật kể lại sự cố, trích lời người dùng kèm ngày, và gọi data warehouse bằng một từ cũng có thể là HS.
- ✓ Đúng: file gốc tiếng Anh của luật nêu When · Do · Check và viết "sửa bảng trong DW", còn `.vi.md` nói đúng như vậy bằng tiếng
  Việt ở cùng version; câu chuyện, lời nói và ngày vào changelog.
- Tình huống (Do 4): người dùng phàn nàn bằng lời gắt rằng một cửa sổ cứ giành quyền gõ; agent sửa lỗi đó.
- ✗ Sai: comment trên chỗ sửa, ví dụ trong `gate.json` và lời commit mang nguyên câu phàn nàn.
- ✓ Đúng: comment nói cửa sổ tự mở không bao giờ giành quyền gõ, ví dụ là một câu thường đặt ra cho ca đó, còn câu phàn nàn nằm
  trong `05_CHANGES`.
- Tình huống: cần harness bằng tiếng Nhật.
- ✗ Sai: thêm chữ Nhật dưới chữ Anh ngay trong file gốc, nên mỗi lần agent đọc phải trả cho cả hai.
- ✓ Đúng: viết `Rule_Gate_27_HarnessLanguage.ja.md` cạnh file gốc với cùng năm mục và bảy bước `Do`, `version:` bằng của file gốc.

## Máy kiểm
- Guard chặn agent Read một bản dịch (`<phần>.<mã>.md` trong HS hay trong bất kỳ `docs/agent` nào) và chỉ sang file gốc tiếng
  Anh; mở một bản dịch để sửa cần cờ dùng một lần `.allow-translation`.
- Phép kiểm HS báo đỏ file gốc mang mục của ngôn ngữ khác, và bản dịch thiếu một mục hay có số bước `Do` khác file gốc. Bản dịch
  có `version:` thấp hơn file gốc được nêu tên (chỉ khuyên) (Do 1, 2).
- Một hook chặn, trong dòng mới của doc harness: lời trích của một người, ngày quyết định, e-mail, đường dẫn mang tên người. Một
  từ quyết định cạnh một ngày (`chốt` · `decided` · `approved` … + ngày) và lời trích sau `nói:` · `said:` bị bắt dù không có
  từ nào gọi tên người; một từ chỉ vai (`the person` · `the requester` · `người dùng` …) cạnh một ngày hay trước một lời trích,
  và một ngày đứng trước lời trích từ ba từ trở lên cũng bị bắt. Cụm chữ mà lần sửa chỉ mang theo từ đoạn nó thay thì qua;
  dòng do lệnh shell ghi cũng bị xét như vậy. Cổng HS đếm cùng các dòng này: một file HS không được tệ hơn HEAD (Do 4).
- Cùng hook đó chặn lời của người trong chữ mới của mọi file git giữ và trong lời commit, ghi bằng công cụ ghi file, lệnh shell
  hay `zemory gates learn`: một đoạn trong ngoặc từ ba từ trở lên có chữ viết tắt khi chat, hoặc đứng sau một từ chỉ vai hay một
  ngày rồi dấu hai chấm; và một đoạn từ năm từ trở lên mà người dùng đã gõ trong phiên này, ở tài liệu, comment, ví dụ hay lời
  nhắn. Không xét: hai sổ, plan, archive, `attic/`, `external/`, `data/`, thứ git bỏ qua; bài test được giữ một câu tự đặt có
  chữ viết tắt, và file `.json` trong một thư mục `resources/` được giữ nhãn của báo cáo đúng như hệ gốc viết: ở đó riêng chữ viết
  tắt không phải là lời trích, còn đoạn trong ngoặc đứng sau một từ chỉ vai hay một ngày, và lời gõ trong phiên này, thì vẫn là
  lời trích. Lúc commit cũng chặn, dù ai ghi file (`precommit-guard.cjs`). Phép kiểm HS đọc mọi file của một phần, cả ví dụ,
  và test `no-quotes.test.mjs` của zemory quét mọi file git giữ, trừ các bản chép `zemory sync` ghi từ HS, vì chính HS đã được
  đọc. Máy không thấy lời không có dấu ngoặc, và lời của phiên cũ không mang dấu hiệu nào ở trên (Do 4).
- Cùng hook đó chặn chữ "kho" đứng một mình trong dòng mới của MỌI file văn xuôi repo viết — doc harness, plan, hai sổ, spec của
  case, README (trừ archive và attic): viết DW hoặc HS. Nó cho qua "kho dữ liệu" và các từ kho hàng "tồn kho" · "nhập kho" ·
  "xuất kho" · "kiểm kho" · "kho hàng" (Do 5).
- Cùng hook đó chặn nhãn lai "repo con" · "repo cha" trong dòng mới của cùng các file: gọi tên vai (`dept`), hoặc nói repo đó là
  gì bằng một ngôn ngữ. Cổng HS đếm cùng các từ này: một file HS không được tệ hơn HEAD (Do 6).
- Tiếng Việt hỏng (không dấu) do `Rule_Gate_31_NoBrokenVietnamese` chặn.
- Bản thân giọng văn là phán đoán.
- Câu trả lời: chữ "kho" đứng một mình trong một dòng agent cho người xem bị chặn như vậy (Do 7).
- Guard (`reply-door.cjs`): ở mỗi lời gọi công cụ, phần chữ agent viết từ kết quả công cụ gần nhất và mô tả của lời gọi được xét
  bằng cùng phép kiểm trước khi lời gọi chạy; trúng thì chặn lời gọi kèm đường dẫn tới luật, không cờ, và viết lại dòng đó thì qua. Cuối
  lượt chỉ xét phần chữ sau kết quả công cụ cuối cùng (repo không có guard: cả lượt).
- Do 3; judgment: một phần có viết đúng quy cách của nó không đọc từ văn bản; `Rule_Gate_103_LawSpecFirst` giữ việc đọc trước lần ghi đầu.

## Liên kết
- Thi hành: `Skill_Harness_RuleGate` — quy cách luật: năm phần và lượt đọc như người mới
- Thi hành: `Skill_Harness_Structure` — quy cách slot
- Liên quan: `Rule_Gate_31_NoBrokenVietnamese` — tiếng Việt có dấu
- Liên quan: `Rule_Gate_02_ReaderText` — văn bản cho người đọc ngoài harness
- Liên quan: `Struc_Region_Workspace` — tổng quản là gì
