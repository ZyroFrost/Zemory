---
version: 20
lang: vi
---
# Rule_Gate_31_NoBrokenVietnamese — Không tiếng Việt mất dấu, không lỗi mã hoá

## Luật là gì
Không file nào chứa tiếng Việt mất dấu, và không file nào chứa lỗi mã hoá (mojibake). Viết tiếng Việt có đủ dấu, hoặc viết tiếng
Anh.

## Khi nào áp
- Viết bất kỳ file nào: docs · plan · comment · tên test · chuỗi máy sinh · cấu hình · sổ · lời commit.

## Phải làm gì
1. Tiếng Việt ⇒ đủ dấu; không gõ được dấu ⇒ viết tiếng Anh.
2. Không mojibake (`Ã¡` · `â€` · `ï»¿`). Gặp ⇒ đọc lại file bằng đúng mã UTF-8.
3. Miễn: tên do hệ khác đặt (cột nguồn · trường API · tên file nguồn), giữ từng ký tự.
4. Luật này giữ kể cả khi repo nới các điều ngôn ngữ trong hiến pháp.

## Ví dụ
- Tình huống: một phiên ghi thêm một mục vào sổ việc.
- ✗ Sai: viết "kiem tra lai so lieu thang 9".
- ✓ Đúng: viết "kiểm tra lại số liệu tháng 9"; không gõ được dấu thì viết bằng tiếng Anh.

## Máy kiểm
- Guard chặn dòng thêm mới có tiếng Việt mất dấu trong file `.md`, dòng comment trong mã, lời commit và chữ người đọc thấy:
  giá trị của từ điển giao diện tiếng Việt (`i18n/vi.json` …), chữ và nhãn JSX trong `.tsx` `.jsx` `.vue`, `.txt` và `.html` —
  ghi bằng công cụ file hay lệnh shell. Một dòng bị bắt khi có ít
  nhất một âm tiết chắc chắn là tiếng Việt (`khong` · `duoc` · `nguoi` …) hoặc bốn hư từ (`va` · `cua` · `cho` …), nên cụm ngắn toàn
  từ trùng tiếng Anh hay tên riêng có thể lọt (Do 1). Trong phần chữ được soát, guard bỏ qua chữ nằm giữa hai dấu backtick hoặc giữa hai dấu nháy kép, và tên nối bằng `_` (`ma_khach_hang`): tên thuộc Do 3 viết theo cách đó thì qua nguyên vẹn; viết theo cách khác thì có thể bị chặn.
- Hook của guard `hook_mojibake.cjs`: dòng mới của một lần Write hay Edit có mojibake (UTF-8 bị đọc bằng bảng mã một byte: `Ã¡` ·
  `Ä‘` · `Æ°` · `á»…` · `â€œ` · `ï»¿`) thì bị chặn; dòng đã có trong file để cho phép soát cả repo (Do 2).
- Comment có dấu trong mã do `Rule_Gate_29_CodeLanguage` chặn.
- Soát cả repo (gồm chuỗi trong mã và file khác): `node docs/agent/03_SKILLS/Skill_Harness_Audit/scripts/lang_scan.mjs .`.
  Cách đo và bẫy báo oan: `docs/agent/03_SKILLS/Skill_Harness_Audit/Skill_Harness_Audit.md` mặt 11 · 12.
- Do 3, 4; judgment: tên do hệ khác đặt, và điều khoản ngôn ngữ repo nới, đọc từ nguồn và hiến pháp.
- Do 3, 4; no duty: hai câu này nói thứ luật không áp và việc repo không được nới luật.

## Liên kết
- Thi hành: `Skill_Harness_Audit` — máy soi ngôn ngữ
- Liên quan: `Rule_Gate_29_CodeLanguage` — ngôn ngữ của mã
