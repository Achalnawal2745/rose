// Multi-window grid and corner tiling for Windows browsers, handled offline
// without an AI turn. Supports "open 4 browsers", "open youtube, github and
// maps side by side", "split screen in quarters", and explicit corners.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { setTimeout: wait } = require("node:timers/promises");
const { win32WindowOps } = require("./window-control");

const COUNT_WORDS = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  "a couple of": 2,
  "couple of": 2,
  both: 2,
};

const KNOWN_SITES = {
  youtube: "https://www.youtube.com/",
  gmail: "https://mail.google.com/",
  mail: "https://mail.google.com/",
  maps: "https://maps.google.com/",
  "google maps": "https://maps.google.com/",
  spotify: "https://open.spotify.com/",
  whatsapp: "https://web.whatsapp.com/",
  instagram: "https://www.instagram.com/",
  netflix: "https://www.netflix.com/",
  linkedin: "https://www.linkedin.com/",
  github: "https://github.com/",
  x: "https://x.com/",
  twitter: "https://x.com/",
  google: "https://www.google.com/",
  chatgpt: "https://chatgpt.com/",
  claude: "https://claude.ai/",
  calendar: "https://calendar.google.com/",
  drive: "https://drive.google.com/",
  news: "https://news.google.com/",
  amazon: "https://www.amazon.in/",
  flipkart: "https://www.flipkart.com/",
};

const BROWSER_RE = /\b(?:in|on|using|with)\s+(chrome|google chrome|brave|edge|microsoft edge)\b|\b(chrome|brave|edge)s?\b/i;
const COUNTED_RE = /\b(?:open|launch|start|give me|show)\s+(?:me\s+)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|a couple of|couple of)\s+(?:new\s+)?(?:(?:chrome|brave|edge)\s+)?(?:browsers?|browser windows?|windows|tabs|chromes?|braves?|edges?)\b/i;
const SPLIT_RE = /\bsplit (?:my |the )?screen (?:in|into) (\d{1,2}|two|three|four|six)\b|\bsplit (?:my |the )?screen (?:in|into) quarters\b|\btile (?:my |the )?windows\b/i;
const SITES_TILE_RE = /^(?:please\s+)?(?:open|launch|show)\s+(.+?)\s+(?:side by side|next to each other|in (?:a )?grid|tiled?|split screen|in quarters)$/i;
const CORNER_MARK_RE = /\b(?:(top|upper|bottom|lower)[\s-]+(left|right)|(left|right)[\s-]+(top|upper|bottom|lower))\b/gi;
const OPEN_AT_RE = /^(?:please\s+)?(?:open|launch|start)\s+(.+?)\s+(?:on|at|in|to)\s+(?:the\s+)?((?:top|bottom|upper|lower)[\s-]*(?:left|right)|(?:left|right)[\s-]*(?:top|bottom|upper|lower))(?:\s+(?:corner|side|quarter))?$/i;
const DOMAIN_RE = /^[\w-]+(?:\.[\w-]+)+(?:\/[^\s<>"']*)?$/;

const CELL_INDEX = {
  "top:left": 0,
  "top:right": 1,
  "bottom:left": 2,
  "bottom:right": 3,
};

function parseCount(word) {
  const clean = String(word || "").trim().toLowerCase();
  if (/^\d+$/.test(clean)) return Number(clean);
  return COUNT_WORDS[clean] || 0;
}

function normalizeBrowser(raw) {
  const b = String(raw || "").trim().toLowerCase();
  if (b.includes("chrome")) return "chrome";
  if (b.includes("edge")) return "edge";
  if (b.includes("brave")) return "brave";
  return "";
}

function resolveSiteTarget(raw, allowSearch = false) {
  const cleaned = String(raw || "")
    .replace(/^(?:\s|[,:;-]|\b(?:corner|browser|window|one|side|tab|screen|quarter|part|with|showing|and|then|open|show|load|go to|put)\b)+/i, "")
    .replace(/(?:\s|[,.;:!-]|\b(?:and|then|on|in|at|the|a|for|browser|window|corner)\b)+$/i, "")
    .trim();
  if (!cleaned || cleaned.includes("..")) return "";
  const key = cleaned.replace(/^(?:the|a|an|my)\s+/i, "").toLowerCase();
  if (Object.hasOwn(KNOWN_SITES, key)) return KNOWN_SITES[key];
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "http:" || parsed.protocol === "https:")
        return parsed.href;
    } catch {
      return "";
    }
  }
  if (DOMAIN_RE.test(key)) return "https://" + key;
  if (allowSearch && !/^(?:safari|firefox|explorer|settings|files)$/i.test(key))
    return "https://www.google.com/search?q=" + encodeURIComponent(cleaned);
  return "";
}

