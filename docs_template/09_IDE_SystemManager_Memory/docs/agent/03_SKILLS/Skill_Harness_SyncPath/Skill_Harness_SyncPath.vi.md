---
version: 20
lang: vi
---

# sync-path — mỗi thứ sinh ra phải có ĐƯỜNG sang máy khác, và phải ĐO được

> Kích hoạt: **trước khi gọi một việc là XONG** · khi thêm **lớp lưu / chỉ mục / bí mật / model
> mới** · khi **bàn giao repo sang máy khác** · khi "máy này chạy, máy kia không".

**Vấn đề skill này sinh ra để chặn:** thứ mới được xây xong trên MỘT máy rồi mới phát hiện nó
không có đường sang máy thứ hai — và mỗi lần lại đi dò, mỗi lần vòng một kiểu. Đó là *lùng rồi
fix*, không phải một đường cố định. Đã trả giá thật: bỏ **43 giờ + 12–16 giờ** máy dựng một lớp chỉ
mục (vector), rồi mới lộ ra gói đồng bộ mặc định **không chở lớp đó**; và lệnh xuất gói bàn giao
**không tự tìm chìa** trong khi chìa nằm ngay cạnh kho dữ liệu.

## 1. Luật: KHÔNG có kênh = CHƯA XONG

Mọi thứ tồn tại sau khi build phải thuộc **đúng một** kênh dưới đây. Không xếp được vào ô nào ⇒
việc chưa xong, dù code chạy.

| kênh | dùng cho | ràng buộc |
|---|---|---|
| **git** | mã nguồn · docs · template · hook · cấu hình mặc định | **cấm mọi data/bí mật** (`Rule_Gate_21_WhatEntersGit`) |
| **gói mã hoá** (vd `.enc`) | kho dữ liệu thật | không bao giờ qua git; không để kho dữ liệu SỐNG trong thư mục đồng bộ đám mây |
| **kênh zemory** (máy tới máy) | file của repo NON-APP cá nhân, khi bản zemory đang cài đã biết chở repo | repo nào: `Workspace_143_Workspace` § Đồng bộ · không bao giờ lấy gì: `Rule_Gate_21_WhatEntersGit` Do 4 · chứng minh bằng số file và hash khớp ở hai máy |
| **người mang tay** | chìa · mật khẩu | không git, không đám mây, không in ra màn hình |
| **dựng lại tại máy đích** | lớp dẫn xuất rẻ · output build (`dist/`) · cache | phải ghi rõ **lệnh dựng** và **giá** (bao lâu) |
| **tải lúc chạy** | model weight · asset nặng | không commit — nhớ nó có thể cần cả lúc DÙNG/TRUY VẤN, không chỉ lúc dựng |

## 2. Bốn câu hỏi bắt buộc — trả lời bằng ĐO, không bằng trí nhớ

Trước khi coi một thứ là xong:

1. **Nó đi kênh nào?** Xếp vào bảng §1. Nếu là "dựng lại tại máy đích" thì **giá bao nhiêu giờ**?
   Giá cao (nhiều giờ máy) ⇒ nó KHÔNG phải thứ dựng lại, nó là thứ phải CHỞ.
2. **Kênh đó có chở nó thật không?** *Đọc code của đường chở*, đừng suy từ tên cờ. Câu hỏi đúng
   là **bên NHẬN đọc những bảng/tệp nào** — bên gửi gói đủ mà bên nhận chỉ đọc một phần thì phần
   còn lại **bị vứt trong im lặng**.
3. **Máy đích chạy được ngay chưa?** Liệt kê đủ thứ nó cần; thiếu MỘT là hụt. Với repo có
   kho dữ liệu, tối thiểu: **mã · dữ liệu+chỉ mục · chìa · model**.
4. **Lỗi sửa trên đường đã bị chặn chưa?** Lỗi có gốc ở cách viết code hay vận hành phải có phép kiểm trong cổng của repo
   (mẫu dò tĩnh hoặc test đỏ khi lỗi quay lại) trước khi gọi là xong; quy tắc mà code mới phải theo thì thành một điều
   hiến pháp riêng của repo (`Cons_Core_1NN_<Tên>`) nêu phép kiểm đó, ghi khi người dùng duyệt.

## 3. ĐO — vòng khép kín, không tin "file có nghĩa là dùng được"

"Đã ghi ra file" **không phải** bằng chứng. Bằng chứng là **giải mã/khôi phục ra CHỖ TẠM rồi đếm
lại** — đúng thứ máy kia sẽ nhận:

```
# 1. xuất theo đúng lệnh ghi trong tài liệu (KHÔNG thêm cờ tay)
# 2. nhập bản vừa xuất vào một đường TẠM (tuyệt đối không trỏ vào kho dữ liệu thật)
# 3. mở bản tạm ra và ĐẾM: phép kiểm toàn vẹn (vd quick_check) · số bản ghi (vd số tin · số phiên)
#    · từng lớp chỉ mục (vd số vector · FTS) · cấu hình chỉ mục
```

