---
version: 8
lang: vi
---

# app-mobile — app điện thoại của một repo app

> Thi hành `Rule_Gate_101_SmallCodeNoRepeat` cho mã điện thoại; các màn theo skill `app-screens`. Slot của dự án
> native là `Frontend_176_Mobile`; giao diện lớn cắt theo tính năng ở `Frontend_178_Features`. Nguồn đã cân: Guide to app
> architecture của Google, project structure của Bulletproof React, code abstraction patterns của Capacitor.

## 1. Một giao diện: web app trong khung, rồi chọn cách chở

App điện thoại chính là web app, nằm trong khung chung của hệ; khung tự chuyển sang bố cục điện thoại ở cỡ điện thoại (rộng ≤ 768 px
hoặc cao ≤ 500 px: một cột, trang cuộn, hộp thoại toàn màn). Không bao giờ là một giao diện khác - có màn riêng, style riêng, không khung
(v7: gói cài mang khung của hệ ở bố cục gọn, là web app tự thu lại). Native chỉ thêm thứ trang không làm được, qua plugin (dịch vụ ghi
âm, keystore, việc chạy nền); trang cần một plugin thì có bản thay thế chạy trên trình duyệt.

| Cách chở | Gói cài chứa gì | Chọn khi |
|---|---|---|
| Vỏ mỏng | Không chứa giao diện: web view mở các trang do app phục vụ | Điện thoại dùng ở nơi tới được app |
| Đóng gói | Chính web app đó, build bằng `vite build --mode packaged` (Capacitor `webDir`): khung và React được gói vào từ gói khung đã cài | Điện thoại phải chạy khi không có mạng (ghi âm, chụp, xếp hàng) |

- Bản build đóng gói dừng đỏ khi khung đã cài cũ hơn bản gateway đang phục vụ: cài khung mới nhất trước mỗi lần đóng gói, để mỗi APK
  mang khung của đúng ngày đó (plugin build của khung, skill app-shell-use).
- Ghi lựa chọn và lý do vào plan của repo trước trang đầu tiên.

## 2. Mã đặt ở đâu

```
frontend/
├── src/  (các slot)        pages/ components/ hooks/ client/ util/ locales/ styles/ - cùng các trang đó phục vụ web và điện thoại, file nằm thẳng trong từng slot (không thư mục con theo nền tảng)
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
- Màu lấy từ token của khung (`Rule_Gate_77_ColoursFromTheme`).
- Mỗi trang một việc chính (ghi, dừng, gửi), nằm ở thanh trang của khung như mọi trang; trạng thái mạng và trạng thái việc luôn thấy
  được. Trang cần nhiều hơn những gì khung có (nút ở tầm ngón cái, trang không khung trong lúc ghi) thì xin system-manager làm trong
  khung, không bao giờ tự dựng trong app.

## 6. Kiểm

1. Điện thoại giả trên trình duyệt: bản web của các plugin native, chỉ nạp ở chế độ build `mock` (không bao giờ vào gói cài), với dữ
   liệu đúng hình dạng thật (bản mã thật khi app mã hoá). Nó phục vụ mọi màn trên trình duyệt.
2. Bộ kiểm trình duyệt chụp các màn ở cỡ điện thoại, sáng và tối: không cuộn ngang, không lỗi console.
3. Gói phát hành được kiểm là không mang mã giả (tìm trong bundle đã build bên trong APK).
4. Máy ảo trên máy làm việc chỉ chạy khi người yêu cầu cho phép: nó nặng và đã từng làm treo máy làm việc.
5. Nghiệm thu cuối trên điện thoại thật: cài, đăng nhập, luồng chính từ đầu tới cuối, hành vi chạy nền và tắt màn.
6. Web và điện thoại là cùng các trang, nên có cùng tính năng. Khả năng chỉ plugin mới có (ghi âm native, keystore) thì có bản thay thế
   trên web hoặc một câu nói rõ trình duyệt không có; bộ kiểm trình duyệt ở trên đo cả hai ở các cỡ điện thoại.

## 7. Phát hành

- Mỗi bản build tăng version: version của `package.json` và `versionCode` / `versionName` native cùng lúc (skill `app-release`).
- Mỗi loại chip một gói (tách ABI: arm64-v8a cho điện thoại; armeabi-v7a, x86_64 chỉ khi được yêu cầu).
- Khoá ký không bao giờ vào git; nó ở config vault và được truyền vào lúc build.
- Bản build giao đi tên `<app>-<version>.apk` ở thư mục đã thống nhất: bản mới nhất ở `Latest/`, bản cũ chuyển sang `Old/`, mỗi
  version một file; sổ thay đổi ghi version và thứ đã đổi.

## Implements · Thi hành luật
- `Rule_Gate_101_SmallCodeNoRepeat` — phone code cut into small files, services as classes · mã điện thoại cắt nhỏ, service là class
