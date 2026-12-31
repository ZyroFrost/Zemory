---
version: 6
lang: vi
---
# Claude_089_Skills skills — bản dựng cho host của từng skill

- Vai trò:
  - Bản dựng cho host của mọi skill repo mang, mỗi skill một thư mục, để host nạp skill theo tên. `zemory sync` ghi nó từ bản gốc
    của skill trong `03_SKILLS` (skill dùng chung lấy từ HS, skill riêng của repo lấy từ `Skill_Own_<Tên>/`); nó không bao giờ là
    bản gốc, và agent đọc bản gốc chứ không đọc bản chép này (`Rule_Gate_63_SkillTrigger`).
  - Các playbook pull · fill · upload của hệ NON-APP cũng tới host ở đây theo cùng cách.
  - Khác `external/skills/` (skill của người khác vendored nguyên bản).
- Khuôn tên: `<tên>/SKILL.md`, tên của skill trên host, do `zemory sync` ghi.

## Máy kiểm

- Mọi skill ở đây được `zemory sync` ghi lại từ bản gốc; bản bị sửa ở đây thì báo đỏ (`harness-edited-here`), và guard chặn mọi lần
  ghi vào đây (`Rule_Gate_83_HarnessFromStore`).
- Skill chỉ có ở đây, không có bản gốc trong `03_SKILLS`, thì báo đỏ (`skill-no-source`).
- Nội dung skill riêng của repo do chủ repo xét, ở bản gốc của nó.
