// Per-feature checks — the REAL test behind each green tick. A feature is only
// "on" if its check actually passes (not hardcoded).

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findProjectRoot, isConnected, loadContext, normalizeRoot } from "./core/config.js";
import { createRuntime } from "./core/runtime.js";
import type { Capability } from "./core/types.js";
import { memorySummary } from "./memory/ingest.js";
import { listTemplateBundles } from "./docs/adopt.js";
import { openMemory } from "./memory/db.js";
import { search } from "./memory/search.js";
import { validate } from "./docs/validate.js";
import { monitorPaths } from "./docs/paths.js";
import { tr } from "./i18n/index.js";
import { embedDims, embedProbe } from "./memory/embed.js";
import { rerankProbe } from "./memory/rerank.js";
import { getPathsWatch, getRerankSetting } from "./config/settings.js";
import { vectorIndexInfo } from "./memory/vectors.js";
import { cloudSyncReport } from "./memory/cloudguard.js";
import { UI_SWEEP_MIN_AGE_MS, sweepOrphanBrowsers } from "./platform/browsersweep.js";
import { currentMemoryDb, currentMemoryDir } from "./memory/db.js";

export interface CheckResult {
  feature: string;
  ok: boolean;
  state: "on" | "off" | "planned" | "warn";
  detail: string;
}

