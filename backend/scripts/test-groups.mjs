// Danh sách file test NẠP MODEL ONNX (embed / rerank) — tách riêng để `test-partition.test.mjs`
// import được mà KHÔNG kéo runner chạy (module runner có side effect lúc nạp: spawn + exit).
// Thêm file vào đây khi cổng partition đỏ; lý do tách nhóm ở `run-tests.mjs`.
export const HEAVY = [
  // nạp model ONNX (embed / rerank)
  "embed.test.mjs",
  "embed-profile.test.mjs",
  "ingest-no-uuid-dedup.test.mjs", // embeds through the real model; measured with gate-cage 2026-10-26: ~2 GB peak
  "memory-privacy.test.mjs",
  "rerank.test.mjs",
  "vecship-chunks.test.mjs",
  "vector-write-atomic.test.mjs",
  "vectors.test.mjs",
  // nạp grammar tree-sitter WASM cho graph — đo 2026-08-27 từng file: graph-langs 1.937 MB ·
  // graph-semantic 1.769 · graph 1.154 · graph-cache 1.147 · mcp-graph 770. Hai file trùng lượt ở
  // nhóm nhẹ 2 worker là ~3,7 GB — đúng chỗ gate chạm trần 4 GB dù mọi ca vẫn xanh.
  "graph.test.mjs",
  "graph-cache.test.mjs",
  "graph-langs.test.mjs",
  "graph-semantic.test.mjs",
  "mcp-graph.test.mjs",
];
/**
 * File KHỚP regex "nạp runtime nặng" của cổng partition nhưng đo thật là NHẸ (chỉ nhắc/ import API graph,
 * không nạp grammar). Đo bằng Job Object từng file 2026-08-27 — con số ghi kèm để lần sau đo lại có mốc.
 * Thêm file vào đây là một QUYẾT ĐỊNH có số đo, không phải chỗ nhét cho cổng khỏi đỏ: quá 500 MB ⇒ vào HEAVY.
 */
export const LIGHT_DESPITE_MATCH = {
  "audit-fixes.test.mjs": 129,
  // Measured with gate-cage 2026-12-02: buildCodeGraph over small SQL repos, never enrichGraphSymbols - no tree-sitter.
  "graph-sql.test.mjs": 58,
  // Đo bằng gate-cage 2026-09-02: chỉ import API `graphFitness`/`isEntryClassFile` rồi chấm trên
  // graph GIẢ dựng bằng tay — không gọi `buildCodeGraph` nên không nạp grammar tree-sitter.
  "fitness-entry-class.test.mjs": 47,
  // Measured with gate-cage 2026-10-22: graphFitness over a hand-built graph, two walk orders - no tree-sitter.
  "fitness-order.test.mjs": 55,
  // Measured with gate-cage 2026-10-22: reads the Dockerfile, compose and .dockerignore as text - no model, no graph.
  "docker-runtime.test.mjs": 46,
  // Measured with gate-cage 2026-11-17: names `embedPending` but only while the pause flag is set, so it returns at the gate.
  "embed-pause.test.mjs": 52,
  // Measured with gate-cage 2026-11-18: settings + queryDtypeNow only, no model is loaded.
  "query-dtype.test.mjs": 46,
  // Đo bằng gate-cage 2026-10-12: đẩy/gộp khối kênh với `embed: false` + con chạy giả — không nạp model.
  "fastlane.test.mjs": 130,
  "graph-docs.test.mjs": 129,
  "graph-edge-id.test.mjs": 129,
  "graph-path.test.mjs": 129,
  "graph-seam.test.mjs": 58,
  "graph-standard.test.mjs": 80,
  // Đo bằng gate-cage 2026-10-10: gọi `buildStandardGraph` (đồ thị phân loại từ docs) — không nạp grammar tree-sitter.
  "hp-articles.test.mjs": 47,
  "graph-touches.test.mjs": 77,
  "mcp.test.mjs": 141,
  "nav-cost.test.mjs": 129,
  "structure-sync.test.mjs": 129,
  "todo-verify.test.mjs": 129,
  // Đo bằng gate-cage 2026-09-07: chỉ tạo vec0 4 chiều trong DB tạm + EXPLAIN QUERY PLAN — không nạp model.
  "vec-pending-plan.test.mjs": 48,
  // Đo bằng gate-cage 2026-10-14: chỉ ĐỌC mã nguồn backend/src để đếm chuỗi SQL viết tại chỗ — không nạp model/grammar.
  "sql-one-way.test.mjs": 69,
};
/** Nhóm nạp model chạy TUẦN TỰ — đỉnh RAM ≤ một model. Đổi số này là bỏ luôn lý do tách nhóm. */
export const HEAVY_CONCURRENCY = 1;
/** Nhóm nhẹ 2 worker (từng là 4): user chốt 2026-08-27 "cho nó chạy chậm lại" để nhường RAM/CPU cho
 *  phiên khác cùng máy. Đo với daemon tắt: 4 worker đỉnh 2.182 MB — 2 worker để dành biên cho trần 4 GB. */
export const LIGHT_CONCURRENCY = 2;
/** Env riêng cho nhóm nạp model (xem `embed.ts › ortSessionOptions`): giới hạn luồng ONNX để nhường CPU.
 *  ⚠ KHÔNG đặt `ZEMORY_ONNX_MEM_ARENA=0` ở đây: đo 2026-08-27, tắt arena làm `vectors.test` phình
 *  NHANH HƠN (12 GB trong 125 s, so với 6,1 GB/18 phút khi arena bật) — knob đó sai hướng cho RAM. */
export const HEAVY_ENV = { ZEMORY_ONNX_THREADS: "4" };
