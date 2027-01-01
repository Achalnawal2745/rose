const fs = require("node:fs");
const path = require("node:path");
const { redact } = require("./redact");

const MAX_BYTES = 2 * 1024 * 1024;
let logDir = "";
let logFile = "";
let turnsFile = "";

const scrub = (value) =>
  redact(String(value ?? "").replace(/[\r\n\t]+/g, " ")).slice(0, 1000);

function stepSummary(s) {
  if (!s || typeof s !== "object") return String(s);
  const parts = [s.action];
  if (s.x != null && s.y != null) parts.push(`(${Math.round(s.x)},${Math.round(s.y)})`);
  if (s.target) parts.push(`target="${scrub(s.target)}"`);
  if (s.action === "type") parts.push(`len=${String(s.text || "").length}`);
  else if (s.text) parts.push(`text="${scrub(s.text)}"`);
  if (s.dy != null) parts.push(`dy=${s.dy}`);
  if (s.effect && s.effect !== "none") parts.push(`effect=${s.effect}`);
  return parts.join(" ");
}

function init(dir) {
  if (!dir) return "";
  try {
    fs.mkdirSync(dir, { recursive: true });
    logDir = dir;
    logFile = path.join(dir, "rose.log");
    turnsFile = path.join(dir, "turns.jsonl");
    rotateIfLarge(logFile, "rose.prev.log");
    rotateIfLarge(turnsFile, "turns.prev.jsonl");
    write("INFO", "logger", "initialized dir=" + logDir);
  } catch {
    logDir = "";
    logFile = "";
    turnsFile = "";
  }
  return logDir;
}

function rotateIfLarge(file, prevName) {
  if (!file) return;
  try {
    const stat = fs.statSync(file);
    if (stat.size >= MAX_BYTES) {
      const prev = path.join(logDir, prevName);
      fs.renameSync(file, prev);
    }
  } catch {
    // No log file yet or locked; skip rotation.
  }
}

function write(level, area, message) {
  if (!logFile) return;
  try {
    const line = `${new Date().toISOString()} [${level}] [${area}] ${scrub(message)}\n`;
    fs.appendFileSync(logFile, line, "utf8");
  } catch {
    // Never break app flow on log I/O.
  }
}

// One JSON line per finished turn (plus a short line in rose.log) so failed
// or slow voice/typed requests are traceable end-to-end.
function turn({
  route = "",
  heard = "",
  actions = [],
  ok = true,
  reply = "",
  error = "",
  ms = 0,
  captureMs = 0,
  observeMs = 0,
  actMs = 0,
} = {}) {
  const entry = {
    at: new Date().toISOString(),
    route: String(route || ""),
    heard: scrub(heard),
    actions: Array.isArray(actions) ? actions.slice(0, 20).map((a) => scrub(a)) : [],
    ok: Boolean(ok),
    reply: scrub(reply),
    error: scrub(error),
    ms: Math.max(0, Math.round(Number(ms) || 0)),
    captureMs: Math.max(0, Math.round(Number(captureMs) || 0)),
    observeMs: Math.max(0, Math.round(Number(observeMs) || 0)),
    actMs: Math.max(0, Math.round(Number(actMs) || 0)),
  };
  if (turnsFile) {
    try {
      fs.appendFileSync(turnsFile, JSON.stringify(entry) + "\n", "utf8");
    } catch {
      // Never break app flow on log I/O.
    }
  }
  const timings = [
    entry.captureMs ? `capture=${entry.captureMs}ms` : "",
    entry.observeMs ? `observe=${entry.observeMs}ms` : "",
    entry.actMs ? `act=${entry.actMs}ms` : "",
  ]
    .filter(Boolean)
    .join(" ");
  write(
    entry.ok ? "INFO" : "WARN",
    "turn",
    `${entry.ok ? "ok" : "fail"} route=${entry.route || "-"} ms=${entry.ms}` +
      (timings ? ` ${timings}` : "") +
      ` heard="${entry.heard}"` +
      (entry.error ? ` error="${entry.error}"` : ""),
  );
  return entry;
}

module.exports = {
  init,
  dir: () => logDir,
  file: () => logFile,
  turnsFile: () => turnsFile,
  info: (area, message) => write("INFO", area, message),
  warn: (area, message) => write("WARN", area, message),
  error: (area, message) => write("ERROR", area, message),
  stepSummary,
  turn,
};
