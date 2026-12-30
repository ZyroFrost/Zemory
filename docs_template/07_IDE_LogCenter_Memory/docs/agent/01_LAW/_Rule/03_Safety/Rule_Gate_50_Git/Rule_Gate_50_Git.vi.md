---
version: 27
lang: vi
---
# Rule_Gate_50_Git — Commit thoải mái, push theo lệnh, không bao giờ phá lịch sử

## Luật là gì
Commit cục bộ đảo được, nên agent commit không cần hỏi. Push không đảo được, nên chỉ push khi người yêu cầu ra lệnh. Lịch sử
không bao giờ bị viết lại hay phá đi mà không hỏi trước.

## Khi nào áp
- Việc đã xong và sẵn sàng commit.
- Sắp push, force-push, viết lại lịch sử, xoá tag hay nhánh trên remote, hoặc bỏ việc chưa commit.

## Phải làm gì
1. Commit cục bộ theo kiểu commit của repo; không cần hỏi, và không bao giờ để việc đã xong chờ một câu hỏi: việc phải hỏi là các việc ở bước 4 và việc xoá (`Rule_Gate_10_DestructiveOps`).
2. Chỉ push khi yêu cầu có lệnh push. Việc xong ⇒ chạy kiểm, báo, dừng. Một lệnh push phủ cả đợt việc đang làm: bản sửa sau
   mà người yêu cầu nhờ trong cùng đợt được push mà không hỏi lại. Lỗi agent tự thấy sau một lần push thì sửa, commit tại máy, rồi chờ lệnh push mới.
3. Ghi changelog · commit · "xong rồi" không phải lệnh push. Push không phải cách để bản sửa có hiệu lực trên máy đang chạy:
   build lại là đủ.
4. Không hỏi trước ⇒ không force-push · không viết lại lịch sử đã push · không xoá tag hay nhánh trên remote · không
   `reset --hard` hay `clean` đè lên việc chưa commit.
5. Ở repo khác, chỉ commit các đường mà phiên này đã ghi (`git commit --only <paths>`); những gì phiên riêng của repo đó đang
   sửa thì để cho nó.
6. Một đợt việc = một số phiên bản, đặt ở commit cuối của đợt khi đợt đã được kiểm; bản sửa giữa đợt không có số phiên bản riêng.
   Deploy cũng là đưa một bản ra như push ⇒ mã đã đổi từ lần đặt số gần nhất thì đi dưới số mới, không bao giờ dưới số cũ, và câu trả lời nêu số đang chạy.
7. Repo không có git remote (repo phòng ban làm local theo chuẩn) ⇒ báo cáo không nhắc push, không hỏi push; sao lưu đi qua zemory, không qua git.

## Ví dụ
- Tình huống: agent sửa một tổng trong báo cáo, test xanh, người yêu cầu bảo ghi sổ và commit.
- ✗ Sai: commit, rồi push lên remote vì "xong là push".
- ✓ Đúng: ghi sổ, commit cục bộ, báo, dừng; chỉ push khi có lệnh push.

## Máy kiểm
- Hook gác chặn `git push` khi không có lệnh (cờ `push`) và các lệnh phá lịch sử (cờ `discard`); một lần push ép, push mirror hay
  xoá nhánh, tag trên remote cần cả `discard` lẫn `push` (Do 2, 3, 4).
- Bộ Basic (không có hook gác): quyền riêng của host từ `gate.json › native` — `git push` thì hỏi, force-push thì bị từ chối.
- Hook cuối lượt commit cục bộ các file của chính phiên mỗi khi chúng khác HEAD, dù nhỏ thế nào (chỉ các file phiên đã ghi, cùng
  các bản sao trong bộ của một phần HS phiên đã ghi, qua bước kiểm trước commit, không bao giờ push), và báo một dòng. Một phần
  của HS mà phiên đã ghi kéo theo các bản sao của nó trong mọi bộ (`docs/agent/…` · `.claude/skills/<name>` · `installs` của
  nó): việc dựng bộ ghi chúng qua shell, nên transcript không bao giờ nêu tên chúng.
- Cửa trả lời: một dòng agent tự viết hỏi có nên commit không (câu hỏi nêu commit, không có push, không có xoá và không có mã
  commit trên dòng) bị chặn ở lệnh công cụ kế tiếp, và ở cuối lượt bởi hook Stop, kèm luật này, kể cả khi cuối lượt đó đã bị một luật
  khác chặn một lần. Dòng hỏi về push hay xoá thì qua: những việc đó phải hỏi (Do 1).
- Hook của guard `hook.cjs`: `git commit` có `-a` (đứng riêng hay gộp, `-am`) hoặc `--all`, ở repo này hay repo khác, bị chặn:
  nó gom cả việc phiên khác đang sửa; `git commit --only <đường>` thì qua (Do 5). Guard chặn lệnh thêm cả cây vào git (`git add -A` không ghi đường dẫn, `git add .`) và chặn
  commit vào repo khác khi chưa có `.allow-outside`, giữ cùng bước đó từ phía kia.
- Hook của guard `hook_number.cjs`: script deploy bị chặn khi mã sẽ lên máy đã đổi sau commit đặt số gần nhất, dù chạy thẳng, chạy qua lệnh bọc, nằm trong script nháp
  hay deploy cho repo khác. Chạy thử, chỉ kiểm, lùi về bản cũ và repo không có số thì qua. Push có mã mà số vẫn bằng số trên remote cũng bị chặn, cùng một cách
  đọc số. Số nằm ở file phiên bản (`package.json` · `pyproject.toml` · `Cargo.toml` · `build.gradle`, ở gốc hoặc dưới `backend/` · `frontend/`) hoặc ở `__version__` của
  gói Python; file mà khoá `versionFile` trong bản đã commit của `docs/.harness.json` nêu tên thì được tính thêm, không bao giờ thay chỗ các file trên (Do 6).
- Stop hook: lượt có chạy deploy mà câu trả lời cuối không nêu số phiên bản nào thì bị chặn một lần kèm luật này (Do 6).
- Stop hook: ở repo không có git remote, câu trả lời nhắc tới việc push bị chặn một lần kèm luật này, trừ khi chính lời người dùng
  trong lượt đó có nhắc push (Do 7).

## Liên kết
- Liên quan: `Rule_Gate_10_DestructiveOps` — bỏ việc chưa commit là phá dữ liệu
- Thi hành: `Skill_App_Release` — số phiên bản và phát hành
