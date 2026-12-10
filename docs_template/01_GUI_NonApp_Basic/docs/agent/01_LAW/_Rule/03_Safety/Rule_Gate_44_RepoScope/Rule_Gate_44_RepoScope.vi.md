---
version: 18
lang: vi
---
# Rule_Gate_44_RepoScope — Chỉ ghi bên trong project đang mở

## Luật là gì
Ghi, sửa và các lệnh có ghi chỉ đụng tới thư mục của project đang mở. Project khác được đọc; ghi vào chúng bị cấm trừ khi người
dùng đã duyệt trong phiên này.

## Khi nào áp
- Sắp ghi, sửa hay chạy một lệnh có ghi.
- Đang đứng trong một repo chỉ được đọc để tham khảo.
- Sắp làm việc cho một repo khác.

## Phải làm gì
1. Ở trong thư mục của project đang mở.
2. Project khác: đọc để tham khảo thì được; mọi lần ghi mặc định bị cấm. Cần đụng vào ⇒ dừng và hỏi trước, nói rõ gì · ở đâu · vì
   sao; chỉ làm khi đã được duyệt trong phiên này. Có thể có phiên khác đang làm việc ở đó.
3. Lệnh cấm vẫn giữ kể cả khi ý định là giúp, cứu dữ liệu, hay tiện tay sửa một thứ.
4. Trong repo tham khảo ⇒ không chạy lệnh ghi vào thư mục làm việc (`zemory init` · `sync` · `reindex` · `archive` ·
   `memory scan`). Muốn lấy chuẩn của nó ⇒ đọc `docs_template/`, rồi chạy lệnh trong repo của mình.
5. Việc làm cho repo khác (sửa code, chạy một job), khi đã được duyệt, không bao giờ đụng vào harness của repo đó
   (`Rule_Gate_83_HarnessFromStore`).
6. Rời project còn gồm: ghi vào một đường dẫn tuyệt đối ngoài repo · SQL khiến server ghi file hay đổi thiết lập của nó · một lệnh
   tạo · xoá · đổi trên máy khác. Lệnh chỉ đọc thì qua.
7. Việc xuyên repo mà người dùng giao chính là sự cho phép: nêu kế hoạch một lần (gì · những repo nào · đảo được hay không), rồi
   làm mà không hỏi lại ở từng bước; chỉ commit các đường dẫn phiên này đã ghi. Guard được mở một lần cho cả việc bằng một dòng
   scope trong `.allow-outside` (cách làm: `Skill_Harness_Structure` § Ghi vào repo khác). Máy khác, SQL trên một server hay một
   thư mục ngoài scope vẫn hỏi từng việc.
8. Trước khi gọi một repo là sạch, chạy `git status` mà không giấu đầu ra lỗi của nó: mã thoát 128 nghĩa là đó không phải repo.
9. Chỗ nằm ngoài repo được chọn theo chuẩn ổ đĩa (`Struc_Disk_Data` và các cấp vùng của nó), không bao giờ tự nghĩ ra: một chương
   trình vào `Software/<Group>/<App>/{Setup,App,Data}`, code vào `Workspace/`. Được duyệt làm việc không có nghĩa là được chọn chỗ;
   một đường dẫn chuẩn không có slot thì đặt ở nơi chuẩn đặt loại của nó, hoặc đề xuất một slot lên HS.
10. Một repo CHỦ có thể cho các repo khách một chỗ của riêng chúng trong nó. Repo chủ là bên quản cả sản phẩm: nó được làm ở bất
    kỳ đâu trong đó, và chỉ mình nó giữ phần dùng chung, bản build, các test, việc phát hành và các quyền cấp. Repo khách chỉ phụ ở
    chỗ được cấp:
    a. Phiên của repo chủ ghi quyền cấp vào chính `docs/.harness.json` của nó, theo lời người dùng, gọi repo khách bằng tên thư mục
       (định dạng: `Skill_Harness_Structure` § Ghi vào repo khác). Repo khách không bao giờ ghi hay nới một quyền cấp.
    b. Repo khách ghi bên trong các đường dẫn được cấp mà không cần cờ. Mọi đường dẫn khác của repo chủ là bên ngoài, như Do 2: một
       file dùng chung nó cần đổi (một component chung, một file ngôn ngữ, một danh sách route) thì nhờ phiên của repo chủ, không
       bao giờ tự sửa.
    c. Không quyền cấp nào phủ harness và git của repo chủ: `docs/agent/` · `docs/.harness.json` · `docs/.harness-state/` ·
       `.claude/` · `.git/` · `.github/`. Một quyền cấp nêu một trong số đó không mở gì ở đó.
    d. Repo chủ commit và phát hành. Repo khách để phần sửa của mình chưa commit và nhắn phiên của repo chủ các đường dẫn nó đã đổi
       và những gì nó đã đo (`Rule_Gate_89_MessageOnlyWithWork`). Hai repo khách không bao giờ dùng chung một đường dẫn.

