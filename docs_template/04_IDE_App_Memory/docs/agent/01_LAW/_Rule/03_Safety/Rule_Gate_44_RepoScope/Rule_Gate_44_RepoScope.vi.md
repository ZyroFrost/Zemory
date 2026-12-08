---
version: 15
lang: vi
---
# Rule_Gate_44_RepoScope — Write only inside the open project

## Luật là gì
Ghi, sửa và chạy lệnh có ghi chỉ đụng thư mục của dự án đang mở. Dự án khác đọc được; ghi vào thì cấm, trừ khi người dùng cho phép
trong phiên này.

## Khi nào áp
- Sắp ghi, sửa hay chạy lệnh có ghi.
- Đang đứng trong một repo chỉ để tham khảo.
- Sắp làm việc giùm một repo khác.

## Phải làm gì
1. Chỉ ở trong thư mục của dự án đang mở.
2. Dự án khác: đọc tham khảo được; mọi thao tác ghi cấm mặc định. Cần đụng ⇒ dừng, hỏi trước, nêu làm gì · ở đâu · vì sao; chỉ làm
   khi được chấp thuận trong phiên. Nơi khác có thể đang có phiên khác làm việc.
3. Cấm cả khi ý định là giúp, cứu dữ liệu, hay tiện tay sửa luôn.
4. Đứng trong repo tham khảo ⇒ không chạy lệnh ghi theo thư mục làm việc (`zemory init` · `sync` · `reindex` · `archive` ·
   `memory scan`). Muốn lấy chuẩn ⇒ đọc `docs_template/`, rồi chạy lệnh ở repo của mình.
5. Làm việc giùm repo khác (sửa mã, chạy việc), khi đã được cho phép, không đụng harness của repo đó
   (`Rule_Gate_83_HarnessFromStore`).
6. Ra ngoài dự án còn gồm: ghi ra đường tuyệt đối ngoài repo · SQL bắt máy chủ ghi file hay đổi cấu hình máy chủ · lệnh tạo · xoá
   · đổi chạy trên máy khác. Lệnh chỉ đọc cho qua.
7. Việc chéo repo do chính người dùng giao là lời cho phép: báo kế hoạch một lần (làm gì · repo nào · đảo được không), rồi làm, không
   hỏi lại từng bước; chỉ commit đúng đường phiên này đã ghi. Guard mở một lần cho cả việc: ghi dòng `scope: <thư mục repo đó>`
   vào `.allow-outside`; cờ phủ mọi lần ghi trong thư mục đó khi còn được dùng ít nhất mỗi giờ một lần. Máy khác, SQL trên máy
   chủ hay thư mục ngoài scope vẫn hỏi từng việc.
8. Trước khi kết luận một repo sạch, chạy `git status` không giấu đầu ra lỗi: mã thoát 128 nghĩa là không phải repo.
9. Chỗ đặt một thứ ngoài repo do chuẩn ổ đĩa chọn (`Struc_Disk_Data` và các cấp vùng của nó), không bao giờ tự chế: chương trình vào
   `Software/<Nhóm>/<Ứng dụng>/{Setup,App,Data}`, mã vào `Workspace/`. Được cho phép làm việc không có nghĩa là được chọn chỗ; đường
   mà chuẩn không có slot thì đặt vào chỗ chuẩn dành cho loại của nó, hoặc đề xuất slot lên HS.