Đếm phải phủ **cả lớp dẫn xuất**, vì đó chính là lớp hay bị rơi. Một con số tổng ("2 GB") không
nói được gì — nó vẫn đúng khi phần lớn dung lượng (đo được: 87%) là thứ bên nhận sẽ vứt.

**Và một bước nữa, dễ quên nhất: NÓ ĐÃ RỜI KHỎI MÁY CHƯA?** "Ghi được vào thư mục đồng bộ" **không
phải** "đã lên mây". Thư mục đám mây là một **bề mặt lười**: ghi vào là thấy file ngay, còn việc đẩy
đi nằm ở hàng đợi của client — hàng đợi đó kẹt thì mọi thứ **trông y như đã xong**. Phải hỏi chính
client (sổ/hàng đợi/nhật ký của nó) xem mục đã được cấp **định danh phía máy chủ** chưa, và kích
thước phía máy chủ có **khớp bản cục bộ** không.

*Đã trả giá thật:* gói bàn giao nằm im trong thư mục đồng bộ, **hai gói 317 MB kẹt suốt 3 ngày** mà
không ai biết — trong khi lệnh đồng bộ vẫn báo "đã xuất" thành công mỗi lần. Đúng kiểu hỏng mà
`Rule_Keys_22_FailLoud` gọi là **vỏ rỗng: không báo lỗi, nó nói dối**.

## 4. Bẫy đã trả giá — đọc trước khi tự tin

- **Hai đường tên gần giống nhau, hành vi khác hẳn.** *Gộp thêm* (merge) có thể chỉ lấy bảng NGUỒN;
  *thay nguyên* (import/restore) mới chở được lớp dẫn xuất. Gửi đúng gói mà bảo bên kia chạy sai
  lệnh thì vẫn mất.
- **Mỗi cửa vào một kiểu dò chìa.** Một lệnh tự dò, lệnh kia bắt truyền tay ⇒ người làm theo tài
  liệu vẫn thất bại. **Mọi cửa của cùng một đường phải dò giống nhau.**
- **Đặt tên theo hậu tố đời cũ.** Bộ đọc đổi sang định dạng mới mà chỗ đếm vẫn khớp hậu tố cũ ⇒
  báo "0 gói" vĩnh viễn dù gói có thật.
- **Mẫu gitignore không neo.** Mẫu trần khớp MỌI độ sâu, từng nuốt luôn thư mục dữ liệu của thư
  viện vendored ⇒ ai clone về cũng nhận bản cụt ruột. Neo ở gốc (`/data/`, không phải `data/`).
- **Model weight / binary nặng**: cấm commit (từng làm nghẽn push vì vượt giới hạn 100 MB của
  GitHub), nhưng phải NÓI RÕ máy đích tự tải — và rằng thiếu nó thì lớp phụ thuộc nó **im lặng**
  rơi về mức thấp hơn (vd lớp ngữ nghĩa rơi về tìm-theo-từ).

## 5. Máy canh, đừng dựa trí nhớ

Skill là chữ, mà chữ thì quên được — thứ CHẶN drift là **code** (`Rule_Gate_79_HarnessEdit`: luật không đảo được phải có chốt máy). Repo phải có
cổng cho ít nhất hai việc, và **chạy chúng thay vì tự nhớ**:

- cổng chặn **data/bí mật lọt git** — kèm ca ÂM: một ngoại lệ mở đường cho gói dữ liệu là đủ hỏng;
- cổng canh **mọi cửa của đường đồng bộ dò chìa giống nhau**.

Thêm một lớp lưu/chỉ mục mới mà **không** thêm được cổng canh kênh của nó ⇒ ghi thẳng vào
`04_TODO` là **nợ**, đừng để nó thành thứ phiên sau phải đi dò lại.

## 6. Bí mật và cấu hình sang máy khác (`Rule_Gate_21_WhatEntersGit`)

- File tracked chỉ trỏ TÊN biến môi trường (`password_env: DB_SOURCE_PASSWORD`); kèm `.env.example` liệt kê đủ tên, không
  giá trị.
- Giá trị thật ở `.env` / `*.local.*` hoặc slot bí mật, có `.gitignore` chặn; sang máy khác đi qua kênh đồng bộ, không qua
  git, kể cả khi đã mã hoá.
- Đo ở máy nhận: đủ tên biến, đọc được giá trị, chạy được việc cần bí mật đó.

## Thi hành luật
- `Rule_Gate_01_DoneMeansRun` — the path to a second machine, measured at the receiving end · đường sang máy thứ hai, đo ở đầu nhận
- `Rule_Gate_21_WhatEntersGit` — secrets travel by the sync channel, never by git · bí mật đi qua kênh đồng bộ, không qua git
