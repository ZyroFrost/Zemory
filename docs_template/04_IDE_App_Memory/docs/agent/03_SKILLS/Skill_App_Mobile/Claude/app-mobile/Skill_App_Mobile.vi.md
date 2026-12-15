---
version: 6
lang: vi
---

# app-mobile — app điện thoại của một repo app

> Thi hành `Rule_Gate_101_SmallCodeNoRepeat` cho mã điện thoại; các màn theo skill `app-screens`. Slot của dự án
> native là `Frontend_176_Mobile`; giao diện lớn cắt theo tính năng ở `Frontend_178_Features`. Nguồn đã cân: Guide to app
> architecture của Google, project structure của Bulletproof React, code abstraction patterns của Capacitor.

## 1. Chọn kiểu trước

| Kiểu | Điện thoại hiện gì | Chọn khi |
|---|---|---|
| Vỏ mỏng | Chính các trang của app, do app phục vụ, trong web view; native chỉ thêm thứ trang không làm được | Điện thoại dùng ở nơi tới được app, và các trang đã hợp điện thoại |
| Giao diện đóng gói sẵn | Giao diện của app build vào gói cài (Capacitor `webDir`), gọi API của app | Điện thoại phải chạy khi không có mạng (ghi âm, chụp, xếp hàng) hay cần màn mà trang web không có |

- Kiểu nào cũng chỉ một giao diện: màn điện thoại là trang của `frontend/`, không bao giờ là bản sao thứ hai trong dự án native.
- Ghi lựa chọn và lý do vào plan của repo trước màn đầu tiên.

## 2. Mã đặt ở đâu

```
frontend/
├── phone/                  lối vào của giao diện đóng gói: index.html + main.tsx (Frontend_179_Phone; cấu hình Vite riêng, đầu ra dist-phone/)
├── src/  (các slot)        pages/ components/ hooks/ client/ util/ locales/ styles/ - màn điện thoại là trang ở đây, file nằm thẳng trong từng slot (không thư mục con theo nền tảng)
├── features/<name>/        chỉ khi app có nhiều tính năng (Frontend_178_Features): components/ hooks/ client/ của một tính năng
└── mobile/<platform>/      dự án native (Frontend_176_Mobile)
    └── app/src/main/java/<package>/
        ├── bridge/         plugin giao diện gọi (mỗi plugin một class, mỏng: đọc, gọi, trả lời)
        ├── service/        việc chạy nền nền tảng chạy (máy ghi âm chạy nền, việc đồng bộ)
        ├── data/           repository (mỗi loại dữ liệu một cái) và nguồn (mỗi nguồn một class: mạng, keystore, file)
        └── ui/             activity, thông báo, xử lý deep link
```

- Giao diện không bao giờ gọi thẳng plugin native: một class trong `client/` bọc nó (`NativeBridge`, `RecorderService`,
  `UploadQueue`), giữ trạng thái bên trong và mở method; màn hình gọi class qua một hook.
- Màn hình là function component nhỏ (React) hay đơn vị riêng của khung; mỗi file dưới trần của `Rule_Gate_101_SmallCodeNoRepeat`,
  và mã dùng hai lần là một hàm.
- Chữ người đọc nằm ở `locales/`; mã lỗi từ native và máy chủ được đổi thành câu ở một chỗ.

## 3. Đăng nhập, dữ liệu và mạng

1. Đăng nhập mở trình duyệt hệ thống (Custom Tab, ASWebAuthenticationSession) với thử thách PKCE và quay về scheme riêng của app
   (`<app>://signin?code=`); app đổi code + verifier lấy phiên (RFC 8252). Không bao giờ có form đăng nhập trong web view, không bao
   giờ dùng trang của web app.
2. Phiên và mọi khoá app giữ đều khoá bằng keystore của nền tảng (Android Keystore, iOS Keychain); không có gì bí mật trong gói cài
   hay trong file trần.
