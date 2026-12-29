import { isConnected } from "../core/config.js";
import type { Module } from "../core/types.js";

export const healthCore: Module = {
  name: "core",
  provides: "health",
  check(ctx) {
    const ok = isConnected(ctx.projectRoot);
    return { ok, detail: ok ? "harness config readable" : "missing docs/.harness.json" };
  },
};
