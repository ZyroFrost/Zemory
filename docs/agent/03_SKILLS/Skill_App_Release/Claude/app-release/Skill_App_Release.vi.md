---
version: 10
lang: vi
---

# app-release — phát hành một bản build

> Áp khi đợt đang đẩy có bản build đi kèm (đụng `backend/` · `frontend/` · file version). Quyền push vẫn theo
> `Rule_Gate_50_Git`: chỉ đẩy khi lời gọi có lệnh push.

## 1. Soát trước khi đẩy

- Chạy gate hoặc lint của repo; đỏ thì dừng.
- `git status` không lọt dữ liệu thật hay bí mật (`Rule_Gate_21_WhatEntersGit`).
- Rà `04_TODO`: mục nào đợt này làm xong thì đóng theo `Rule_Gate_38_TodoDoor`.

## 2. Chọn số

- Mỗi lần phát hành có bản build là một số mới; không phát hành lại với số cũ, hai bản trong cùng ngày là hai số. Máy
  khác quyết định có cập nhật hay không bằng cách so số: hai bản khác nhau cùng một số ⇒ máy đã ở số đó không thấy bản mới.
- Số mới lớn hơn số đang chạy ở nơi phát hành thật: đọc số đó trước khi đặt (thư mục dùng chung · trang phát hành · file
  version của bản đang chạy); không đọc được ⇒ hỏi, không cộng theo trí nhớ.
- Chọn cột theo việc được yêu cầu, không theo lượng mã đã đổi:

| Cột | Khi nào |
|---|---|
| 1 (major) | đụng cấu trúc, hoặc thêm một tính năng rất lớn |
| 2 (minor) | thêm hoặc bổ sung một tính năng |
| 3 (patch) | sửa lỗi của tính năng đang có |

- Một loạt bản vá đẩy liền nhau trong một đợt ⇒ gom một số.
- Đợt chỉ đụng docs ⇒ đẩy không nâng số: docs không sinh bản build, nâng số là báo bản mới khi không có.
- App chưa chạy chính thức ở dưới 1.0 (`0.x.y`): thêm tính năng nâng số giữa, sửa lỗi nâng số cuối.
- Chỉ lên **1.0.0** khi chạy chính thức: đủ mọi tính năng cần có và không còn lỗi đã biết (`04_TODO` không còn mục lỗi, cổng
  xanh). Người dùng chỉ định thời điểm đó; agent không tự nâng app lên 1.0.
- App đã từ 1.0 trở lên giữ cách đánh số của nó.
- Sửa giao diện, hay làm cho nút có sẵn chạy được, đều là số cuối.

## 3. Đẩy

- Nâng số trong file version (`package.json` · `pyproject.toml` · file của nền tảng) + commit + push trong cùng một mốc.
- Bản sửa chỉ cần có hiệu lực trên máy đang chạy ⇒ build lại là đủ, không cần push.
- App mà người dùng kiểm trên server của nó: thay đổi đã xong và kiểm xanh thì nâng số và deploy lên đó ngay trong lượt, câu trả
  lời nêu số và health server trả về; người dùng kiểm bản thật, không kiểm ảnh chụp bản chạy máy trạm. Push vẫn là lệnh riêng
  (`Rule_Gate_50_Git`).
- Vẫn phải hỏi trước: force-push · xoá tag hoặc nhánh trên remote.
- Chốt máy: guard từ chối `git push` mang code khi file version vẫn giữ đúng số của upstream - file đầu tiên tìm thấy trong
  `package.json` · `pyproject.toml` · `Cargo.toml` · `app/build.gradle(.kts)` (`versionName`). Repo giữ số ở chỗ khác thì ghi
  file đó vào hiến pháp và thêm vào guard.

## Implements · Thi hành luật
- `Rule_Gate_50_Git` — một đợt một số phiên bản; đẩy khi có lệnh
