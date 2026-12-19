// Rule_Gate_98_FigureCardTone Do 1 and Do 3 - the tone of a figure card lives on its icon, and the figure keeps the text colour.
// Judged at PreToolUse on Write · Edit · MultiEdit, new text only:
//   Do 1 - markup (.tsx .jsx .vue .svelte .html): an element carrying both `kpi-card` and `data-tone` is blocked;
//   Do 3 - a stylesheet (.css .scss .less): a rule whose selector ends on the figure (`.kpi-main` · `.kpi-value`) and sets `color`
//          to anything but the text colour (`inherit` · `currentColor` · a `--text`/`--body`/`--heading` token) is blocked.
// The change line (`.kpi-percentage`) keeps its colour by meaning and is not judged here.
"use strict";
const fs = require("node:fs");

const MARKUP = /\.(tsx|jsx|vue|svelte|html?)$/i;
const STYLE = /\.(css|scss|less)$/i;
const TONED_CARD = /<[^>]*\bkpi-card\b[^>]*\bdata-tone\s*=|<[^>]*\bdata-tone\s*=[^>]*\bkpi-card\b/;
const FIGURE = /\.(kpi-main|kpi-value)\b(?![\w-])/;
const TEXT_COLOUR = /^\s*(inherit|currentColor|unset|initial|var\(--[\w-]*(text|body|heading|fg)[\w-]*\))\s*(!important)?\s*$/i;

function added(payload) {
  const ti = payload.tool_input || {};
  if (payload.tool_name === "Write") {
    let before = "";
    try { before = fs.readFileSync(ti.file_path, "utf8"); } catch { before = ""; }
    return before ? String(ti.content || "").split(/\r?\n/).filter((l) => !before.includes(l)).join("\n") : String(ti.content || "");
  }
  if (payload.tool_name === "Edit") return String(ti.new_string || "");
  if (payload.tool_name === "MultiEdit") return (ti.edits || []).map((e) => e.new_string || "").join("\n");
  return "";
}

function check(payload) {
  try {
    if (!["Write", "Edit", "MultiEdit"].includes(payload.tool_name)) return null;
    const file = String((payload.tool_input || {}).file_path || "");
    const text = added(payload);
    if (MARKUP.test(file)) {
      const m = TONED_CARD.exec(text.replace(/\s+/g, " "));
      if (m) return "BLOCKED (guard layer 1): Rule_Gate_98_FigureCardTone - a figure card carries `data-tone` (" + m[0].slice(0, 90) +
        "…) (Do 1). The card stays plain; put the tone on its icon: `<span class=\"avatar-initial bg-label-<slot>\">`. There is " +
        "no flag for this block.\n\nThe rule: Rule_Gate_98_FigureCardTone (Do 1).";
    }
    if (STYLE.test(file)) {
      for (const r of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const sel = r[1].trim().split(",").map((s) => s.trim());
        if (!sel.some((s) => FIGURE.test(s.split(/\s+/).pop() || "") && !/:(hover|focus)/.test(s))) continue;
        const decl = r[2].split(";").map((d) => d.trim()).find((d) => /^color\s*:/i.test(d) && !TEXT_COLOUR.test(d.replace(/^color\s*:/i, "")));
        if (decl) return "BLOCKED (guard layer 1): Rule_Gate_98_FigureCardTone - `" + r[1].trim().slice(0, 60) + " { " + decl +
          " }` colours the figure of a card (Do 3). The figure keeps the text colour; colour on the card is the icon's, and the change " +
          "line's by its meaning. There is no flag for this block.\n\nThe rule: Rule_Gate_98_FigureCardTone (Do 3).";
      }
    }
    return null;
  } catch {
    return null; // a failing hook lets the call through
  }
}
module.exports = { check };
