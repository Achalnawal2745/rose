const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { win32: path } = require("node:path");
const { cleanName, focusData } = require("./map");
const logger = require("../logger");

const nativeRoles = new Set([
  "button",
  "link",
  "tab",
  "checkbox",
  "radio",
  "menuitem",
  "switch",
]);

function nativeHelperPath() {
  const file = path.join(__dirname, "..", "..", "assets", "win", "rose-win.exe");
  const unpacked = file.replace(/app\.asar(?=[\\/])/i, "app.asar.unpacked");
  if (existsSync(unpacked)) return unpacked;
  if (existsSync(file)) return file;
  return null;
}

// Windows PowerShell ships with the .NET Framework UI Automation client. Keep
// it out of Electron's UI thread: a single provider call can block indefinitely.
// This entire command is constant. Only a PID, window token, point and (after
// verifying the response) a fixed acknowledgement ever travel over stdin.
const script = String.raw`
$ErrorActionPreference = 'Stop'
$writer = [IO.StreamWriter]::new([Console]::OpenStandardOutput(), [Text.UTF8Encoding]::new($false))
$writer.AutoFlush = $true
# Use the installed .NET Framework's WPF assemblies directly. A name-only
# Add-Type can spend the entire input deadline searching for a module.
$wpf = [IO.Path]::Combine([Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory(), 'WPF')
$references = foreach ($lib in 'WindowsBase', 'UIAutomationTypes', 'UIAutomationClient') {
  $file = [IO.Path]::Combine($wpf, $lib + '.dll')
  [void][Reflection.Assembly]::LoadFrom($file)
  $file
}
Import-Module -Name ([IO.Path]::Combine($PSHOME, 'Modules', 'Microsoft.PowerShell.Utility', 'Microsoft.PowerShell.Utility.psd1'))
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Windows;
using System.Windows.Automation;

public sealed class ControlInfo {
  public string id, role, name;
  public double x, y, width, height;

  public bool Same(ControlInfo other) {
    return other != null && id == other.id && role == other.role && name == other.name &&
      x == other.x && y == other.y && width == other.width && height == other.height;
  }
}

public sealed class Place {
  public string id;
  public double x, y, width, height;

  public static Place From(Rect box) {
    return box.IsEmpty || box.Width < 1 || box.Height < 1 ? null :
      new Place { x = box.X, y = box.Y, width = box.Width, height = box.Height };
  }
}

public sealed class FocusInfo {
  public string window;
  public Place frame, field;
}

public sealed class ActiveWindow {
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr window, out int pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, int flags);
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Pixel point);
  struct Pixel { public int x, y; }

  public string window;
  public List<ControlInfo> controls = new List<ControlInfo>();
  readonly IntPtr handle;
  readonly Pixel? anchor;
  readonly int owner, self;
  readonly AutomationElement root;
  readonly CacheRequest cache = new CacheRequest();
  readonly TreeWalker walker = TreeWalker.ControlViewWalker;
  readonly Stopwatch timer = Stopwatch.StartNew();
  int remaining = 512;
  AutomationElement target;

  static string Identity(AutomationElement element, string prefix) {
    int[] id = element.GetRuntimeId();
    if (id == null || id.Length == 0) throw new InvalidOperationException();
    using (var sha = SHA256.Create()) {
      var bytes = Encoding.UTF8.GetBytes(prefix + ":" + String.Join(".", id));
      return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }
  }

  public ActiveWindow(int self) : this(self, null) {}

  public ActiveWindow(int self, int x, int y) : this(self, new Pixel { x = x, y = y }) {}

  ActiveWindow(int self, Pixel? point) {
    this.self = self;
    // PER_MONITOR_AWARE_V2 keeps the native hit test in UIA physical pixels.
    if (SetThreadDpiAwarenessContext(new IntPtr(-4)) == IntPtr.Zero)
      throw new InvalidOperationException();
    anchor = point;
    handle = point.HasValue ? GetAncestor(WindowFromPoint(point.Value), 2) : GetForegroundWindow();
    GetWindowThreadProcessId(handle, out owner);
    if (self <= 0 || owner == self || owner <= 0 || !Active()) throw new InvalidOperationException();
    root = AutomationElement.FromHandle(handle);
    if (root.Current.ProcessId == self || root.Current.IsPassword || root.Current.IsOffscreen)
      throw new InvalidOperationException();
    using (var app = Process.GetProcessById(owner))
      window = Identity(root, owner + ":" + app.StartTime.Ticks + ":" + handle);
    cache.Add(AutomationElement.ControlTypeProperty);
    cache.Add(AutomationElement.ProcessIdProperty);
    cache.Add(AutomationElement.IsPasswordProperty);
    cache.Add(AutomationElement.IsOffscreenProperty);
    cache.Add(AutomationElement.IsEnabledProperty);
    cache.Add(AutomationElement.BoundingRectangleProperty);
  }

  public bool Active() {
    int pid;
    var front = GetForegroundWindow();
    bool visible = anchor.HasValue ?
      front != IntPtr.Zero && front != handle && GetAncestor(WindowFromPoint(anchor.Value), 2) == handle :
      front == handle;
    return handle != IntPtr.Zero && visible &&
      GetWindowThreadProcessId(handle, out pid) != 0 && pid == owner &&
      IsWindowVisible(handle) && IsWindowEnabled(handle) && !IsIconic(handle);
  }

  // Which control gets the keys. Only an opaque ID and a place. Its name, kind
  // and text are never asked for.
  public static FocusInfo Focus(int self) {
    var view = new ActiveWindow(self);
    var info = new FocusInfo {
      window = view.window, frame = Place.From(view.root.Current.BoundingRectangle)
    };
    try {
      var element = AutomationElement.FocusedElement;
      if (element != null && element.Current.ProcessId != self && element.Current.HasKeyboardFocus &&
          !Automation.Compare(element, view.root)) {
        var field = Place.From(element.Current.BoundingRectangle);
        if (field != null) {
          field.id = Identity(element, view.window);
          info.field = field;
        }
      }
    } catch (Exception) {
      info.field = null;
    }
    return view.Active() ? info : null;
  }

  bool Allowed(AutomationElement element) {
    var info = element.Cached;
    var type = info.ControlType;
    return info.ProcessId > 0 && info.ProcessId != self && info.IsEnabled && !info.IsPassword && !info.IsOffscreen &&
      type != ControlType.Spinner && type != ControlType.Window;
  }

  // Text fields (a search box, an address bar) are listed by name only. Never
  // look inside them: their children can hold typed text or suggestions.
  static bool Field(ControlType type) {
    return type == ControlType.Edit || type == ControlType.ComboBox;
  }

  static string Role(ControlType type) {
    if (Field(type)) return "field";
    if (type == ControlType.Button) return "button";
    if (type == ControlType.Hyperlink) return "link";
    if (type == ControlType.CheckBox) return "checkbox";
    if (type == ControlType.TabItem) return "tab";
    if (type == ControlType.RadioButton) return "radio";
    if (type == ControlType.MenuItem) return "menuitem";
    return null;
  }

  AutomationElement Hit(int x, int y) {
    var hwnd = WindowFromPoint(new Pixel { x = x, y = y });
    if (hwnd == IntPtr.Zero || GetAncestor(hwnd, 2 /* GA_ROOT */) != handle) return null;
    var element = AutomationElement.FromPoint(new Point(x, y));
    // A button's caption or icon can be the deepest element at its center.
    for (int i = 0; i < 4 && element != null; i++) {
      var type = element.Current.ControlType;
      if (type != ControlType.Text && type != ControlType.Image) return element;
      element = walker.GetParent(element);
    }
    return null;
  }

  // Chrome often answers a hit test with a page container (a Group or the
  // Document) instead of the control under the point. Accept a container
  // only when it actually holds the element. Another control on top still
  // fails, and the click point is probed again just before input.
  bool Covers(AutomationElement hit, AutomationElement element) {
    if (Automation.Compare(element, hit)) return true;
    if (Role(hit.Current.ControlType) != null) return false;
    var e = element;
    for (int i = 0; i < 40 && e != null; i++) {
      e = walker.GetParent(e);
      if (e == null) return false;
      if (Automation.Compare(e, hit)) return true;
      if (Automation.Compare(e, root)) return false;
    }
    return false;
  }

  // Find the smallest listed control under the point inside a container that
  // a coarse hit test returned. Only branches containing the point are read.
  AutomationElement Under(AutomationElement container, int x, int y) {
    var point = new Point(x, y);
    var stack = new Stack<KeyValuePair<AutomationElement, int>>();
    stack.Push(new KeyValuePair<AutomationElement, int>(container.GetUpdatedCache(cache), 0));
    AutomationElement best = null;
    double area = Double.MaxValue;
    int budget = 600;
    while (stack.Count > 0 && budget > 0 && timer.ElapsedMilliseconds < 900) {
      var pair = stack.Pop();
      if (pair.Value >= 32) continue;
      for (var c = walker.GetFirstChild(pair.Key, cache); c != null && budget-- > 0;
           c = walker.GetNextSibling(c, cache)) {
        var info = c.Cached;
        var box = info.BoundingRectangle;
        if (box.IsEmpty || !box.Contains(point) || !Allowed(c)) continue;
        if (Role(info.ControlType) != null && box.Width * box.Height < area) {
          best = c;
          area = box.Width * box.Height;
        }
        if (!Field(info.ControlType))
          stack.Push(new KeyValuePair<AutomationElement, int>(c, pair.Value + 1));
      }
    }
    return best;
  }

  ControlInfo Read(AutomationElement element) {
    var info = element.Cached;
    string role = Role(info.ControlType);
    var box = info.BoundingRectangle;
    if (role == null || box.IsEmpty || box.Width < 1 || box.Height < 1) return null;
    int x = checked((int)Math.Floor(box.X + box.Width / 2));
    int y = checked((int)Math.Floor(box.Y + box.Height / 2));
    var hit = Hit(x, y);
    if (hit == null || !Covers(hit, element)) return null;
    if (role == "button" && (bool)element.GetCurrentPropertyValue(AutomationElement.IsTogglePatternAvailableProperty))
      role = "switch";
    // Never cache Name across the tree or inspect text/value patterns.
    string name = element.Current.Name;
    if (String.IsNullOrWhiteSpace(name) || name.Length > 96) return null;
    return new ControlInfo {
      id = Identity(element, info.ProcessId.ToString()), role = role, name = name,
      x = box.X, y = box.Y, width = box.Width, height = box.Height
    };
  }

  bool Done() {
    return remaining <= 0 || timer.ElapsedMilliseconds >= 600 || controls.Count >= 96;
  }

  public void Walk() { Visit(root, 0); }

  void Visit(AutomationElement parent, int depth) {
    if (depth >= 32 || Done()) return;
    var node = walker.GetFirstChild(parent, cache);
    while (node != null && !Done()) {
      remaining--;
      if (Allowed(node)) {
        var row = Read(node);
        if (row != null) controls.Add(row);
        if (!Field(node.Cached.ControlType)) Visit(node, depth + 1);
      }
      if (Done()) return;
      node = walker.GetNextSibling(node, cache);
    }
  }

  public void Probe(int x, int y) {
    var hit = Hit(x, y);
    if (hit == null) return;
    if (Role(hit.Current.ControlType) == null) {
      hit = Under(hit, x, y);
      if (hit == null) return;
    }
    var node = hit.GetUpdatedCache(cache);
    var ancestor = node;
    for (int depth = 0; depth < 32 && ancestor != null; depth++) {
      if (!Allowed(ancestor)) return;
      ancestor = walker.GetParent(ancestor, cache);
      if (ancestor != null && Automation.Compare(ancestor, root)) {
        var row = Read(node);
        object pattern;
        if (row != null && (row.role != "button" ||
            node.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))) {
          target = node;
          controls.Add(row);
        }
        return;
      }
    }
  }

  public bool Press() {
    object pattern;
    if (target == null || controls.Count != 1 || controls[0].role != "button" ||
        !target.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)) return false;
    var current = target.GetUpdatedCache(cache);
    if (!Allowed(current) || !controls[0].Same(Read(current)) ||
        !current.Current.IsEnabled || !Active()) return false;
    ((InvokePattern)pattern).Invoke();
    return true;
  }
}
'@
$line = [Console]::ReadLine()
if ($null -eq $line) { exit 0 }
$request = ConvertFrom-Json -InputObject $line
# Compiling takes a second, so this one stays and answers until stdin closes.
if ($request.follow) {
  while ($null -ne $line) {
    $request = ConvertFrom-Json -InputObject $line
    $focus = $null
    if ($request.self) { try { $focus = [ActiveWindow]::Focus($request.self) } catch {} }
    $writer.WriteLine((ConvertTo-Json -InputObject @{ id = $request.id; focus = $focus } -Depth 4 -Compress))
    $line = [Console]::ReadLine()
  }
  exit 0
}
# Starting took until here. From now on the app is being asked.
$writer.WriteLine('"ready"')
if ($request.at) {
  $view = [ActiveWindow]::new($request.self, $request.at.x, $request.at.y)
} else {
  $view = [ActiveWindow]::new($request.self)
}
if ($request.window) {
  if ($request.window -cne $view.window) { exit 1 }
  $view.Probe($request.x, $request.y)
} else {
  $view.Walk()
}
if (!$view.Active()) { exit 1 }
$writer.WriteLine((ConvertTo-Json -InputObject $view -Depth 4 -Compress))
if ($request.press -and [Console]::ReadLine() -ceq 'invoke') {
  $writer.WriteLine($view.Press().ToString().ToLowerInvariant())
}
`;

