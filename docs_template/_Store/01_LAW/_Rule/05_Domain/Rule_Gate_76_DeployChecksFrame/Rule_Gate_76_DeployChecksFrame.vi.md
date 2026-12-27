---
version: 23
lang: vi
---
# Rule_Gate_76_DeployChecksFrame — App của một hệ chỉ deploy qua bộ kiểm chung của khung

## Luật là gì
App mang khung của hệ (ghim một bản trong `frontend/config/shell.json`: `latest` hoặc một con số) chỉ ship một bản build qua một phép kiểm trình duyệt nạp
luật chung của khung: `RULES` · `PROBES` · `DIALOG_RULES` của `scripts/sneat_glass_check.mjs`, cộng `RULES` của
`scripts/report_layout_check.mjs` khi app có trang báo cáo (`data-rp-page`). Phép kiểm của app đó còn đo hiệu ứng khi chúng đang
chạy (`fxLive` của `scripts/fx_live_check.mjs`) trên mọi trang báo cáo ở mọi màn bắt buộc (`REQUIRED_SCREENS` của
`scripts/screens.mjs`): không bản build mới nào bỏ qua một màn. Không công tắc nào của deploy bỏ được phép kiểm. Mọi bản build ship
trước và được kiểm ngay sau, trên chính bản đã ship; một lỗi đỏ được nói ra và sửa ngay. Bản khung ghim không bao giờ thấp hơn sàn
của hệ; thấp hơn bản mới nhất là cảnh báo, không chặn: hook dừng lần deploy đầu tiên như vậy của phiên một lần, chạy lại đúng lệnh đó thì qua.

## Khi nào áp
- Chạy script deploy của một app ghim bản khung (`deploy*.ps1` · `deploy*.sh`), không phải kiểm khô (`-Check`) hay rollback (`-Rollback`): hai lần chạy đó không ship gì mới. Lần deploy mang `-Revert <commit>` ship một bản build mới nên không phải rollback (Do 2).
- Chạy tay phép kiểm trình duyệt của một app như vậy, hoặc nhờ phiên khác chạy.

## Phải làm gì
1. Deploy cài trước, rồi chạy phép kiểm trình duyệt trên bản đã ship (cách làm: `Skill_App_ShellUse` §6). Đỏ ⇒ deploy tự báo hỏng,
   lỗi đỏ được nói ra, sửa và ship lại ngay. Người dùng không phải chờ phép kiểm nào mới có bản build. Các cổng nhanh của chính script
   deploy (vài giây: đăng nhập fail-closed, tài khoản, đường dẫn khung) vẫn chạy trước khi cài. Deploy không bao giờ chờ máy: phép
   kiểm cần máy rảnh thì chờ sau khi cài, không bao giờ bắt việc cài phải chờ.
2. `-Revert <commit>` vẫn được nhận: nó nêu commit mà bản build gỡ lỗi của nó, để ghi sổ; thứ tự giống mọi lần deploy.
3. Phép kiểm đó nạp các tên chung, trực tiếp hoặc qua runner của hệ (`Skill_App_ShellUse` §6). App có trang báo cáo còn nạp luật
   báo cáo, và chạy `fxLive` trên mọi trang báo cáo ở từng màn của `REQUIRED_SCREENS`.
   Phép kiểm phủ mọi trang mà menu của chính app trỏ tới: phép kiểm riêng đi theo một danh sách trang thì gọi `pagesCover` của
   `scripts/pages_cover.mjs` (trang có trong menu mà thiếu trong danh sách, hay `--only` không khớp trang nào, là đỏ); runner
   của hệ tự đi theo menu.
   Bước kiểm sau khi cài chỉ kiểm những trang mà bản đó đụng tới, ở đủ 7 màn bắt buộc (`REQUIRED_SCREENS`), nền sáng và nền tối như
   hiện nay: trang có file bị sửa; còn khi một phần chung bị sửa (khung, component dùng chung, CSS chung) thì một trang mẫu của mỗi
   bảng thay cho mọi trang dùng phần đó. Danh sách trang được tính từ thay đổi giữa bản đang chạy và bản cài, và in ra trước khi
   kiểm. Trang không bị đụng tới thì không kiểm lại. Kiểm toàn bộ mọi trang chỉ chạy khi chủ yêu cầu.
4. Không bao giờ thêm công tắc bỏ phép kiểm (`-SkipLive`, `-NoCheck` ...), và không bao giờ chạy deploy với nó. Phép kiểm chạy sau
   khi cài, không bao giờ không chạy.
5. Bản ghim ở mức bằng hoặc trên sàn trong `shell_floor.json` cạnh luật này. Repo quản hệ nâng sàn khi một bản build sửa lỗi nặng
   của khung, và ghi bản mới nhất vào đó trước khi phát một bản (`Skill_App_Shell`).
