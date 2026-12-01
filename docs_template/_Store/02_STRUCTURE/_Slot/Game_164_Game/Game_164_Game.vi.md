---
version: 5
lang: vi
---
# Game_164_Game game — phần không phải chương trình của game

## Vai trò

`<gốc dữ liệu>\Game\` là bước 8 của chuỗi câu hỏi cấp ổ (`Struc_Disk_Data`): file lưu game, ảnh và clip quay màn hình game, clip
game sưu tầm, hướng dẫn chơi, thiết kế chủ máy tự làm cho một game. Bản thân game, launcher và công cụ game là chương trình ⇒
`Software\Game\` (bước 6). Đồ game được đặt theo mục đích một cách có chủ ý: clip game sưu tầm là kiến thức chơi game, nên nằm ở
đây, không ở `Media\`.

## Bên trong — mỗi game một thư mục, bốn phần trong đó

Cấp đầu là game, mọi thứ của game đó nằm trong thư mục của nó, nên nhìn một thư mục game là thấy đủ những gì game đó có. Trong thư
mục game là danh sách cố định bốn phần:

| phần | chứa | ví dụ thật |
|---|---|---|
| `Saves\` | file lưu, hoặc thư mục lưu mà game cho chọn chỗ | `Game\Hollow Knight\Saves\` |
| `Media\` | ảnh chụp và clip quay màn hình lúc chủ máy chơi, và clip game sưu tầm của người khác | `Game\Hollow Knight\Media\` |
| `Guides\` | kiến thức chơi game: hướng dẫn, bản đồ, ghi chú build | `Game\Hollow Knight\Guides\` |
| `Builds\` | thiết kế chủ máy tự làm cho game: ảnh công trình, file của app thiết kế, bản vẽ | `Game\Anno 1800\Builds\` |

```
Game\
├── Anno 1800\
│   ├── Builds\     bố cục thành phố (.png) · file thiết kế
│   └── Guides\     chuỗi sản xuất
└── Hollow Knight\
    ├── Saves\
    └── Media\
```

## Luật

- Thư mục nằm thẳng dưới `Game\` là một game; bên trong chỉ có bốn phần trên, phần nào có thứ để chứa mới có.
- Game đã cài, thư viện của launcher, trình quản lý mod, giả lập, trainer ⇒ `Software\Game\<…>\`. Thứ đã cài ở đây từ trước khi
  có chuẩn thì dời sang đó theo cách của chính launcher (Software_149 §Các bước).
- `Builds\` chứa thứ chủ máy làm ra, không chứa chương trình dùng để làm: app thiết kế nằm ở `Software\`.
- Thư mục ghi clip của phần mềm quay màn hình còn đang chờ xếp là `Data\` của chương trình đó (Software_149); clip game đã xếp thì
  vào đây.
- Video quay NGƯỜI bằng máy ảnh là kỷ niệm ⇒ `Memories\`, kể cả khi mọi người đang chơi game.
- File lưu là bản gốc không tải lại được: sao lưu `Saves\` của mọi game khi `Game\` chỉ nằm trên một SSD có thể thay.
- Không có file lẻ ở cấp `Game\`, ở cấp game hay ở cấp phần.

## Khuôn tên

Tên game đúng như khi phát hành: `Hollow Knight`. Tên phần viết đúng `Saves` · `Media` · `Guides` · `Builds`.

## Phép kiểm

`zemory conform --layout <gốc dữ liệu>` báo đỏ (`unknown-value`) mọi thư mục trong thư mục game không phải một trong bốn phần, và
(`loose-file`) file nằm thẳng trong `Game\` hay trong thư mục game.
