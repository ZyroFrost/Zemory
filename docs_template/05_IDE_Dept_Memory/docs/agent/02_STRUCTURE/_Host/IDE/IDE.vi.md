---
version: 16
lang: vi
---
# IDE Hệ IDE — agent trong trình soạn code

- Phạm vi: agent chạy trong panel của trình soạn code (extension), mở theo folder đang mở trong trình soạn.
- Mở dự án: mở folder dự án trong trình soạn → mở panel agent → dán câu bootstrap của bộ (bộ Memory: `zemory init --kit <số>`).
- Bộ ráp được: bộ Basic và bộ Memory.
- Kiểm môi trường (doctor):
  - Node ≥ 20 và Git có trên PATH (hook guard là hook Node; Git cho mã thoát 2 và chốt commit);
  - bộ Memory: lệnh `zemory` có trên PATH, `zemory doctor` xanh trong folder dự án;
  - lệnh hook neo theo `CLAUDE_PROJECT_DIR`, không theo folder làm việc của phiên.

## Bộ chốt máy (guard)

- `zemory hook guard` sinh bộ chốt từ marker `.harness.json` (khoá `protected` · `secretNames` · `allowedRoots` · `allowedSqlServers` · `repoGates` · `readFirst`): `policy.json` (luật đã dịch) · `guard.cjs` (hook `PreToolUse`, chặn trước khi hành động chạm đĩa hoặc mạng) · `precommit-guard.cjs` (chặn bí mật lọt vào staging, kể cả commit do người làm).
- Guard là chuẩn, không phải tuỳ chọn: lệnh tự cắm guard vào `.claude/settings.json` › `PreToolUse` với matcher đủ `Write|Edit|MultiEdit|NotebookEdit|Read|Bash|PowerShell|Agent|Task|Workflow|Grep|Glob|SendMessage|Monitor|WebFetch|WebSearch|mcp__.*`, giữ nguyên mọi hook khác của repo. Pre-commit tự cắm khi repo chưa có; repo đã có pre-commit riêng ⇒ báo ra, thêm dòng gọi guard bằng tay.
- Mỗi luật có hook mang `hook*.cjs` trong folder luật; guard gọi lần lượt từng file.
- Phép kiểm: `zemory doctor` đỏ khi guard chưa cắm hoặc matcher thiếu công cụ; `zemory gates --all` đo mọi repo có thật sự chạy guard · pre-commit.

## Cờ dùng một lần

- Cờ `.allow-*` (trong `docs/.harness-state/`) cho qua đúng một việc đã được duyệt; agent chỉ tạo cờ sau khi được cho phép rõ trong phiên (`Rule_Gate_61_HookSafetyNet`).
- Guard cho qua rồi đóng dấu `ZEMORY-USED <vân tay lệnh> <thời điểm>` vào chính file cờ, không xoá ngay: trong 90 giây đúng lệnh đó được thử lại; xin việc khác hoặc quá hạn ⇒ cờ bị thu hồi. Nhóm bí mật không có cờ.

## Đường cấm ghi (`protected`)

- Đường cấm ghi của repo khai ở khoá `protected` của marker; harness được bảo vệ ở mọi repo dù có khai hay không (`Rule_Gate_79_HarnessEdit`).
- `protected` nhận glob, không chỉ tiền tố: `data/*/01_raw` phủ đầu vào gốc của mọi case, kể cả case chưa có.
- Chỉ khai thứ chỉ đọc (đầu vào gốc · két bí mật). Không khai sản phẩm repo đang xây: cổng kêu ở mọi lượt sửa thường ngày sẽ bị bỏ qua; chống sửa nhầm sản phẩm bằng git.

## Việc ra ngoài dự án (`Rule_Gate_44_RepoScope`)

