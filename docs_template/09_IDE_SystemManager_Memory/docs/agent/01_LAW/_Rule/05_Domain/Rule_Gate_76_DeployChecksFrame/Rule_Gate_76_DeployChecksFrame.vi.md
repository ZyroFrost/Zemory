---
version: 10
lang: vi
---
# Rule_Gate_76_DeployChecksFrame — An app of a family deploys only through the frame's shared checks

## Luật là gì
App mang khung chung của họ (ghim một bản khung ở `frontend/config/shell.json`) chỉ được đẩy bản build qua bộ kiểm trình duyệt
có nạp luật chung của khung: `RULES` · `PROBES` · `DIALOG_RULES` của `scripts/sneat_glass_check.mjs`, cộng `RULES` của
`scripts/report_layout_check.mjs` khi app có trang báo cáo (`data-rp-page`). (v10, người dùng 06/12: "HP và skill khi deploy là
phải đảm bảo đúng cho mọi bản mới") App đó còn đo hiệu ứng lúc đang chạy (`fxLive` của `scripts/fx_live_check.mjs`) trên mọi
trang báo cáo ở mọi khổ bắt buộc (`REQUIRED_SCREENS` của `scripts/screens.mjs`): không bản mới nào bỏ sót khổ nào. Không công
tắc nào của lệnh deploy được bỏ bộ kiểm.
(v5, người dùng 26/11: "giờ t bắt buộc deploy liền rồi mới kiểm") Mọi bản build đẩy trước, kiểm ngay sau trên đúng bản vừa lên;
đỏ thì nói ra và sửa ngay. Bản khung ghim không bao giờ thấp hơn mức sàn của họ; thấp hơn bản mới nhất chỉ cảnh báo, không chặn.

## Khi nào áp
- Chạy script deploy của một app có ghim bản khung (`deploy*.ps1` · `deploy*.sh`), trừ lần kiểm khô hoặc quay lại bản cũ.

## Phải làm gì
1. (v5) Lệnh deploy cài trước, rồi chạy bộ kiểm trình duyệt trên đúng bản vừa lên (skill app-shell-use §6): mọi trang, ở một độ
   rộng máy bàn và một độ rộng điện thoại, cả hai theme. Đỏ ⇒ lệnh deploy tự báo hỏng, nói ra, sửa và đẩy lại ngay. Người dùng
   không phải chờ bộ kiểm mới có bản build. Các cổng nhanh của chính script deploy (vài giây: đăng nhập đóng khi lỗi, tài khoản,
   đường khung) vẫn chạy trước khi cài. (v7) Deploy không bao giờ chờ máy: bộ kiểm cần máy rảnh thì chờ sau khi cài, không bao giờ
   bắt bước cài phải chờ.
2. `-Revert <commit>` (v4) vẫn nhận: nêu commit mà bản build gỡ chỗ hỏng, để ghi sổ; thứ tự như mọi lần deploy.
3. Bộ kiểm đó import các tên chung, hoặc giao file luật chung cho bộ chạy chung của họ (`live-app.mjs` của repo quản hệ); bộ chạy
   này nạp đủ ba tên. App có trang báo cáo thì nạp thêm luật báo cáo, và chạy `fxLive` trên mọi trang báo cáo ở từng khổ của
   `REQUIRED_SCREENS` (v10).
4. Không thêm công tắc bỏ bộ kiểm (`-SkipLive`, `-NoCheck` …), và không chạy deploy kèm công tắc đó. Bộ kiểm chạy sau khi cài,
   không bao giờ bỏ hẳn.
5. Bản ghim giữ bằng hoặc cao hơn `floor` trong `shell_floor.json` cạnh luật này. Repo quản hệ nâng mức sàn khi một bản khung sửa
   lỗi nặng, và ghi bản mới nhất vào đó trước khi phát một bản (skill app-shell).
6. Bộ kiểm đứng trên cổng riêng của app và chỉ dừng tiến trình chính lệnh deploy bật, theo id cả cây - không bao giờ dừng thứ
   đang nghe trên một cổng, vì đó có thể là bộ kiểm của app khác đang chạy dở (skill app-shell-use §6).
7. (v8, người dùng 1/12: "đã khung dùng chung mà cứ con nào cũng up lại là xàm xí") App lấy khung từ server ở mỗi lần tải trang,
   không bao giờ build khung vào mình, nên một bản sửa khung chỉ phát một lần là tới mọi app, app không phải deploy: app React gọi
   plugin build của khung (`sasinShell()` từ `@<family>/shell/vite`, khung 1.51.0 trở lên) và `frontend/config/shell.json` ghi
   `{"version": "latest"}`; ghi số ở đó chỉ để giữ một bản khi cần lùi. Deploy của app React mà `frontend/vite.config` thiếu plugin
   bị chặn.

## Ví dụ
- Tình huống: script deploy của một app báo cáo chạy unit test và build rồi đẩy luôn.
- ✗ Sai: deploy như vậy; các trang chưa từng được soi theo luật của khung, một thanh trang lệch cỡ lên server.
- ✓ Đúng: lệnh deploy cài trước, rồi chạy `scripts/sneat_check.mjs` trên bản mock build từ đúng commit đó; file này import
  `RULES`, `PROBES`, `DIALOG_RULES` và `RULES` báo cáo; đỏ thì lệnh deploy báo hỏng, sửa và đẩy lại ngay.

## Máy kiểm
- Hook chặn lần chạy script deploy trong repo có `frontend/config/shell.json` khi: những gì script chạy (file `.mjs` và `.py`
  nó nêu tên, script `npm run`, và những gì các file đó chạy hay import, xuống ba tầng; chú thích không tính) không nạp các tên
  chung · app có `data-rp-page` mà không nạp luật báo cáo, `fxLive` hay `REQUIRED_SCREENS` · lệnh kèm công tắc bỏ kiểm (`-Skip…` · `-No…` kể cả `-SkipVerify`, cả khi nằm trong `powershell -Command "& …"`) hay biến môi
  trường làm việc đó (`$env:SKIP_LIVE='1'`, `SKIP_LIVE=1 …`) · `-Revert` không nêu commit, hoặc nêu một
  thứ không phải commit của repo (v4) · bản ghim thấp hơn `floor`. Bản sửa ngược nêu đúng commit thì cho qua khi script vẫn chạy
  bộ kiểm (chạy sau). Bản ghim thấp
  hơn `latest` bị chặn một lần mỗi phiên như lời cảnh báo; chạy lại thì qua. Cho qua: lần kiểm khô (`-Check`) hay quay lại bản
  cũ · repo không ghim khung · lệnh chỉ nhắc tên script. Hook lỗi thì cho qua. Lệnh Write hay Edit thêm công tắc như vậy vào
  script deploy của app (`[switch]$SkipLive`, `--skip-browser`, `$SKIP_LIVE`) bị chặn.
- `zemory conform` (`rule-conform`, chỉ báo) chạy cùng phép kiểm nạp luật trên mọi script `deploy*` của app có ghim khung, theo
  repo như đang có: hook export `conform(root)`. Nó còn chỉ ra dòng của script deploy, hoặc của bộ kiểm script đó chạy, dừng
  chủ của một cổng (`Get-NetTCPConnection … | Stop-Process`, `… .OwningProcess`, `netstat … | taskkill`, `fuser -k`,
  `lsof -t -i … | kill`, `kill-port`; chú thích không tính).
- Cái hook không thấy (bộ kiểm có chạy nhưng kết quả bị bỏ qua) là việc của chính cổng trong script deploy, chủ repo phán.

## Links · Liên kết
- Implements · Thi hành: `Skill_App_ShellUse` — an app wears the frame and runs its check · app mang khung và chạy bộ kiểm của nó
- Related · Liên quan: `Skill_App_SneatGlass` — the shared rules of the frame · luật chung của khung
- Related · Liên quan: `Skill_App_Report` — the report rules · luật trang báo cáo
- Related · Liên quan: `Rule_Keys_90_AppFamilyContract` — an app wears the build it pins · app mang bản khung nó ghim