const roles = new Set([
  "button",
  "link",
  "tab",
  "checkbox",
  "radio",
  "menuitem",
  "switch",
  "field",
]);
const token = (value) =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

function item(value) {
  if (!value) return null;
  const { id, name, role, x, y, width, height } = value;
  if (
    !token(id) ||
    !roles.has(role) ||
    !cleanName(name) ||
    ![x, y, width, height].every(
      (n) => Number.isFinite(n) && Math.abs(n) <= 1_000_000,
    ) ||
    width < 1 ||
    height < 1
  )
    return null;
  return { id, name, role, x, y, width, height };
}

function snapshotData(value) {
  if (
    !token(value?.window) ||
    !Array.isArray(value.controls) ||
    value.controls.length > 96
  )
    return null;
  const controls = value.controls.map(item).filter(Boolean);
  if (new Set(controls.map((c) => c.id)).size !== controls.length) return null;
  return { window: value.window, controls };
}

function sameTarget(reply, window, expected) {
  if (
    reply?.window !== window ||
    !Array.isArray(reply.controls) ||
    reply.controls.length !== 1
  )
    return false;
  const current = item(reply.controls[0]);
  return (
    current &&
    Object.keys(expected).every((key) => current[key] === expected[key])
  );
}

function openHelper(start, nativeBin) {
  const { SystemRoot = "C:\\Windows", TEMP, TMP } = process.env;
  if (nativeBin) {
    return start(nativeBin, [], {
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      env: {
        SystemRoot,
        WINDIR: SystemRoot,
        TEMP,
        TMP,
      },
    });
  }
  const dir = path.join(SystemRoot, "System32", "WindowsPowerShell", "v1.0");
  return start(
    path.join(dir, "powershell.exe"),
    ["-NoLogo", "-NoProfile", "-NonInteractive", "-Mta", "-Command", script],
    {
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      cwd: dir,
      env: {
        SystemRoot,
        WINDIR: SystemRoot,
        TEMP,
        TMP,
        // PowerShell and the .NET compiler need their normal per-user cache
        // directories. Keep provider keys and third-party module paths out.
        USERPROFILE: process.env.USERPROFILE,
        APPDATA: process.env.APPDATA,
        LOCALAPPDATA: process.env.LOCALAPPDATA,
        ProgramData: process.env.ProgramData,
        ProgramFiles: process.env.ProgramFiles,
        ComSpec: path.join(SystemRoot, "System32", "cmd.exe"),
        PATH: [path.join(SystemRoot, "System32"), SystemRoot, dir].join(";"),
        PSModulePath: path.join(dir, "Modules"),
      },
    },
  );
}

