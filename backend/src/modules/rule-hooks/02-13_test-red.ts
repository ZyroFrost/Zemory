// 02-13 — a new test must be shown able to go red: the door is creating a test file.
import { hook } from "./shared.js";

export default hook("02-13_test-red.cjs", String.raw`
const TEST = /(^|\/)(test|tests|__tests__)\/|\.test\.[cm]?[jt]sx?$|_test\.(py|go)$|(^|\/)test_[^/]+\.py$/i;
function check(payload, root, policy) {
  try {
    const e = edit(payload, root);
    if (!e || e.exists || !TEST.test(e.rel)) return null;
    if (!remindOnce(payload, root, policy, "02-13")) return null;
    return blocked(root, policy, "02-13", "a new test file " + e.rel + " - once it passes, break the code it guards and confirm it goes red; green alone proves nothing." + ONCE);
  } catch { return null; }
}`);
