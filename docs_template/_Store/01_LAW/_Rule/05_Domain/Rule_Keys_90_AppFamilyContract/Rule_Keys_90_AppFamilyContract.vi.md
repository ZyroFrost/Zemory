---
version: 14
lang: vi
---
# Rule_Keys_90_AppFamilyContract — App của một hệ dùng một DB chung, một đăng nhập chung, một màn quản trị chung và mã log của hệ

## Luật là gì
Các app thuộc một hệ (repo có vai `app`, do một `system-manager` quản, dùng một repo `app-data`) dùng chung năm thứ và không
bao giờ tự dựng bản riêng: một DB giao dịch của hệ, một đăng nhập của `system-manager`, một màn quản trị quyền của nó, bộ mã
nhật ký thao tác do repo `app-data` giữ, và khung giao diện do `system-manager` giữ. `system-manager` chỉ giữ phần dùng chung —
khung, cổng, đăng nhập, màn quản trị và đường dẫn tới các app; mỗi app tự phục vụ trang và API của mình.

Vì sao thành luật riêng: `Rule_Gate_35_OneHome` đòi mỗi thứ một nhà nhưng không chỉ nhà nào giữa các repo của một hệ;
`Skill_App_Base` và `Skill_Db_Base` dạy cách làm, không nêu nghĩa vụ này; structure `Struc_Repo_SystemManager` và
`Struc_Repo_AppData` khai vai nhưng không giao nghĩa vụ giữa chúng với nhau.

## Khi nào áp
- Dựng hay đổi một app của hệ: một bảng nó cần, đăng nhập, quyền, màn quản trị, nhật ký, trang hay API của nó.
- Có người đề xuất DB riêng cho một app, trang đăng nhập hay màn quản trị bên trong một app, hoặc đặt trang hay API của app vào
  `system-manager`.

## Phải làm gì
1. Dữ liệu nằm trong một DB của hệ, do repo `app-data` giữ. App không có DB riêng, app lớn cũng vậy. Cần bảng hay cột mới ⇒
   nhờ repo `app-data`; app không bao giờ đổi cấu trúc (`Cons_Gate_11_WriteBoundary`).
2. Danh tính dùng chung: mỗi người một tài khoản cho mọi app. Quyền theo từng app (mỗi người một quyền trong mỗi app), cấp từ một
   màn quản trị của `system-manager`; app không dựng màn quản trị riêng. Bộ quyền của mỗi app là một bảng trong DB của hệ, do repo
   `app-data` giữ; màn quản trị và mọi app đọc từ đó, không bên nào giữ bản chép trong code, và đổi bộ quyền là việc của repo
   `app-data`, không bao giờ là sửa code. Mọi quyền nằm trên một khung cố định bốn cấp, cùng nghĩa ở mọi app; cấp cao có mọi quyền
   của cấp thấp; app chỉ lấy các cấp nó cần, không bao giờ lấy cấp ngoài khung. Một người chỉ cấp được cấp thấp hơn của mình,
   trong app mình có cấp đó; `admin` của một app do `admin` của `system-manager` cấp. `system-manager` giữ chuẩn này và kiểm khi
   ghi một quyền. Chức danh hay phòng ban không phải quyền.
3. Mọi app ghi mỗi sự kiện thuộc sáu nhóm thành một dòng trong nhật ký thao tác của hệ: đăng nhập · hết phiên · bị từ chối truy cập
   · đổi tài khoản và quyền · truy vấn dữ liệu tự do · thiết lập ảnh hưởng người khác. Mã và mức lấy từ bảng hợp đồng của repo
   `app-data`; mã chưa có ⇒ nhờ repo đó thêm trước. Không bao giờ ghi mật khẩu, token hay chuỗi kết nối. Mỗi dòng ghi tên người VÀ
   repo đã làm: agent làm bằng chính tài khoản của người, và repo nó chạy được ghi cạnh tài khoản đó. Tên repo chỉ để ghi nhận,
   không bao giờ là quyền.