let lockConfig = { privateApp: "", excludeApps: [] };
let lastCapture = { key: "", hash: "", image: "" };

function setLock({ privateApp = "", excludeApps = [] } = {}) {
  const nextPrivate = typeof privateApp === "string" ? privateApp.trim() : "";
  if (nextPrivate !== lockConfig.privateApp) resetCaptureCache();
  lockConfig = {
    privateApp: nextPrivate,
    excludeApps: Array.isArray(excludeApps)
      ? excludeApps.map((s) => String(s).trim()).filter(Boolean)
      : [],
  };
}

function resetCaptureCache() {
  lastCapture = { key: "", hash: "", image: "" };
}

function createDaemon(start, nativeBin) {
  let child = null;
  let buffer = "";
  let nextId = 1;
  let queue = Promise.resolve();
  let current = null;

  const dispose = () => {
    const active = current;
    current = null;
    buffer = "";
    const proc = child;
    child = null;
    if (proc && proc.exitCode === null) proc.kill();
    active?.fail();
  };

  const ensure = () => {
    if (child && child.exitCode === null) return child;
    buffer = "";
    child = openHelper(start, nativeBin);
    child.once("error", dispose);
    child.stdin.once("error", dispose);
    child.stdout.once("error", dispose);
    child.once("close", dispose);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      if (!current) return;
      buffer += chunk;
      if (buffer.length > 24 * 1024 * 1024) return dispose();
      let nl;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (current && msg && msg.id === current.id) {
            current.onMessage(msg);
          }
        } catch {
          dispose();
          return;
        }
      }
    });
    return child;
  };

  const send = (payload, timeoutMs = 2000, onReply = null) => {
    const job = queue.then(
      () =>
        new Promise((resolve) => {
          const startedAt = Date.now();
          const id = nextId++;
          let done = false;
          const finish = (val) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (current?.id === id) current = null;
            resolve(val);
          };
          const timer = setTimeout(() => {
            dispose();
            finish(null);
          }, timeoutMs);
          try {
            const proc = ensure();
            current = {
              id,
              fail: () => finish(null),
              onMessage: async (msg) => {
                if (!msg.ok) return finish(null);
                if (onReply) {
                  const next = await onReply(msg.data, proc);
                  if (next === "wait") return;
                  logger.info("uia", `rust daemon ${Date.now() - startedAt}ms`);
                  return finish(next);
                }
                logger.info("uia", `rust daemon ${Date.now() - startedAt}ms`);
                finish(msg.data);
              },
            };
            proc.stdin.write(JSON.stringify({ id, self: process.pid, ...payload }) + "\n");
          } catch {
            dispose();
            finish(null);
          }
        }),
    );
    queue = job.catch(() => {});
    return job;
  };

  return { send, dispose };
}