function parseSiteList(chunk) {
  const stripped = String(chunk || "")
    .replace(/\b(?:on|in|using)\s+(?:my\s+)?(?:pc|laptop|computer|desktop)\b.*$/i, "")
    .replace(/\b(?:in|on|using)\s+(?:chrome|google chrome|brave|edge|microsoft edge)\b/gi, "");
  const parts = stripped
    .split(/,|\band\b|&|\+/i)
    .map((p) => p.trim().replace(/^[.!?\s]+|[.!?\s]+$/g, ""))
    .filter(Boolean);
  if (parts.length < 2) return [];
  const urls = [];
  for (const part of parts) {
    const url = resolveSiteTarget(part, false);
    if (!url) return [];
    urls.push(url);
  }
  return urls;
}

function parseCorners(text) {
  const cells = {};
  const matches = [...String(text || "").matchAll(CORNER_MARK_RE)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const vRaw = m[1] || m[4];
    const hRaw = (m[2] || m[3]).toLowerCase();
    const v = /top|upper/i.test(vRaw) ? "top" : "bottom";
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const url = resolveSiteTarget(text.slice(m.index + m[0].length, end), true);
    if (url) cells[CELL_INDEX[`${v}:${hRaw}`]] = url;
  }
  return cells;
}

function parseTileCommand(input) {
  const t = String(input || "").trim();
  if (!t || t.length > 260 || /\b(?:phone|mobile)\b/i.test(t)) return;
  if (/\b(?:don't|dont|do not|not|mat)\b/i.test(t)) return;

  const browserMatch = BROWSER_RE.exec(t);
  const browser = normalizeBrowser(browserMatch?.[1] || browserMatch?.[2]);

  const cornerSingle = OPEN_AT_RE.exec(t);
  if (cornerSingle) {
    const url = resolveSiteTarget(cornerSingle[1], false);
    const v = /top|upper/i.test(cornerSingle[2]) ? "top" : "bottom";
    const h = /left/i.test(cornerSingle[2]) ? "left" : "right";
    if (url) {
      return {
        action: "tile_windows",
        count: 1,
        browser,
        urls: [url],
        slots: [CELL_INDEX[`${v}:${h}`]],
      };
    }
  }

  const cells = parseCorners(t);
  const counted = COUNTED_RE.exec(t);
  if (counted) {
    const count = Math.max(1, Math.min(9, parseCount(counted[1])));
    const indices = Object.keys(cells).map(Number).sort((a, b) => a - b);
    if (indices.length) {
      const n = Math.max(count, Math.max(...indices) + 1, 2);
      const urls = Array.from({ length: n }, (_, i) => cells[i] || "");
      return { action: "tile_windows", count: n, browser, urls };
    }
    const withMatch = /\b(?:with|showing|for|of)\s+(.+)$/i.exec(t);
    const listed = withMatch ? parseSiteList(withMatch[1]) : [];
    const urls = listed.slice(0, count);
    while (urls.length < count) urls.push("");
    return { action: "tile_windows", count, browser, urls };
  }

  const sitesTiled = SITES_TILE_RE.exec(t);
  if (sitesTiled) {
    const urls = parseSiteList(sitesTiled[1]);
    if (urls.length >= 2) {
      return {
        action: "tile_windows",
        count: Math.min(9, urls.length),
        browser,
        urls: urls.slice(0, 9),
      };
    }
  }

  const split = SPLIT_RE.exec(t);
  if (split) {
    const count = split[1] ? Math.max(2, Math.min(9, parseCount(split[1]))) : 4;
    return { action: "tile_windows", count, browser, urls: [], splitOnly: true };
  }
}

function gridDimensions(n) {
  const count = Math.max(1, Math.min(9, Number(n) || 1));
  if (count <= 3) return [count, 1];
  if (count === 4) return [2, 2];
  const cols = Math.ceil(Math.sqrt(count));
  return [cols, Math.ceil(count / cols)];
}

function tileGrid(count, area, slots = null) {
  if (Array.isArray(slots) && slots.length === 1 && count === 1) {
    const [cols, rows] = [2, 2];
    const w = Math.floor(area.width / cols);
    const h = Math.floor(area.height / rows);
    const slot = slots[0];
    const c = slot % cols;
    const r = Math.floor(slot / cols);
    return [
      {
        x: area.x + c * w,
        y: area.y + r * h,
        width: c === cols - 1 ? area.width - c * w : w,
        height: r === rows - 1 ? area.height - r * h : h,
      },
    ];
  }
  const [cols, rows] = gridDimensions(count);
  const w = Math.floor(area.width / cols);
  const h = Math.floor(area.height / rows);
  return Array.from({ length: count }, (_, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    return {
      x: area.x + c * w,
      y: area.y + r * h,
      width: c === cols - 1 ? area.width - c * w : w,
      height: r === rows - 1 ? area.height - r * h : h,
    };
  });
}

const BROWSER_PATHS = {
  ChromeHTML: [
    "chrome.exe",
    [
      "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe",
      "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe",
      "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe",
    ],
  ],
  BraveHTML: [
    "brave.exe",
    [
      "%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
      "%LocalAppData%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    ],
  ],
  MSEdgeHTM: [
    "msedge.exe",
    [
      "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe",
      "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe",
    ],
  ],
};

const BROWSER_NAME_MAP = {
  chrome: "ChromeHTML",
  brave: "BraveHTML",
  edge: "MSEdgeHTM",
};

const USER_DATA_DIRS = {
  "chrome.exe": ["Google", "Chrome", "User Data"],
  "brave.exe": ["BraveSoftware", "Brave-Browser", "User Data"],
  "msedge.exe": ["Microsoft", "Edge", "User Data"],
};

function expandWinEnv(raw) {
  return raw.replace(/%([^%]+)%/g, (_, k) => process.env[k] || "");
}

function defaultProgId() {
  if (process.platform !== "win32") return "";
  try {
    const out = execFileSync(
      "reg.exe",
      [
        "query",
        "HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice",
        "/v",
        "ProgId",
      ],
      { encoding: "utf8", timeout: 1500, windowsHide: true },
    );
    const m = /ProgId\s+REG_SZ\s+([^\r\n]+)/i.exec(out);
    return m ? m[1].trim() : "MSEdgeHTM";
  } catch {
    return "MSEdgeHTM";
  }
}

function findBrowserExe(browserName = "") {
  const progId = browserName
    ? BROWSER_NAME_MAP[browserName] || ""
    : defaultProgId();
  for (const [prefix, [exe, candidates]] of Object.entries(BROWSER_PATHS)) {
    if (!progId.startsWith(prefix)) continue;
    for (const template of candidates) {
      const resolved = expandWinEnv(template);
      if (resolved && fs.existsSync(resolved)) return { exe, path: resolved };
    }
  }
  const fallback = BROWSER_PATHS.MSEdgeHTM[1].map(expandWinEnv).find((p) =>
    p && fs.existsSync(p),
  );
  return fallback ? { exe: "msedge.exe", path: fallback } : null;
}

function chromiumLastProfile(exeName, localAppData = process.env.LocalAppData) {
  const parts = USER_DATA_DIRS[String(exeName || "").toLowerCase()];
  if (!parts || !localAppData) return null;
  try {
    const stateFile = path.join(localAppData, ...parts, "Local State");
    const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    return state?.profile?.last_used || "Default";
  } catch {
    return null;
  }
}

async function runTileCommand(step, { area, spawnDetached, check } = {}) {
  if (process.platform !== "win32")
    throw Error("Window tiling is available on Windows.");
  const ops = win32WindowOps();
  if (!ops) throw Error("Window controls are unavailable.");

  const info = findBrowserExe(step.browser);
  const exe = info?.exe || "";
  if (step.splitOnly) {
    const visible = ops.listByExe(exe);
    if (!visible.length)
      throw Error("No open browser windows to split.");
    const picked = visible.slice(0, step.count);
    const boxes = tileGrid(picked.length, area);
    for (let i = 0; i < picked.length; i++) {
      await check?.();
      await ops.placeWindow(picked[i].hwnd, boxes[i]);
    }
    return `Tiled ${picked.length} window${picked.length === 1 ? "" : "s"}`;
  }

  if (!info) throw Error("No Chromium browser (Chrome, Edge, or Brave) found.");
  const beforeKeys = new Set(ops.listByExe(info.exe).map((w) => w.key));
  const profile = chromiumLastProfile(info.exe);
  const urls = (step.urls?.length ? step.urls : Array(step.count).fill("")).slice(
    0,
    9,
  );
  const boxes = tileGrid(urls.length, area, step.slots);
  const hwnds = [];

  for (let i = 0; i < urls.length; i++) {
    await check?.();
    const args = ["--new-window"];
    if (profile) args.push(`--profile-directory=${profile}`);
    if (urls[i]) args.push(urls[i]);
    await spawnDetached(info.path, args);

    let spawned = null;
    for (let waited = 0; waited < 4500 && !spawned; waited += 120) {
      await wait(120);
      await check?.();
      const fresh = ops.listByExe(info.exe).find((w) => !beforeKeys.has(w.key));
      if (fresh) spawned = fresh;
    }
    if (spawned) {
      beforeKeys.add(spawned.key);
      hwnds.push({ hwnd: spawned.hwnd, box: boxes[i] });
    }
  }

  for (const item of hwnds) {
    await check?.();
    await ops.placeWindow(item.hwnd, item.box);
  }
  const n = hwnds.length;
  if (!n) throw Error("Could not place the new browser windows.");
  return `Opened and tiled ${n} window${n === 1 ? "" : "s"}`;
}

module.exports = {
  parseTileCommand,
  gridDimensions,
  tileGrid,
  chromiumLastProfile,
  runTileCommand,
  resolveSiteTarget,
};
