---
version: 3
lang: vi
---
# Workspaces_169_Workspaces workspaces — đầu ra app làm ra

## Vai trò

`workspaces/` ở gốc một repo APP chứa ĐẦU RA mà app làm ra cho chủ của nó: mỗi đơn vị đầu ra một thư mục (một kênh, một dự án, một
khách), trong đó là những gì app đã làm cho đơn vị đó. App giữ đầu ra ngay trong repo của nó, không bao giờ để ở nơi chứa ngoài repo,
để app và thứ nó làm ra cùng dời, cùng sao lưu và cùng tìm thấy.

## Bên trong

```
workspaces/
├── <đơn vị>/          một đơn vị đầu ra: một kênh, một dự án
│   └── <món>/         một món app làm cho nó (một bài hát, một bản dựng)
└── _<dùng chung>/     thứ các đơn vị dùng chung (tên có `_`): track, hồ sơ, hiệu ứng
```

Ví dụ thật: `workspaces/my-channel/2025-10-20 Song Title/` · `workspaces/_tracks/` · `workspaces/_profile/`.

## Luật

- Món do AI sinh theo cùng thứ tự như mọi món (`Struc_Disk_Data`, "Do AI sinh"); muốn tách riêng ở đây thì thêm cấp con tuỳ chọn
  `AI\` bên trong thư mục của một đơn vị (ảnh app render ở lại `workspaces/` của app, không sang `Media\`).
- Gitignore: đầu ra là dữ liệu, không phải code. Nặng: được đặt ở ổ thứ hai rồi nối về (Struc_Disk_Data).
- Bí mật app cần không nằm ở đây ⇒ `.env` (file bí mật ⇒ két của máy).

## Không thuộc đây ⇒ đi đâu — ranh giới với `data/` (Data_094)

`data/` giữ thứ app cần để CHẠY (trạng thái, cache, thiết lập, log, database của nó); `workspaces/` giữ thứ app LÀM RA cho chủ của nó.
Sự thật tách hai bên: xoá `data/` thì app về trạng thái đầu; xoá `workspaces/` thì mất việc của chủ.

## Phép kiểm

- `zemory conform` (`slot-gate`, `gate.json › conform › ignored`): `workspaces/` mà git không bỏ qua là đỏ.
- Bí mật để ở đây thay vì `.env` thì `Rule_Gate_21_WhatEntersGit` bắt lúc commit; tên đơn vị và tên món bên trong do chủ phần phán.
