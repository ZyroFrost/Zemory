---
name: fires_vi_export
runs: 1
max_turns: 8
timeout_seconds: 240
plugins: ["../.."]
allowed_tools: [Read, Glob, Grep, Skill]
---
Trang xuất file của tôi bị lỗi: bấm Export thì ra file CSV rỗng, tuần trước vẫn chạy. Hàm đây:

```js
function exportRows(rows, from, to) {
  const picked = rows.filter(r => new Date(r.date) >= from && new Date(r.date) < to);
  return picked.map(r => [r.id, r.date, r.amount].join(",")).join("\n");
}
// gọi: exportRows(rows, new Date("2026-11-01"), new Date("2026-11-30"))
```

Tìm lỗi giúp tôi.
