---
version: 5
lang: vi
---
# Claude_088_Claude .claude — bản chép zemory ghi cho một host

- Vai trò: thư mục một host (Claude Code) mặc định đọc, để yên ở gốc. Nó chỉ là bản chép zemory ghi từ các bản gốc của repo:
  cài đặt của host có nối sẵn các chốt của zemory, bản dựng cho host của từng skill (`skills/`), các agent dựng từ khuôn. Nó
  không bao giờ là bản chính của thứ gì, và không ai ghi tay vào đó, kể cả ở repo giữ HS (`Rule_Gate_83_HarnessFromStore` Do 10).
  Skill viết ở bản gốc trong `03_SKILLS`; checkout đặt cạnh bản chính nằm ở `Data_180_Worktrees`. `*.local.json` → gitignore.

## Máy kiểm

- `zemory gates` báo đỏ khi `.claude/settings.json` không nối các chốt của zemory, và `zemory conform` báo đỏ bản chép skill bị sửa ở đây (`harness-edited-here`).
- Guard chặn mọi lần Write, Edit và ghi bằng lệnh shell vào `.claude` của repo (`Rule_Gate_83_HarnessFromStore`).
