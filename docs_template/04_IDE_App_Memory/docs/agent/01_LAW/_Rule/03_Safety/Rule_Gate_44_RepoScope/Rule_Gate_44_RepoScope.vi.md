---
version: 25
lang: vi
---
# Rule_Gate_44_RepoScope — Chỉ ghi bên trong project đang mở

## Luật là gì
Ghi, sửa và các lệnh có ghi chỉ đụng tới thư mục của project đang mở. Project khác được đọc; ghi vào chúng bị cấm trừ khi người
dùng đã duyệt, trong phiên này hoặc ở phiên khác được trích nguyên văn (`Rule_Gate_61_HookSafetyNet` Do 6).

## Khi nào áp
- Sắp ghi, sửa hay chạy một lệnh có ghi.
- Đang đứng trong một repo chỉ được đọc để tham khảo.
- Sắp làm việc cho một repo khác.

## Phải làm gì
1. Ở trong thư mục của project đang mở.
2. Project khác: đọc để tham khảo thì được; mọi lần ghi mặc định bị cấm. Cần đụng vào ⇒ dừng và hỏi trước, nói rõ gì · ở đâu · vì
   sao; chỉ làm khi đã được duyệt, ở đây hoặc ở phiên khác được trích nguyên văn (`Rule_Gate_61_HookSafetyNet` Do 6). Có thể có phiên khác đang làm việc ở đó.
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
    kỳ đâu trong đó và giữ các quyền cấp. Repo khách nắm trọn việc ở chỗ của mình và tự làm hết, dù có hay không có phiên của repo
    chủ đang mở; nó không bao giờ giao việc đó cho phiên của repo chủ:
    a. Phiên của repo chủ ghi quyền cấp vào chính `docs/.harness.json` của nó, theo lời người dùng, gọi repo khách bằng tên thư mục
       (định dạng: `Skill_Harness_Structure` § Ghi vào repo khác). Repo khách không bao giờ ghi hay nới một quyền cấp.
    b. Repo khách ghi bên trong các đường dẫn được cấp mà không cần cờ. Một file dùng chung mà việc của nó cần (một component chung,
       một file ngôn ngữ, một danh sách route, một file truy vấn sinh ra) thì nó tự đổi, dưới dòng scope của Do 7 cho thư mục repo
       chủ, chỉ đụng tới chỗ việc của nó cần và giữ các bài kiểm của repo chủ xanh cho mọi phần khác.
    c. Không quyền cấp nào phủ harness và git của repo chủ: `docs/agent/` · `docs/.harness.json` · `docs/.harness-state/` ·
       `.claude/` · `.git/` · `.github/`. Một quyền cấp nêu một trong số đó không mở gì ở đó.
    d. Repo khách chạy các bài kiểm của repo chủ cho phần nó đụng tới (test, build), chỉ commit các đường dẫn nó đã ghi
       (`git commit --only`), và phát hành bằng chính skill phát hành của repo chủ, push theo lệnh của người dùng
       (`Rule_Gate_50_Git`). Nó không gửi phiên của repo chủ yêu cầu, lời giao hay báo cáo nào về việc của chính nó. Hai repo
       khách không bao giờ dùng chung một đường dẫn được cấp.

## Ví dụ
- Tình huống: đang làm trong một repo, agent thấy repo bên cạnh có sổ lệch chuẩn.
- ✗ Sai: chạy sync chuẩn hay sửa file trong repo bên cạnh "tiện thể".
- ✓ Đúng: chỉ làm trong project đang mở; báo điều đã thấy ở repo kia; không được phép thì không ghi gì ở đó.
- Tình huống (Do 10): một repo webapp chứa các bảng của nhiều phòng; phiên của phòng kinh doanh phải sửa bảng của chính nó.
- ✗ Sai: phiên phòng ban sửa bảng của nó, rồi nhắn phiên webapp thêm hai từ vào file ngôn ngữ dùng chung, commit các đường dẫn
  của nó và deploy, rồi ngồi chờ.
