---
version: 8
lang: vi
---
# Software_149_Program program — một phần mềm

## Vai trò

Mỗi phần mềm có ĐÚNG MỘT thư mục riêng. Mọi thứ thuộc về phần mềm đó nằm trong thư mục này: bộ cài, bản đã cài, và dữ liệu riêng
của nó. Nhìn vào một thư mục là biết đủ ba thứ của phần mềm, và máy mới dựng lại được phần mềm đó chỉ từ thư mục này.

## Luật bắt buộc — không có ngoại lệ nào ngoài bốn ngoại lệ ghi bên dưới

Thư mục phần mềm CHỈ chứa các thư mục con `Setup/` · `App/` · `Data/` (cộng `_README.md` của phần mềm tách nhỏ). Mỗi thư mục con
chỉ có khi có thứ để chứa: phần mềm không có dữ liệu riêng thì không có `Data/`, phần mềm không giữ bộ cài thì không có `Setup/`.
Thiếu một thư mục con là đúng chuẩn; thư mục con rỗng thì sai — chủ máy mở vào chỉ thấy trống. Sai chuẩn là có thứ nằm ngoài ba
thư mục đó: một file hay một thư mục nằm thẳng trong thư mục phần mềm.

| thư mục con | chứa gì | ví dụ thật |
|---|---|---|
| `Setup/` | bộ cài gốc đúng như đã tải về, giữ nguyên tên tệp; kèm crack, key, tệp kích hoạt nếu có | `Software\Dev\Microsoft\VSCode\Setup\VSCodeUserSetup-x64-1.106.0.exe` |
| `App/` | bản đã cài (đường cài khi chạy bộ cài) hoặc bản portable | `Software\Dev\Microsoft\VSCode\App\` (chứa `Code.exe`) |
| `Data/` | dữ liệu riêng mà phần mềm cho chọn chỗ: ổ ảo, cache, workspace, database, log | `Software\System\Microsoft\WSL\Data\Ubuntu\ext4.vhdx` · `Software\Dev\Database\MongoDB\Data\db\` |

Ví dụ một thư mục phần mềm đúng chuẩn:

```
Software\Dev\Database\MongoDB\
├── Setup\    mongodb-windows-x86_64-8.0.4-signed.msi
├── App\      (đường cài đã chọn khi chạy bộ cài: bin\mongod.exe …)
└── Data\     db\  ·  log\
```

Ví dụ phần mềm KHÔNG có dữ liệu riêng — không có `Data/`:

```
Software\Utility\7-Zip\
├── Setup\    7z2409-x64.exe
└── App\      7z.exe · 7zFM.exe …
```

## Các bước

**Cài một phần mềm mới:**
1. Tạo `Software\<Nhóm>\[<Hãng>\]<Ứng dụng>\Setup\` rồi tải bộ cài vào đó, giữ nguyên tên tệp.
2. Chạy bộ cài; ở bước chọn thư mục cài, chọn đúng `…\<Ứng dụng>\App\`.
3. Phần mềm có tuỳ chọn đặt dữ liệu (ổ ảo, workspace, database) ⇒ chọn `…\<Ứng dụng>\Data\`. Không có tuỳ chọn đó ⇒ không có
   `Data\`.

**Phần mềm đã cài sẵn ở chỗ khác:**
- Bản portable (chép đi là chạy): dời thẳng cả thư mục vào `App\`.
- Bản cài qua bộ cài (registry và shortcut đã ghi đường cũ): KHÔNG dời tay — gỡ ra rồi cài lại theo các bước trên. Làm dần, phần
  mềm nào dùng tới thì làm phần mềm đó; bộ cài của nó thì dời vào `Setup\` ngay.

## Ngoại lệ

1. **Bộ cài không cho chọn chỗ** (ép cài vào ổ hệ thống, ví dụ một số bản của Docker Desktop, driver của hãng máy): cài vào chỗ
   bộ cài chọn; thư mục phần mềm có `Setup\` giữ bộ cài, không có `App\`, và chỉ có `Data\` nếu phần mềm cho dời dữ liệu ra.
2. **Phần mềm tách ra hai ổ** (năm luật của `Struc_Disk_Data`): thư mục của nó có ở mỗi ổ, mỗi bên giữ các phần nằm thật ở đó
   cùng một `_README.md` ghi phần nào nằm ở đâu. Ví dụ: `H:\Software\System\Microsoft\WSL\` chỉ có `_README.md` và `Data\`.
3. **Thư mục không phải phần mềm:** nhóm `Drivers\` và `Fonts\` chứa gói driver và gói phông (Software_150); chúng không có
   bản cài.
4. **Phần mềm đã cài ở chỗ khác từ trước khi có chuẩn** (mục Uninstall của bộ cài, launcher hay một service đang chạy giữ
   đường dẫn — PC 01/12: `D:\Game\Steam` 903 GB với 13 game trong registry, Epic, Overwolf): để yên tại chỗ tới khi cài lại
   (§Các bước: không dời tay). Thư mục của nó có `_README.md` với một dòng `standard-home: Software\<Nhóm>\<Ứng dụng>\` ghi chỗ
   nó sẽ về; khi cài lại thì cài vào đó và bỏ thư mục cũ. Game mà launcher tìm theo đường dẫn cũng tính là đã cài. Thứ không ai
   tìm theo đường dẫn — một file bộ cài, một ghi chú, một hướng dẫn — không thuộc ngoại lệ này: dời ngay.

## Được chứa / không chứa

- Có cấp `<Hãng>\` chen giữa khi một hãng có nhiều phần mềm trong cùng nhóm: `Software\Dev\Microsoft\VSCode\` ·
  `Software\Dev\Microsoft\SQLServer\`. Hãng chỉ có một phần mềm trong nhóm thì bỏ cấp hãng: `Software\Utility\7-Zip\`.
- Không chứa: thiết lập và khoá của chủ máy (để ở `_ConfigVault\<công cụ>\`) · tài liệu làm việc (`Documents\`) · repo
  (`Workspace\`) · file model (`_Models\`).
- Thư mục cài toàn cục của trình quản lý gói là `Data\` của runtime đó: `npm config set prefix
  D:\Software\Dev\NodeJS\Data\npm-global`, để mọi CLI cài bằng `npm -g` nằm ở đó và chỉ thư mục đó nằm trên `PATH`. CLI cài
  bằng bộ cài riêng thì có thư mục phần mềm riêng (`Software\AI\Anthropic\ClaudeCode\`).
- **Python: MỘT chỗ chung, mỗi bản một thư mục, MỌI repo dùng.** Python theo cùng một luật với mọi thứ dùng chung: thứ mọi repo
  dùng thì nằm ở một chỗ chung, thứ của riêng một repo thì nằm trong repo đó, còn bản mà repo sẽ cần nếu bị tách khỏi chỗ chung là
  một slot dự phòng, không dùng khi repo còn chạy trong hệ thống.
  - **Ở đâu.** Mỗi bản Python máy chạy là một thư mục phần mềm đặt theo số bản đủ ba đoạn:
    `<gốc dữ liệu>\Software\Dev\Python\3.12.10\{Setup, App}`. Bản đã cài đó CHÍNH LÀ môi trường: thư viện cài vào
    `App\Lib\site-packages`. Không venv bên trong, không `Data\`, không bao giờ có môi trường thứ hai cho cùng một bản, và thư mục
    không mang tên nhóm, phòng ban, app hay mục đích. Trên Linux cùng cây đó nằm dưới `/opt`:
    `/opt/Software/Dev/Python/3.12.10/App/bin/python3`.
  - **Ai dùng.** Mọi repo: repo phòng, kho dữ liệu, repo quản lý workspace VÀ app (kể cả backend của app). Repo khai ĐÚNG MỘT bản
    nó chạy ở `config/runtime.json` (`{"python": "3.12.10"}`); launcher gọi `bin\_python.cmd`, script này chạy
    `<gốc dữ liệu>\Software\Dev\Python\<bản>\App\python.exe`, gốc dữ liệu là ổ chứa `_ConfigVault\`. Không gọi `python` trơn
    trên `PATH`, không `py`, không ổ hệ thống, không `.venv\Scripts\python.exe`.
  - **Một bản = một bộ thư viện ghim, mỗi thư viện một phiên bản.** Danh sách ghim của từng bản Python nằm ở HS
    (`Skill_Task_VmAutomation/references/python_<bản>.txt`); cài một bản = cài Python vào `App\`, rồi
    `python -m pip install -r python_<bản>.txt`. Repo cần thêm thư viện thì thêm vào danh sách đó và cài vào bản nó khai. Thư viện
    đã có trong danh sách thì không bao giờ nâng hay hạ phiên bản vì một repo.
  - **Hai repo không dùng chung được một phiên bản thư viện.** Cài một bản Python MỚI thành một thư mục MỚI nằm cạnh
    (`Software\Dev\Python\3.12.11\{Setup, App}`) với danh sách ghim riêng; repo cần phiên bản thư viện kia đổi đúng một dòng ở
    `config/runtime.json`. Không bao giờ tạo thư mục con hay venv dưới một bản đã có, không bao giờ để hai phiên bản của một thư
    viện trong một thư mục bản.
  - **Slot dự phòng `.venv/` (`Venv_108_Venv`).** CHỈ repo bị tách khỏi hệ thống mới dùng — repo chạy ở nơi không có cây dùng
    chung (repo nhóm người khác clone về chạy, app giao sang máy không có `Software\`). Repo trong hệ thống không bao giờ có
    `.venv/`, kể cả khi có nó thì tiện hơn. Hiện không repo nào được quản lý chạy tách lẻ.
  - Máy chạy task (VM) dùng cùng cây thư mục, nên cùng đường dẫn (`E:\Software\Dev\Python\3.12.10\App\`).
- THƯ MỤC ĐỆM ĐẦU RA của một chương trình — chỗ nó ghi ra trước khi chủ máy xếp kết quả (thư mục ghi clip của phần mềm quay màn hình
  trên ổ nhanh) — là `Data\` của chính chương trình đó, nối sang ổ nhanh theo năm luật của `Struc_Disk_Data`; món đã xếp thì dời
  về chỗ của nó (clip game ⇒ `Game\Media\`).

## Khuôn tên

Tên phần mềm viết như hãng viết, bỏ dấu cách: `PowerBI` · `VSCode` · `7-Zip` · `LMStudio`. Tên hãng PascalCase: `Microsoft` ·
`JetBrains`. Ba thư mục con viết đúng hoa thường: `Setup` · `App` · `Data`. Một ngoại lệ: runtime giữ mỗi bản một thư mục thì
thư mục đặt theo số bản đầy đủ, nằm dưới tên runtime (`Python\3.12.10\`).

## Đồng bộ

Không vào git, không đồng bộ: bản cài là của từng máy, bộ cài tải lại được. `Data\` có thể rất lớn (ổ ảo hàng chục GB) — ổ ảo
phải đặt trần dung lượng, và đo chỗ trống của ổ trước mỗi việc ghi lớn.

## Phép kiểm

`zemory conform --layout <gốc dữ liệu>` báo đỏ (`program-stray`) mọi thư mục phần mềm chứa thứ gì ngoài `Setup\`, `App\`, `Data\`
và `_README.md`, kèm tên thứ nằm lạc. Thiếu một thư mục con không bao giờ bị báo. Không kiểm `Drivers\` và `Fonts\`.
Thư mục nằm ngoài slot ở cấp ổ hay trong `Game\` mà có dòng `standard-home:` của ngoại lệ 4 thì được nêu là `awaits-reinstall`
(nên xem, không chặn), và cửa bố cục của guard cho ghi vào đó.
