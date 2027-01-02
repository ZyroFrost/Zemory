---
lang: vi
translates: Skill_Own_InstallSwitch.md
version: 2
---

# install-switch — đổi kiểu cài zemory trên một máy, không sót bản cũ

## Dùng cho
Một máy chạy **đúng một** bản zemory: native (daemon `dist\zemory.exe` trên Windows) hoặc Docker (container `zemory` trong
distro WSL). Đổi kiểu = chuyển GM sang bản mới + tắt hẳn mọi lối vào bản cũ. Sót một lối vào ⇒ bấm lối tắt, hook, hay
lệnh `zemory` vẫn mở bản cũ với GM cũ — người dùng thấy "không lên" hoặc thấy dữ liệu cũ.

Luật áp: GM là dữ liệu gốc (HP điều 3) — chép, kiểm, rồi mới đổi; không xoá bản nguồn (`Rule_Gate_10_DestructiveOps`). Thư mục GM chỉ chứa
`global_memory.db` (+ `-wal`/`-shm`, HP điều 18). Ghi ngoài repo (`D:\_ConfigVault`, `%APPDATA%`, Registry, `.wslconfig`) cần
lời cho phép của người dùng trong phiên (`Rule_Gate_44_RepoScope`).

## Tính ra
Không có con số: kết quả là một máy chạy một kiểu cài, GM của nó có đủ phiên và tin của bản cũ, và không còn lệnh, lối tắt,
tự khởi động, hook hay dòng MCP nào mở bản kia (các số đếm ở mục Cách kiểm).

## Ở đâu
- Native: daemon `dist\zemory.exe dist\cli.js ui`, lệnh `NPMGLOBAL\zemory{,.cmd,.ps1}`, lối tắt `Zemory.lnk` → `%APPDATA%\zemory\launch.vbs`.
  `NPMGLOBAL` = thư mục mà `npm prefix -g` in ra; theo chuẩn ổ đĩa là `Software\Dev\NodeJS\Data\npm-global` trên ổ dữ liệu
  (`Software_149_Program`), không bao giờ nằm ở ổ hệ thống.
- Docker: container `zemory` (image `zemory:local`), lệnh `%LOCALAPPDATA%\Microsoft\WindowsApps\zemory.cmd` → `backend\scripts\host-cli.mjs`.
- Bộ cài: `install.ps1` (sang native), `install-docker.ps1` (sang Docker); lựa chọn của máy ở `~/.zemory/install.json`.
- GM và `data`: `~/.zemory/location.json` → `memoryRoot` · `dataDir`.
- Bảng danh mục ở mục Cách làm, bước 1, liệt kê mọi thứ mỗi kiểu cài để lại trên máy.

## Cách làm

### 1. Danh mục — mỗi kiểu cài để lại gì trên máy

| Thứ | Native | Docker |
|---|---|---|
| Daemon | `dist\zemory.exe dist\cli.js ui` (pid Windows) | container `zemory` (`restart: unless-stopped`), image `zemory:local` |
| Lệnh `zemory` | `NPMGLOBAL\zemory{,.cmd,.ps1}` (`npm install -g .`) | `%LOCALAPPDATA%\Microsoft\WindowsApps\zemory.cmd` → `host-cli.mjs` |
| Lối tắt | Start Menu + Desktop `Zemory.lnk` → `wscript.exe %APPDATA%\zemory\launch.vbs` | Start Menu `Zemory.lnk` → `msedge.exe --app=http://127.0.0.1:4444` |
| Tự khởi động | Startup `zemory.vbs`/`zemory.cmd` (nếu bật) | Run `Zemory (WSL)` = `conhost --headless wsl.exe -d DISTRO --exec sleep infinity` |
| GM | `~/.zemory/location.json` → `memoryRoot` (thường `REPO\global-memory`) | `STORE/global-memory` trong distro (`.env` → `ZEMORY_STORE`, vd `/home/USER/zemory`) |
| `data` (khoá · danh tính kênh · model · config) | `location.json` → `dataDir` (vd `D:\_ConfigVault\zemory\data`) | `STORE/data` |
| Lựa chọn của máy | `~/.zemory/install.json` `runtime: native` | `runtime: docker` |
| Hook Claude Code/Codex | `~/.claude/settings.json` gọi `zemory hook …` (cùng chuỗi cho cả hai — bản nào trả lời do lệnh `zemory` nào đứng đầu PATH) | như trái |
| Dòng MCP cấp máy của Claude Code | `~/.claude.json` → `mcpServers.zemory` = `node NPMGLOBAL\node_modules\zemory\dist\cli.js mcp` | `node REPO\backend\scripts\host-cli.mjs mcp` (shim chuyển `mcp` vào container) |

