---
version: 3
lang: vi
---
# Frontend_176_Mobile mobile — dự án native đưa app lên điện thoại

## Vai trò

Dự án native đưa app lên điện thoại (Android bằng Gradle, iOS bằng Xcode), mỗi nền tảng một thư mục. Có hai kiểu (skill
`app-mobile` §1 nói chọn kiểu nào):

- **Vỏ mỏng**: hiện CHÍNH các trang của app, do app phục vụ, trong web view, và chỉ thêm thứ điện thoại cần mà trang web không làm
  được — khoá máy, việc chạy nền, thông báo, client mạng với tới app từ bên ngoài.
- **Giao diện đóng gói sẵn**: cùng mã giao diện của `frontend/`, build qua lối vào riêng (`frontend/phone/index.html`) vào gói cài,
  nên điện thoại chạy được khi không có mạng; nó gọi API của app. Các màn vẫn là trang của giao diện — dự án native chỉ mang bản
  build và phần native.

- Không phải `Frontend_003_Frontend` (bản thân giao diện): dự án native không giữ trang riêng lặp lại giao diện; màn điện thoại cần
  là một trang của giao diện (`Frontend_063_Pages`, hay một tính năng của `Frontend_178_Features`).
- Không phải `Frontend_173_Shell` (khung mọi app của một hệ cùng mang): cái đó là code web dùng chung giữa các app của một hệ;
  cái này là dự án native của một app.

## Bên trong

```
frontend/mobile/
└── <nền-tảng>/        android/ · ios/ — bên trong theo đúng bố cục của nền tảng (Gradle · Xcode), không nắn
    ├── core/          client mà phần điện thoại của app dùng chung (mạng, ghép đôi, giao thức) — thử được ngoài điện thoại
    └── app/           app của nền tảng; gói mã nguồn chia tầng (Guide to app architecture của Google):
        └── …/<package>/
            ├── bridge/    plugin giao diện gọi — mỏng: đọc lời gọi, dùng service hay repository, trả lời
            ├── service/   việc chạy nền nền tảng chạy (máy ghi âm chạy nền, việc đồng bộ)
            ├── data/      repository (mỗi loại dữ liệu một cái) và nguồn của nó (mỗi nguồn một class: mạng, keystore, file)
            └── ui/        activity, thông báo, deep link
```

- Loại file: mã nguồn và file build của nền tảng (`.kt` · `.java` · `.swift` · `build.gradle(.kts)` · `*.xcodeproj`), và đoạn
  script nhỏ nối dự án native với giao diện.
- Không bao giờ vào git: đầu ra build, cache của công cụ build, bản giao diện đã build chép vào (`<platform>/app/src/main/assets/public`), file đường dẫn
  SDK cục bộ, khoá ký — `.gitignore` riêng của thư mục nền tảng giữ chúng ngoài. Không bao giờ ở đây: trang nguồn của giao diện.
- Không trỏ tới slot con nào: trong một thư mục nền tảng, quy ước của nền tảng quyết; bốn tầng trên là các thư mục gói của nó.

## Luật

- Một giao diện: vỏ mỏng hiện các trang app phục vụ; giao diện đóng gói sẵn build cùng mã nguồn `frontend/`. Một màn dựng native
  phải nói được vì sao trang không làm được (khoá máy, bộ chọn, thông báo).
- Giao diện chỉ chạm mã native qua class service trong client của nó (skill `app-mobile` §2); class plugin giữ mỏng, và mỗi file
  mã nguồn dưới trần của `Rule_Gate_101_SmallCodeNoRepeat`.
- Bản dựng image không bao giờ lấy thư mục này (`.dockerignore`): cache build của nó đổi trong lúc build chạy.
- Điện thoại không bao giờ giữ một khoá mở được toàn bộ dữ liệu của app; nó được ghép bằng một thẻ riêng mà app thu hồi được.

## Ví dụ

App `Zemory` giữ vỏ điện thoại ở `frontend/mobile/android/`: `core/` là Kotlin thuần (mã ghép đôi, client relay, TLS, liên kết
chỉ-thư) và chạy trên JVM máy tính với daemon thật; `app/` khoá sau khoá máy và hiện chính giao diện của daemon trong web view.

Giao diện đóng gói sẵn: một app họp phải ghi âm khi không có mạng, nên `frontend/phone/index.html` build các màn điện thoại (trang
của `frontend/`) vào `frontend/mobile/android/` qua Capacitor; `bridge/` giữ plugin ghi âm, `service/` máy ghi âm chạy nền,
`data/` phiên đăng nhập khoá dưới Android Keystore và client của host công ty.

## Kiểm

- `zemory conform` nhận `frontend/mobile/<nền-tảng>/` trong một repo app; dự án điện thoại ở chỗ khác trong cây là lệch chuẩn.
