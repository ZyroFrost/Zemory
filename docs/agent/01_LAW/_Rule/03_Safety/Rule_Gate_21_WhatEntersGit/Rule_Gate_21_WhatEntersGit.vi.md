---
version: 24
lang: vi
---
# Rule_Gate_21_WhatEntersGit — Những thứ không bao giờ vào git

## Luật là gì
Ba thứ không bao giờ vào git: bí mật thật, dữ liệu thật, và nhị phân nặng không qua LFS. File git theo dõi chỉ ghi chỗ đọc bí mật
(một biến môi trường hay một mục trong két), không bao giờ ghi giá trị. Mỗi bí mật có đúng một nhà, chọn theo chủ của nó: thông tin
đăng nhập vào một hệ thống, và mọi bí mật dạng FILE, nằm ở `_ConfigVault` của máy; bí mật dạng chữ khác của riêng một repo nằm ở `.env`
của repo đó — chỗ riêng DUY NHẤT của repo.

## Khi nào áp
- Sắp stage hay commit một file.
- Viết cấu hình cần mật khẩu, khoá hay chuỗi kết nối.
- Thêm dữ liệu hay file nhị phân nặng vào repo.
- Đưa một repo, hay một file của nó, sang máy khác.

## Phải làm gì
1. Bí mật thật (mật khẩu · khoá · chuỗi kết nối · két · `.env`) không lên git, kể cả khi đã mã hoá.
2. File git theo dõi (`config/` · `*.example.*` · `.env.example`) chỉ ghi chỗ đọc giá trị (biến môi trường như `password_env`, hay
   khoá của một login trong két như `DB_MAIN_LOGCENTRAL_READER_PASS` trong `_ConfigVault/sql/credentials/logins.env`), không ghi giá trị.
3. Mỗi bí mật một nhà, theo chủ của nó:
   a. Thông tin đăng nhập vào một hệ thống mà chương trình hay agent dùng, kể cả khi chỉ một repo dùng — login cơ sở dữ liệu, khoá
      ssh, tài khoản API kèm API key hay token, hồ sơ VPN —
      nằm ở `_ConfigVault/<tool>/credentials/` (`ConfigVault_151_ConfigVault`), một bản cho cả máy, mọi repo dùng login đó dùng
      chung. Script đọc lúc chạy, không in ra, không chép vào repo.
   b. Bí mật dạng chữ chỉ của riêng một repo (mật khẩu file của một phòng, khoá chỉ sản phẩm của nó dùng; không bao giờ là đăng nhập
      vào một hệ thống, thứ đó thuộc 3a) nằm ở `.env` ở gốc repo
      đó, có `.gitignore` chặn — chỗ riêng DUY NHẤT của repo; code đọc theo tên (`vault_conn.private(<TÊN>)`).
   c. Bí mật dạng FILE (chứng chỉ, khoá `.pvk` / `.pem`, file token) nằm trong két của máy: dùng chung ở `_ConfigVault/tls/`, riêng
      một repo ở `_ConfigVault/certs/<repo>/`; `.env` không giữ gì về nó. File đó chỉ được chuyển nguyên file (`cp` · `scp` ·
      `rsync` · `Copy-Item`, hoặc `cat` đổ sang một file mới bằng `>`): nội dung không bao giờ hiện trong phiên, không qua pipe
      sang lệnh khác, không bị ghi vào file khác.
   d. Không chỗ nào khác: không thư mục bí mật trong repo (`data/secrets/` đã bỏ), không két mã hoá riêng từng repo, không chép
      login của két vào repo.
4. Sang máy khác: `.env` của repo chỉ đi theo mục `secrets` của manifest deploy; `_ConfigVault` không bao giờ đi qua công cụ đồng bộ, mang bằng
   tay qua đường an toàn (một lệnh như `scp` do người dùng chạy hoặc yêu cầu chạy). Không bao giờ qua git.
   Kênh máy-tới-máy của zemory, khi chở thư mục của một repo, không bao giờ lấy `.git` · `.env` hay file bí mật nào khác · `data/` · `exports/` ·
   `external/` · file cơ sở dữ liệu · trạng thái của guard (`docs/.harness-state`). Repo nằm dưới `Workspace/Company/`, thuộc bộ nào cũng vậy,
   không đi bằng kênh này cho tới khi người dùng mở đích danh repo đó. Repo nào đi đường nào: `Workspace_143_Workspace` § Đồng bộ.
5. Dữ liệu thật (nguồn · extract · dữ liệu khách) không lên git. Repo chỉ giữ mẫu nhỏ, giả, đủ để mở sản phẩm. Chỗ đặt: slot dữ
   liệu và slot mẫu của `02_STRUCTURE`.