let sharedDaemon = null;
let captureDaemon = null;
function getDaemon() {
  const nativeBin = process.platform === "win32" && nativeHelperPath();
  if (!nativeBin) return null;
  if (!sharedDaemon) sharedDaemon = createDaemon(spawn, nativeBin);
  return sharedDaemon;
}

function getCaptureDaemon() {
  const nativeBin = process.platform === "win32" && nativeHelperPath();
  if (!nativeBin) return null;
  if (!captureDaemon) captureDaemon = createDaemon(spawn, nativeBin);
  return captureDaemon;
}

function closeDaemon() {
  sharedDaemon?.dispose();
  sharedDaemon = null;
  captureDaemon?.dispose();
  captureDaemon = null;
  resetCaptureCache();
}

function runNativeCommand(payload, timeoutMs = 1800) {
  const daemon = getDaemon();
  if (!daemon) return Promise.resolve(null);
  return daemon.send(payload, timeoutMs);
}

async function captureFrame(privateApp = lockConfig.privateApp, display) {
  const rect =
    display &&
    typeof display === "object" &&
    [display.x, display.y, display.width, display.height].every(
      Number.isSafeInteger,
    )
      ? [display.x, display.y, display.width, display.height]
      : null;
  const displayKey = rect ? rect.join(",") : display || 1;
  const key = `${privateApp || ""}:${displayKey}`;
  const daemon = getCaptureDaemon();
  if (!daemon) return null;
  const res = await daemon.send(
    {
      capture: true,
      ...(privateApp ? { private_app: privateApp } : {}),
      ...(rect
        ? { display_rect: rect }
        : Number.isInteger(display) && display > 0
          ? { display }
          : {}),
      ...(lastCapture.key === key && lastCapture.hash ? { last_hash: lastCapture.hash } : {}),
    },
    2600,
  );
  if (!res || typeof res !== "object") return null;
  if (res.unchanged && lastCapture.key === key && lastCapture.image) {
    logger.info("capture", "rust d3d11 unchanged frame skipped");
    return lastCapture.image;
  }
  if (typeof res.image === "string" && res.image.startsWith("data:image/jpeg;base64,")) {
    lastCapture = { key, hash: String(res.hash || ""), image: res.image };
    return res.image;
  }
  return null;
}

