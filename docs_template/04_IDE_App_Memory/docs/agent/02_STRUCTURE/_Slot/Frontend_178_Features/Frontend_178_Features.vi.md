---
version: 1
lang: vi
---
# Frontend_178_Features features — giao diện cắt theo tính năng

## Vai trò

Mỗi tính năng của một giao diện lớn một thư mục (ghi âm · cuộc họp · cài đặt · thanh toán): các màn, mảnh, hook và lời gọi client
mà chỉ tính năng đó dùng, để chung một chỗ, nên đọc, sửa và gỡ một tính năng là một thư mục (`features/` của Bulletproof React).
Chỉ dùng khi app có nhiều tính năng có mã riêng; app nhỏ giữ các slot thường.

- Không phải `Frontend_063_Pages` · `Frontend_061_Components` · `Frontend_066_Hooks` · `Frontend_067_Client`: các slot đó vẫn là tầng
  DÙNG CHUNG - thứ từ hai tính năng trở lên dùng, và các route; slot này giữ thứ chỉ một tính năng dùng.
- Không phải `Backend_044_Modules` (gói của máy chủ theo nghiệp vụ): đây là giao diện, trên trình duyệt hay điện thoại.

## Bên trong

```
frontend/features/
└── <feature>/          tên tính năng kiểu kebab-case (record · meetings)
    ├── components/     màn và mảnh riêng của tính năng
    ├── hooks/          trạng thái và hiệu ứng của nó
    ├── client/         lời gọi tới API của app hay plugin native, bọc trong class service
    └── index.ts        thứ phần còn lại của app được import từ tính năng - ngoài ra không import gì từ bên ngoài
```

- Loại file: mã giao diện (`.tsx` · `.ts` · `.vue` · `.css`). Không bao giờ ở trong: mảnh dùng chung, route của app, mã máy chủ.

## Luật

- Một tính năng chỉ import từ các slot dùng chung và từ `index.ts` của tính năng khác; không bao giờ từ bên trong tính năng khác.
- Mã hai tính năng cùng dùng chuyển về slot dùng chung; không bao giờ chép (`Rule_Gate_101_SmallCodeNoRepeat`).
- File route hay trang giữ mỏng: chỉ đặt các component của tính năng.

## Ví dụ

App họp có giao diện điện thoại: `features/record/` (màn ghi âm, sóng âm, `useRecorder`, `RecorderService` bọc plugin native),
`features/meetings/` (danh sách, bản chép lời, `MeetingRepository` mở cuộc họp đã mã hoá), `features/settings/`; `components/` giữ
`Icon`, `Empty`, `Badge` dùng chung; `pages/` ba màn đặt chúng.

## Máy kiểm

- `zemory conform` chấp nhận `frontend/features/<feature>/` trong repo app.