export async function runCheck(feature: string, rootArg?: string): Promise<CheckResult> {
  // normalizeRoot: rootArg comes from the caller (CLI/UI picker) in whatever casing
  // they had, and an un-normalized root is a different index key for the same folder.
  const configuredRoot =
    rootArg && isConnected(rootArg) ? normalizeRoot(rootArg) : findProjectRoot();

  // --- Tool/memory-level features (no project needed) ---
  if (feature === "templates") {
    // REMIND when there is a template set on disk that the app CANNOT reach.
    //
    // `templateDir` maps exactly two names, so the third template set onward is invisible: nobody uses it, nobody
    // watches it. This check READS the folder at run time, so a set just added shows up at once — instead of waiting
    // for someone to remember (user 2026-09-17: *"have a reminder mechanism… it must read the template area automatically"*).
    const bundles = listTemplateBundles();
    if (!bundles.length) {
      return { feature, ok: false, state: "warn", detail: tr("không đọc được docs_template/", "could not read docs_template/") };
    }
    const trees = bundles.filter((b) => b.kind === "harness");
    const wired = trees.filter((b) => b.wired).length;
    const refs = trees.filter((b) => b.reference).length;
    const kits = bundles.filter((b) => b.kind === "kit").length;
    // NO more warn for an unwired harness tree (user settled 2026-09-17: `04_adapt` is a REFERENCE set —
    // readable in the app, not pourable). This row now only COUNTS, and counts all three ranks: a rank
    // that is not named is a rank that will be forgotten. Warn is kept for exactly one REAL broken case: an empty read.
    return {
      feature,
      ok: true,
      state: "on",
      detail: tr(
        `${bundles.length} bộ mẫu · ${wired} rót được · ${refs} tham chiếu · ${kits} gói phân phối`,
        `${bundles.length} bundles · ${wired} scaffoldable · ${refs} reference · ${kits} kits`,
      ),
    };
  }
  if (feature === "grill") {
    // Real check: the grill playbook must actually exist. TWO shapes are valid, because
    // Phase 3 (2026-07-31) moved playbooks out of 04_SKILLS into their own skill files —
    // and projects scaffolded before that still carry the inline shape. Probing only the
    // new location would report "off" on a project whose grill works fine, which is worse
    // than not probing at all: a false "off" sends someone fixing a non-problem.
    const root = configuredRoot;
    if (!root) return { feature, ok: true, state: "on", detail: tr("sẵn sàng (playbook toàn cục)", "ready (global playbook)") };
    // the host name the store gives it (`harness-grill`, plan/28 §0o), or the name older repos still have
    const skillFile = ["harness-grill", "grill"].map((n) => join(root, ".claude", "skills", n, "SKILL.md")).find((f) => existsSync(f));
    if (skillFile) {
      return { feature, ok: true, state: "on", detail: tr("sẵn sàng (skill grill)", "ready (grill skill)") };
    }
    const skills = join(loadContext(root).docsDir, "04_SKILLS.md");
    if (!existsSync(skills)) {
      return {
        feature,
        ok: false,
        state: "off",
        detail: tr("thiếu .claude/skills/grill/ và 04_SKILLS.md", ".claude/skills/grill/ and 04_SKILLS.md both missing"),
      };
    }
    const hasGrill = /##\s*grill/i.test(readFileSync(skills, "utf8"));
    return hasGrill
      ? { feature, ok: true, state: "on", detail: tr("sẵn sàng (04_SKILLS §grill — bản cũ)", "ready (04_SKILLS §grill — legacy)") }
      : {
          feature,
          ok: false,
          state: "off",
          detail: tr("không thấy grill (skill hay §grill)", "no grill found (skill file or §grill)"),
        };
  }

  // 'memory' covers both keyword search and recall (one memory, one check).
  const capability = ({ memory: "memory" } as Record<string, Capability>)[feature];
  if (configuredRoot && capability) {
    try {
      const provider = createRuntime(loadContext(configuredRoot)).registry.resolve(capability);
      if (!provider?.check) {
        return { feature, ok: false, state: "off", detail: tr("provider không có health check", "provider has no health check") };
      }
      const report = await provider.check(loadContext(configuredRoot));
      return {
        feature,
        ok: report.ok,
        state: report.ok ? "on" : "off",
        detail: `${provider.name} · ${report.detail}`,
      };
    } catch (error) {
      return {
        feature,
        ok: false,
        state: "off",
        detail: error instanceof Error ? error.message : tr("lỗi provider", "provider error"),
      };
    }
  }

  if (feature === "profile-reclaim") {
    // This check MEASURES THE REAL DISK, it does not read config: the question is *"how much junk is still lying there"*,
    // and a switch that is on does not prove the junk has been cleaned. Three outcomes, each stating a NUMBER:
    //  · no copy past its age ⇒ `on` (the cleanup loop is keeping up — or there was never anything to clean);
    //  · copies past their age remain ⇒ `warn` with the MB + age of the oldest copy; the 6-hour sweep will pick them up, so this
    //    is "not its turn yet", NOT broken ⇒ it must not turn `doctor` red (article 9, fail-open).
    // Never count live slots into this number — `listSetAside` filters on `-bak-`, the only thing
    // that proves it was produced by `scanweb.borrowCookies`.
    try {
      const { listSetAside, setAsideToReclaim, DEFAULT_BROWSER_KEEP_MS } = await import("./memory/browser-rotate.js");
      const all = listSetAside();
      const now = Date.now();
      const overdue = setAsideToReclaim(all, now, DEFAULT_BROWSER_KEEP_MS);
      const days = (ms: number): number => Math.floor(ms / 86_400_000);
      const mb = (bytes: number): number => Math.round(bytes / 1048576);
      const sizeOf = async (dir: string): Promise<number> => {
        const { readdirSync, statSync } = await import("node:fs");
        const { join: j } = await import("node:path");
        let total = 0;
        const stack = [dir];
        while (stack.length) {
          const d = stack.pop()!;
          let entries: string[];
          try {
            entries = readdirSync(d);
          } catch {
            continue;
          }
          for (const e of entries) {
            const p = j(d, e);
            try {
              const st = statSync(p);
              if (st.isDirectory()) stack.push(p);
              else total += st.size;
            } catch {
              /* vanished midway */
            }
          }
        }
        return total;
      };
      if (!all.length) {
        return { feature, ok: true, state: "on", detail: tr("không có bản dời sang bên nào", "no set-aside copies") };
      }
      if (!overdue.length) {
        const oldest = days(now - all[all.length - 1].mtimeMs);
        return {
          feature,
          ok: true,
          state: "on",
          detail: tr(
            `${all.length} bản trong cửa sổ lùi 7 ngày (cũ nhất ${oldest}d) — chưa có gì quá hạn`,
            `${all.length} copy/copies inside the 7-day rollback window (oldest ${oldest}d) — nothing overdue`,
          ),
        };
      }
      let bytes = 0;
      for (const o of overdue) bytes += await sizeOf(o.path);
      const oldest = days(now - overdue[overdue.length - 1].mtimeMs);
      return {
        feature,
        ok: true, // "not the sweep's turn yet" is NOT an error — it must not turn doctor red
        state: "warn",
        detail: tr(
          `${overdue.length} bản quá 7 ngày (~${mb(bytes)} MB, cũ nhất ${oldest}d) — lượt quét 6 giờ sẽ thu hồi`,
          `${overdue.length} copy/copies past 7 days (~${mb(bytes)} MB, oldest ${oldest}d) — the 6-hour sweep will reclaim them`,
        ),
      };
    } catch (e) {
      // Fail-open: a broken measurement must NOT turn into "feature off" (article 9).
      return { feature, ok: true, state: "warn", detail: tr(`chưa đo được: ${(e as Error).message}`, `could not measure: ${(e as Error).message}`) };
    }
  }

  if (feature === "storage-safety") {
    // This check exists because the REAL store broke twice and no command warned beforehand: both
    // times Google Drive was syncing the DB file itself, and the path did not contain the word
    // "Drive" anywhere, so the folder-name heuristic stayed silent. This is an EARLY warning (constitution article 11/14).
    try {
      const r = cloudSyncReport(currentMemoryDir(), { dbPath: currentMemoryDb() });
      if (r.atRisk) {
        return {
          feature,
          ok: false,
          state: "off",
          detail: tr(
            `kho nằm trong vùng đồng bộ đám mây — ${r.evidence[0]?.vi ?? ""}`,
            `memory store sits in a cloud-synced area — ${r.evidence[0]?.detail ?? ""}`,
          ),
        };
      }
      // If it cannot be measured, SAY so, do not return plain green: "clean" and "could not check" are two
      // different answers; merging them is exactly the fail-open-hides-errors bug of 05/08.
      if (r.inconclusive.length) {
        return {
          feature,
          ok: true,
          state: "warn",
          detail: tr(`chưa kiểm đủ: ${r.inconclusiveVi.join(" · ")}`, `partly unchecked: ${r.inconclusive.join(" · ")}`),
        };
      }
      return { feature, ok: true, state: "on", detail: tr("kho nằm ngoài mọi vùng đồng bộ", "store is outside every sync scope") };
    } catch (error) {
      return { feature, ok: false, state: "off", detail: error instanceof Error ? error.message : "storage-safety check failed" };
    }
  }

  if (feature === "memory") {
    // REAL test: read actual memory rows AND exercise the FTS query path. search()
    // swallows FTS errors and returns [], so a probe of 0 can't detect a dropped
    // index — assert the FTS tables exist directly instead of trusting the probe.
    try {
      const t = memorySummary().totals;
      if (t.sessions === 0) {
        return { feature, ok: true, state: "on", detail: tr("sẵn sàng · memory trống (chạy quét)", "ready · memory empty (run a scan)") };
      }
      const db = openMemory();
      let ftsOk: boolean;
      try {
        ftsOk =
          (db
            .prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name IN ('messages_fts','messages_fts_tri')")
            .get() as { c: number }).c === 2;
      } finally {
        db.close();
      }
      if (!ftsOk) {
        return { feature, ok: false, state: "off", detail: tr("thiếu index FTS (chạy memory scan)", "FTS index missing (run memory scan)") };
      }
      const probe = search("the", { all: true, limit: 3 }).length; // exercise FTS5
      return {
        feature,
        ok: true,
        state: "on",
        detail: tr(
          `${t.sessions} phiên · ${t.messages.toLocaleString()} msg · query ok (${probe} hit)`,
          `${t.sessions} sessions · ${t.messages.toLocaleString()} msg · query ok (${probe} hit)`,
        ),
      };
    } catch {
      return { feature, ok: false, state: "off", detail: tr("lỗi memory", "memory error") };
    }
  }

  // Vector + rerank: these TWO items used to show only the state of the SWITCH in config —
  // i.e. they said "on" even when the model could not load. `embedProbe`/`rerankProbe`/`embedDims`
  // were written precisely to check for real but were left orphaned (audit 2026-07-28). Now wired in:
  // the switch only states INTENT, the probe states the TRUTH. Fail-open — a broken model reports off instead of
  // throwing (article 9).
  if (feature === "vector") {
    try {
      const p = await embedProbe();
      // Dims must come from the BUILT INDEX (`vec_config.dims`), NOT the model's raw dims:
      // the *stored-dims-authoritative* pattern (plan 12). My first version printed model dims = 768
      // while the real index was 256 — a read-only surface that says something wrong is worse than reporting an error.
      // Only with no index yet (a new machine) does it fall back to the model dims.
      let stored: number | null = null;
      try {
        stored = vectorIndexInfo().dims;
      } catch {
        stored = null;
      }
      const native = p.dims ?? embedDims();
      const dimTxt = stored ? (native && native !== stored ? `${stored}d (model ${native}d)` : `${stored}d`) : `${native ?? "?"}d`;
      return {
        feature,
        ok: p.ok,
        state: p.ok ? "on" : "off",
        detail: p.ok
          ? tr(`model ${p.model} · ${dimTxt} · nhúng thử ok`, `model ${p.model} · ${dimTxt} · probe ok`)
          : p.detail,
      };
    } catch (error) {
      return { feature, ok: false, state: "off", detail: error instanceof Error ? error.message : "embed probe failed" };
    }
  }

  if (feature === "rerank") {
    try {
      const p = await rerankProbe();
      // Rerank is opt-in (plan/05 §4.E): OFF is the CORRECT state, not an error — so when
      // off it still reports ok, just stating clearly that it is off. Measured 2026-07-28: with it on, recall is 6.3× slower.
      const on = getRerankSetting();
      if (!on) {
        return {
          feature,
          ok: true,
          state: "off",
          detail: p.ok
            ? tr(`tắt (opt-in) · model ${p.model} sẵn sàng`, `off (opt-in) · model ${p.model} available`)
            : tr("tắt (opt-in)", "off (opt-in)"),
        };
      }
      return { feature, ok: p.ok, state: p.ok ? "on" : "off", detail: p.ok ? tr(`bật · model ${p.model}`, `on · model ${p.model}`) : p.detail };
    } catch (error) {
      return { feature, ok: false, state: "off", detail: error instanceof Error ? error.message : "rerank probe failed" };
    }
  }

  // --- Project-level features ---
  const root = configuredRoot;
  if (!root) {
    return { feature, ok: false, state: "off", detail: tr("chưa có dự án (chạy init)", "no project (run init)") };
  }
  const ctx = loadContext(root);

  switch (feature) {
    case "paths": {
      // plan/21 §2.3 — the OFFICIAL row. Colour follows NEWLY dead only: prose that was dead at the
      // baseline (a rejected design, a hypothetical viewer) is legacy, not rot. The first run writes the
      // baseline and is green by definition; from then on amber means "something died since".
      // Watch OFF (plan/21 §5.7): the row says so and stays out of the Health roll-up. Not a failure — a choice.
      if (!getPathsWatch()) return { feature, ok: true, state: "off", detail: tr("theo dõi đang TẮT — bật lại bằng nút bên phải", "watch is OFF — turn it back on with the button on the right") };
      const r = monitorPaths(ctx);
      const n = r.monitor.newlyDead.length;
      const since = r.monitor.baselineAt ? r.monitor.baselineAt.slice(0, 10) : "";
      return {
        feature,
        ok: true,
        state: n > 0 ? "warn" : "on",
        detail: r.monitor.baselined
          ? tr(`baseline vừa ghi · ${r.dead.length} đường chết cũ · quét ${r.scanned.files} file`, `baseline written · ${r.dead.length} legacy dead · ${r.scanned.files} files scanned`)
          : n > 0
            ? tr(`${n} mới chết kể từ ${since} · ${r.dead.length} chết tổng`, `${n} newly dead since ${since} · ${r.dead.length} dead total`)
            : tr(`0 mới chết kể từ ${since} · ${r.dead.length} chết cũ`, `0 newly dead since ${since} · ${r.dead.length} legacy dead`),
      };
    }
    // LEFTOVER PROCESSES — an official row since 2026-09-12 (user: *"add a feature to clean up leftover processes"*).
    //
    // Process junk is not in `git status` and takes no visible space (measured 2026-09-12: 75 headless Edge processes alive
    // since the morning). What nobody SEES nobody cleans: a row makes it visible.
    // This row ONLY COUNTS (`dryRun`), it never closes anything by itself: closing is the job of the background cleanup loop or
    // of a click on *Clean now*. A check row that kills processes on its own is a gate overstepping its authority.
    case "procs": {
      const r = sweepOrphanBrowsers({ profileRoot: join(currentMemoryDir(), "browser"), dryRun: true, minAgeMs: UI_SWEEP_MIN_AGE_MS });
      if (r.skipped) return { feature, ok: true, state: "on", detail: tr("bỏ lượt này: đang có việc web chạy hoặc không đọc được danh sách tiến trình", `skipped: ${r.skipped}`) };
      const n = r.candidates.length;
      return {
        feature,
        ok: true,
        state: n > 0 ? "warn" : "on",
        detail:
          n > 0
            ? tr(`${n} tiến trình trình duyệt mồ côi — bấm Dọn ngay`, `${n} orphan browser process(es) — press Clean now`)
            : tr("không có tiến trình thừa", "no leftover processes"),
      };
    }
    // Background runs (Rule_Gate_102 v9): the runs the daemon watches, judged now; a stalled one colours the row.
    case "runs": { const r = (await import("./jobs/run-watch.js")).runsCheck(); return { feature, ok: true, state: r.state, detail: r.detail }; }
    case "validate": {
      const rep = validate(ctx);
      const warns = rep.issues.filter((i) => i.level !== "info").length;
      // Colour from the REAL result (green passes, amber warns, red fails); a hardcoded "on" once hid issues.
      return {
        feature,
        ok: rep.ok,
        state: rep.ok ? (warns === 0 ? "on" : "warn") : "off",
        detail: warns === 0 ? tr("sẵn sàng · không lỗi", "ready · no issues") : tr(`${warns} lỗi cần sửa`, `${warns} issue(s) to fix`),
      };
    }
    default:
      return { feature, ok: false, state: "off", detail: tr("feature lạ", "unknown feature") };
  }
}
