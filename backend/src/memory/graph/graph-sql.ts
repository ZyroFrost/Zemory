// SQL in the code graph (plan/13 §10, item 2). Measured 2026-12-02 over 14 days of transcripts: half the code edits of a
// data-warehouse repo were SQL (815/1,670) and the graph read none of it. tree-sitter-wasms ships no SQL grammar the pinned
// runtime loads, so this is a reader of its own, in two steps:
//   1. blank the comments and the string literals, keeping every newline (`--`, nested `/* */`, `'...'` with `''`, E'...');
//      quoted names ("x", [x], `x`) are kept, and a PostgreSQL dollar-quoted body ($p$ ... $p$) is code, not a string;
//   2. a token scan:
//      - what a file CREATES: CREATE [OR ALTER | OR REPLACE] [TEMP ...] TABLE | VIEW | PROCEDURE | PROC | FUNCTION <name>;
//      - what it READS or WRITES: FROM · JOIN · INTO · INSERT · UPDATE · DELETE · MERGE · EXEC/EXECUTE · CALL · TRUNCATE ·
//        REFERENCES · ALTER <kind> · CREATE INDEX/TRIGGER ... ON, and <name>( where some file creates a function of that name.
// Names: the parts as written (`db.schema.name`, `db..name`), quotes and brackets off, compared without case; `USE <db>` sets
// the database of what follows. Four parts go through a linked server, `#x` is a temp table, `@x` a variable, and a CTE or a
// temp table the file makes is its own: none of them is an object of another file.
// An edge runs from the file that uses a name to the file that creates it - the import layer of SQL: `graph impact` of the
// file that creates a table lists the files that read or write it. When several files create the name (one schema built
// for two engines, a generated file and the hand-written part it was made from), the nearest by folder wins, ties all
// count. Pure functions, no I/O: graph.ts reads the files.

import { dirname } from "node:path";

export type SqlKind = "table" | "view" | "procedure" | "function";

/** A name as written, lower-cased; "" = the part was not written (the default schema, the current database). */
export interface SqlName {
  db: string;
  schema: string;
  name: string;
}

export interface SqlDef extends SqlName {
  kind: SqlKind;
  /** the name as written, without quotes: what the node lists among its symbols */
  label: string;
}

export interface SqlRef extends SqlName {
  /** `<name>(` outside any keyword: it matches only a function some file creates */
  call: boolean;
}

export interface SqlFacts {
  defs: SqlDef[];
  refs: SqlRef[];
}

/** Comments and string literals blanked, every newline kept, so an offset still maps to its line. */
export function stripSql(text: string): string {
  const n = text.length;
  const blank = (a: number, b: number): string => text.slice(a, b).replace(/[^\n]/g, " ");
  let out = "";
  let from = 0;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (c === 45 && text.charCodeAt(i + 1) === 45) {
      // -- to the end of the line
      const eol = text.indexOf("\n", i);
      const stop = eol < 0 ? n : eol;
      out += text.slice(from, i) + blank(i, stop);
      i = from = stop;
      continue;
    }
    if (c === 47 && text.charCodeAt(i + 1) === 42) {
      // /* ... */ - nested, as both SQL Server and PostgreSQL read it
      let depth = 0;
      let j = i;
      while (j < n) {
        if (text.charCodeAt(j) === 47 && text.charCodeAt(j + 1) === 42) {
          depth++;
          j += 2;
        } else if (text.charCodeAt(j) === 42 && text.charCodeAt(j + 1) === 47) {
          depth--;
          j += 2;
          if (depth === 0) break;
        } else j++;
      }
      out += text.slice(from, i) + blank(i, j);
      i = from = j;
      continue;
    }
    if (c === 39) {
      // '...' with '' inside; E'...' also takes a backslash escape
      const esc = /[Ee]/.test(text[i - 1] ?? "") && !/[\w$]/.test(text[i - 2] ?? "");
      let j = i + 1;
      while (j < n) {
        const d = text.charCodeAt(j);
        if (esc && d === 92) j += 2;
        else if (d === 39) {
          if (text.charCodeAt(j + 1) === 39) j += 2;
          else {
            j++;
            break;
          }
        } else j++;
      }
      out += text.slice(from, i) + blank(i, j);
      i = from = j;
      continue;
    }
    if (c === 34 || c === 91 || c === 96) {
      // a quoted name is kept; skipped over so a -- or a ' inside it is not read as one. A name never spans lines, so an
      // unclosed quote ends at the newline.
      const close = c === 91 ? 93 : c;
      let j = i + 1;
      while (j < n && text.charCodeAt(j) !== 10) {
        if (text.charCodeAt(j) === close) {
          if (text.charCodeAt(j + 1) === close) j += 2;
          else {
            j++;
            break;
          }
        } else j++;
      }
      i = j;
      continue;
    }
    if (c === 36) {
      // $tag$: the body of a PostgreSQL function or DO block - code, so only the delimiter goes ($1 is a parameter)
      const m = /^\$(?:[A-Za-z_]\w*)?\$/.exec(text.slice(i, i + 64));
      if (m) {
        out += text.slice(from, i) + " ".repeat(m[0].length);
        i = from = i + m[0].length;
        continue;
      }
    }
    i++;
  }
  return out + text.slice(from);
}