10. Một repo CHỦ được cấp cho repo khách một chỗ riêng bên trong nó (v15, người dùng 08/12: "dashboard như tổng quản full module
    dashboard, nó làm phần nào cũng dc, còn mấy dept khác có thể phụ nhưng đúng chỗ nó dc cấp"). Repo chủ là tổng quản của cả sản
    phẩm: làm được mọi chỗ, và một mình giữ phần dùng chung, build, test, phát hành và các quyền cấp. Repo khách chỉ phụ đúng chỗ
    được cấp:
    a. Phiên của repo chủ ghi quyền cấp vào `docs/.harness.json` của chính nó, theo lời người dùng, gọi repo khách bằng tên thư mục:
       `"grants": [{"repo": "Dept_ABC", "paths": ["backend/app/abc/", "docs/plan/17_abc_*.md"], "by": "<lời người dùng, ngày>"}]`.
       Đường kết thúc bằng `/` là cấp cả thư mục; `*` là mọi tên trong một thư mục. Repo khách không bao giờ ghi hay nới quyền cấp.
    b. Repo khách ghi trong đường được cấp, không cần cờ. Mọi đường khác của repo chủ vẫn là bên ngoài như mục 2: cần sửa file dùng
       chung (thành phần chung, file ngôn ngữ, danh sách route) thì nhờ phiên repo chủ, không tự sửa.
    c. Không quyền cấp nào phủ harness và git của repo chủ: `docs/agent/` · `docs/hooks/` · `docs/.harness.json` ·
       `docs/.harness-state/` · `.claude/` · `.git/` · `.github/`. Quyền cấp có ghi tên các chỗ đó cũng không mở được gì.
    d. Repo chủ commit và phát hành. Repo khách để nguyên phần sửa chưa commit, chạy phần kiểm của repo chủ cho chỗ mình đụng khi
       chạy được, rồi nhắn phiên repo chủ các đường đã sửa và số đo (`Rule_Gate_89_MessageOnlyWithWork`); repo chủ xem, chạy cổng,
       commit đúng các đường đó (`--only`) và deploy. Hai repo khách không bao giờ chung một đường.

## Ví dụ
- Tình huống: đang làm ở một repo, agent thấy repo bên cạnh có sổ sách lệch chuẩn.
- ✗ Sai: chạy lệnh đồng bộ chuẩn hoặc sửa file ở repo bên cạnh "cho tiện".
- ✓ Đúng: chỉ thao tác trong dự án đang mở; điều thấy ở repo kia thì báo lại; chưa được cho phép thì không ghi gì sang đó.
- Tình huống (mục 10): một repo webapp chứa board của nhiều phòng; phiên phòng kinh doanh cần sửa board của chính mình.
- ✗ Sai: phiên phòng sửa luôn thành phần bảng dùng chung "vì nó nằm đó", rồi commit trong repo webapp.
- ✓ Đúng: `docs/.harness.json` của webapp cấp cho `Dept_ABC` các thư mục board của nó; phiên phòng chỉ sửa ở đó, nhờ phiên webapp
  sửa thành phần dùng chung, rồi nhắn nó các đường cần commit và deploy.

## Máy kiểm
- Guard chặn bốn nhóm trên (cờ `.allow-outside`: một việc, hoặc có dòng `scope:` thì mọi lần ghi trong thư mục đó - mục 7)
  và lệnh `zemory` có ghi chạy từ thư mục làm việc khác.
- Mục 9: trước khi xét cờ, cửa bố cục của guard (`layout-door.cjs`) chấm mọi đường ghi nằm dưới gốc cây đã khai của máy theo chuẩn ổ
  đĩa; sai chuẩn ⇒ chặn, không cờ nào mở được. Máy chưa khai gốc (`zemory conform --layout --set-root`) thì cửa tắt. Việc quét repo
  của daemon đo cả cây mỗi 6 giờ, và mỗi lần mở phiên đều nêu những gì nó tìm thấy.
- Mục 10: trước khi xét cờ, guard đọc marker của repo chứa đường đích (`docs/.harness.json` gần nhất phía trên nó, không bao giờ
  là của repo đang làm): đích nằm trong đường đã cấp cho tên thư mục của repo này thì qua, không tiêu cờ; các đường harness và git
  của mục 10c vẫn chặn dù quyền cấp ghi gì; mọi đích khác của repo chủ xét như cũ. Test `backend/test/guard-grant.test.mjs` của
  zemory: thư mục cấp, mẫu tên và lệnh shell ghi thì qua; thư mục chung, phòng khác, tiền tố giống, marker, harness, cờ và git vẫn
  chặn; quyền cấp ghi tên harness không mở gì; repo không được nêu tên và repo chủ không có quyền cấp thì chặn như cũ.
- Guard không thấy đường dựng lúc chạy hay nằm trong script ⇒ chữ của luật là tầng quyết định. Cơ chế và danh sách miễn: ghi chú
  guard ở `02_STRUCTURE/_Host/IDE`.
