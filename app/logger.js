const fs = require("node:fs");
const path = require("node:path");

const MAX_BYTES = 2 * 1024 * 1024;
let logDir = "";
let logFile = "";

const scrub = (value) =>
  String(value ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\b(?:sk-|AIza|AQ\.|gh[pousr]_|xox[baprs]-)\S+/gi, "[REDACTED]")
    .slice(0, 260);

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
    rotateIfLarge();
    write("INFO", "logger", "initialized dir=" + logDir);
  } catch {
    logDir = "";
    logFile = "";
  }
  return logDir;
}

function rotateIfLarge() {
  if (!logFile) return;
  try {
    const stat = fs.statSync(logFile);
    if (stat.size >= MAX_BYTES) {
      const prev = path.join(logDir, "rose.prev.log");
      fs.renameSync(logFile, prev);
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

module.exports = {
  init,
  dir: () => logDir,
  file: () => logFile,
  info: (area, message) => write("INFO", area, message),
  warn: (area, message) => write("WARN", area, message),
  error: (area, message) => write("ERROR", area, message),
  stepSummary,
};