## Ví dụ
- Tình huống: đang làm trong một repo, agent thấy repo bên cạnh có sổ lệch chuẩn.
- ✗ Sai: chạy sync chuẩn hay sửa file trong repo bên cạnh "tiện thể".
- ✓ Đúng: chỉ làm trong project đang mở; báo điều đã thấy ở repo kia; không được phép thì không ghi gì ở đó.
- Tình huống (Do 10): một repo webapp chứa các bảng của nhiều phòng; phiên của phòng kinh doanh phải sửa bảng của chính nó.
- ✗ Sai: phiên phòng ban sửa luôn component bảng dùng chung "vì nó ở đó", rồi commit trong repo webapp.
- ✓ Đúng: `docs/.harness.json` của webapp cấp cho `Dept_ABC` các thư mục bảng của nó; phiên phòng ban chỉ sửa những chỗ đó, nhờ
  phiên webapp đổi component dùng chung, và nhắn cho nó các đường dẫn cần commit và deploy.

## Máy kiểm
- Guard chặn bốn loại trên (cờ `.allow-outside`: một việc, hoặc với một dòng `scope:` thì mọi lần ghi dưới thư mục đó - Do 7) và
  các lệnh `zemory` ghi từ một thư mục làm việc khác.
- Do 9: trước khi xét tới cờ, cửa bố cục của guard (`layout-door.cjs`) xét mọi đích ghi dưới gốc cây đã khai của máy theo chuẩn ổ
  đĩa; lệch chuẩn ⇒ bị chặn, và không cờ nào mở được. Máy chưa khai gốc (`zemory conform --layout --set-root`) thì cửa này tắt.
  Lượt quét repo của daemon đo toàn cây mỗi 6 giờ, và mỗi lần mở phiên nêu điều nó tìm thấy.
- Do 10: trước khi xét tới cờ, guard đọc dấu của repo chứa đích (file `docs/.harness.json` gần nhất phía trên đích, không bao giờ
  của chính repo này): đích nằm trong một đường dẫn được cấp cho tên thư mục của repo này thì qua mà không tốn cờ; các đường dẫn
  harness và git của Do 10c vẫn bị chặn dù quyền cấp nói gì; mọi đích khác của repo chủ được xét như trước. Test
  `backend/test/guard-grant.test.mjs` của zemory: thư mục được cấp, mẫu và lệnh shell ghi thì qua; thư mục dùng chung, phòng khác,
  tiền tố trông giống, file dấu, harness, các cờ và git vẫn bị chặn; quyền cấp nêu harness không mở gì; repo không được nêu tên và
  repo chủ không có quyền cấp nào thì bị chặn như cũ.
- Guard không thấy được đường dẫn dựng lúc chạy hay giấu trong script ⇒ phần chữ của luật quyết. Cơ chế và danh sách miễn: các ghi
  chú về guard trong `02_STRUCTURE/_Host/IDE`.

## Links · Liên kết
- Implements · Thi hành: `Skill_Harness_Structure` — the scope line and the grants of a host · dòng scope và quyền cấp của repo chủ
- Implements · Thi hành: `Skill_Harness_RepoMove` — moving a repo writes outside the working repo · dời repo là ghi ngoài repo đang làm
- Related · Liên quan: `Rule_Gate_83_HarnessFromStore` — a repo's harness changes only through HS · harness của repo chỉ đổi qua HS
- Related · Liên quan: `Rule_Gate_61_HookSafetyNet` — what the guard cannot see · thứ guard không thấy
