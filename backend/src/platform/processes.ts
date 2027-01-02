// PROCESS LEDGER — every process this app spawns, declared in one place.
//
// Why it is CODE rather than a docs page (`app-design` §B1 demands "there must be a ledger listing them"): a hand-written
// ledger drifts from reality the moment someone adds a `spawn` and forgets to record it — and nothing complains. Here it
// is data, so the `process-ledger` gate can compare the **ledger** with **the number of real spawn sites in the code**;
// adding a process without declaring it ⇒ the gate goes RED.
//
// The real case that gave birth to this ledger (user reported 2026-09-16): `tray_windows_release.exe` stood alone in Task Manager
// for nearly two months. Measured again, it is NOT orphaned — it is the daemon's child, so the Processes tab grouped it
// correctly; what showed was **the library's name** in the Details tab. Nobody knew because there was no place declaring
// "which processes this app spawns".

/** One process the app can spawn. */
export interface AppProcess {
  /** The name SHOWN in the OS process table. */
  shownAs: string;
  /** The code file that launches it. */
  spawnedBy: string;
  /** How long it lives: with the daemon · one job run · until the user closes it. */
  lifetime: "daemon" | "job" | "window" | "oneshot";
  /** Whether the console window is hidden (`app-design` §B2). */
  hidden: boolean;
  note: string;
}

/**
 * ⚠ ADDING A NEW `spawn` MEANS ADDING A LINE HERE. The gate compares the number of spawn sites in
 * `backend/src/` with `spawnSites` below — a mismatch is red, even when the new process runs correctly.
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
    spawnedBy: "ui.ts · platform/window.ts · platform/end-tree.ts",
    lifetime: "oneshot",
    hidden: true,
    note: "Closes a left-over app window; ends a run of an agent with all it started (end-tree.ts, which also lists the processes through a hidden powershell.exe). Gone at once; `windowsHide` keeps it from flashing a black console.",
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
  {
    shownAs: "node.exe (heartbeat.mjs) → zemory agent exec → claude.exe -p (a hidden handoff run)",
    spawnedBy: "modules/agents/runner.ts (an approved handoff leaves the queue, plan/44 §5)",
    lifetime: "oneshot",
    hidden: true,
    note: "One run of a handoff in the receiving repo: the heartbeat wrapper of Rule_Gate_102, the exec step that records the answer, the Claude Code session that does the work. Detached, no window; ends with the run or is stopped with `zemory agent stop` (its tree killed).",
  },
  {
    shownAs: "WindowsTerminal.exe → node.exe (heartbeat.mjs) → claude.exe (a handoff run in a window)",
    spawnedBy: "modules/agents/runner.ts (a handoff given with --window)",
    lifetime: "window",
    hidden: false,
    note: "The same run opened in a terminal window so the person can watch and type (plan/44 §5a ④). Visible on purpose; its end is read from the beat file.",
  },
  {
    shownAs: "node.exe (heartbeat.mjs) → zemory gates review → node.exe (tests, examples, replayed calls) and claude.exe -p (the reviewer)",
    spawnedBy: "modules/review/flow.ts (the daemon's 30 s beat, plan/46) → modules/review/machine-checks.ts · replay.ts · reviewer.ts; `zemory gates answer` → modules/review/answer.ts",
    lifetime: "oneshot",
    hidden: true,
    note: "One review of a change of the laws: at most five test files at once, below normal priority, then two readings one after the other. `zemory gates answer` starts two short readings of the person's answer at once, without tools, three minutes at most. One review at a time, only with 1.5 GB free. Detached, no window; the reviewer has no tools, or only Read, Grep and Glob.",
  },
  {
    shownAs: "zemory-chat-<build>.exe (and its child `eye`) → claude.exe (a session in a hidden console)",
    spawnedBy: "modules/chat/core.ts (the Chat page is open, or hidden sessions of the last run wait for their keeper, plan/45 §6b)",
    lifetime: "daemon",
    hidden: true,
    note: "Sees the consoles of the live Claude Code sessions and writes to them for the Chat page (Rust, backend/zemory-chat). Started apart, so it outlives the daemon while a session it opened is awake; ends by itself after ten minutes with no page, no such session and no line waiting. A session it opened sleeps after 15 minutes at rest.",
  },
  {
    shownAs: "WindowsTerminal.exe → claude.exe (a session an agent opened in another repo)",
    spawnedBy: "modules/chat/launch.ts, through openWindow of modules/agents/runner.ts (`zemory agent open`, or jobs/mail-open.ts for a letter with work; when the setting or the call says terminal, plan/45 §6f)",
    lifetime: "window",
    hidden: false,
    note: "A terminal the person sees and closes, with the task as the first message of its session. Started apart: it outlives the command that opened it.",
  },
];

/**
 * The number of `spawn(` call sites in `backend/src/` that the ledger above covers.
 *
 * This number is the WIRE between the ledger and the code: the gate counts the real spawn sites and compares with this. Adding a
 * spawn site without updating both ⇒ red. Deliberately a NUMBER rather than a list of paths —
 * paths change with every file move, while "how many places launch processes" does not.
 */
export const spawnSites = 34;
