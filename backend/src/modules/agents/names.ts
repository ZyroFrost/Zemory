/**
 * Agent names are code names, so they are ASCII English (Rule_Gate_29_CodeLanguage). The name pattern alone lets Vietnamese
 * written without its marks through (`giu-chuan`), so each part of a name is checked against syllables that are Vietnamese
 * and not English words. The list is a floor, not a dictionary: a word it misses still passes.
 */
const VI_SYLLABLES = new Set([
  // syllables with no zero-mark English reading (the language probe's tier A)
  "khong", "duoc", "nguoi", "viec", "tieng", "nhieu", "truong", "thuong", "phuong", "huong", "duong", "luong", "tuong",
  "chuong", "muon", "thiet", "dien", "diem", "kiem", "hien", "chuyen", "quyen", "tuyen", "nguon", "thuoc", "buoc", "cuoc",
  "nuoc", "truoc", "suot", "luot", "doan", "loai", "ngoai", "xuat",
  // common in task names, none of them an English word
  "giu", "chuan", "doi", "chieu", "doanh", "thu", "hoa", "kho", "bao", "cao", "quan", "nhan", "vien", "khach", "xem", "sua",
  "tao", "xoa", "gui", "nhap", "chep", "cuu", "phan", "tich", "lieu", "thong", "sach", "doc", "viet", "chay", "lay", "tai",
  "anh", "hinh", "trang", "nhom", "cua", "cho", "voi", "trong", "cac", "nay", "phai", "neu", "theo", "khi", "hoac", "nhu",
  "dung", "thang", "ngay", "tuan", "nam", "chi", "phi", "luu", "tru", "mua", "giao", "nhanh", "kiemtra", "baocao", "doisoat",
  "soat", "ton", "xuong", "tinh", "tien", "gia", "dich", "vu",
]);

/** The parts of an agent name that are Vietnamese syllables (empty when none). */
export function vietnameseParts(name: string): string[] {
  return name.split("-").filter((p) => VI_SYLLABLES.has(p));
}