async function setFocusedValue(value, privateApp = lockConfig.privateApp) {
  if (typeof value !== "string" || !value.length) return false;
  const res = await runNativeCommand(
    {
      set_value: value,
      ...(privateApp ? { private_app: privateApp } : {}),
    },
    1200,
  );
  return res === true;
}

async function bgClick(x, y, privateApp = lockConfig.privateApp) {
  const res = await runNativeCommand(
    {
      bg_click: true,
      x: Math.round(x),
      y: Math.round(y),
      ...(privateApp ? { private_app: privateApp } : {}),
    },
    1200,
  );
  return res === true;
}

async function bgText(text, privateApp = lockConfig.privateApp) {
  if (typeof text !== "string" || !text.length) return false;
  const res = await runNativeCommand(
    {
      bg_text: text,
      ...(privateApp ? { private_app: privateApp } : {}),
    },
    1200,
  );
  return res === true;
}

async function guardStatus() {
  const res = await runNativeCommand({ key_guard: true }, 600);
  return {
    holdingModifier: res?.holding_modifier === true,
    oskActive: res?.osk_active === true,
  };
}

async function humanHoldingModifier() {
  return (await guardStatus()).holdingModifier;
}

function runAppAudio({ op, text, value }) {
  const bin = nativeHelperPath();
  if (!bin) throw Error("Per-app volume control requires rose-win.exe.");
  const args = ["--audio", op, text];
  if (op === "volume" && value !== undefined) args.push(String(value));
  try {
    const out = require("node:child_process").execFileSync(bin, args, {
      encoding: "utf8",
      timeout: 3000,
      windowsHide: true,
    });
    const parsed = JSON.parse(String(out || "{}"));
    if (!parsed?.ok) throw Error(parsed?.error || "Could not adjust app audio.");
    if (op === "mute") return `Muted ${parsed.app}`;
    if (op === "unmute") return `Unmuted ${parsed.app}`;
    return `Set ${parsed.app} volume to ${parsed.volume}%`;
  } catch (err) {
    try {
      const msg = JSON.parse(String(err?.stdout || "{}")).error;
      if (msg) throw Error(msg);
    } catch {}
    throw Error(err?.message || "Could not adjust app audio.");
  }
}