6. Phép kiểm đứng trên cổng riêng của app và chỉ dừng các tiến trình chính deploy đã mở, theo id cùng cây của nó - không bao giờ
   dừng thứ đang nghe trên một cổng, vì đó có thể là phép kiểm của app khác đang chạy dở (`Skill_App_ShellUse` §6).
7. App lấy khung từ server ở mỗi lần tải và không bao giờ đóng khung vào bản build, nên một bản sửa khung phát một lần là tới mọi
   app ở lần tải kế tiếp: với một bản sửa khung, app không chạy build hay deploy nào của riêng nó. App React làm việc này qua plugin build của khung (khung 1.51.0 trở lên) với
   `{"version": "latest"}` trong `frontend/config/shell.json`; một con số ở đó chỉ để giữ một bản cho rollback (cách làm:
   `Skill_App_ShellUse` §2). Deploy bị dừng vì cảnh báo số cũ ⇒ đổi về `latest`, mở app xem trên khung mới nhất, rồi mới deploy; chỉ giữ số khi đang cố ý giữ một bản vì khung mới nhất làm hỏng app.
8. App dựng trang bằng phần của khung ngay từ dòng đầu tiên, không đợi tới phép kiểm sau deploy: một trang hay thành phần không
   bao giờ tự vẽ thứ khung hay bộ kit duy nhất của app đã có - độ rộng cột của lưới (panel đứng trong `.panel-grid`), chiều cao
   tính bằng `vh`, bảng không giao cho khung (`data-resize-id`), thẻ số liệu viết ngoài thành phần thẻ của app. Phần khung còn
   thiếu thì xin repo quản hệ (`Skill_App_ShellUse`), không bao giờ tự vẽ trong app.
9. Trước khi cài, phép kiểm chạy tay chỉ đo cái vừa sửa: đúng các trang đã sửa, một màn, một nền. Trang đã xanh thì không đo lại cho
   tới khi nó đổi. Nhiều chỗ sửa được gom lại và ship thành một bản; không lần cài nào chờ một lượt đo đủ màn, và không phiên nào nhờ
   phiên khác đo trang mà thay đổi không đụng tới.

## Ví dụ
- Tình huống: script deploy của một app báo cáo chạy unit test và build, rồi ship.
- ✗ Sai: deploy; các trang chưa từng được vẽ đối chiếu luật của khung, và một thanh trang sai cỡ lên production.
- ✓ Đúng: deploy cài xong, rồi chạy `scripts/sneat_check.mjs` trên bản mock dựng từ cùng commit, nó import `RULES`, `PROBES`,
  `DIALOG_RULES` và `RULES` báo cáo; một lỗi đỏ báo deploy hỏng, được sửa và ship lại ngay.
- Tình huống: vừa sửa một bộ lọc của một trang báo cáo.
- ✗ Sai: đo mọi trang của hai bảng, cả nền sáng lẫn nền tối, rồi đủ 7 màn, trước khi ship bản đó.
- ✓ Đúng: `node test/report_check.mjs --only ops01/all/guests --screens D1 --themes dark`, xanh ⇒ cài; deploy sau đó đo các trang
  bản build đụng tới ở 7 màn.

## Máy kiểm
- Hook chặn việc chạy script deploy trong repo có `frontend/config/shell.json` khi: những gì script chạy (các file `.mjs` và `.py`
  nó nêu, các script `npm run`, và những gì chúng chạy hay import, sâu ba tầng; comment không tính) không nạp các tên chung · phép kiểm
  riêng của app (không phải runner của hệ) không nạp `pagesCover` của `pages_cover.mjs` · app có
  `data-rp-page` mà luật báo cáo, `fxLive` hay `REQUIRED_SCREENS` không được nạp · lệnh mang một công tắc bỏ phép kiểm (`-Skip…` ·
  `-No…` kể cả `-SkipVerify`, cả bên trong `powershell -Command "& …"`) hay một biến môi trường làm vậy (`$env:SKIP_LIVE='1'`,
  `SKIP_LIVE=1 …`) · `-Revert` không nêu commit, hoặc nêu một thứ không phải commit của repo · bản ghim thấp hơn `floor`. Một lần
  revert có nêu commit được cho qua khi script vẫn chạy phép kiểm (nó chạy sau). Bản ghim thấp hơn `latest` bị chặn một lần mỗi
  phiên như cảnh báo; chạy lại thì qua. Trong repo quản hệ (`frontend/shell/package.json`) việc chạy script deploy bị chặn khi
  version khung đó cao hơn `latest`.
  Một lần Write hay Edit thêm công tắc như vậy vào script deploy của app (`[switch]$SkipLive`, `--skip-browser`, `$SKIP_LIVE`) bị
  chặn. Deploy của app React mà `frontend/vite.config` thiếu plugin build của khung bị chặn.
  Cho qua: kiểm khô (`-Check`) hay rollback (`-Rollback`) · repo không ghim khung · lệnh chỉ nêu tên script. Hook hỏng thì cho lời gọi qua (Do 1-5).
