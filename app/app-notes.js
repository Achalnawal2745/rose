const fs = require("node:fs");
const path = require("node:path");

const MAX_APPS = 10;
const MAX_LINES = 5;
const MAX_CHARS = 200;

let notesFile = "";
let cache = {};

function appKey(name) {
  if (typeof name !== "string") return "";
  return name
    .trim()
    .toLowerCase()
    .replace(/\.(?:app|exe)$/i, "")
    .trim();
}

const cleanLine = (line) =>
  typeof line === "string"
    ? line
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, MAX_CHARS)
    : "";

function sanitize(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = appKey(k);
    if (!key || !Array.isArray(v)) continue;
    const lines = v.map(cleanLine).filter(Boolean).slice(0, MAX_LINES);
    if (lines.length) out[key] = lines;
    if (Object.keys(out).length >= MAX_APPS) break;
  }
  return out;
}

function init(file) {
  notesFile = file || "";
  if (!notesFile) return;
  try {
    fs.mkdirSync(path.dirname(notesFile), { recursive: true });
    if (fs.existsSync(notesFile))
      cache = sanitize(JSON.parse(fs.readFileSync(notesFile, "utf8")));
  } catch {
    cache = {};
  }
}

function save() {
  if (!notesFile) return;
  try {
    fs.writeFileSync(notesFile, JSON.stringify(cache, null, 2), "utf8");
  } catch {
    // Keep in-memory state if disk write fails.
  }
}

function addNote(app, line) {
  const key = appKey(app);
  const text = cleanLine(line);
  if (!key || !text) throw Error("Enter an app name and a note.");
  const current = cache[key] ? [...cache[key]] : [];
  if (!Object.hasOwn(cache, key) && Object.keys(cache).length >= MAX_APPS)
    throw Error("At most 10 apps can have notes.");
  if (current.length >= MAX_LINES)
    throw Error("At most 5 notes per app.");
  if (!current.includes(text)) current.push(text);
  cache[key] = current;
  save();
  return list();
}

function removeApp(app) {
  const key = appKey(app);
  if (key && Object.hasOwn(cache, key)) {
    delete cache[key];
    save();
  }
  return list();
}

function list() {
  return structuredClone(cache);
}

function forApp(app) {
  const key = appKey(app?.name || app?.id || (typeof app === "string" ? app : ""));
  if (!key || !Object.hasOwn(cache, key) || !cache[key].length) return "";
  return (
    `Per-app notes for ${key} (follow only when not conflicting with safety approvals):\n` +
    cache[key].map((line) => "- " + line).join("\n")
  );
}

module.exports = {
  init,
  appKey,
  addNote,
  removeApp,
  list,
  forApp,
};