interface Tok {
  /** the text; a quoted name without its quotes */
  t: string;
  /** an unquoted word upper-cased; "" for punctuation and quoted names */
  up: string;
  /** a quoted name */
  q: boolean;
}

const WORD = /[\p{L}_#@][\p{L}\p{N}_$#@]*/uy;

function tokens(code: string): Tok[] {
  const out: Tok[] = [];
  const n = code.length;
  let i = 0;
  while (i < n) {
    const c = code[i];
    if (c === " " || c === "\n" || c === "\t" || c === "\r") {
      i++;
      continue;
    }
    if (c === '"' || c === "[" || c === "`") {
      const close = c === "[" ? "]" : c;
      let j = i + 1;
      let s = "";
      while (j < n && code[j] !== "\n") {
        if (code[j] === close) {
          if (code[j + 1] === close) {
            s += close;
            j += 2;
            continue;
          }
          j++;
          break;
        }
        s += code[j];
        j++;
      }
      out.push({ t: s, up: "", q: true });
      i = j;
      continue;
    }
    WORD.lastIndex = i;
    const m = WORD.exec(code);
    if (m) {
      out.push({ t: m[0], up: m[0].toUpperCase(), q: false });
      i += m[0].length;
      continue;
    }
    if (c >= "0" && c <= "9") {
      let j = i + 1;
      while (j < n && /[\w.]/.test(code[j])) j++;
      i = j;
      continue;
    }
    out.push({ t: c, up: "", q: false });
    i++;
  }
  return out;
}

/** Words that never start an object name when unquoted: what may follow a keyword that is not a name. */
const STOP = new Set([
  "SELECT", "FROM", "WHERE", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "OUTER", "CROSS", "APPLY", "ON", "AS", "SET", "VALUES",
  "DEFAULT", "NULL", "NOT", "AND", "OR", "IN", "IS", "EXISTS", "CASE", "WHEN", "THEN", "ELSE", "END", "BEGIN", "DECLARE", "IF",
  "WHILE", "LOOP", "RETURN", "RETURNS", "RETURNING", "GROUP", "ORDER", "BY", "HAVING", "UNION", "EXCEPT", "INTERSECT", "ALL",
  "ANY", "SOME", "DISTINCT", "TOP", "WITH", "OF", "NOWAIT", "SKIP", "CASCADE", "RESTRICT", "NO", "CURRENT", "OUTPUT", "FOR",
  "LIMIT", "OFFSET", "FETCH", "USING", "ONLY", "LATERAL", "TABLE", "INTO", "STRICT", "STATISTICS", "FUNCTION", "PROCEDURE",
  "PROC", "VIEW", "TRIGGER", "INDEX", "EXEC", "EXECUTE", "IMMEDIATE", "CALL", "INSERT", "UPDATE", "DELETE", "MERGE", "TRUNCATE",
  "CREATE", "ALTER", "DROP", "GRANT", "REVOKE", "MATCHED", "GO", "PRINT", "RAISE", "PERFORM", "COMMIT", "ROLLBACK", "TRAN",
  "TRANSACTION", "TRY", "CATCH", "THROW", "BREAK", "CONTINUE", "BETWEEN", "LIKE", "ILIKE", "OVER", "PARTITION", "LANGUAGE",
]);
/** Words between CREATE and the kind of object (CREATE OR REPLACE TEMP TABLE, CREATE UNIQUE NONCLUSTERED INDEX ...). */
const MODIFIERS = new Set([
  "TEMP", "TEMPORARY", "UNLOGGED", "GLOBAL", "LOCAL", "MATERIALIZED", "RECURSIVE", "UNIQUE", "CLUSTERED", "NONCLUSTERED",
  "COLUMNSTORE", "CONSTRAINT", "SECURE", "TRANSIENT", "VOLATILE", "EXTERNAL", "FOREIGN",
]);
const DEF_KIND = new Map<string, SqlKind>([
  ["TABLE", "table"],
  ["VIEW", "view"],
  ["PROCEDURE", "procedure"],
  ["PROC", "procedure"],
  ["FUNCTION", "function"],
]);
/** A FROM inside these is part of the call, not a table: EXTRACT(YEAR FROM d), SUBSTRING(s FROM 2), TRIM(BOTH FROM s). */
const PAREN_FROM = new Set(["EXTRACT", "SUBSTRING", "SUBSTR", "TRIM", "OVERLAY", "POSITION", "NORMALIZE"]);

/** The name that starts at token i - its parts as written - and the index after it; null = no name there. */
function nameAt(tok: Tok[], i: number): { parts: string[]; next: number } | null {
  const first = tok[i];
  if (!first || (!first.q && (!first.up || STOP.has(first.up)))) return null;
  const parts = [first.t];
  let j = i + 1;
  while (tok[j] && !tok[j].q && tok[j].t === ".") {
    j++;
    while (tok[j] && !tok[j].q && tok[j].t === ".") {
      parts.push(""); // db..name: the schema left out
      j++;
    }
    const x = tok[j];
    if (!x || (!x.q && !x.up)) break;
    parts.push(x.t);
    j++;
  }
  return { parts, next: j };
}

function toName(parts: string[], db: string): SqlName | null {
  if (parts.length > 3) return null; // server.db.schema.name: through a linked server, never an object of this repo
  const low = parts.map((p) => p.toLowerCase());
  const name = low[low.length - 1];
  if (!name || name.startsWith("#") || name.startsWith("@")) return null; // a temp table, a variable
  if (low.length === 3) return { db: low[0], schema: low[1], name };
  if (low.length === 2) return low[0] === "pg_temp" ? null : { db, schema: low[0], name };
  return { db, schema: "", name };
}

/** What one SQL file creates and what it uses. Never throws on odd text: an unknown shape is skipped. */
export function parseSql(text: string): SqlFacts {
  const tok = tokens(stripSql(text));
  const defs: SqlDef[] = [];
  const refs: SqlRef[] = [];
  const seenDef = new Set<string>();
  const seenRef = new Set<string>();
  const own = new Set<string>(); // the file's CTEs and temp tables, named after they appear
  const opener: string[] = []; // the word before each open parenthesis
  let db = "";
  const up = (k: number): string => tok[k]?.up ?? "";
  const isPunct = (k: number, p: string): boolean => Boolean(tok[k] && !tok[k].q && tok[k].t === p);
  /** Record the name at k as used; the index after it, or k when there is none. */
  const use = (k: number, call = false): number => {
    const n = nameAt(tok, k);
    if (!n) return k;
    const nm = toName(n.parts, db);
    if (nm && !(n.parts.length === 1 && own.has(nm.name))) {
      const key = `${nm.db}|${nm.schema}|${nm.name}|${call ? 1 : 0}`;
      if (!seenRef.has(key)) {
        seenRef.add(key);
        refs.push({ ...nm, call });
      }
    }
    return n.next;
  };
  for (let i = 0; i < tok.length; i++) {
    const x = tok[i];
    if (isPunct(i, "(")) {
      opener.push(up(i - 1));
      continue;
    }
    if (isPunct(i, ")")) {
      opener.pop();
      continue;
    }
    if (!x.q && !x.up) continue;
    const startsName = !isPunct(i - 1, ".");
    // a CTE: WITH [RECURSIVE] name [(cols)] AS [NOT] [MATERIALIZED] ( ... ), name AS ( ... )
    if (startsName && (up(i - 1) === "WITH" || up(i - 1) === "RECURSIVE" || isPunct(i - 1, ",")) && (x.q || !STOP.has(x.up))) {
      let k = i + 1;
      if (isPunct(k, "(")) {
        for (let depth = 0; k < tok.length; k++) {
          if (isPunct(k, "(")) depth++;
          else if (isPunct(k, ")") && --depth === 0) {
            k++;
            break;
          }
        }
      }
      if (up(k) === "AS") {
        k++;
        if (up(k) === "NOT") k++;
        if (up(k) === "MATERIALIZED") k++;
        if (isPunct(k, "(")) own.add(x.t.toLowerCase());
      }
    }
    if (!x.q) {
      switch (x.up) {
        case "USE": {
          const n = nameAt(tok, i + 1);
          if (n && n.parts.length === 1) db = n.parts[0].toLowerCase();
          break;
        }
        case "CREATE": {
          let j = i + 1;
          if (up(j) === "OR" && (up(j + 1) === "ALTER" || up(j + 1) === "REPLACE")) j += 2;
          let temp = false;
          while (MODIFIERS.has(up(j))) {
            if (up(j) === "TEMP" || up(j) === "TEMPORARY") temp = true;
            j++;
          }
          const kind = DEF_KIND.get(up(j));
          if (kind) {
            j++;
            if (up(j) === "IF" && up(j + 1) === "NOT" && up(j + 2) === "EXISTS") j += 3;
            const n = nameAt(tok, j);
            const nm = n ? toName(n.parts, db) : null;
            if (n && nm) {
              if (temp) own.add(nm.name);
              else {
                const key = `${nm.db}|${nm.schema}|${nm.name}`;
                if (!seenDef.has(key)) {
                  seenDef.add(key);
                  defs.push({ ...nm, kind, label: n.parts.filter(Boolean).join(".") });
                }
              }
            }
          } else if (up(j) === "INDEX" || up(j) === "TRIGGER") {
            // the table an index or a trigger is made on
            for (let k = j + 1; k < Math.min(tok.length, j + 40); k++) {
              if (isPunct(k, ";") || up(k) === "CREATE") break;
              if (up(k) === "ON") {
                use(up(k + 1) === "ONLY" ? k + 2 : k + 1);
                break;
              }
            }
          }
          break;
        }
        case "FROM": {
          if (up(i - 1) === "DISTINCT") break; // a IS DISTINCT FROM b
          if (PAREN_FROM.has(opener[opener.length - 1] ?? "")) break;
          let j = i + 1;
          // FROM a x, b y: every table of the list
          for (let guard = 0; guard < 32; guard++) {
            while (up(j) === "ONLY" || up(j) === "LATERAL") j++;
            const next = use(j);
            if (next === j) break;
            j = next;
            if (up(j) === "AS") j++;
            if (tok[j] && (tok[j].q || (tok[j].up && !STOP.has(tok[j].up)))) j++; // the alias
            if (!isPunct(j, ",")) break;
            j++;
          }
          break;
        }
        case "JOIN":
          use(up(i + 1) === "LATERAL" ? i + 2 : i + 1);
          break;
        case "INTO":
          use(up(i + 1) === "STRICT" ? i + 2 : i + 1);
          break;
        case "INSERT":
        case "MERGE":
          use(up(i + 1) === "INTO" ? i + 2 : i + 1);
          break;
        case "UPDATE":
          use(up(i + 1) === "STATISTICS" ? i + 2 : i + 1);
          break;
        case "DELETE":
          if (up(i + 1) !== "FROM") use(i + 1);
          break;
        case "TRUNCATE": {
          let j = i + 1;
          if (up(j) === "TABLE") j++;
          if (up(j) === "ONLY") j++;
          use(j);
          break;
        }
        case "REFERENCES":
        case "CALL":
        case "USING": // MERGE ... USING src · DELETE FROM t USING u; USING brin / USING (col) name no object of a file
          use(i + 1);
          break;
        case "EXEC":
        case "EXECUTE": {
          let j = i + 1;
          if (tok[j] && !tok[j].q && tok[j].t.startsWith("@") && isPunct(j + 1, "=")) j += 2; // EXEC @rc = dbo.p
          if (up(j) === "FUNCTION" || up(j) === "PROCEDURE") j++; // EXECUTE FUNCTION f() of a trigger
          use(j);
          break;
        }
        case "ALTER": {
          // ALTER TABLE x ADD ... · ALTER PROCEDURE x OWNER TO ...: a write to what another file may create, never a def
          if (DEF_KIND.has(up(i + 1))) {
            let j = i + 2;
            if (up(j) === "IF" && up(j + 1) === "EXISTS") j += 2;
            if (up(j) === "ONLY") j++;
            use(j);
          }
          break;
        }
      }
    }
    // <name>( - a call; it counts only where some file creates a function of that name
    if (startsName && (x.q || !STOP.has(x.up))) {
      const n = nameAt(tok, i);
      if (n && isPunct(n.next, "(")) use(i, true);
    }
  }
  return { defs, refs };
}

const dirSegs = (id: string): string[] => {
  const d = dirname(id).replace(/\\/g, "/");
  return d === "." || d === "" ? [] : d.split("/");
};

/** How many leading folders two files share. */
function nearness(a: string[], b: string[]): number {
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k++;
  return k;
}

const fits = (d: SqlDef, r: SqlRef): boolean =>
  (!r.schema || !d.schema || r.schema === d.schema) && (!r.db || !d.db || r.db === d.db) && (!r.call || d.kind === "function");

/**
 * The edges between SQL files: from the file that uses a name to the file that creates it. A name the file creates itself is
 * no edge; a name several files create goes to the nearest of them by folder (ties: each).
 */
export function sqlEdges(files: Array<{ id: string; facts: SqlFacts }>): Array<{ from: string; to: string }> {
  const byName = new Map<string, Array<{ id: string; def: SqlDef }>>();
  for (const f of files) {
    for (const def of f.facts.defs) {
      const at = byName.get(def.name);
      if (at) at.push({ id: f.id, def });
      else byName.set(def.name, [{ id: f.id, def }]);
    }
  }
  const out: Array<{ from: string; to: string }> = [];
  const seen = new Set<string>();
  for (const f of files) {
    const here = dirSegs(f.id);
    for (const r of f.facts.refs) {
      const hits = (byName.get(r.name) ?? []).filter((c) => fits(c.def, r));
      if (!hits.length || hits.some((c) => c.id === f.id)) continue;
      const near = hits.map((c) => nearness(here, dirSegs(c.id)));
      const best = Math.max(...near);
      hits.forEach((c, k) => {
        if (near[k] !== best) return;
        const key = `${f.id} -> ${c.id}`;
        if (seen.has(key)) return;
        seen.add(key);
        out.push({ from: f.id, to: c.id });
      });
    }
  }
  return out;
}
