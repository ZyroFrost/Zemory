// 02-21 — no secret VALUE in a file git tracks: a new line of code or config carrying a literal password, a connection
// string with its password, a private key or a cloud key is blocked, no flag (the secret group has none). The value belongs
// in .env or the secret slot; the file names the environment variable. A test file gets a once-per-session reminder only:
// fake logins are normal there, and a machine cannot tell fake from real.
import { hook, SECRET_VALUES } from "./shared.js";

export default hook("02-21_secret-value.cjs", "const SECRET_DEFAULT = " + JSON.stringify(SECRET_VALUES) + ";\n" + String.raw`
// the files judged and the ones git never holds come with the patterns (policy.json › secret_values); these are an old policy's
// fallback. .env is git-ignored by the standard; a gate.json holds block/pass examples - test data on purpose
const CODE_OLD = /\.(py|js|jsx|ts|tsx|mjs|cjs|json|ya?ml|toml|ini|cfg|conf|ps1|sh|bat|cmd|sql|xml|config|cs|java|go|php|rb)$/i;
const NOT_TRACKED_OLD = /(^|\/)\.env(\.[^/]*)?$|(^|\/)gate\.json$/i;
// a shell command that writes a file (04/12: echo 'password: "x"' > app.yml passed): its target and its text
function shellWrite(cmd) {
  const m = /(?:^|[^>&\d])>>?\s*["']?([^\s"'|;&>]+)|\b(?:Set-Content|Add-Content|Out-File|tee)\b[^\n|;]*?\s(?:-(?:Path|FilePath)\s+)?["']?([^\s"'|;&>-][^\s"'|;&>]*)/i.exec(cmd);
  return m ? { rel: String(m[1] || m[2]).replace(/\\/g, "/"), newLines: cmd.split(/\r?\n|\\n/) } : null;
}
const TEST = /(^|\/)(test|tests|__tests__)\/|\.test\.[cm]?[jt]sx?$|_test\.(py|go)$|(^|\/)test_[^/]+\.py$/i;
function secretHits(lines, S) {
  const env = new RegExp(S.env, "i"), ph = new RegExp(S.placeholder, "i"), nm = new RegExp(S.name || "(?!)"), out = [];
  for (const l of lines) {
    if (env.test(l)) continue;
    for (const p of S.patterns) {
      const m = new RegExp(p.re, p.flags).exec(l);
      if (!m) continue;
      const val = m.length > 1 ? m[m.length - 1] || "" : "";
      if (val && (ph.test(val) || nm.test(val))) continue;
      // the line as shown: the value masked, never printed
      out.push(p.kind + ": " + (val ? l.replace(val, "***") : l.replace(/[A-Za-z0-9+/=]{12,}/g, "***")).trim().slice(0, 120));
      break;
    }
  }
  return out;
}
function check(payload, root, policy) {
  try {
    const tool = payload.tool_name || "";
    const e = tool === "Bash" || tool === "PowerShell" ? shellWrite(String((payload.tool_input || {}).command || "")) : edit(payload, root);
    const S = policy.secret_values || SECRET_DEFAULT;
    const CODE = S.code ? new RegExp(S.code, "i") : CODE_OLD, NOT_TRACKED = S.notTracked ? new RegExp(S.notTracked, "i") : NOT_TRACKED_OLD;
    if (!e || !CODE.test(e.rel) || NOT_TRACKED.test(e.rel) || (S.skipPath && new RegExp(S.skipPath, "i").test(e.rel))) return null;
    const hits = secretHits(e.newLines, S);
    if (!hits.length) return null;
    if (TEST.test(e.rel)) {
      if (!remindOnce(payload, root, policy, "02-21:" + e.rel)) return null;
      return blocked(root, policy, "02-21", "a credential-shaped value in the test file " + e.rel + ":\n  " + hits.slice(0, 4).join("\n  ") +
        "\nA fake value is fine here; a real one goes to .env and the test reads the environment variable." + ONCE);
    }
    return blocked(root, policy, "02-21", "a secret value written into " + e.rel + ", a file git tracks:\n  " + hits.slice(0, 4).join("\n  ") +
      "\nA login to a system goes to the organisation vault (Workspace/Company/<Org>/_ConfigVault/<tool>/; on a machine owned by one organisation, <data root>/_ConfigVault/<tool>/); a text secret of this repo alone goes to .env; a secret file goes to _ConfigVault/certs/<repo>/." +
      "\nThe file names where the value is read from (an environment variable, or the vault entry), never the value.");
  } catch { return null; }
}`);
