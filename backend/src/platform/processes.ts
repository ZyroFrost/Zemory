// SỔ TIẾN TRÌNH — mọi tiến trình app này sinh ra, khai một chỗ.
//
// Vì sao là MÃ chứ không phải một trang docs (`app-design` §B1 đòi "phải có sổ liệt kê"): sổ viết
// tay trôi khỏi thực tế ngay lượt ai đó thêm một `spawn` mà quên ghi — và không gì kêu. Ở đây nó
// là dữ liệu, nên cổng `process-ledger` đối chiếu được **sổ** với **số nơi spawn thật trong mã**;
// thêm tiến trình mà không khai ⇒ gate ĐỎ.
//
// Ca thật đẻ ra sổ này (user báo 2026-09-16): `tray_windows_release.exe` đứng lẻ trên Task Manager
// suốt gần hai tháng. Đo lại thì nó KHÔNG mồ côi — nó là con của daemon, nên tab Processes đã gom
// đúng; thứ lộ ra là **cái tên của thư viện** ở tab Details. Không ai biết vì không có chỗ nào khai
// "app này sinh ra những tiến trình nào".

/** Một tiến trình app có thể sinh ra. */
export interface AppProcess {
  /** Tên HIỆN RA trên bảng tiến trình của HĐH. */
  shownAs: string;
  /** File mã phóng nó. */
  spawnedBy: string;
  /** Sống bao lâu: cùng daemon · một lượt việc · cho tới khi người dùng đóng. */
  lifetime: "daemon" | "job" | "window" | "oneshot";
  /** Ẩn cửa sổ console chưa (`app-design` §B2). */
  hidden: boolean;
  note: string;
}

/**
 * ⚠ THÊM MỘT `spawn` MỚI LÀ PHẢI THÊM MỘT DÒNG Ở ĐÂY. Cổng đối chiếu số nơi spawn trong
 * `backend/src/` với `spawnSites` bên dưới — lệch là đỏ, kể cả khi tiến trình mới chạy đúng.
 */