- Guard chặn bốn nhóm, một cờ chung `.allow-outside`:
  1. ghi ra đường tuyệt đối ngoài repo (Write/Edit · `>`/`>>` · `cp`/`mv`/`robocopy` · `mkdir`/`New-Item`/`Set-Content`/`Out-File`/`tee`/`touch` · trình thông dịch chạy lệnh ghi); miễn thư mục tạm của hệ thống · `~/.claude` · `/dev/null` · `NUL` · đường khai ở `allowedRoots`;
  2. SQL bắt máy chủ ghi file (`BACKUP … TO DISK` · `RESTORE … FROM DISK` · `CREATE DATABASE … FILENAME`);
  3. SQL đổi cấu hình máy chủ (`sp_configure` · linked server · `CREATE/DROP/ALTER DATABASE`); marker khai `allowedSqlServers` ⇒ chặn thêm máy chủ ngoài danh sách;
  4. lệnh chạy trên máy khác (`ssh` · `Invoke-Command` · `Enter-PSSession` · `psexec` · `winrs`) mà payload tạo · xoá · đổi; chép lên máy khác bằng `scp`/`rsync`. Lệnh chỉ đọc cho qua.
- Giới hạn: guard không thấy đường hay SQL dựng lúc chạy, nằm trong biến hay trong file script, và đường tương đối sau khi `cd` ra ngoài; luật chữ là tầng quyết định.

## Đọc trước khi ghi (`Rule_Gate_59_ReadFirst`)

- Chốt read-first so theo nội dung từng dòng: dòng đã thấy (qua Read, hoặc tự ghi bằng Edit/Write) không phải đọc lại; file đổi ngoài Edit/Write ⇒ chỉ đòi đúng các dòng đã đổi.
- Nén context không bắt đọc lại lõi, hiến pháp, sổ việc hay spec: hook `SessionStart` chèn lại nguyên văn lõi và hiến pháp. Skill thì khác: chỉ lần Read (hoặc nạp theo tên) sau lần nén cuối (bản ghi `compact_boundary` của transcript) mới tính, nên lần ghi đầu vào phần skill lo sau khi nén sẽ đòi đọc lại.
- Chưa đọc xong danh sách bắt buộc thì mọi lời gọi trừ Read bị giữ, cả lệnh chỉ xem (`cat` · `git status` · `zemory memory …` · `peers`), và cả lúc kết thúc lượt: `zemory hook stop` gọi `readFirstAtStop` của chốt và giữ câu trả lời mỗi lượt một lần (lần stop thứ hai, `stop_hook_active`, cho qua). Đọc xong thì lệnh chỉ xem qua; lệnh có tác động có thể vẫn cần file của riêng nó.
- Khai thêm file bắt đọc: khoá marker `readFirst`. Host không ghi transcript ⇒ cho qua (fail-open).

## Phiên và nhắn liên phiên

- Tiêu đề phiên theo khuôn `<Repo>_<Brand>_<d-m-yyyy>` (`<Repo>` = tên folder repo, đúng hoa thường, đổi mọi `_` thành `-` và bỏ `_` ở đầu - `_` ngăn các phần, `-` nối chữ trong cùng một phần, như ngày: `Shop_Admin` → `Shop-Admin_Claude_21-12-2026`, `_Core` → `Core_…`, `Dept_XY` → `Dept-XY_…`; tên folder giữ nguyên, tiêu đề còn mang tên folder vẫn được nhận là của repo đó tới khi hook đặt lại; `<Brand>` = hãng/nền của agent — `Claude`, `Codex`, `Gemini` — không bao giờ là tên model như `Opus`; ngày không đệm số 0); không có chữ chủ đề: giữa brand và ngày không có gì khác, tiêu đề mang chữ chủ đề là lệch khuôn và được đặt lại; phiên thứ hai trong ngày ⇒ thêm `_<số>` sau ngày. Chỉ phiên web chat lưu trong Global Memory (`zemory memory retitle`) giữ chữ chủ đề trước ngày. Phiên được đặt tiêu đề ngay ở tin nhắn đầu, bởi hook prompt (`zemory hook prompt`, skill `Skill_Harness_SessionOpen`): hook đưa host tiêu đề (`sessionTitle` của `UserPromptSubmit`), host đổi tiêu đề và tên nhắn tin cùng lúc, như `/rename`. Tiêu đề dựng từ repo và ngày phiên mở đầu tiên; tiêu đề `/clear` mang sang bị thay; tiêu đề đã đúng khuôn, đúng ngày và không phiên nào khác mang thì được giữ. Người dùng vẫn đổi tay được; hook không bao giờ đổi ngược lại. `zemory peers --all --check` chấm mọi phiên; `--fix` không kèm `--session` in kế hoạch cho mọi phiên, `--apply` chỉ chạy khi được yêu cầu.
- Nhắn agent ở phiên hoặc repo khác: chỉ nhắn phiên đang chạy có tiêu đề chuẩn; repo nhiều phiên ⇒ phiên có ngày mới nhất. Tiêu đề không phải địa chỉ gửi: trước mỗi lần gửi chạy `zemory peers` rồi gửi tới địa chỉ có ★; không có ★ ⇒ không gửi, báo phiên đích cần đặt tiêu đề. Trả lời tin đến ⇒ dùng đúng địa chỉ `from` của tin.
- Phép kiểm: hook toàn máy `zemory hook send-guard` chặn gửi tới phiên không có ★.
- Một phiên có hai tên: tên nhắn tin (thứ `SendMessage` gửi tới) và tiêu đề trong danh sách phiên (dòng `custom-title` cuối cùng
  trong transcript của phiên). Host đổi cả hai cùng lúc, khi gặp `/rename` hoặc một tiêu đề do hook đưa. Một dòng `custom-title`
  nối vào transcript của phiên đang chạy không giữ được: host ghi đè bằng tiêu đề nó đang giữ, và tên nhắn tin không đổi theo.
  Nhắn phiên mà bảng phiên đánh dấu; trả lời thì gửi về đúng địa chỉ `from` của tin đã nhận.