3. Việc làm khi không có mạng được xếp hàng, mã hoá khi nằm trên máy, và gửi khi có lại mạng và phiên; mở lại app thì việc đang chạy
   chạy tiếp.
4. App chỉ gọi host đã ghim (`network_security_config.xml`, tắt cleartext); sai mạng thì nói bằng lời.
5. Màn nhạy cảm không vào ảnh chụp màn hình và màn chuyển app (`FLAG_SECURE`), trừ bản debug trên máy ảo.

## 4. Quyền và việc chạy nền

- Xin quyền đúng lúc cần, kèm một câu vì sao; bị từ chối thì để lại đường tới cài đặt hệ thống.
- Việc phải chạy khi tắt màn chạy trong foreground service đúng loại, có thông báo.

## 5. Màn hình

- Các cỡ điện thoại của `Skill_App_Screens` (P1 · P4); không cuộn ngang; nội dung trong vùng an toàn (`env(safe-area-inset-*)`);
  vùng chạm ít nhất 48 dp; sáng và tối theo cài đặt của máy; chuyển động chỉ tắt bằng công tắc Hiệu ứng của app, không theo yêu cầu giảm chuyển động của máy (skill app-glass).
- Màu lấy từ token (`Rule_Gate_77_ColoursFromTheme`); giao diện đóng gói không có khung thì tự định nghĩa token một lần.
- Mỗi màn một việc chính ở tầm ngón cái (ghi, dừng, gửi); trạng thái mạng và trạng thái việc luôn thấy được.

## 6. Kiểm

1. Điện thoại giả trên trình duyệt: bản web của các plugin native, chỉ nạp ở chế độ build `mock` (không bao giờ vào gói cài), với dữ
   liệu đúng hình dạng thật (bản mã thật khi app mã hoá). Nó phục vụ mọi màn trên trình duyệt.
2. Bộ kiểm trình duyệt chụp các màn ở cỡ điện thoại, sáng và tối: không cuộn ngang, không lỗi console.
3. Gói phát hành được kiểm là không mang mã giả (tìm trong bundle đã build bên trong APK).
4. Máy ảo trên máy làm việc chỉ chạy khi người yêu cầu cho phép: nó nặng và đã từng làm treo máy làm việc.
5. Nghiệm thu cuối trên điện thoại thật: cài, đăng nhập, luồng chính từ đầu tới cuối, hành vi chạy nền và tắt màn.
6. Web và điện thoại có cùng tính năng (đồng bộ tính năng). Mỗi nút của một tính năng mang `data-feature="<id>"`. Một danh sách,
   `frontend/config/features.json`, ghi mọi id tính năng; tính năng cố ý chỉ có ở một bên nằm trong `pending` kèm lý do. Một test
   trong `npm test` của repo đi theo import từ mỗi lối vào (`src/main.tsx` cho web, `phone/main.tsx` cho điện thoại). Test đỏ khi
   một tính năng trong danh sách không có nút được đánh dấu ở một bên, hay khi một id được đánh dấu không có trong danh sách. Tính
   năng mới được thêm vào danh sách và đánh dấu ở cả hai bên trong cùng một commit.

## 7. Phát hành

- Mỗi bản build tăng version: version của `package.json` và `versionCode` / `versionName` native cùng lúc (skill `app-release`).
- Mỗi loại chip một gói (tách ABI: arm64-v8a cho điện thoại; armeabi-v7a, x86_64 chỉ khi được yêu cầu).
- Khoá ký không bao giờ vào git; nó ở config vault và được truyền vào lúc build.
- Bản build giao đi tên `<app>-<version>.apk` ở thư mục đã thống nhất: bản mới nhất ở `Latest/`, bản cũ chuyển sang `Old/`, mỗi
  version một file; sổ thay đổi ghi version và thứ đã đổi.

## Implements · Thi hành luật
- `Rule_Gate_101_SmallCodeNoRepeat` — phone code cut into small files, services as classes · mã điện thoại cắt nhỏ, service là class