- ✓ Đúng: `docs/.harness.json` của webapp cấp cho `Dept_ABC` các thư mục bảng của nó; phiên phòng ban sửa chúng, tự thêm hai từ
  vào file ngôn ngữ dùng chung, chạy test và build của webapp, chỉ commit các đường dẫn của mình và phát hành theo lệnh người
  dùng, không nhắn gì cho phiên webapp.

## Máy kiểm
- Guard chặn bốn loại trên (cờ `.allow-outside`: một việc, hoặc với một dòng `scope:` thì mọi lần ghi dưới thư mục đó - Do 7) và
  các lệnh `zemory` ghi từ một thư mục làm việc khác (Do 1-7). Dưới một dòng scope, các đường dẫn harness và git của Do 10c, trong
  repo chứa đích, vẫn bị chặn và cờ có scope không bị tiêu (Do 5, 10c); lệnh `zemory sync` chạy ở repo đó thì qua, còn một lần
  ghi vào đường dẫn như vậy mà người dùng nêu tên thì qua bằng cờ tạo lại không có dòng scope, chỉ cho đúng lần ghi đó. Mỗi lệnh
  `zemory` được xét ở đúng thư mục nó chạy. Đường dẫn repo khai `protected` chỉ giữ bên trong repo đó; đường dẫn tuyệt đối nằm ngoài repo thì chỉ xét theo cờ và quyền cấp của
  luật này.
- Do 9: trước khi xét tới cờ, cửa bố cục của guard (`layout-door.cjs`) xét mọi đích ghi dưới gốc cây đã khai của máy theo chuẩn ổ
  đĩa; lệch chuẩn ⇒ bị chặn, và không cờ nào mở được. Máy chưa khai gốc (`zemory conform --layout --set-root`) thì cửa này tắt.
  Lượt quét repo của daemon đo toàn cây mỗi 6 giờ, và mỗi lần mở phiên nêu điều nó tìm thấy.
- Do 10: trước khi xét tới cờ, guard đọc dấu của repo chứa đích (file `docs/.harness.json` gần nhất phía trên đích, không bao giờ
  của chính repo này): đích nằm trong một đường dẫn được cấp cho tên thư mục của repo này thì qua mà không tốn cờ; các đường dẫn
  harness và git của Do 10c vẫn bị chặn dù quyền cấp nói gì; mọi đích khác của repo chủ được xét như trước. Test
  `backend/test/guard-grant.test.mjs` của zemory: thư mục được cấp, mẫu và lệnh shell ghi thì qua; thư mục dùng chung, phòng khác,
  tiền tố trông giống, file dấu, harness, các cờ và git vẫn bị chặn; quyền cấp nêu harness không mở gì; một dòng scope cho thư mục
  repo chủ mở các file dùng chung của nó và không mở đường dẫn nào trong số đó; repo không được nêu tên và repo chủ không có quyền
  cấp nào thì bị chặn như cũ.
- Hook của guard `hook_status.cjs`: `git status` mà luồng lỗi bị bỏ đi (`2>/dev/null` · `2>$null` · `2>nul`) thì bị chặn:
  mã 128, không phải repo, sẽ bị đọc thành cây sạch (Do 8).
- Guard không thấy được đường dẫn dựng lúc chạy hay giấu trong script ⇒ phần chữ của luật quyết. Cơ chế và danh sách miễn: các ghi
  chú về guard trong `02_STRUCTURE/_Host/IDE`.

## Liên kết
- Thi hành: `Skill_Harness_Structure` — dòng scope và quyền cấp của repo chủ
- Thi hành: `Skill_Harness_RepoMove` — dời repo là ghi ngoài repo đang làm
- Liên quan: `Rule_Gate_83_HarnessFromStore` — harness của repo chỉ đổi qua HS
- Liên quan: `Rule_Gate_61_HookSafetyNet` — thứ guard không thấy