6. Nhị phân nặng (`.pbix` · `.twb` · `.fig` · `.psd` · trọng số model) không commit thẳng; đi theo khai LFS trong `.gitattributes`.
7. Bí mật người dùng phải đưa ⇒ mở một cửa sổ riêng để người dùng dán thẳng vào nhà của nó (3a-3c); agent không bao giờ hỏi
   giá trị, không thấy và không in lại nó.

## Ví dụ
- Tình huống: một job của repo log cần login SQL chỉ đọc mà máy chủ DW cấp; hai repo khác cũng dùng login đó.
- ✗ Sai: ghi thẳng chuỗi kết nối có mật khẩu vào file config được commit; hoặc chép mật khẩu vào `.env` của cả ba repo,
  đổi mật khẩu là phải đi tìm từng bản.
- ✓ Đúng: mật khẩu nằm một lần, ở dòng `DB_MAIN_LOGCENTRAL_READER_PASS=` của `_ConfigVault/sql/credentials/logins.env`; config của mỗi repo ghi
  tên login và máy; job đọc lúc chạy.

## Máy kiểm
- Pre-commit chặn file mang tên bí mật (`secretNames`) lọt vào staging, kể cả commit do người làm (Do 1, 4).
- Hook chặn lần ghi đưa GIÁ TRỊ bí mật vào file mã hoặc cấu hình git theo dõi (mật khẩu dạng chữ · chuỗi kết nối kèm mật khẩu ·
  khoá riêng · khoá truy cập đám mây); pre-commit soi cùng các mẫu đó trong phần diff đã stage. Cho qua: giá trị đọc từ biến môi
  trường · chỗ điền mẫu (`<password>` · `changeme`) · `.env` · văn bản `.md`. Bản mẫu được commit (`.env.example` · `.sample` · `.template`) vẫn bị
  soi, giá trị cấu hình không ngoặc (`password: hunter22x`) vẫn tính, và lệnh shell ghi file (`>` · `Set-Content` · `tee`) bị soi như một lần ghi. File test: mỗi file nhắc một lần trong một phiên
  (mật khẩu giả là bình thường). Nhóm bí mật không có cờ nào cho qua (Do 1, 2).
- Guard chặn lệnh shell làm hiện nội dung file khoá (`cat` ra màn hình · `head` · `base64` · `xxd` · pipe · `>>` vào file khác)
  và công cụ Read trên file khoá; chép nguyên file thì cho qua (Do 3).
- Hook của guard `hook_data.cjs`: `git add` hay `git commit <đường>` nêu một file dữ liệu (`.csv` · `.xlsx` · `.parquet` · `.db` ·
  `.sqlite` …) nằm trong thư mục dữ liệu thật (`data/` · `exports/` · `raw/`) hoặc nặng hơn 1 MB thì bị chặn; mẫu trong `fixtures/` ·
  `samples/` · `test(s)/` thì qua (Do 5).
- Hook của guard `hook_ask.cjs`: câu agent hiện ra, hay phần mô tả của lệnh, xin người dùng đưa, dán hay gõ mật khẩu, API key,
  access token hay chuỗi kết nối vào khung chat thì bị chặn; câu đưa giá trị về chỗ cất của nó (cửa sổ, `.env`, két, trang đăng
  nhập của chính app) thì qua (Do 7).
- Hook của guard `hook_lfs.cjs`: `git add` hay `git commit <đường>` nêu một file nhị phân nặng (`.pbix` · `.twb` · `.fig` · `.psd` ·
  trọng số model như `.onnx` `.safetensors` `.gguf`) trong repo mà `.gitattributes` không có dòng `filter=lfs` cho đuôi đó thì bị
  chặn; lời commit trong ngoặc không bị đọc (Do 6).
- Kênh của zemory chở gì là do mã của chính kênh quyết định; mã đó phải từ chối, cả lúc gửi lẫn lúc nhận, những thứ Do 4 giữ lại;
  không hook nào của luật này thấy được (Do 4).
- `_ConfigVault` nằm ngoài mọi repo nên git không thấy; ghi vào đó là ghi ra ngoài dự án (`Rule_Gate_44_RepoScope`).
- Bí mật nằm đúng một trong hai nhà (`_ConfigVault` · `.env`) hay không là phán đoán.

## Liên kết
- Repo khai: `Cons_Gate_14_Access` — repo khai bí mật và quyền truy cập
- Liên quan: `ConfigVault_151_ConfigVault` — két của máy, nhà của thông tin đăng nhập
- Thi hành: `Skill_Harness_SyncPath` — bí mật và repo sang máy thứ hai
- Liên quan: `Workspace_143_Workspace` — mỗi loại repo đi đường nào
