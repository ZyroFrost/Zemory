---
version: 6
lang: vi
---
# Dist_105_Dist dist — output build

- Vai trò:
  - Output build sinh ra — gitignore.
  - Nhận bản mới cho `update/`, bản build cho deploy thủ công, output đóng gói exe/installer; `bin/<name>` trỏ vào `dist/cli.js`.

## Phép kiểm

- `zemory conform` (`slot-gate`, `gate.json › conform › ignored`): file nằm trong `dist/` mà git theo dõi là đỏ.
- Bản build đổ vào đây ra sao do chủ phần phán.
