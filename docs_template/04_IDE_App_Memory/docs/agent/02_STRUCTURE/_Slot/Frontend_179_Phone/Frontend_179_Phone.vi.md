---
version: 1
lang: vi
---
# Frontend_179_Phone phone — lối vào của giao diện điện thoại đóng gói sẵn

## Vai trò

Lối vào của giao diện mà app điện thoại mang trong gói cài (skill `app-mobile` §1, kiểu đóng gói sẵn): trang web view native mở
đầu tiên và vài dòng gắn màn gốc của app điện thoại. Cấu hình Vite riêng build nó vào `dist-phone/`, rồi dự án native chép vào.
Mọi thứ nó hiện là mã của chính app: các màn vẫn là trang của `frontend/`.

- Không phải `Frontend_003_Frontend` (giao diện và lối vào web): đây là lối vào thứ hai, cho gói điện thoại, cạnh lối vào web.
- Không phải `Frontend_176_Mobile` (dự án native): dự án native chỉ nhận bản đã build; nó không giữ mã giao diện.
- Không phải `Frontend_063_Pages`: các màn ở đó; thư mục này không giữ màn nào.
- Không phải `Frontend_072_Public`: các file đó được phục vụ nguyên vẹn; lối vào này được build.

## Bên trong

```
frontend/phone/
├── index.html      trang web view mở; nó nạp main.tsx
└── main.tsx        gắn trang gốc của app điện thoại và stylesheet của nó - không gì khác
```

- Loại file: một trang HTML và một module lối vào nhỏ. Không bao giờ ở trong: màn, mảnh, style, service (chúng ở các slot dùng
  chung), đầu ra build (`dist-phone/`).

## Luật

- Lối vào chỉ vài dòng: thứ gì hơn thế thuộc một trang, component hay service của các slot dùng chung.
- Bản build điện thoại có cấu hình riêng (`vite.phone.config.ts`); chế độ điện thoại giả của nó phục vụ cùng các màn trên trình
  duyệt, và gói cài không mang mã giả.

## Ví dụ

App họp ghi âm khi không có mạng: `frontend/phone/index.html` và `main.tsx` gắn `pages/PhoneApp.tsx`; `npm run build:phone` build
chúng vào `dist-phone/`, rồi Capacitor chép vào `frontend/mobile/android/`.

## Máy kiểm

- `zemory conform` chấp nhận `frontend/phone/` trong repo app.