export const APP_PROCESSES: AppProcess[] = [
  {
    shownAs: "zemory.exe",
    spawnedBy: "platform/autostart.ts · launch.vbs · cli.ts `ui` (relaunchBranded: node.exe ⇒ zemory.exe)",
    lifetime: "daemon",
    hidden: true,
    note: "Chính daemon. Là `node.exe` đã đổi tên lúc build (`scripts/make-exe.mjs`) để Task Manager không gộp vào 'Node.js'.",
  },
  {
    shownAs: "zemory.exe (con)",
    spawnedBy: "jobs/scheduler.ts · jobs/searchjob.ts · jobs/statsjob.ts · jobs/syncjob.ts · jobs/fastlane.ts · tools/index.ts",
    lifetime: "job",
    hidden: true,
    note: "Việc nặng (scan · embed · digest · sync · stats) chạy ở tiến trình con ưu tiên thấp — không bao giờ trên vòng lặp sự kiện của daemon. Con của đường nhanh p2p (đóng/gộp khối) chạy ưu tiên thường: có người đang chờ tin sang máy kia.",
  },
  {
    shownAs: "msedgewebview2.exe / <trình duyệt>",
    spawnedBy: "ui.ts · platform/window.ts",
    lifetime: "window",
    hidden: true,
    note: "Cửa sổ app. `windowsHide` chỉ chặn console của Node; cửa sổ GUI là thứ người dùng cần thấy.",
  },
  {
    shownAs: "zemory-tray.exe",
    spawnedBy: "platform/tray-client.ts",
    lifetime: "daemon",
    hidden: true,
    note:
      "Icon khay. Nhị phân Go của `systray2` (MIT, không sửa) được CHÉP sang tên của app lúc build " +
      "(`scripts/make-exe.mjs › brandTrayBinary`), còn phần phóng + nói giao thức là mã của mình — vì " +
      "thư viện khoá cứng tên `tray_windows_release.exe`. Thiếu bản đổi tên ⇒ rơi về nhị phân gốc.",
  },
  {
    shownAs: "<trình duyệt> (brave/chrome)",
    spawnedBy: "memory/scanweb.ts",
    lifetime: "oneshot",
    hidden: true,
    note: "Cửa sổ khe đăng nhập để kéo hội thoại web. Người dùng đăng nhập trên trang thật; zemory chỉ mượn phiên.",
  },
  {
    shownAs: "taskkill.exe",
    spawnedBy: "ui.ts · platform/window.ts",
    lifetime: "oneshot",
    hidden: true,
    note: "Đóng cửa sổ app còn sót. Chớp tắt ngay; `windowsHide` để nó không nháy một console đen.",
  },
  {
    shownAs: "zemory-updater-<pid>.exe (thư mục tạm)",
    spawnedBy: "ui.ts (the Update button, detached) · commands/selfupdate.ts (`zemory selfupdate`, foreground) → backend/scripts/selfupdate-run.mjs",
    lifetime: "oneshot",
    hidden: true,
    note: "Người thợ dựng lại bản cài khi bấm “Cập nhật ngay”. Là BẢN CHÉP của daemon đặt ngoài `dist/` — chạy thẳng từ `dist/` thì nó tự khoá đúng thư mục nó sắp xoá (EPERM, đo 2026-09-18). Sống lâu hơn daemon đúng một lượt: daemon thoát để nhả khoá, nó dựng xong rồi phóng daemon mới và tự xoá bản chép.",
  },
  {
    shownAs: "zemory-probe-<pid>.exe (temp folder)",
    spawnedBy: "ui.ts (drive probe · disk probe, via platform/runtime-copy.ts)",
    lifetime: "oneshot",
    hidden: true,
    note: "The Drive and disk probes run on a copy of the daemon's exe outside `dist/`, made once per daemon process. A probe stuck in a cloud-drive syscall cannot be killed; run from `dist/zemory.exe` it held the exe and `npm run build` failed with EBUSY (16/12). Copies of daemons that are gone are swept when a new daemon makes its own.",
  },
  {
    shownAs: "claude.exe (claude -p, người chấm nhãn)",
    spawnedBy: "training/prompt-gates/02_annotate.ts (`memory bench --prompts --train --annotate --yes`)",
    lifetime: "oneshot",
    hidden: true,
    note: "Mỗi phần 300 tin một lượt `claude -p` gắn nhãn cửa nhắc (plan/38 §8), tối đa 4 song song, chỉ khi người dùng gõ `--yes` (tốn token của chính họ). Thư mục tạm của OS, không hook, không lưu transcript.",
  },
  {
    shownAs: "zemory.exe (con, việc quét repo)",
    spawnedBy: "jobs/fnworker.ts `isolate: \"process\"` (repo sweep · chip cổng repo của ui.ts)",
    lifetime: "job",
    hidden: true,
    note: "Việc có thể đọc một khối dữ liệu rất lớn một lần (342 MB JSON, 17/11) chạy ở tiến trình con thay vì worker thread: lỗi FATAL hết heap chỉ giết con, daemon sống. Trần heap `--max-old-space-size`, chết theo khi xong hoặc quá giờ.",
  },
  {
    shownAs: "node (zemory CLI, trong container)",
    spawnedBy: "util/cli-relay.ts (`POST /cli` của daemon bản Docker)",
    lifetime: "oneshot",
    hidden: true,
    note: "Lệnh `zemory` của máy chủ chạy qua cổng daemon khi wsl.exe không tới được distro (WSAETIMEDOUT sau khi đổi mạng / VPN). Một lệnh một tiến trình, chết theo khi máy chủ ngắt kết nối.",
  },
  {
    shownAs: "zemory.exe (child, repo auto-update)",
    spawnedBy: "jobs/repo-autoupdate.ts",
    lifetime: "job",
    hidden: true,
    note: "One `zemory sync` per known repo that is behind the store, run with the repo as cwd; killed at its timeout. One repo at a time.",
  },
  {
    shownAs: "node.exe / zemory.exe (detached auto-commit)",
    spawnedBy: "docs/auto-commit.ts (Stop hook, `background`)",
    lifetime: "oneshot",
    hidden: true,
    note: "git add + commit of the turn's work, detached so the repo's own commit hooks have no Stop-hook ceiling (measured 26/11: the DW pre-commit hit the 50 s cut). Exits when the commit is done.",
  },
  {
    shownAs: "wscript.exe (launch.vbs)",
    spawnedBy: "platform/window.ts (daemon killed from outside) · platform/daemon-revive.ts (SessionStart and Stop hooks, a daemon gone without its exit mark)",
    lifetime: "oneshot",
    hidden: true,
    note: "The window (4.19.32) and every session's SessionStart and Stop hooks (4.25.1) relaunch the daemon through %APPDATA%/zemory/launch.vbs when its heartbeat shows it crashed or was killed from outside. Exits once the daemon is up.",
  },
  {
    shownAs: "powershell.exe (Claude session probe)",
    spawnedBy: "platform/claude-probe.ts (`zemory peers`) · docs/session-latch-src.ts (guard, a command that opens a Claude session)",
    lifetime: "oneshot",
    hidden: true,
    note: "Lists claude.exe processes, the caller's ancestors and the messaging pipe each serves (4.20.0): finds a session Claude Code has not listed yet. Runs only when an unlisted session key exists, or for a launch command; a hidden one-shot child that exits in about 2 s.",
  },
  {
    shownAs: "node.exe / zemory.exe (msg wait)",
    spawnedBy: "memory/mail-wake.ts (hidden hook `zemory hook mail-wake`, SessionStart and Stop, async)",
    lifetime: "job",
    hidden: true,
    note: "Waits for a letter to this session (`zemory msg wait --timeout 0`) and polls the daemon's run events; ends when a letter or an event wakes the session, or with the hook (Rule_Gate_102 v7).",
  },
  {
    shownAs: "powershell.exe (toast)",
    spawnedBy: "platform/toast.ts (jobs/run-watch.ts: a run event no session claimed in 90 s; jobs/session-watch.ts: a hung session)",
    lifetime: "oneshot",
    hidden: true,
    note: "Shows one Windows notification; the text goes through environment variables. Detached, exits once the toast is shown.",
  },
  {
    shownAs: "cmd.exe → a console running claude (Run in terminal)",
    spawnedBy: "modules/accounts/profile.ts (Accounts page · `zemory account run` · MCP account_run_command)",
    lifetime: "window",
    hidden: false,
    note: "Opens a new console window running Claude Code as one saved account (CLAUDE_CONFIG_DIR = its profile, plan/42). Visible on purpose: it is the person's terminal; detached, it lives as long as they keep it open.",
  },
  {
    shownAs: "claude.exe (`claude auth login`) or cmd.exe → codex (`codex login`) (Add account › sign in a new account)",
    spawnedBy: "modules/accounts/login.ts (Accounts page › Add account)",
    lifetime: "oneshot",
    hidden: true,
    note: "Runs the provider's own sign-in for a NEW account against a fresh folder (CLAUDE_CONFIG_DIR / CODEX_HOME), so the machine's login is untouched. No window: the daemon reads its output (the address, a code asked) for the dialog and writes the pasted code to its stdin; the CLI opens the browser itself. Stopped on failure or after 10 minutes.",
  },
  {
    shownAs: "the default browser (Brave / Edge / Chrome) - a sign-in window with a fresh profile",
    spawnedBy: "modules/accounts/login.ts (Add account › sign in a new Claude account)",
    lifetime: "window",
    hidden: false,
    note: "Shows the provider's sign-in page; Zemory reads its tabs through the debugging port and takes the code from the callback address, so nobody pastes it. Closed with its tree and its temporary profile removed once the sign-in ends.",
  },
];

/**
 * Số nơi gọi `spawn(` trong `backend/src/` mà sổ trên đã phủ.
 *
 * Con số này là DÂY NỐI giữa sổ và mã: cổng đếm số nơi spawn thật rồi so với đây. Thêm một nơi
 * spawn mà không cập nhật cả hai ⇒ đỏ. Cố tình để là SỐ chứ không phải danh sách đường dẫn —
 * đường dẫn đổi theo mỗi lần dời file, còn "có bao nhiêu chỗ phóng tiến trình" thì không.
 */
export const spawnSites = 27;
