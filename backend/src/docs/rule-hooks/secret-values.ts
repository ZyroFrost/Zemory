/**
 * Literal secret VALUES in files git tracks (plan/28 §0q): one source for the write hook (02-21), the pre-commit latch and the
 * Basic guard, carried through policy.json › secret_values. The last capture group of a pattern is the value; a value that is a
 * placeholder, or a line that reads the environment, is not a secret. Measured on 8 real repos (2026-10-17): the only hits were
 * a dev config with a real password (tracked) and fake logins in test files. The patterns run in JavaScript and in .NET.
 */
export const SECRET_VALUES = {
  patterns: [
    // letter boundaries, not \b: "_" is a word character, so \b missed DB_PASSWORD (the gate's own example caught it)
    { kind: "password", re: String.raw`(?<![A-Za-z])(?:pass(?:word)?|pwd|secret|token|api[_-]?key|client[_-]?secret)(?![A-Za-z])["']?\s*[:=]\s*["']([^"'\s$<>{}%]{6,})["']`, flags: "i" },
    // only where a connection string puts it (line start, after ";" or a quote): obj.password=x; in code is an assignment.
    // It may end the string after a ";": "Server=x;Password=abc123" (04/12: the closing quote let it pass). A connection string
    // has no space around "=", and at a line start it goes on with ";" - Python's password = user_input is code (04/12 false block)
    { kind: "connection string", re: String.raw`(?:^|[;"'])\s*(?:Password|Pwd)=([^;"'\s$<>{}%()]{4,})(?:;|(?<=[;"']\s*(?:Password|Pwd)=[^;"'\s$<>{}%()]{4,})(?:["']|$))`, flags: "i" },
    // a config line with the value unquoted (YAML, .ini, .properties: "password: hunter22"; 04/12 it passed). The line is only
    // the key and the value, and the value holds a digit or a symbol, so a code assignment (password = user_input) is not one
    { kind: "password", re: String.raw`^\s*-?\s*(?:[\w.-]*[_.-])?(?:pass(?:word)?|pwd|secret|token|api[_-]?key|client[_-]?secret)\s*[:=]\s*((?=\S*[0-9!@*&^~+])[^\s"'#$<>{}%(),;]{6,})\s*(?:#.*)?$`, flags: "i" },
    { kind: "private key", re: String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----`, flags: "" },
    { kind: "cloud access key", re: String.raw`\bAKIA[0-9A-Z]{16}\b`, flags: "" },
  ],
  // a placeholder, matched without case
  placeholder: String.raw`^(?:changeme|change_me|password|secret|x{3,}|\*+|your[_-].*|example.*|dummy.*|fake.*|placeholder.*|<.*>)$`,
  // a NAME, not a secret, matched WITH case (under the i flag the upper-case class swallowed every value): an UPPER_CASE key or
  // vault-entry name, a CSS/data selector such as .data-api — both measured as false hits on real repos
  // ... and a dotted expression (config.pw · f._pass) is code, not a value
  name: String.raw`^(?:[A-Z][A-Z0-9_]{2,}|[.#][a-z]+(?:-[a-z0-9]+)+|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)+)$`,
  env: String.raw`environ|getenv|process\.env|\$\{|%[A-Z_]+%|GetEnvironmentVariable|_env\b`,
  // other people's code shipped as-is (not lib/ in general: a repo's own backend/lib/ is still checked)
  skipPath: String.raw`(^|/)(vendors?|third[_-]?party|external|node_modules)/|(^|/)wwwroot/.*/lib/|\.min\.js$`,
  // the files judged, one list for every reader (04/12: a committed .env.example carried a real password unseen; .env itself is
  // git-ignored, its example copy is not). .md prose is not judged: the law passes it
  code: String.raw`\.(py|js|jsx|ts|tsx|mjs|cjs|json|ya?ml|toml|ini|cfg|conf|properties|ps1|sh|bat|cmd|sql|xml|config|cs|java|go|php|rb)$|(^|/)\.env\.(example|sample|template|dist)$`,
  notTracked: String.raw`(^|/)\.env(?!\.(example|sample|template|dist)$)(\.[^/]*)?$|(^|/)gate\.json$`,
};