Desktop có thể nằm trong OneDrive (`ONEDRIVE\Desktop`) — quét cả hai.

### 2. Docker → native

1. **Dừng container, tắt tự khởi động — không xoá:** `docker update --restart=no zemory && docker stop -t 60 zemory`.
   Container · image · `STORE` giữ nguyên (lần thử Linux sau dùng lại).
2. **Đổi tên lệnh Docker NGAY**, trước mọi bước khác: `WindowsApps\zemory.cmd` → `zemory.cmd.docker-shim`. Còn tên cũ thì
   hook của mọi phiên trên máy vẫn đi qua `host-cli.mjs`; bản ≤ 4.19.2 của nó còn bật lại container đã dừng.
3. **Chép GM ra:** `robocopy \\wsl.localhost\DISTRO\STORE\global-memory TEMPDIR (một thư mục cạnh memoryRoot) global_memory.db
   global_memory.db-wal global_memory.db-shm /J` (chép đủ bộ ba — không còn ai ghi nên bộ đó nhất quán).
   Kiểm: `sha256` từng file nguồn = đích. Rồi mới đổi chỗ: GM native cũ → `DATADIR\backups\` (đổi tên, không xoá) · bộ
   mới vào `memoryRoot`. Mở GM một lần: đếm `sessions`/`messages` + `MAX(timestamp)` (= tin cuối trước khi dừng),
   `wal_checkpoint(TRUNCATE)`, `integrity_check` = `ok`.
4. **Gộp `data`:** sao lưu `dataDir` native (trừ `models`) vào `DATADIR\backups\native-before-NGAY` → `robocopy
   STORE\data DATADIR /E /XD backups cockpit cache`. So trước: `share.key` + `secrets\channel\device.key` hai bên trùng
   hash (khác ⇒ dừng, hỏi — danh tính kênh đổi là máy kia coi như máy lạ). `config.json`: lấy bản Docker, giữ khoá chỉ đúng
   ở Windows (đường dẫn — vd `ignoredRoots`).
5. **Cài native:** trong repo `node backend/scripts/fetch-prebuilds.mjs` · `npm ci` · `npm run build` · `npm install -g .` ·
   gỡ Run `Zemory (WSL)` (ghi lại giá trị trước khi gỡ) · `install.json` `runtime: native` · `zemory setup --shortcut` ·
   `zemory hook install` · khởi động bằng chính lối tắt (`wscript launch.vbs`) · `zemory memory scan`.
6. **Khai lại dòng MCP cấp máy:** `zemory setup mcp` — hàng `claude-code … (user scope)` báo `⚠ Docker line, native PC` thì
   chạy đúng lệnh sửa nó in ra (`claude mcp remove zemory -s user` rồi `claude mcp add -s user zemory -- …`), sao lưu `~/.claude.json`
   trước. Bỏ sót bước này: shim Docker từ chối trên máy native và thoát ngay, mọi phiên mất công cụ MCP của zemory mà không
   báo gì (laptop 19–23/11).

`install.ps1` làm đủ §2.1–5 (bước 2c lo 3–4: chỉ chép khi GM Docker mới hơn GM native; `ZEMORY_MIGRATE=plan` in quyết
định không ghi gì, `=0` bỏ qua). Làm tay khi: `location.json` không có `memoryRoot`/`dataDir`, hoặc `share.key` /
`device.key` hai bên khác nhau (bộ cài dừng và nói ra — người dùng chọn danh tính máy giữ lại).

### 3. Native → Docker

Chạy `install-docker.ps1` (bước 4–6 của nó: dừng daemon native · gỡ Startup · `npm uninstall -g zemory` · chuyển GM native
vào `STORE` khi GM Docker còn trống · dựng container · Run `Zemory (WSL)` · `install.json` docker · lệnh `WindowsApps\
zemory.cmd` · lối tắt Start Menu · lối tắt Desktop, kể cả Desktop OneDrive, còn trỏ `launch.vbs` native ⇒ trỏ lại như
Start Menu). Làm tay khi:
- GM Docker KHÔNG trống ⇒ bộ cài không chuyển GM: tự chép theo §2.3 theo chiều ngược, cùng phép kiểm.
- `%APPDATA%\zemory\launch.vbs` còn nằm đó: vô hại khi không lối tắt nào trỏ vào nó (mục Cách kiểm, điểm 2).
- Dòng MCP cấp máy còn gọi `dist\cli.js` của bản native: `zemory setup mcp` báo `⚠ native line, Docker PC` (hoặc
  `⚠ wired, file missing` khi `npm uninstall -g` đã gỡ file đó) ⇒ chạy lệnh sửa nó in ra, qua lệnh `zemory` của Docker để
  dòng mới trỏ shim.

## Cách kiểm
Phép kiểm "không sót bản cũ" — chạy đủ, ghi số vào `05_CHANGES`:

1. `Get-Command zemory -All` ⇒ chỉ một họ (native: `NPMGLOBAL\…` · Docker: `WindowsApps\zemory.cmd`).
2. Mọi `Zemory.lnk` ở Start Menu · Desktop · Desktop OneDrive · Startup ⇒ trỏ đúng bản mới (in `TargetPath` + `Arguments`).
3. Run keys: native ⇒ không còn `Zemory (WSL)`; Docker ⇒ có, và Startup không còn `zemory.vbs`/`zemory.cmd`.
4. `/ping` ⇒ `runtime` đúng bản mới; ĐO LẠI sau 5–10 phút và sau một lượt hook của phiên khác (bản cũ tự sống lại là
   lỗi đã gặp — `docker inspect -f '{{.RestartCount}} {{.State.StartedAt}}' zemory` + `docker events --filter container=zemory`
   nói ai bật nó).
5. Native: `docker ps -a` ⇒ `zemory Exited`, `RestartPolicy = no`. Docker: không còn `zemory.exe` chạy trên Windows.
6. Thư mục GM của bản mới chỉ có `global_memory.db` (+ `-wal`/`-shm`); số phiên/tin ≥ số đếm ở bước kiểm GM.
7. Kênh: daemon log có phiên `#n` với máy kia ngay sau khi khởi động (danh tính giữ nguyên).
8. Từ điện thoại / trình duyệt: mở lối tắt, màn Dự án hiện thẻ, tab Chat tải được.
9. Dòng MCP: `zemory setup mcp` hàng `claude-code … (user scope)` = `✓ wired` (hoặc `· not wired` nếu máy chưa từng khai) và
   `claude mcp get zemory` ⇒ `✔ Connected`. Phiên đang mở giữ kết nối cũ: `/mcp` để nối lại, hoặc mở phiên mới.

## Thực thi
- Hiến pháp điều 3 (dữ liệu gốc) — GM được chép và kiểm, bản nguồn không bao giờ bị xoá (Cách làm, bước 2.3 và 2.1).
- Hiến pháp điều 18 — thư mục GM chỉ chứa `global_memory.db` (+ `-wal`/`-shm`), kiểm ở mục Cách kiểm điểm 6.