- Cả hai tên theo luật tiêu đề, và hai phiên của một repo không trùng tên nhắn tin. Một phiên có thể mở ra đã mang tên nhắn tin
  của một phiên cũ (host lấy tên của phiên nó được mở từ). Hook prompt đổi tên cho nó: host không nhận tiêu đề từ hook nếu tiêu
  đề đó bằng tiêu đề host đang giữ, nên phiên có tiêu đề đúng mà tên nhắn tin sai sẽ đi qua một tiêu đề trung gian
  (`<Repo>_<Brand>_Retitle_<d-m-yyyy>`) trong một tin nhắn, rồi tới tiêu đề đúng. Bốn tin nhắn mà host vẫn không nhận ⇒ phiên tự
  gõ `/rename <tiêu đề>` vào chính ô nhập của nó (skill session-open, bước 1). Không bao giờ nhờ người dùng đổi tên phiên.
- Một phiên host chuyển sang mã mới (transcript cũ kết thúc bằng dòng `continued-in`) vẫn là phiên đó: giữ tiêu đề theo ngày
  mở đầu tiên, không lấy ngày của mã mới.

## Máy chạy trình soạn thảo

- Giải phóng RAM hay CPU nghĩa là dọn chỗ CHO trình soạn thảo người dùng đang làm việc; không bao giờ đề xuất đóng nó.
- Cảnh báo diệt virus nêu một dòng lệnh PowerShell ẩn do host của agent chạy (Windows Defender `PowhidSubExec`) là bắt dòng
  lệnh, không phải file: dương tính giả đã biết, không có gì để xoá.

## Bẫy của chính công cụ agent dùng
- Dòng shell có `$(...)` hay dấu backtick gửi từ PowerShell qua `wsl` / `docker exec` / `sh -c` bị từng tầng phân tích lại; thứ
  tới được `sh` không phải thứ đã gõ, và một `$(find …)` bị méo sẽ chạy dữ liệu như mã. Mọi thứ hơn một lệnh trơn ⇒ ghi ra file
  script rồi chạy `sh <file>`.
- Bản vá nhiều dòng (regex có `\r\n`, template literal, backtick) ghi ra file script bằng công cụ ghi file rồi chạy `node <file>`,
  không bao giờ nhét thẳng qua `node -e` hay heredoc, vì chúng nuốt một tầng dấu gạch ngược.
- Heredoc nối thêm vào file không bao giờ đứng sau `&&`: lệnh trước hỏng thì heredoc bị bỏ qua mà không báo gì. Thêm test xong
  thì đếm số ca đã chạy so với số mong đợi.
- Ký tự thoát gõ vào công cụ sửa file có thể thành ký tự thật (`\0` thành byte NUL). File nguồn bị đọc thành nhị phân ⇒ tìm byte
  điều khiển trong đó trước khi gọi là báo oan.