4. Đăng nhập dùng chung: `system-manager` có một trang đăng nhập của hệ và cấp một phiên. App đọc phiên đó từ DB của hệ ở backend
   của mình, kiểm quyền của chính nó ở đó, và đưa người chưa có phiên còn sống sang trang đăng nhập của `system-manager` kèm địa
   chỉ để quay về. App không có trang đăng nhập, không cookie phiên riêng và không màn mật khẩu; đăng xuất và đổi mật khẩu đi qua
   `system-manager`. Phiên mà app KHÔNG KIỂM ĐƯỢC không phải "đã đăng xuất": app vẫn từ chối truy cập và không bao giờ vì thế mà
   đưa người sang trang đăng nhập.
5. `system-manager` chỉ giữ phần chung: cổng (một địa chỉ, mỗi app một đường dẫn), đăng nhập, màn quản trị và đường dẫn tới các
   app. Mỗi app tự phục vụ frontend và backend của mình dưới đường dẫn riêng; `system-manager` không bao giờ chứa trang hay API
   nghiệp vụ của app, và các app không gọi nhau qua nó. Thứ hai app dùng chung là DB của hệ.
6. Khung giao diện là MỘT gói do `system-manager` giữ và phát thành các bản đánh số. Mỗi app mang bản có số nó ghim và chỉ dựng
   nội dung trang của mình; nó không bao giờ tự vẽ hay vá một phần của khung — lỗi của khung do `system-manager` sửa và phát, phần
   app cần thì được thêm vào khung.
7. Cách làm từng nghĩa vụ: `Skill_App_Base` § App của một hệ (khung quyền, dòng nhật ký, đăng nhập chung, các ca),
   `Skill_App_Shell` và `Skill_App_ShellUse` (khung).

## Ví dụ
- Tình huống: một app báo cáo mới cần quyền cho người xem và muốn ghi ai đã mở bảng nào.
- ✗ Sai: cho app một DB riêng có bảng `users`, một trang quản trị để cấp quyền, và mã log tự đặt tại chỗ.
- ✓ Đúng: thêm một dòng app trong DB của hệ, cấp quyền trên màn quản trị của `system-manager`, và ghi nhật ký đăng nhập, từ chối và
  đổi quyền bằng mã của repo `app-data`; việc xem một bảng không ghi nhật ký.

## Máy kiểm
- Nhắc theo từ khoá: một yêu cầu về DB riêng của app, đăng nhập riêng hay chung, màn quản trị, quyền, nhật ký thao tác hay khung
  chung hiện luật này; phần còn lại là phán đoán.
- `zemory conform` chỉ chấp nhận `frontend/shell/` trong repo lắp từ `Struc_Repo_SystemManager`.
- Do 1-7; judgment: app giữ dữ liệu, đăng nhập, vai trò, dòng nhật ký và khung ở đâu, đọc từ thiết kế và mã trong các repo của cả họ app.
- Do 7; no duty: câu này chỉ đường tới các skill giữ cách làm.

## Links · Liên kết
- Implements · Thi hành: `Skill_App_Base` — how an app of a family is built · cách dựng một app của hệ
- Implements · Thi hành: `Skill_App_Shell` — the system-manager keeps and publishes the frame · repo quản hệ giữ và phát khung
- Implements · Thi hành: `Skill_App_ShellUse` — an app wears the frame at the number it pins · app mang khung ở bản nó ghim
- Implements · Thi hành: `Skill_App_SneatGlass` — which part of the kind the frame builds, which the app · phần nào của kiểu do khung dựng, phần nào do app
- Repo declares · Repo khai: `Cons_Gate_11_WriteBoundary` — the app writes data only, never structure · app chỉ ghi dữ liệu, không ghi cấu trúc
- Related · Liên quan: `Rule_Gate_35_OneHome` — one thing, one home · một thứ một nhà