function startWatchdog() {
  const bin = nativeHelperPath();
  if (!bin || process.argv.includes("--restarted")) return;
  try {
    const child = spawn(
      bin,
      ["--watch", String(process.pid), process.execPath],
      { detached: true, stdio: "ignore", windowsHide: true },
    );
    child.unref();
  } catch {}
}

async function releaseHeldKeys() {
  const res = await runNativeCommand({ release_keys: true }, 800);
  return res?.released === true;
}

async function stopCapture() {
  resetCaptureCache();
  if (!captureDaemon) return false;
  const res = await captureDaemon.send({ stop_capture: true }, 800);
  return res === true;
}

function createAdapter(
  start = process.platform === "win32" && spawn,
  { timeout: psTimeout = 1850 } = {},
) {
  const useNative = start === spawn;
  function run(method, options) {
    const { window, control, signal, check, point } = options ?? {};
    const reading = method === "snapshot",
      press = method === "press";
    const failure = reading ? null : false;
    const unknown = reading ? null : press ? "unsent" : "late";
    if (!start || signal?.aborted) return Promise.resolve(failure);
    const nativeBin = useNative ? nativeHelperPath() : null;
    const request = { self: process.pid };
    if (options?.at) {
      const { x, y } = options.at;
      if (
        ![x, y].every(
          (v) => Number.isSafeInteger(v) && Math.abs(v) <= 1_000_000,
        )
      )
        return Promise.resolve(failure);
      request.at = { x, y };
    }
    if (useNative && lockConfig.privateApp)
      request.private_app = lockConfig.privateApp;
    if (useNative && lockConfig.excludeApps.length)
      request.exclude_apps = lockConfig.excludeApps;
    let expected;
    if (!reading) {
      expected = item(control);
      const allowedRole = nativeBin
        ? nativeRoles.has(expected?.role)
        : expected?.role === "button";
      if (!token(window) || !expected || (press && !allowedRole))
        return Promise.resolve(false);
      request.window = window;
      request.x = Math.floor(expected.x + expected.width / 2);
      request.y = Math.floor(expected.y + expected.height / 2);
      if (method === "matches" && point) {
        if (!Number.isInteger(point.x) || !Number.isInteger(point.y))
          return Promise.resolve(false);
        request.x = point.x;
        request.y = point.y;
      }
      request.press = press;
    }

    if (useNative && nativeBin) {
      const daemon = getDaemon();
      if (daemon) {
        const timeout = press ? 1850 : reading ? 4000 : 3000;
        let confirmed = false;
        return daemon
          .send(request, timeout, async (reply, proc) => {
            if (reading) return snapshotData(reply);
            if (confirmed) return reply === true;
            if (signal?.aborted || !sameTarget(reply, window, expected)) {
              if (press) proc.stdin.write("cancel\n");
              return false;
            }
            if (!press) return true;
            if (check && (await check()) === false) {
              proc.stdin.write("cancel\n");
              return false;
            }
            if (signal?.aborted) {
              proc.stdin.write("cancel\n");
              return false;
            }
            confirmed = true;
            proc.stdin.write("invoke\n");
            return "wait";
          })
          .then((val) => (val === null ? failure : val));
      }
    }

    return new Promise((resolve) => {
      const startedAt = Date.now();
      let child,
        buffer = "",
        checking = false,
        confirmed = false,
        result,
        done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearTimeout(ready);
        signal?.removeEventListener("abort", cancel);
        if (child?.exitCode === null) child.kill();
        if (useNative) {
          const detail = reading
            ? value
              ? `controls=${value.controls.length}`
              : "null"
            : `ok=${value}`;
          logger.info(
            "uia",
            `${nativeBin ? "rust" : "ps1"} ${method} ${Date.now() - startedAt}ms ${detail}`,
          );
        }
        resolve(value);
      };
      const cancel = () => finish(failure);
      // Starting PowerShell takes about a second, and longer on a slow computer.
      // If it wasn't ready in time, that doesn't mean the control changed, so
      // the caller is told: "late" for a check, "unsent" for a press. That's
      // only said while nothing can have been pressed. Once it's ready, an app
      // that keeps it waiting is a different matter and counts as a no.
      const timeout = press ? psTimeout : reading ? Math.max(psTimeout, 4000) : Math.max(psTimeout, 1850);
      let ready, stuck;
      const late = () =>
        finish(confirmed || checking || stuck ? failure : unknown);
      const deadline = performance.now() + timeout;
      const timer = setTimeout(late, timeout);
      try {
        child = openHelper(start, nativeBin);
        signal?.addEventListener("abort", cancel, { once: true });
        child.once("error", late);
        child.stdin.once("error", cancel);
        child.stdout.once("error", cancel);
        child.once("close", (code) =>
          finish(
            code === 0 && result !== undefined && !buffer && !signal?.aborted
              ? result
              : failure,
          ),
        );
        child.stdout.setEncoding("utf8").on("data", async (chunk) => {
          if (done) return;
          buffer += chunk;
          if (checking || buffer.length > 96 * 1024 || result !== undefined)
            return cancel();
          if (!ready && /^"ready"\r?\n/.test(buffer)) {
            buffer = buffer.replace(/^"ready"\r?\n/, "");
            ready = setTimeout(() => (stuck = true), 600);
          }
          if (!buffer.includes("\n")) return;
          try {
            const reply = JSON.parse(buffer);
            buffer = "";
            if (reading) return (result = snapshotData(reply));
            if (confirmed) return (result = reply === true);
            if (signal?.aborted || !sameTarget(reply, window, expected))
              return cancel();
            if (!press) return (result = true);

            // A user may take over while PowerShell or a provider starts.
            if (check) {
              checking = true;
              if ((await check()) === false) return cancel();
              checking = false;
            }
            if (done || signal?.aborted) return cancel();
            // Too little time left to hear how the press went. Nothing was
            // pressed yet, so say that instead.
            if (performance.now() >= deadline - 400) return finish(unknown);
            confirmed = true;
            child.stdin.end("invoke\n");
          } catch {
            cancel();
          }
        });
        const line = JSON.stringify(request) + "\n";
        if (press) child.stdin.write(line);
        else child.stdin.end(line);
      } catch {
        cancel();
      }
    });
  }
  return {
    snapshot: (options) => run("snapshot", options),
    matches: (options) => run("matches", options),
    press: (options) => run("press", options),
  };
}

