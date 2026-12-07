// Rule_Gate_89_MessageOnlyWithWork - a NEW letter to another machine (`zemory msg send` without --reply) goes only when the
// person's own words in this session name that machine. Built 07/12 after the person pointed out that none of the work they
// gave touched the other machine: asked only what was left to do, an agent sent a letter on its own to measure three items
// over there, and the thread grew into a 946 MB backfill nobody gave. An answer to a letter and a letter to a repo of this
// same machine always go.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// a zemory CLI call that sends a letter: zemory · zemory.cmd · zemory.exe · node dist/cli.js · tsx backend/src/cli.ts
const SEND = /(?:^|[^\w.-])(?:zemory(?:\.(?:cmd|exe|ps1))?|cli\.(?:[cm]?js|ts))["']?\s+msg\s+send\b/i;
const REPLY = /(?:^|\s)--reply(?:[\s=]|$)/;
const TO = /(?:^|\s)--to(?:\s+|=)["']?([^\s"']+)/;
// words that name the other machine, matched on the person's text folded to plain ASCII letters
const MACHINE = /\b(?:pc|laptop|desktop|may (?:nha|kia|khac|ban|thu (?:hai|2)|cong ty|cty|co quan|o nha|ben kia)|(?:ca )?(?:hai|2) may|other machine|second machine|both machines)\b/;
// host text that is not the person's: reminders, relayed messages, woken letters, slash-command echoes
const NOT_PERSON = /<(system-reminder|cross-session-message|task-notification|local-command-[\w-]+|command-[\w-]+)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/g;

const fold = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase();

// The person's own words in the transcript: turns they typed and messages they queued mid-turn - never a tool result, a host
// note, a compaction summary, another session's relayed message or a letter the mail hook woke the session with.
function personWords(file) {
  let raw;
  try { raw = fs.readFileSync(file, "utf8"); } catch { return null; }
  const out = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.includes("\"user\"") && !line.includes("queued_command")) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    let text = "";
    if (o.type === "user" && !o.isMeta && !o.isCompactSummary && o.message) {
      const c = o.message.content;
      if (typeof c === "string") text = c;
      else if (Array.isArray(c) && !c.some((p) => p && p.type === "tool_result")) {
        text = c.filter((p) => p && p.type === "text").map((p) => p.text).join("\n");
      }
    } else if (o.type === "attachment" && o.attachment && o.attachment.type === "queued_command" && !o.isMeta && !o.attachment.isMeta) {
      text = typeof o.attachment.prompt === "string" ? o.attachment.prompt : "";
    }
    text = text.replace(NOT_PERSON, " ").trim();
    if (text) out.push(text);
  }
  return out.join("\n");
}

// The English text of a law beside this one (same group folder, else any group), up to its Links.
function lawText(root, name) {
  let file = path.join(__dirname, "..", name, name + ".md");
  if (!fs.existsSync(file)) {
    file = "";
    try {
      const groups = path.join(__dirname, "..", "..");
      for (const g of fs.readdirSync(groups)) {
        const p = path.join(groups, g, name, name + ".md");
        if (fs.existsSync(p)) { file = p; break; }
      }
    } catch { /* no group folders */ }
  }
  if (!file) return null;
  try {
    let lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    if (lines[0] === "---") lines = lines.slice(lines.indexOf("---", 1) + 1);
    const end = lines.findIndex((l) => /^##\s+(Links|Luật là gì)/.test(l));
    if (end > 0) lines = lines.slice(0, end);
    return { rel: path.relative(root, file).replace(/\\/g, "/"), text: lines.filter((l, i) => i > 0 || l.trim()).join("\n").trim() };
  } catch {
    return null;
  }
}

function check(payload, root) {
  try {
    const tool = payload && payload.tool_name;
    if (tool !== "Bash" && tool !== "PowerShell") return null;
    const cmd = String((payload.tool_input && payload.tool_input.command) || "");
    if (!SEND.test(cmd) || REPLY.test(cmd)) return null;
    const to = TO.exec(cmd);
    if (!to) return null; // the CLI itself refuses a letter without an address
    const addr = to[1];
    const host = addr.split("/")[0];
    if (!host || fold(host) === fold(os.hostname())) return null; // a repo of this same machine, not another machine
    const words = personWords(payload.transcript_path || path.join(root, ".transcript.jsonl"));
    if (words === null) return null; // no transcript to read: let it through
    const said = fold(words);
    const named = new RegExp("(?:^|[^a-z0-9-])" + fold(host).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![a-z0-9-])");
    if (MACHINE.test(said) || named.test(said)) return null;
    const law = lawText(root, "Rule_Keys_07_ScopeOnly");
    return "BLOCKED (guard layer 1): " + path.basename(__dirname) + " - this command sends a NEW letter to another machine (" +
      host + ", `--to " + addr + "`), and no words of the person in this session name that machine (its name, pc, laptop, " +
      "or the words for the home machine or the other machine). A letter starts work over there, and work the person did not " +
      "give is not started there: report what you found in this session and stop. The letter goes once the person names that " +
      "machine; an answer to a letter (`--reply <id>`) and a letter to a repo of this same machine go through." +
      (law && law.text ? "\n\nThe law this checks (" + law.rel + "):\n" + law.text : "");
  } catch {
    return null;
  }
}
module.exports = { check };
