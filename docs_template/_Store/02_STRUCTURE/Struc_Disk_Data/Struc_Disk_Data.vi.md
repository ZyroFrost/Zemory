---
version: 19
lang: vi
---
# Struc_Disk_Data

## Vai trò

Khung dữ liệu của chủ máy: MỘT cây thư mục chứa mọi thứ một người tự làm, sưu tầm, cài đặt và cất giữ. Trên Windows cây bắt đầu
ở gốc ổ dữ liệu (`D:\`); trên Linux ở một thư mục dữ liệu (`~/data`). Ổ hệ thống (`C:\`) không dùng khung này và không chứa gì
của chủ máy ngoài những gì hệ điều hành ép (xem "Ổ hệ thống").

Khung này là mặc định HS đưa cho mọi bộ mẫu, không phải bắt buộc. Chủ máy được đổi tên, bỏ hay thêm thư mục, chia cây ra bao nhiêu
ổ cũng được, hoặc thay hẳn khung khác; phép kiểm khi đó chấm theo HS của chính chủ máy. Đổi gì thì hai luật dưới đây vẫn giữ —
chúng là thứ làm một cấu trúc thành cấu trúc.

## Luật 1 — một thứ một chỗ

Mỗi món có đúng MỘT chỗ trong cây. Cấu trúc mà một món đặt được ở hai nơi, hoặc không nơi nào, là cấu trúc sai, và cách sửa là
sửa CÂU HỎI của cấu trúc, không bao giờ nắn món cho vừa.

- Mỗi cấp của cây hỏi đúng một câu hỏi xếp; các thư mục con là các đáp án.
- Các đáp án loại trừ nhau và phủ hết: món nào cũng ra đúng một đáp án.
- Câu hỏi được trả lời bằng SỰ THẬT kiểm được, không bao giờ bằng ý định. Sự thật: "có commit của mình" · "có EXIF máy chụp" ·
  "món đó mang `_README.md` ghi tên khoá học" · "có khách đặt" · "bản gốc còn ở nơi khác". Không phải sự thật: "làm để học hay để dùng", "giữ cho vui".
- Sự thật đọc từ CHÍNH MÓN ĐỒ — nội dung, metadata, `_README.md` nó mang — không bao giờ chỉ dựa vào chuyện một thư mục khác có
  tồn tại hay không: sự thật về thư mục khác đẩy chủ máy tạo thư mục rỗng chỉ để thoả nó.
- Nhiều sự thật cùng đúng thì xét THEO THỨ TỰ, sự thật đúng đầu tiên thắng. Thứ tự ghi một lần và mọi slot liên quan ghi lại đúng
  thứ tự đó — không slot nào giữ một ngoại lệ mà phía bên kia không biết.
- Món đổi trạng thái có luật dời ghi kèm công cụ: đang học → học xong ⇒ `Library\`; dự án học thành sản phẩm ⇒ `zemory project move`
  sang `Apps\`; bản gốc nghỉ hưu ⇒ `Archive\`.

## Luật 2 — đặt theo bản chất, trỏ qua theo mục đích

Món được đặt theo NÓ LÀ GÌ, bất kể dùng để làm gì: code ⇒ `Workspace\`, chương trình ⇒ `Software\`, tài liệu học ⇒ `Study\`. Nơi
cần nó cho mục đích của mình thì giữ một shortcut hoặc một điểm nối, không giữ món. Code của người khác luôn ở
`Workspace\External\` kể cả khi clone về để học; chương trình phục vụ việc học vẫn ở `Software\`; công cụ game là chương trình,
ở `Software\Game\`.

Mục đích chỉ quyết định chỗ đặt ở nơi thứ tự dưới đây ghi rõ: đồ game (bước 8) và bộ sưu tập avatar của chủ máy (bước 11).

## Luật 3 — luật khối

Một thứ nằm ở khối NHỎ NHẤT chứa mọi thứ dùng nó. Chỉ một khối dùng ⇒ nằm trong khối đó. Nhiều khối cùng dùng ⇒ lên cấp chung gần
nhất, tên mang `_`. Thứ bị đem ra khỏi khối của nó thì lạc: mật khẩu của một tổ chức dời sang thư mục cá nhân thì không ai làm cho
tổ chức đó tìm thấy.

| thứ cần đặt | ai dùng | đặt ở |
|---|---|---|
| prompt hai app cùng mảng dùng chung | hai repo của `Apps\` | `Workspace\Personal\Apps\_Prompt\` |
| file model mọi app AI đọc | cả máy | `_Models\` ở gốc dữ liệu |
| đầu ra của một app làm kênh | app đó | `workspaces/` trong repo của app (Workspaces_169) |
| hợp đồng, đánh giá, mật khẩu hệ thống của một công ty mà NGƯỜI đọc | công ty đó | `Workspace\Company\<Tổ chức>\_Profile\` (Profile_170) |
| login, khoá, chứng chỉ hệ thống của một công ty mà CHƯƠNG TRÌNH đọc | công ty đó | `Workspace\Company\<Tổ chức>\_ConfigVault\` (ConfigVault_151) |
| script nhiều case của một repo cùng chạy | repo đó | `scripts/` ở gốc repo (Scripts_128) |
| cùng một script nhiều repo chạy | nhiều repo | script của một skill trên HS, `zemory sync` cài vào từng repo |

Thứ tự áp: luật khối chọn KHỐI, luật bản chất (luật 2) chọn chỗ TRONG khối. Trong một repo, gốc repo là cấp chung và các thư mục cố
định của nó (`scripts/` · `queries/` · `config/` · `data/`) là chỗ dùng chung: không thêm `_` bên trong repo. Bí mật theo cùng luật: bí mật
của một tổ chức nằm ở `Workspace\Company\<Tổ chức>\_ConfigVault\`, thiết lập công cụ của chính máy ở `<gốc dữ liệu>\_ConfigVault\`
(`ConfigVault_151_ConfigVault`, hai cấp); khoá ssh tới máy chủ của tổ chức cũng vậy, kéo vào bằng một dòng `Include` của ssh config gốc.

### Do AI sinh — tính chất, không phải nơi chốn

"Do AI sinh" mô tả một món; nó không bao giờ là một nhà. Không có thư mục `AI\` ở cấp ổ hay trong `Media\` để gom ảnh AI. Món do
AI sinh đi theo mục đích và khối dùng nó, theo đúng chuỗi câu hỏi như mọi món khác: ảnh làm avatar ⇒ `Documents\Profile\Avatar\` ·
ảnh mẫu cho một thiết kế ⇒ trong dự án thiết kế đó · ảnh hài, ảnh giải trí sưu tầm ⇒ `Media\Image\<chủ đề>\` · ảnh app render ⇒
`workspaces/` của app đó. Chỗ nào cần tách bản AI khỏi bản thường thì thêm MỘT cấp con tuỳ chọn `AI\` ngay tại chỗ đó
(`Media\Image\Funny\AI\` · `Documents\Profile\Avatar\AI\`), viết cùng một tên ở mọi nơi. Phép thử: món do AI sinh có đúng một
chỗ, theo khối dùng nó; `AI\` chỉ xuất hiện như cấp con.

## Cấp ổ — một chuỗi câu hỏi, đáp án đúng đầu tiên thắng

Hỏi theo đúng thứ tự này; món vào bước đầu tiên đúng.

| bước | sự thật | đặt ở |
|---|---|---|
| 0 | chưa xếp: gom từ bất kỳ đâu về, đang chờ xếp | `Downloads\` (Downloads_168) |
| 1 | do công cụ khôi phục tạo ra | `Recovery\` (Recovery_153) |
| 2 | bản sao, bản gốc còn ở nơi khác | `Backup\` (Backup_165) |
| 3 | chủ máy đã xác nhận món này gần như không dùng nữa, và đây là bản duy nhất (nén cho đỡ tốn chỗ không phải bước này; kiến thức học xong đi bước 10) | `Archive\` (Archive_166) |
| 4 | file model AI | `_Models\` (Models_167) |
| 5 | cấu hình hoặc khoá mà CHƯƠNG TRÌNH hay AGENT tự đọc, của máy hay chủ máy (của một tổ chức ⇒ khối tổ chức, bước 7) | `_ConfigVault\<công cụ>\` (ConfigVault_151) |
| 6 | chương trình — bộ cài, bản cài, dữ liệu riêng — kể cả game, launcher, công cụ game, và thư mục đệm đầu ra của chương trình | `Software\` (Software_147) |
| 7 | code hoặc repo, hoặc bất cứ thứ gì thuộc về MỘT tổ chức — việc và giấy tờ của nó | `Workspace\` (Workspace_143) |
| 8 | file lưu game, ảnh/clip quay màn hình game, clip game sưu tầm, hướng dẫn chơi | `Game\` (Game_164) |
| 9 | tài liệu ĐANG học: bài giảng, khoá học tải về để nghiên cứu, ghi chú | `Study\` (Study_160) |
| 10 | kiến thức học xong giữ để tra | `Library\` (Library_163) |
| 11 | ảnh gom để dùng cho hồ sơ của chính chủ máy (avatar) | `Documents\Profile\Avatar\` (Documents_152) |
| 12 | ảnh hoặc video quay NGƯỜI bằng máy ảnh của chủ máy hay của gia đình | `Memories\` (Memories_161) |
| 13 | giấy tờ, hồ sơ mà NGƯỜI đọc, không thuộc riêng tổ chức nào | `Documents\` (Documents_152) |
| 14 | còn lại: giải trí sưu tầm | `Media\` (Media_162) |

Ví dụ giải:

| món | bước đúng đầu tiên | chỗ |
|---|---|---|
| video khoá học tải về để học | 9 | `Study\Self\<Mảng>\` |
| khoá đó sau khi học xong, giữ để tra | 10 | `Library\<Mảng>\` |
| thư mục save của một game | 8 | `Game\<Game>\Saves\` |
| trình quản lý mod | 6 | `Software\Game\<Công cụ>\` |
| thư mục ghi clip của phần mềm quay màn hình, đặt trên SSD nhanh | 6 (đệm đầu ra) | `Software\Screen_Record\<Ứng dụng>\Data\` — xếp xong mới về nhà |
| clip một lượt chơi game, đã xếp | 8 | `Game\<Game>\Media\` |
| thư viện clone từ mạng về để học | 7 | `Workspace\External\<repo>\` (Study trỏ qua) |
| danh sách mật khẩu tài khoản web của chủ máy | 13 | `Documents\Profile\Secret\` |
| khoá SSH của chủ máy | 5 | `_ConfigVault\ssh\` |
| khoá SSH tới máy chủ của một công ty | 7 | `Workspace\Company\<Tổ chức>\_ConfigVault\ssh\` |
| hợp đồng với công ty chủ máy làm việc | 7 | `Workspace\Company\<Tổ chức>\_Profile\` |
| file thiết kế làm cho một công ty cũ | 7 | `Workspace\Company\<Tổ chức>\<thư mục công việc>\` |

## Cây

Bốn nhánh dưới đây là cách NHÌN cây, không phải câu hỏi để xếp: "tự làm · sưu tầm · cài đặt · cất giữ" không xếp được file save
game hay khoá học tải về. Xếp luôn dùng chuỗi câu hỏi ở trên.

```
<gốc dữ liệu>\
├── Downloads\        chưa xếp — tầng thô mọi thứ đi qua (Downloads_168)
├── _ConfigVault\     cấu hình và khoá của chính máy mà chương trình đọc; của một tổ chức ⇒ _ConfigVault của tổ chức (ConfigVault_151)
├── _Models\          nơi chứa dùng chung của máy: file model AI (Models_167)
│  ① chủ máy tự làm
├── Workspace\        code, repo, việc cho tổ chức (Workspace_143) → Struc_Region_Workspace
├── Study\            tài liệu đang học (Study_160)
├── Memories\         ảnh và video quay người (Memories_161)
├── Documents\        giấy tờ của chủ máy dùng cho mọi tổ chức: Profile · Family (Documents_152)
│  ② sưu tầm
├── Game\             save, ảnh/clip, hướng dẫn — không bao giờ là chương trình (Game_164)
├── Library\          kiến thức giữ để tra (Library_163)
├── Media\            giải trí sưu tầm (Media_162)
│  ③ cài đặt
├── Software\<Nhóm>\[<Hãng>\]<Ứng dụng>\{Setup,App,Data}   mọi chương trình, kể cả game (Software_147–150)
│   Software\Cache\<công cụ>\                             cache dùng chung của các công cụ, junction từ %USERPROFILE%\.cache (Software_177)
│  ④ cất giữ
├── Backup\  Archive\  Recovery\                          (Backup_165 · Archive_166 · Recovery_153)
```

Thư mục cấp 1 bắt đầu bằng `_` là nơi chứa dùng chung của cả máy (nhiều chương trình và repo trỏ vào, chủ máy không làm việc
trong đó); có hai nơi, `_ConfigVault\` và `_Models\`.

## Gốc cây — theo từng máy

Các slot ở trên giống nhau trên mọi máy; chỉ gốc thay đổi, và các máy đã ghép của một chủ thì dùng chung cả gốc (§Nhiều máy của một
chủ). Gốc là một trong ba: gốc một ổ (`D:\`) · một thư mục trên ổ (`E:\Data\`) · một thư mục OneDrive (`%OneDrive%\`), khi chủ máy
để mọi thứ trong OneDrive cho mọi file đều được đồng bộ.

1. Khai gốc một lần trên mỗi máy: `zemory conform --layout --set-root <gốc>` (khoá `treeRoot` trong `config.json` cạnh Global Memory
   của máy đó). Sau đó `zemory conform --layout` không ghi gốc sẽ kiểm gốc đã khai; máy không khai gì thì vẫn ghi gốc trên dòng lệnh.
   Cây trải trên nhiều ổ thì khai gốc của từng ổ trong cùng một lệnh (`--set-root D:\ F:\ H:\`, lưu thành `D:\;F:\;H:\`): nơi
   lưu nào cũng giữ trọn cây (§Một cây logic), nên mỗi gốc được kiểm như một gốc cây; ổ chưa cắm thì bỏ qua.
2. Gốc nằm trong OneDrive thì giữ file thật; không dùng điểm nối. OneDrive không đồng bộ qua junction hay symlink đặt bên trong
   nó, nên một khối dựng ở chỗ khác rồi nối vào sẽ không bao giờ lên mây.
3. Thứ không được nằm trong thư mục đồng bộ thì ở ổ cục bộ, ngoài cây, và `_README.md` ở gốc ghi nó nằm đâu: database đang chạy
   (Global Memory, SQLite của app) · ổ ảo (`.vhdx` của WSL, Docker) · thư mục công cụ dựng lại được (`node_modules\`, `.venv\`,
   cache, file model).
4. Các thư mục client OneDrive tự đặt ở gốc đó — các thư mục quen thuộc nó dời lên (`Desktop\` · `Pictures\` · `Music\` ·
   `Videos\`), thư mục ứng dụng và tệp đính kèm, `Personal Vault.lnk` — phép kiểm để yên. `Documents\` là slot của cây và theo
   Documents_152, kể cả khi OneDrive dời nó lên đó.
5. Bản cài Docker đọc gốc qua mount gốc dữ liệu: `HOST_DATA_ROOT` trỏ đúng thư mục của `treeRoot`.

## Nhiều máy của một chủ — một thứ, một đường dẫn

Các máy một người làm việc trên đó và ghép với nhau trong zemory được chứa chương trình khác nhau và repo khác nhau. Thứ gì hai máy
cùng có thì nằm ở cùng một đường dẫn trên cả hai: cùng chữ ổ, cùng thư mục, cùng tên viết giống từng chữ, kể cả chữ hoa và chữ
thường. Nhờ vậy một phiên, một script, một shortcut hay một mục ghi nhớ làm trên máy này vẫn đúng nghĩa trên máy kia.

1. Luật này phủ mọi thứ trong cây và mọi thứ gõ lệnh là chạy: từng repo · từng thư mục chương trình · chương trình của các agent
   (Claude Code, Codex) · Node và các gói cài toàn cục · Git · Python · bản cài zemory · Global Memory · các thư mục trong
   `_ConfigVault\`. Chỉ tên tài khoản Windows được khác nhau (`%USERPROFILE%`).
2. Đường dẫn là đường cây đi tới thứ đó. Một repo cần tốc độ của SSD thì nằm thật ở ổ đó và có điểm nối tại đường dẫn của nó trong
   cây (§Một cây logic): vẫn cùng một đường dẫn, không tính là khác.
3. Một thứ mà có hai đường dẫn ⇒ máy nào sai chuẩn thì dời: bản của nó nằm ở ổ hệ thống, nằm ngoài slot, hoặc viết khác tên của
   chính repo. Cả hai đều đúng chuẩn ⇒ chủ máy nói máy nào dời.
4. Khác phiên bản của một runtime không phải khác chỗ: `Python\3.12.10\` và `Python\3.13.1\` cùng nằm trong một slot
   (`Software_149_Program`).
5. Thứ chỉ một máy có thì không tính là khác.

Dựng một máy mới, theo thứ tự này:
1. Trên máy đang có, `zemory conform --layout --places` in mọi thứ kèm đường dẫn. Thứ nào ở đó sai chuẩn thì dời trước, để máy mới
   không chép lại một chỗ sai.
2. Trên máy mới, cài Node, Git, chương trình của các agent và zemory đúng các đường dẫn đã in ra, rồi khai cùng một gốc
   (`zemory conform --layout --set-root <gốc>`).
3. Ghép hai máy trong zemory.
4. Clone hoặc cài phần còn lại khi cần tới, mỗi thứ đúng đường dẫn đã in ra.
5. Chỉ dùng máy mới để làm việc khi `zemory conform --layout` không còn nêu chỗ nào khác với máy kia.

## Một cây logic, nhiều nơi lưu — gợi ý, không bắt buộc

Cây là MỘT cây logic, máy có bao nhiêu ổ cũng vậy, và MỌI nơi lưu đều có đủ cả cây. Mỗi khối dữ liệu nằm thật ở đúng một nơi; ở
mọi nơi khác, cũng khối đó là một điểm nối trỏ tới chỗ nó thật. Vào ổ nào cũng thấy cùng một cây; dời một khối từ ổ này sang ổ khác
không đổi đường dẫn nào của cây. Chủ máy có một ổ thì không cần phần này, và được nối bất kỳ thư mục nào sang bất kỳ ổ nào.

Bảy luật, khi cây chia ra nhiều nơi lưu:
1. Mỗi thư mục thuộc đúng một trong ba loại: thật ở nơi này · thật ở nơi khác (ở đây chỉ là điểm nối) · tách nhỏ (các thư mục con
   nằm thật ở những nơi khác nhau).
2. Mọi nơi lưu có đủ mọi khối cấp trên cùng: thật, điểm nối, hoặc tách nhỏ. Một nơi chỉ có các khối thật ở nó là SAI, không phải
   gọn hơn.
3. Nối khối lớn nhất còn nằm nguyên ở một nơi. Không nối một khối khi có thư mục con của nó nằm nơi khác; tách nhỏ khối đó rồi nối
   từng con.
4. Nối thư mục, không nối từng file. Một repo là một khối: nằm thật nguyên cục ở một nơi, các nơi khác nối vào cả repo; `data\` của
   repo không bao giờ tách riêng sang ổ khác.
5. Thư mục tách nhỏ không chứa file lẻ; chỉ có một `_README.md` ở gốc của nó, mỗi nơi lưu một bản, ghi phần nào nằm ở đâu.
6. Công cụ quét cây đi qua mọi nơi lưu nhưng bỏ qua mọi điểm nối, để mỗi file chỉ được thấy một lần.
7. Global Memory giải đường dẫn về vị trí thật trước khi ghi.

| nơi lưu | cách nối |
|---|---|
| ổ trong máy | junction trên Windows (`mklink /J`), symlink trên Linux; không dùng bind mount |
| ổ ngoài | gán chữ ổ cố định, hoặc gắn ổ vào một thư mục |
| NAS | symlink tới đường mạng (`mklink /D`); junction không trỏ được tới thư mục chia sẻ trên mạng |
| ổ đám mây | mount vào một điểm cố định; database đang chạy KHÔNG BAO GIỜ nằm ở phía đám mây; làm gốc cây thì xem §Gốc cây |

Ví dụ — ổ dữ liệu chính `D:` và một SSD nhanh `H:` giữ model, một trình giả lập và ổ ảo của WSL. Hai ổ cho thấy cùng một cây; chỉ
khác chiều mũi tên:

```
D:\                                                H:\
├── _Models\  ──────► H:\_Models\                  ├── _Models\                (thật ở đây)
├── Archive\                  (thật ở đây)         ├── Archive\  ──────► D:\Archive\
├── Game\                     (thật ở đây)         ├── Game\  ─────────► D:\Game\
├── Software\  (tách nhỏ)                          ├── Software\  (tách nhỏ)
│   ├── _README.md                                 │   ├── _README.md
│   ├── Game\LDPlayer\  ───► H:\…\LDPlayer\        │   ├── Game\LDPlayer\      (thật ở đây)
│   ├── Dev\                  (thật ở đây)         │   ├── Dev\  ──────► D:\Software\Dev\
│   └── System\Microsoft\WSL\  (tách nhỏ)          │   └── System\Microsoft\WSL\  (tách nhỏ)
│       ├── _README.md                             │       ├── _README.md
│       ├── Setup\  App\      (thật ở đây)         │       ├── Setup\  App\  ───► D:\…\WSL\Setup\ · App\
│       └── Data\  ───► H:\…\WSL\Data\             │       └── Data\           (thật ở đây: Ubuntu\ext4.vhdx)
└── Workspace\                (thật ở đây)         └── Workspace\  ────► D:\Workspace\
```

Mỗi thư mục tách nhỏ có một `_README.md` ở cả hai ổ (luật 5 của mục này); phép kiểm coi đó là file duy nhất một thư mục tách nhỏ
được chứa. Vai thường gặp của các ổ: ổ dữ liệu chính là nhà của mọi khối và giữ thật mọi khối trừ khi có lý do dời đi · ổ dữ liệu
thứ hai giữ các khối dời khỏi ổ chính (media lớn, archive) · SSD nhanh giữ TẠM một khối cần tốc độ (game đang chơi, model đang dùng,
ổ ảo, một job dài) và có bản sao lưu ở nơi khác; khối hết cần tốc độ thì dời về ổ chính, cây không đổi · ổ hệ thống không thuộc
cây; thư mục đám mây hoặc là gốc cây (§Gốc cây) hoặc không thuộc cây.

## Ổ hệ thống

`C:\` chứa hệ điều hành và chỉ những gì phần mềm ép đặt ở đó: `C:\Program Files\WSL` · `C:\Program Files\Docker` (thư mục phần mềm
trong `Software\` vẫn giữ `Setup\` và `Data\`) · `%USERPROFILE%\.wslconfig` · thư mục nhà của công cụ (`.claude` · `.codex` ·
`.docker` · `.ssh` · `.cache` · `.lmstudio` · `%APPDATA%\Code`) · `%USERPROFILE%\.zemory\location.json`. Chương trình dòng lệnh cho
chọn chỗ cài (Node, Git, uv, Claude Code cài qua npm) thì không bị ép ở đó: nó nằm trong thư mục của nó ở `Software\`
(`Software_149_Program`). `HOME` giữ mặc định của hệ điều hành; không bao giờ trỏ vào một thư mục của ổ dữ liệu. Thư mục nhà của
công cụ phình to thì dời bằng thiết lập của chính công cụ hoặc bằng junction; khoá và thiết lập vào `_ConfigVault\<công cụ>\`
(ConfigVault_151, có cả các bước gỡ một `HOME` đang trỏ vào ổ dữ liệu).

## Dựng hoặc sửa một cấu trúc — quy trình

Ai thêm một slot, sửa một slot hay dựng một cây mới thì làm đủ các bước, theo thứ tự:
1. Viết MỘT câu hỏi xếp của cấp đó, và các đáp án (các thư mục con).
2. Kiểm các đáp án loại trừ nhau và phủ hết.
3. Biến mỗi đáp án thành một sự thật kiểm được; đáp án nào là ý định thì viết lại.
4. Chỗ nào nhiều sự thật có thể cùng đúng thì ghi thứ tự của chúng; chép đúng thứ tự đó vào mọi slot liên quan.
5. Ghi luật dời cho mỗi món đổi trạng thái, kèm tên công cụ làm việc đó.
6. Thử cấu trúc trên đồ THẬT của mọi ổ trước khi ghi: liệt kê từng món và chỗ nó ra. Món ra 0 hoặc từ 2 chỗ trở lên ⇒ sửa câu hỏi,
   không nắn món.
7. Ghi vào mỗi slot câu hỏi của nó và danh sách "không thuộc đây ⇒ đi đâu"; phần nào máy kiểm được thì đưa vào `zemory conform`.
8. Đo trước khi commit: chạy `zemory conform --layout` trên MỌI máy giữ cây này, trên từng ổ của máy đó, rồi ghi số vào plan của
   máy đó. Thay đổi nào làm một món thật đỏ trên bất kỳ máy nào thì làm lại trước khi commit.
9. Đổi khung theo MỘT đợt: gom các thay đổi của tầng ổ, đo một lần trên mọi máy, commit chung — không bao giờ sửa lẻ khung nhiều lần
   trong một ngày.

## Luật

- Thư mục của khung này chỉ có khi có thứ để chứa. Cây là từ điển tên để tra, không phải danh sách thư mục phải tạo: một thư mục
  được tạo đúng lúc món đầu tiên thuộc về nó tới, và thư mục bỏ trống thì gỡ đi. Luật này áp ở mọi cấp — ổ, `Workspace\`, từng tổ
  chức, từng thư mục phần mềm — và bên trong repo (`Root_136_Principles`). Thư mục rỗng bắt chủ máy mở vào chỉ thấy trống; thư mục
  không có thì nói thẳng là khung không có món đó. Phép kiểm không bao giờ đòi thư mục còn thiếu; nó chỉ báo thứ nằm sai chỗ.
- Gốc dữ liệu không có file lẻ. Thứ Windows tự đặt ở đó thì để yên: `System Volume Information`, `$RECYCLE.BIN`, `pagefile.sys`,
  `swapfile.sys`, `hiberfil.sys`, `DumpStack.log`, `DumpStack.log.tmp`.
- `_` ở gốc chỉ đánh dấu hai nơi chứa dùng chung.
- `Downloads\` là chỗ duy nhất cho đồ chưa xếp; không thư mục nào khác giữ hộp chờ.
- Đo chỗ trống của ổ trước mỗi việc ghi lớn (cài đặt, dựng image, chép dữ liệu) và sau khi làm xong.
- Việc ghi chỉ ra ổ dữ liệu; không ghi, không dời, không để tạm thứ gì sang ổ hệ thống hay ổ nào khác, kể cả thư mục tạm. Ổ dữ liệu
  không bao giờ được để tràn: đo chỗ trống trước và sau mỗi việc ghi lớn (dựng image, chạy nhúng, sao lưu, dựng lại); giải phóng chỗ
  ngay trên ổ dữ liệu (prune, nén, xoá thứ do chính phiên tạo); xoá dữ liệu của chủ máy thì hỏi trước.

## Phép kiểm

`zemory conform --layout [<gốc dữ liệu>]` (không ghi gốc: `treeRoot` đã khai) báo đỏ: file lẻ ở gốc (`loose-file`) · thư mục cấp 1 không có slot (`unknown-folder`) ·
repo ngoài `Workspace\` (`repo-outside-workspace`) · nhóm trong `Software\` ngoài Software_148 hoặc phần trong `Game\` ngoài
Game_164 (`unknown-value`) · thứ nằm trong thư mục phần mềm mà ngoài `Setup\`, `App\`, `Data\` (`program-stray`) · dự án học không
có thư mục `Study\` tương ứng mà cũng không có `_README.md` (`study-unmatched`). Lệnh đi tiếp vào `Workspace\` và từng tổ chức. Chuỗi câu hỏi của luật 1 và năm luật của cây
chia nhiều nơi lưu do chủ máy tự soát ở chỗ chưa có phép kiểm.

Khi không ghi gốc, lệnh này còn so máy này với các máy đã ghép (§Nhiều máy của một chủ) và báo đỏ: một thứ cả hai cùng có mà ở hai
đường dẫn (`place-differs`) hoặc cùng đường dẫn nhưng viết khác chữ hoa, chữ thường (`case-differs`), và chương trình dòng lệnh nằm
ở ổ hệ thống (`on-system-drive`). `--places` in mọi thứ kèm đường dẫn của nó trên từng máy. Danh sách của một máy đi sang máy kia
cùng tài liệu của chính zemory. Bản cài Docker không đo phần này: chương trình của máy thật nằm ngoài tầm nhìn của nó.

Cùng các slot đó còn được chấm ở ba lúc nữa, để một thứ sai chuẩn được báo ngay, ở mọi cấp và trong mọi repo, chứ không chỉ khi có
người chạy tay:
- **Lúc ghi:** cửa bố cục của guard chặn một lệnh ghi nằm dưới gốc cây đã khai mà không slot nào nhận (cấp ổ · `Game\` và
  `Documents\` · nhóm của `Software\` · `Workspace\` · các loại của `Personal\` · thư mục vai trò của một tổ chức). Không cờ nào mở
  được (`Rule_Gate_44_RepoScope` mục 9).
- **Mỗi 6 giờ:** việc quét repo của daemon chạy phép kiểm này trên gốc đã khai, cạnh `zemory conform` của từng repo, và so máy này
  với các máy đã ghép.
- **Mỗi lần mở phiên, ở mọi repo:** phiên được báo những gì lượt quét cuối tìm thấy trên ổ và trong chính repo đó, và thứ nào đang
  nằm ở đường dẫn khác trên một máy đã ghép.

Cả ba cần máy đã khai gốc (`zemory conform --layout --set-root <gốc> [<gốc> …]`); chưa khai thì cả ba tắt, và ổ chưa khai gốc
thì không được chấm.
