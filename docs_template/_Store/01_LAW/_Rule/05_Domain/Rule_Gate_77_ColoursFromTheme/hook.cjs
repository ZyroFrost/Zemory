// Rule_Gate_77_ColoursFromTheme - a stylesheet line that adds a colour literal is blocked (built 25/11 for the user's
// "chọn theme phải đổi toàn bộ ko chỉ cái ảnh nền ... cái này là quy luật chung cần skill và hook đầy đủ để kiểm").
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const relOf = (root, abs) => path.relative(root, path.resolve(root, abs)).replace(/\\/g, "/");
const inside = (rel) => rel && !rel.startsWith("..") && !path.isAbsolute(rel);

// What the call ADDS for a file tool: the added lines not already present (multiset, trimmed).
function edit(payload, root) {
  const tool = payload.tool_name || "";
  const ti = payload.tool_input || {};
  const abs = ti.file_path || "";
  if (!abs || !["Write", "Edit", "MultiEdit"].includes(tool)) return null;
  const rel = relOf(root, abs);
  if (!inside(rel)) return null;
  let added = "", removed = "";
  if (tool === "Write") {
    added = String(ti.content || "");
    try { removed = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : ""; } catch { removed = ""; }
  } else if (tool === "Edit") {
    added = String(ti.new_string || ""); removed = String(ti.old_string || "");
  } else {
    for (const e of ti.edits || []) { added += "\n" + (e.new_string || ""); removed += "\n" + (e.old_string || ""); }
  }
  const seen = new Map();
  for (const l of removed.split(/\r?\n/)) { const k = l.trim(); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
  const newLines = [];
  for (const l of added.split(/\r?\n/)) {
    const k = l.trim();
    if (!k) continue;
    const n = seen.get(k) || 0;
    if (n > 0) seen.set(k, n - 1); else newLines.push(l);
  }
  return { rel, newLines };
}

function ownRule(root) {
  try {
    const file = path.join(__dirname, path.basename(__dirname) + ".md");
    let lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    const body = lines.filter((l, i) => i > 0 || l.trim()).slice(0, 30).map((l) => (l.length > 400 ? l.slice(0, 400) + "…" : l));
    return { rel: path.relative(root, file).replace(/\\/g, "/"), text: body.join("\n").trim() };
  } catch {
    return null;
  }
}

const SHEET = /\.(css|scss|sass|less)$/i;
// other people's code, built output, the design store and hand-overs are not this repo's stylesheets
const EXEMPT = [/(^|\/)(node_modules|dist|dist-shell|build|vendor|external|attic|_Design|\.claude)\//i];
// 04/12: the newer colour functions (oklch · oklab · lab · lch · hwb · color()) and a named colour in a colour property are
// literals too; an inline style of a component (.tsx .jsx .vue .svelte .html) and a <style> block are judged like a sheet.
const LITERAL = /#[0-9a-fA-F]{3,8}(?![0-9a-zA-Z_-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[\d.]|\bcolor\(\s*(?:srgb|display-p3|a98-rgb|rec2020|xyz)/i;
const FN = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[\d.]/i;
const NAMED = new Set(("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
  "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen " +
  "darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray " +
  "darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia " +
  "gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender " +
  "lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink " +
  "lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta " +
  "maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise " +
  "mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid " +
  "palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red " +
  "rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow " +
  "springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen").split(" "));
const COLOUR_PROP = /^(?:color|background(?:-color)?|border(?:-(?:top|right|bottom|left|block|inline))?(?:-color)?|outline(?:-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration(?:-color)?|column-rule(?:-color)?|stop-color|flood-color|lighting-color)$/i;
// a named colour as a word of the value - not inside var(--…), a url() or a quoted string
const named = (prop, value) => COLOUR_PROP.test(prop) &&
  String(value).replace(/var\([^)]*\)|url\([^)]*\)|"[^"]*"|'[^']*'/gi, " ").toLowerCase().split(/[^a-z-]+/).some((w) => NAMED.has(w));
const COMPONENT = /\.(tsx|jsx|vue|svelte|html?)$/i;
const kebab = (s) => s.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
// the declarations of an inline style: style={{ background: '#fff' }} (camelCase keys, quoted values) or style="color: #fff"
function inlineStyles(line) {
  const out = [];
  for (const m of line.matchAll(/style=\{\{([^}]*)\}\}/g)) {
    for (const d of m[1].matchAll(/([A-Za-z]+)\s*:\s*(["'\x60])([^"'\x60]*)\2/g)) out.push(kebab(d[1]) + ": " + d[3]);
  }
  for (const m of line.matchAll(/style=(["'])([^"']*)\1/g)) out.push(m[2]);
  return out;
}

// true = the line writes a colour of the page as a literal
function offending(line) {
  if (/theme-fixed:/i.test(line)) return false;
  const text = line.replace(/\/\*.*?\*\//g, " ").replace(/\/\*.*$/, " ").replace(/url\(\s*#[^)]*\)/gi, " ");
  if (/\.sw\[data-w/.test(text)) return false;
  let declared = false;
  for (const part of text.split(/[;{}]/)) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const prop = part.slice(0, i).trim();
    if (!/^-?-?[a-z][a-z-]*$/i.test(prop)) continue;          // a selector with a pseudo-class, not a declaration
    declared = true;
    if (prop.startsWith("--") || /mask/i.test(prop)) continue;
    if (LITERAL.test(part.slice(i + 1)) || named(prop, part.slice(i + 1))) return true;
  }
  // the next line of a value written over several lines (a shadow list): its colour functions count
  return !declared && !/\{/.test(text) && FN.test(text);
}

// The lines inside the <style> blocks of a component file as it will stand after the call.
function styleBlockLines(payload, root) {
  const ti = payload.tool_input || {};
  let after = "";
  if (payload.tool_name === "Write") after = String(ti.content || "");
  else {
    try { after = fs.readFileSync(path.resolve(root, ti.file_path), "utf8"); } catch { after = ""; }
    for (const x of payload.tool_name === "MultiEdit" ? ti.edits || [] : [ti]) after = after.split(String(x.old_string || "")).join(String(x.new_string || ""));
  }
  const out = new Set();
  for (const m of after.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) for (const l of m[1].split(/\r?\n/)) if (l.trim()) out.add(l.trim());
  return out;
}

function check(payload, root) {
  try {
    const e = edit(payload, root);
    if (!e || EXEMPT.some((re) => re.test(e.rel))) return null;
    let bad = [];
    if (SHEET.test(e.rel)) bad = e.newLines.filter(offending);
    else if (COMPONENT.test(e.rel)) {
      const css = styleBlockLines(payload, root);
      bad = e.newLines.filter((l) => (css.has(l.trim()) && offending(l)) || inlineStyles(l).some((d) => offending(d)));
    } else return null;
    if (!bad.length) return null;
    const own = ownRule(root);
    const what = "a colour written as a literal in " + e.rel + ":\n" + bad.slice(0, 4).map((l) => "  " + l.trim().slice(0, 110)).join("\n") +
      "\nTake a token of the frame so the chosen tone reaches it: var(--g-accent) · rgba(var(--g-accent-rgb), .16) · var(--g-on-accent)" +
      " · var(--g-text) · rgba(var(--g-shade-rgb), .3). A colour that must not follow the tone carries /* theme-fixed: <why> */ on its line.";
    return "BLOCKED (guard layer 1): " + path.basename(__dirname) + " - " + what + (own && own.text ? "\n\nThe rule (" + own.rel + "):\n" + own.text : "");
  } catch {
    return null;
  }
}
module.exports = { check };
