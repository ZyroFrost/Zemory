---
version: 6
lang: vi
---
# Workspace_143_Workspace workspace — code, repo và việc cho tổ chức

## Vai trò

`<gốc dữ liệu>\Workspace\` là bước 7 của chuỗi câu hỏi cấp ổ (`Struc_Disk_Data`): code hoặc repo, hoặc việc làm cho một tổ chức.
Repo là thư mục có `.git\`, hoặc thư mục đã ráp HS (`docs\.harness.json`). Repo nằm ở bất kỳ chỗ nào khác trên ổ là lệch chuẩn và
phải dời vào đây.

## Câu hỏi của cấp này — đáp án đúng đầu tiên thắng

| bước | sự thật | đặt ở |
|---|---|---|
| 1 | việc làm cho một tổ chức (công ty đã hoặc đang làm, khách của việc freelance) — cả repo lẫn thư mục công việc không phải repo | `Company\<Tổ chức>\` (Company_144) |
| 2 | code do người khác viết — luôn luôn, kể cả clone về để học (bản fork có commit của chủ máy là code của chủ máy: bước 3) | `External\<repo>\` (External_146) |
| 3 | còn lại: repo của chính chủ máy — code, hoặc bộ file của một repo NON-APP | `Personal\<Loại>\…` (Personal_145) |

```
Workspace\
├── Company\<Tổ chức>\…   việc cho một tổ chức (Company_144) — bên trong theo khung Struc_Region_Company
├── External\<repo>\      code của người khác, chỉ đọc (External_146)
└── Personal\<Loại>\…     repo của chính chủ máy: StudyProjects · Games · Reports · Apps (Personal_145)
```

## Luật

- Cấp `Workspace\` chỉ có `Company\` · `External\` · `Personal\`: không repo đặt thẳng ở đây, không file lẻ, không thư mục thứ tư.
- Không chứa: bản cài phần mềm (`Software\`) · thiết lập và khoá công cụ (`_ConfigVault\`) · giấy tờ về chủ máy hay về một tổ chức
  (`Documents\Profile\`).
- Tên `Workspace` viết đúng như vậy trên mọi máy, kể cả máy Linux.

## Đồng bộ

`Workspace\` không đồng bộ nguyên khối. Mỗi repo sang máy khác của chủ máy theo đường của nó, tuỳ vùng và loại:

| repo | đường sang máy khác |
|---|---|
| `Personal\`, repo APP (mã) | git remote của nó |
| `Personal\`, repo NON-APP (bộ 02 · 03) | kênh máy-tới-máy của zemory, không phải cài đặt từng repo; `zemory` ở cả hai máy phải là bản biết chở repo |
| `Company\`, mọi repo, kể cả NON-APP | không đi bằng kênh đó; chỉ lời chủ máy nêu đích danh một repo mới mở được nó, và mã của kênh từ chối nó cho tới lúc đó. Việc triển khai lên máy chủ giữ đường riêng (`Skill_Task_VmAutomation`) |
| `External\` | clone lại từ nguồn |

- Kênh không bao giờ chở: danh sách ở `Rule_Gate_21_WhatEntersGit` Do 4. Bản harness chép từ HS cũng không chở: mỗi máy tự dựng bằng
  `zemory sync`. Thứ repo tự viết thì đi: các file `Cons.md`, điều và skill riêng của nó.
- Một file bị sửa ở cả hai máy: sửa khác chỗ thì gộp; sửa cùng chỗ thì dừng file đó và hỏi chủ máy.
- Thư mục dữ liệu chung không phải repo (`_Glossary\`): Syncthing. Tài liệu harness của chính zemory: kênh zemory.

## Phép kiểm

`zemory conform --layout <gốc dữ liệu>` (hoặc `<ổ>\Workspace`): thư mục không thuộc vùng nào (`unknown-folder`) · repo đặt thẳng dưới
`Company\` (`repo-under-company`) · HS ráp vào một clone trong `External\` (`assembled-external`) · thư mục dưới `Personal\` ngoài
các loại của nó (`unknown-value`) · repo nằm ngoài `Workspace\` (`repo-outside-workspace`, khi kiểm từ gốc ổ).