- `zemory conform` (`rule-conform`, chỉ khuyên) chạy cùng phép kiểm nạp trên mọi script `deploy*` của app ghim khung, theo repo
  hiện tại: hook xuất `conform(root)`. Nó còn nêu dòng của script deploy, hay của phép kiểm nó chạy, mà dừng chủ của một cổng
  (`Get-NetTCPConnection … | Stop-Process`, `… .OwningProcess`, `netstat … | taskkill`, `fuser -k`, `lsof -t -i … | kill`,
  `kill-port`; comment không tính).
- Hook của guard `hook_kill.cjs`: dòng mới của một script trong repo app mà tắt tiến trình theo tên hay theo cổng (`Stop-Process -Name` ·
  `taskkill /IM` · `pkill` · `killall` · `kill-port` · `fuser -k` · `lsof -ti … | xargs kill` · tra cổng rồi đẩy sang `Stop-Process`)
  thì bị chặn; tắt theo id đã lưu cùng cây con thì qua (Do 6).
- Thứ hook không thấy (phép kiểm có chạy mà kết quả bị bỏ qua) là cổng riêng của script deploy, do chủ repo phán.
- Do 3, các trang bản build đụng tới; phán đoán: danh sách deploy in ra được đối chiếu với thay đổi nó nêu.
- Cùng hook đó chặn một lần mỗi phiên lần deploy có số ghim khung thấp hơn `latest`, để app quay về lấy khung từ server (Do 7).

- Guard hook `hook_build.cjs`: dòng mới của một trang hay thành phần của app (`frontend/src/**.tsx|jsx`, repo có
  `frontend/config/shell.json`) viết `col-sm|md|lg|xl|xxl-N`, chiều cao `vh`, `<table>` không có `data-resize-id`, hay `kpi-card`
  trong file không định nghĩa thành phần thẻ thì bị chặn; dòng bình luận không bị xét (Do 8).
- Lúc commit, `hook_build.cjs` soi lại mọi file mã mà commit đó đổi, dòng do ai viết cũng vậy - lệnh shell, script, phiên của repo khác, hay
  người - và chỉ nhắc điều nó thấy: commit vẫn đi tiếp. File chỉ dời chỗ, hoặc do HS đặt vào, thì không xét.
- Hook của guard `hook_run.cjs`: lệnh chạy tay `report_check.mjs` hay `sneat_check.mjs` bị chặn khi không nêu trang (`--only`,
  `--page`), không nêu đúng một màn (`--screens`, `--screen`), hay với `report_check.mjs` là không nêu đúng một nền (`--themes`). Cho
  qua: `--changed-since <commit>` · lượt kiểm do chính script deploy mở · lượt rộng hơn mà người dùng đòi, lệnh kết thúc bằng
  `# asked: "<lời của họ>"` · lệnh chỉ đọc hay chỉ nhắc tên bộ kiểm: đưa file của nó cho script khác đọc, tên nó nằm trong lệnh tìm,
  lời commit, thư hay ghi chú viết vào một file tài liệu. Chữ có chứa lệnh chạy thì tính là chạy ngay khi có thứ gì trong lệnh chạy
  được nó: trình thông dịch nhận nó (`python -`, `bash`), ống dẫn vào trình đó, file không phải tài liệu, hay file tài liệu mà sau đó
  một lệnh làm nhiều hơn việc lưu hay gửi dùng tới. Mã đưa cho node (`-e`, `-p`, đầu vào của nó) mà nêu tên bộ kiểm cũng tính là chạy, dù nó khởi
  chạy bằng cách nào (import, `fork`, `spawn`, worker), trừ khi nó chỉ đọc, ghi file hoặc đưa file cho một chương trình không phải
  node; trình chạy hộ (`nodemon`, `c8`), script bọc ngoài nhận bộ kiểm kèm tham số của chính bộ kiểm, và script của repo nhận file của
  bộ kiểm mà mã của nó mở node hay nạp một file theo đường dẫn tự ghép, cũng tính là chạy (Do 9).
- Do 9, việc gom chỗ sửa và việc nhờ phiên khác đo gì; phán đoán: đọc từ thư và sổ.

## Liên kết
- Thi hành: `Skill_App_ShellUse` — app mang khung và chạy bộ kiểm của nó
- Liên quan: `Skill_App_SneatGlass` — luật chung của khung
- Liên quan: `Skill_App_Report` — luật trang báo cáo
- Liên quan: `Rule_Keys_90_AppFamilyContract` — app mang bản khung nó ghim