// One helper that stays ready between requests, because starting it takes about
// a second. It only looks when asked, and leaves after a while without work.
function createKeys(
  start = process.platform === "win32" && spawn,
  idle = 600_000,
) {
  const nativeBin = start === spawn ? nativeHelperPath() : null;
  let helper,
    count = 0,
    // How often it left without a single answer, such as where PowerShell isn't
    // allowed. Starting it again and again wouldn't help.
    failures = 0;
  function close(old = helper) {
    if (!old) return;
    if (helper === old) helper = undefined;
    clearTimeout(old.idle);
    for (const resolve of old.waiting.values()) resolve(null);
    old.waiting.clear();
    if (old.child.exitCode === null) old.child.kill();
  }
  function open() {
    if (helper) return helper;
    if (failures >= 3) throw Error("The keyboard helper doesn’t start.");
    const current = (helper = {
      child: openHelper(start, nativeBin),
      waiting: new Map(),
      buffer: "",
    });
    const gone = () => {
      if (helper === current && !current.ready) failures++;
      close(current);
    };
    const { child } = current;
    child.once("error", gone).once("close", gone);
    child.stdin.once("error", gone);
    child.stdout.once("error", gone);
    child.stdout.setEncoding("utf8").on("data", (chunk) => {
      current.buffer += chunk;
      const lines = current.buffer.split("\n");
      current.buffer = lines.pop();
      if (current.buffer.length > 4096) return gone();
      for (const line of lines)
        try {
          const msg = JSON.parse(line);
          current.ready = true;
          failures = 0;
          const focus = nativeBin ? (msg.ok ? msg.data : null) : msg.focus;
          current.waiting.get(msg.id)?.(focusData(focus, token));
        } catch {
          return gone();
        }
    });
    child.unref?.();
    return current;
  }
  function ask(request, signal) {
    if (!start || signal?.aborted) return Promise.resolve(null);
    return new Promise((resolve) => {
      let current;
      try {
        current = open();
      } catch {
        helper = undefined;
        return resolve(null);
      }
      const id = ++count;
      // Close a stuck reader without counting a slow first answer as a failed start.
      const stuck = setTimeout(
        () => close(current),
        current.ready ? 5000 : 30_000,
      );
      stuck.unref();
      const abort = () => resolve(null);
      current.waiting.set(id, (value) => {
        clearTimeout(stuck);
        current.waiting.delete(id);
        signal?.removeEventListener("abort", abort);
        resolve(value);
      });
      signal?.addEventListener("abort", abort, { once: true });
      clearTimeout(current.idle);
      current.idle = setTimeout(() => close(current), idle);
      current.idle.unref();
      const payload = {
        ...request,
        follow: true,
        ...(nativeBin ? { focus: true } : {}),
        ...(nativeBin && lockConfig.privateApp
          ? { private_app: lockConfig.privateApp }
          : {}),
        ...(nativeBin && lockConfig.excludeApps.length
          ? { exclude_apps: lockConfig.excludeApps }
          : {}),
        id,
      };
      current.child.stdin.write(JSON.stringify(payload) + "\n");
    });
  }
  // Warming up never reads a window. A command that needs the display can
  // wait for this handshake, then ask about focus as it is at that moment.
  function warm(signal) {
    if (helper?.ready) return;
    const deadline =
      signal && AbortSignal.any([signal, AbortSignal.timeout(4800)]);
    return ask({}, deadline).then(Boolean);
  }
  return {
    // Until it's ready, the answer is unknown. Waiting would only hold up the
    // request, and by then the picture is too old for the answer.
    async focus({ signal } = {}) {
      if (helper?.ready) return ask({ self: process.pid }, signal);
      if (!helper && !signal?.aborted) warm();
      return null;
    },
    warm,
    dispose: () => close(),
    close: () => close(),
  };
}

module.exports = {
  createAdapter,
  createKeys,
  createDaemon,
  closeDaemon,
  resetCaptureCache,
  nativeHelperPath,
  setLock,
  captureFrame,
  setFocusedValue,
  bgClick,
  bgText,
  guardStatus,
  humanHoldingModifier,
  releaseHeldKeys,
  runAppAudio,
  startWatchdog,
  stopCapture,
  ...createAdapter(),
};
