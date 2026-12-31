---
version: 2
lang: vi
---
# Data_180_Worktrees worktrees — nơi để các bản làm việc riêng, bên cạnh bản chính

## Vai trò

Các bản đầy đủ của chính repo này (`git worktree`), mỗi bản trên một nhánh riêng. Một việc được viết, chạy và kiểm ở đó trong khi
bản chính vẫn chạy thứ đang có hiệu lực. Công cụ cần thì tự tạo, và bản đó được dọn khi nhánh đã gộp hoặc bỏ. Nằm ngoài git, ở lại
máy đã tạo ra nó.

- Khác `Data_094_Data`: slot đó là cha của mọi thư mục runtime theo máy; slot con này chứa các bản mà git giữ danh sách, nên tạo và
  gỡ bằng git, không bao giờ bằng cách chép hay xoá thư mục.
- Khác `Data_096_Cache`: cache dựng lại khi cần; việc chưa gộp thì chỉ có ở đây, không có ở đâu khác.
- Khác `Data_099_Tmp`: file tạm xoá lúc nào cũng được; một bản làm việc phải xem trước, vì có thể còn phần chưa ai commit.
- Khác `Claude_088_Claude`: thư mục đó chỉ là bản chép zemory ghi cho một host, không ai để việc vào đó. Bản làm việc mà host mặc
  định tạo ở đó thì tạo ở đây thay vào (`git worktree add`), rồi mới vào làm.
- Khác `Workspaces_169_Workspaces`: thư mục đó chứa thứ app làm ra cho chủ; thư mục này chứa chính repo, và khi nhánh đã gộp thì gỡ
  đi không mất gì.

## Bên trong

```
data/worktrees/
└── <kind>-<work>/     một bản đầy đủ trên nhánh <kind>/<work>
```

- Loại file: các bản đầy đủ của repo này, không gì khác.
- Thư mục mang tên nhánh, dấu `/` viết thành `-`: nhánh `law/read-structure` nằm ở `law-read-structure/`.
- Thư mục chỉ tạo khi mở một việc, không tạo trước.
- Không bao giờ chứa: bản chỉ để dựng rồi gỡ ngay, ghi chú và bản nháp (→ `Data_099_Tmp`) · log của một lượt chạy
  (→ `Data_098_Logs`).

## Luật

- Tạo bằng `git worktree add`, qua lệnh của công cụ cần nó (`zemory gates open <work>`); không bao giờ để ở thư mục tạm của hệ
  điều hành, vì một lượt dọn sẽ cuốn mất phần chưa ai commit.
- Thứ làm ra ở đây về bản chính bằng cách gộp nhánh, không bao giờ bằng cách chép file đè lên.
- Gỡ bằng `git worktree remove` khi nhánh đã gộp hoặc bỏ. Bản còn thay đổi chưa ai commit thì đưa người dùng xem trước
  (`Rule_Gate_10_DestructiveOps`).

## Ví dụ

`zemory gates open read-structure` tạo `data/worktrees/law-read-structure/` trên nhánh `law/read-structure`. Luật được viết, commit và
nộp ngay trong đó; lượt chấm gộp nhánh, và app gỡ thư mục sau một giờ.

## Kiểm

- `git check-ignore data/worktrees` trả lời có: repo bỏ qua cả `data/` (slot `Root_085_Gitignore`).
- `git worktree list` nêu tên mọi thư mục ở đây; thư mục không có trong danh sách là đồ sót, chủ repo xét.
