const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { statSync, realpathSync, readdirSync, existsSync } = require("node:fs");
const { win32: path } = require("node:path");

const office = (exe) => [
  "Microsoft Office/root/Office16/" + exe,
  "Microsoft Office/Office16/" + exe,
];
const apps = {
  edge: {
    label: "Microsoft Edge",
    paths: ["Microsoft/Edge/Application/msedge.exe"],
  },
  word: { label: "Word", paths: office("WINWORD.EXE") },
  excel: { label: "Excel", paths: office("EXCEL.EXE") },
  vscode: {
    label: "VS Code",
    paths: ["Microsoft VS Code/Code.exe"],
    user: "Programs/Microsoft VS Code/Code.exe",
  },
  whatsapp: {
    label: "WhatsApp",
    id: "5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App",
  },
  teams: { label: "Teams", id: "MSTeams_8wekyb3d8bbwe!MSTeams" },
};
const windowsApps = Object.freeze(Object.keys(apps));
const BLOCKED_START_APPS = new Set([
  "cmd",
  "command prompt",
  "powershell",
  "windows powershell",
  "powershell ise",
  "terminal",
  "windows terminal",
  "regedit",
  "registry editor",
  "diskpart",
  "control panel",
]);
const SKIP_LNK_RE = /\b(?:uninstall|readme|help|setup|repair|update|manual)\b/i;

function isFile(file) {
  try {
    // Do not follow an install directory or executable redirected elsewhere.
    return (
      statSync(file).isFile() &&
      realpathSync.native(file).toLowerCase() === file.toLowerCase()
    );
  } catch {
    return false;
  }
}

function cleanShortcutName(stem) {
  const clean = String(stem || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!/^[a-z0-9][a-z0-9 ]{1,38}$/.test(clean)) return "";
  if (SKIP_LNK_RE.test(clean) || BLOCKED_START_APPS.has(clean)) return "";
  return clean;
}

// Discover Start Menu .lnk shortcuts on Windows so installed apps (VLC, WordPad,
// Paint, etc.) open safely without maintaining a huge static allowlist.
function discoverStartMenuApps({
  env = process.env,
  exists = isFile,
  readDir = readdirSync,
} = {}) {
  const map = new Map();
  const roots = [
    env.ProgramData &&
      path.join(env.ProgramData, "Microsoft", "Windows", "Start Menu", "Programs"),
    env.APPDATA &&
      path.join(env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs"),
  ].filter((r) => /^[a-z]:[\\/]/i.test(r || ""));

  function walk(dir, depth) {
    if (depth > 4) return;
    let entries;
    try {
      entries = readDir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.name.toLowerCase().endsWith(".lnk")) {
        const key = cleanShortcutName(entry.name.slice(0, -4));
        if (key && !map.has(key) && exists(full)) map.set(key, full);
      }
    }
  }
  for (const root of roots) walk(root, 0);
  return map;
}

let cachedStartApps;
let cachedShellApps;
function discoverShellApps({ helper, exec = execFileSync } = {}) {
  const bin = helper ?? (process.platform === "win32" && (() => {
    const file = path.join(__dirname, "..", "assets", "win", "rose-win.exe");
    const unpacked = file.replace(/app\.asar(?=[\\/])/i, "app.asar.unpacked");
    return existsSync(unpacked) ? unpacked : existsSync(file) ? file : null;
  })());
  const map = new Map();
  if (!bin) return map;
  try {
    const raw = exec(bin, ["--list-apps"], {
      encoding: "utf8",
      timeout: 3000,
      windowsHide: true,
    });
    const list = JSON.parse(String(raw || "[]"));
    if (!Array.isArray(list)) return map;
    for (const item of list) {
      const key = cleanShortcutName(item?.name);
      if (key && typeof item.id === "string" && item.id && !map.has(key)) {
        map.set(key, item.id);
      }
    }
  } catch {}
  return map;
}
function startMenuApps(opts) {
  if (opts) return discoverStartMenuApps(opts);
  if (process.platform !== "win32") return new Map();
  return (cachedStartApps ??= discoverStartMenuApps());
}
function shellApps(opts) {
  if (opts) return discoverShellApps(opts);
  if (process.platform !== "win32") return new Map();
  return (cachedShellApps ??= discoverShellApps());
}
function hasStartApp(name, opts) {
  return (
    typeof name === "string" &&
    (startMenuApps(opts).has(name) || (!opts && shellApps().has(name)))
  );
}

let getPackages;
function registered(family) {
  // A size query checks registration for this user without listing their apps.
  getPackages ??= require("koffi")
    .load("kernel32.dll")
    .func(
      "int GetPackagesByPackageFamily(const char16_t *, void *, void *, void *, void *)",
    );
  const count = Buffer.alloc(4);
  const result = getPackages(family, count, null, Buffer.alloc(4), null);
  return result === 122 && count.readUInt32LE() > 0; // ERROR_INSUFFICIENT_BUFFER
}

// No PATH search. Only fixed locations, Start Menu shortcuts, or exact packaged IDs can launch.
async function openWindowsApp(
  name,
  {
    env = process.env,
    exists = isFile,
    installed = registered,
    run = spawn,
    startApps,
  } = {},
) {
  const candidates = [];
  const add = (root, relative) => {
    if (/^[a-z]:[\\/]/i.test(root) && !root.split(/[\\/]/).includes(".."))
      candidates.push(path.join(root, relative));
  };
  const args = [];
  let label = name;

  if (windowsApps.includes(name)) {
    const app = apps[name];
    label = app.label;
    if (app.id) {
      try {
        if (installed(app.id.split("!")[0])) add(env.SystemRoot, "explorer.exe");
      } catch {
        throw Error("Could not check whether " + app.label + " is installed.");
      }
      args.push("shell:AppsFolder\\" + app.id);
    } else {
      for (const root of new Set([
        env.ProgramFiles,
        env.ProgramW6432,
        env["ProgramFiles(x86)"],
      ]))
        for (const relative of app.paths) add(root, relative);
      if (app.user) add(env.LOCALAPPDATA, app.user);
    }
  } else {
    const lnk = (startApps || startMenuApps({ env, exists })).get(name);
    if (lnk && lnk.toLowerCase().endsWith(".lnk")) {
      add(env.SystemRoot, "explorer.exe");
      args.push(lnk);
    } else {
      const aumid = !startApps ? shellApps().get(name) : null;
      if (!aumid) throw Error("Unsupported app");
      add(env.SystemRoot, "explorer.exe");
      args.push("shell:AppsFolder\\" + aumid);
    }
  }

  const file = candidates.find(exists);
  if (!file)
    throw Error(
      label + " was not found in a standard Windows installation.",
    );
  try {
    const child = run(file, args, {
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    await once(child, "spawn");
    child.unref();
  } catch {
    // A spawn error can contain the user's full installation path.
    throw Error("Could not open " + label + ".");
  }
}

const KEYBOARD_EXES = new Set(["osk.exe", "tabtip.exe", "textinputhost.exe"]);
function isOnScreenKeyboardExe(exe) {
  const base = String(exe || "").split(/[\\/]/).pop().toLowerCase();
  return KEYBOARD_EXES.has(base);
}

module.exports = {
  windowsApps,
  openWindowsApp,
  discoverStartMenuApps,
  discoverShellApps,
  hasStartApp,
  cleanShortcutName,
  isOnScreenKeyboardExe,
};
