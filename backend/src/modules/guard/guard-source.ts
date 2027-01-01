// The source of guard.cjs: its parts (guard-src-<n>.ts, cut 04/12 so a fix never grows one long file) joined in order. ONLY stdlib inside, runs anywhere node
// exists. A file of its own, so a hook that asks only for the guard's judgment (docs/read-first-works.ts) loads the guard, not the generator and all it needs.
import { GUARD_SRC_1 } from "./guard-src-1.js"; import { GUARD_SRC_2 } from "./guard-src-2.js"; import { GUARD_SRC_3 } from "./guard-src-3.js";
import { GUARD_SRC_4 } from "./guard-src-4.js"; import { GUARD_SRC_5 } from "./guard-src-5.js"; import { GUARD_SRC_6 } from "./guard-src-6.js";
import { GUARD_SRC_7 } from "./guard-src-7.js"; import { GUARD_SRC_8 } from "./guard-src-8.js"; import { GUARD_SRC_9 } from "./guard-src-9.js";
import { GUARD_SRC_10 } from "./guard-src-10.js"; import { GUARD_SRC_11 } from "./guard-src-11.js"; import { GUARD_SRC_12 } from "./guard-src-12.js";
import { GUARD_SRC_13 } from "./guard-src-13.js"; import { GUARD_SRC_14 } from "./guard-src-14.js"; import { GUARD_SRC_15 } from "./guard-src-15.js";

export const GUARD_SOURCE = GUARD_SRC_1 + GUARD_SRC_14 + GUARD_SRC_15 + GUARD_SRC_2 + GUARD_SRC_13 + GUARD_SRC_3 + GUARD_SRC_4 + GUARD_SRC_5 + GUARD_SRC_6 + GUARD_SRC_7 + GUARD_SRC_8 + GUARD_SRC_9 + GUARD_SRC_10 + GUARD_SRC_11 + GUARD_SRC_12;
