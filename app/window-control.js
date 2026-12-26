const { setTimeout: wait } = require("node:timers/promises");
const apps = {
  chrome: ["chrome.exe", "Google Chrome"],
  edge: ["msedge.exe", "Microsoft Edge"],
  firefox: ["firefox.exe", "Firefox"],
  brave: ["brave.exe", "Brave Browser"],
  notepad: ["notepad.exe", "TextEdit"],
  calculator: ["calculatorapp.exe", "Calculator"],
  files: ["explorer.exe", "Finder"],
  vscode: ["code.exe", "Visual Studio Code"],
  word: ["winword.exe", "Microsoft Word"],
  excel: ["excel.exe", "Microsoft Excel"],
  slack: ["slack.exe", "Slack"],
  spotify: ["spotify.exe", "Spotify"],
  settings: ["systemsettings.exe", "System Settings"],
  camera: ["windowscamera.exe", "Photo Booth"],
  whatsapp: ["whatsapp.exe", "WhatsApp"],
  teams: ["ms-teams.exe", "Microsoft Teams"],
  terminal: ["windowsterminal.exe", "Terminal"],
  antigravity: ["antigravity ide.exe", "Antigravity"],
};
const operations = [
  "close_window",
  "minimize_window",
  "maximize_window",
  "restore_window",
  "pin_window",
  "unpin_window",
  "snap_left",
  "snap_right",
  "snap_top_left",
  "snap_top_right",
  "snap_bottom_left",
  "snap_bottom_right",
  "snap_left_third",
  "snap_center_third",
  "snap_right_third",
  "snap_left_two_thirds",
  "snap_right_two_thirds",
];
// Windows 11 UWP apps run inside ApplicationFrameHost.exe; identify them by title.
const titled = {
  calculator: /^(?:calculator|कैलकुलेटर)$/i,
  settings: /^settings$/i,
  camera: /^camera$/i,
  whatsapp: /^whatsapp$/i,
  teams: /teams/i,
};
function matchesWindow({ exe, cls, title }, app) {
  if (cls === "Windows.UI.Core.CoreWindow") return false;
  if (/^(?:Shell_(?:Secondary)?TrayWnd|Progman|WorkerW)$/i.test(String(cls || "")))
    return false;
  const id = String(exe || "").toLowerCase();
  if (!id) return false;
  if (Object.hasOwn(apps, app)) {
    if (app === "files" && cls !== "CabinetWClass") return false;
    if (["chrome", "edge", "brave"].includes(app) && cls !== "Chrome_WidgetWin_1")
      return false;
    if (id === apps[app][0]) return true;
    if (app === "antigravity" && id === "antigravity.exe") return true;
    const wantTitle = titled[app];
    return (
      !!wantTitle &&
      id === "applicationframehost.exe" &&
      wantTitle.test(String(title || "").trim())
    );
  }
  const target = String(app || "").trim().toLowerCase();
  if (target.length < 2) return false;
  const stem = id.replace(/\.exe$/i, "").replace(/[^a-z0-9]+/g, "");
  const norm = target.replace(/\.exe$/i, "").replace(/[^a-z0-9]+/g, "");
  if (norm && (stem === norm || (norm.length >= 3 && stem.includes(norm))))
    return true;
  const text = String(title || "").trim().toLowerCase();
  return text === target || (target.length >= 3 && text.includes(target));
}
function windowCommand(input) {
  const s = input
    .toLowerCase()
    .replace(/[.!?।]+$/u, "")
    .replace(/^(?:ab |phir )/, "")
    .replace(/^(?:google chrome|(?:गूगल )?क्रोम)(?= |$)/, "chrome")
    .replace(
      /^(close|minimi[sz]e|maximi[sz]e|restore) (?:the )?google chrome(?= |$)/,
      "$1 chrome",
    )
    .replace(/^कैलकुलेटर/, "calculator")
    .replace(/^(?:vs code|visual studio code)/, "vscode")
    .replace(
      /^(?:(?:file|windows) explorer|explorer|this pc|my computer|downloads|documents|pictures|videos)(?= |$)/,
      "files",
    )
    .replace(
      /^(close|minimi[sz]e|maximi[sz]e|restore|snap|move|put|place) (?:the )?(?:(?:file|windows) explorer|explorer|this pc|my computer|downloads|documents|pictures|videos)(?= |$)/,
      "$1 files",
    );
  const pin =
    /^(pin|unpin|keep) (?:the )?([a-z]+)(?: window)?(?: (?:on top|always on top|above))?(?: (?:ko )?(?:upar pin|pin)(?: kar do| kar de| karo)?)?$/.exec(
      s,
    ) ||
    /^([a-z]+) (?:ko )?(?:upar )?(pin|unpin)(?: kar do| kar de| karo)?$/.exec(s);
  if (pin) {
    const verb = pin[1] === "unpin" || pin[2] === "unpin" ? "unpin_window" : "pin_window";
    const target = ["pin", "unpin", "keep"].includes(pin[1]) ? pin[2] : pin[1];
    if (Object.hasOwn(apps, target)) return { action: verb, text: target };
  }
  const en =
    /^(close|minimi[sz]e|maximi[sz]e|restore) (?:the )?([a-z]+)(?: window)?$/.exec(
      s,
    );
  const third =
    /^(?:snap |move |put |place )?([a-z]+) (?:ko |ki window ko )?(?:to |on |in |into |at )?(?:the )?(left two thirds|right two thirds|left third|center third|centre third|middle third|right third)(?: mein| me| par| pe)?(?: laga do| laga de| kar do| rakho| rakh do)?(?: screen ke)?$/.exec(
      s,
    );
  const side =
    /^(?:snap |move |put |place )?([a-z]+) (?:ko |ki window ko )?(?:(?:minimi[sz]e |छोटा )(?:karke |kar ke |करके ))?(?:to |on |in |into |at )?(?:the )?((?:top|upper|bottom|lower)[\s-]+(?:left|right)|(?:left|right)[\s-]+(?:top|upper|bottom|lower)|left|right)(?: corner| quarter| side| half)?(?: mein| me| par| pe)?(?: laga do| laga de| kar do| rakho| rakh do)?(?: screen ke)?$/.exec(
      s,
    );
  const hi =
    /^([a-z]+) (?:ko |को )?(band|close|minimi[sz]e|maximi[sz]e|restore|बंद)(?: kar do| kar de| karo| कर दो| कर दे| करो)?$/.exec(
      s,
    );
  const app = en?.[2] || third?.[1] || side?.[1] || hi?.[1];
  if (!Object.hasOwn(apps, app)) return;
  let action;
  if (third) {
    action =
      "snap_" +
      third[2]
        .replace(/centre|middle/, "center")
        .replace(/\s+/g, "_");
  } else if (side) {
    const rawPlace = side[2].replace(/[\s-]+/g, " ");
    const vMatch = /\b(top|upper|bottom|lower)\b/.exec(rawPlace);
    const hMatch = /\b(left|right)\b/.exec(rawPlace);
    action = vMatch
      ? `snap_${/top|upper/.test(vMatch[1]) ? "top" : "bottom"}_${hMatch[1]}`
      : `snap_${hMatch[1]}`;
  } else {
    action =
      (en?.[1] || hi[2]).replace(/^(band|बंद)$/, "close").replace("ise", "ize") +
      "_window";
  }
  return { action, text: app };
}
function placement(op, box) {
  const half = Math.floor(box.width / 2);
  const halfH = Math.floor(box.height / 2);
  if (op === "snap_left") return { ...box, width: half };
  if (op === "snap_right")
    return { ...box, x: box.x + half, width: box.width - half };
  if (op === "snap_top_left")
    return { x: box.x, y: box.y, width: half, height: halfH };
  if (op === "snap_top_right")
    return { x: box.x + half, y: box.y, width: box.width - half, height: halfH };
  if (op === "snap_bottom_left")
    return { x: box.x, y: box.y + halfH, width: half, height: box.height - halfH };
  if (op === "snap_bottom_right")
    return {
      x: box.x + half,
      y: box.y + halfH,
      width: box.width - half,
      height: box.height - halfH,
    };
  const third = Math.floor(box.width / 3);
  const twoThirds = Math.floor((box.width * 2) / 3);
  if (op === "snap_left_third") return { ...box, width: third };
  if (op === "snap_center_third")
    return { ...box, x: box.x + third, width: twoThirds - third };
  if (op === "snap_right_third")
    return { ...box, x: box.x + twoThirds, width: box.width - twoThirds };
  if (op === "snap_left_two_thirds") return { ...box, width: twoThirds };
  if (op === "snap_right_two_thirds")
    return { ...box, x: box.x + third, width: box.width - third };
  return { ...box };
}
// The list is in z-order, top first. With several windows of the app, use the
// active one, otherwise the one used most recently, instead of asking.
function choose(list, active) {
  if (!list.length) throw Error("No matching window is open.");
  if (list.includes(active)) return active;
  return list[0];
}
function atPlacement(rect, box) {
  return (
    rect &&
    ["x", "y", "width", "height"].every((k) => Math.abs(rect[k] - box[k]) <= 20)
  );
}
function fittedPlacement(op, work, measured) {
  const box = placement(op, work);
  if (
    !measured ||
    measured.width <= box.width ||
    measured.width >= work.width - 20 ||
    Math.abs(measured.height - work.height) > 20
  )
    return box;
  return {
    ...box,
    width: measured.width,
    x: op === "snap_left" ? work.x : work.x + work.width - measured.width,
  };
}
// A background request must never activate a window, simulate a mouse drag,
// restore a minimized app or pick one of several matching windows.
async function backgroundWindow(op, window, check, delay = wait) {
  const ensure = async () => {
    await check();
    if (!window.valid())
      throw Error("Background window or foreground changed.");
  };
  await ensure();
  if (op === "minimize_window") {
    if (!window.minimized()) {
      if (!window.minimize())
        throw Error("Windows blocked background minimize.");
      for (let i = 0; i < 10 && !window.minimized(); i++) {
        await delay(60);
        await ensure();
      }
    }
    await ensure();
    if (!window.minimized())
      throw Error("Could not verify background minimize.");
    return "Window minimized in the background";
  }
  if (
    !["snap_left", "snap_right"].includes(op) ||
    window.minimized() ||
    window.maximized()
  )
    throw Error("Background positioning needs a normal, visible app window.");
  const work = window.work();
  let target = placement(op, work);
  for (let pass = 0; pass < 2; pass++) {
    await ensure();
    if (window.minimized() || window.maximized() || !window.place(target))
      break;
    await delay(80);
    await ensure();
    const actual = window.read();
    target = fittedPlacement(op, work, actual);
    if (
      atPlacement(actual, target) &&
      !window.minimized() &&
      !window.maximized()
    )
      return op === "snap_left"
        ? "Background window on the left"
        : "Background window on the right";
  }
  throw Error("Could not verify the background window position.");
}
function windowsBackend() {
  const koffi = require("koffi");
  const user = koffi.load("user32.dll");
  const dwm = koffi.load("dwmapi.dll");
  const active = user.func("void *GetForegroundWindow()");
  const top = user.func("void *GetTopWindow(void *)");
  const next = user.func("void *GetWindow(void *, uint32_t)");
  const visible = user.func("int IsWindowVisible(void *)");
  const name = user.func("int GetClassNameW(void *, void *, int)");
  const text = user.func("int GetWindowTextW(void *, void *, int)");
  const show = user.func("int ShowWindowAsync(void *, int)");
  const post = user.func(
    "int PostMessageW(void *, uint32_t, uintptr_t, intptr_t)",
  );
  const iconic = user.func("int IsIconic(void *)");
  const zoomed = user.func("int IsZoomed(void *)");
  const rect = user.func("int GetWindowRect(void *, void *)");
  const dwmRect = dwm.func(
    "int DwmGetWindowAttribute(void *, uint32_t, void *, uint32_t)",
  );
  const place = user.func(
    "int SetWindowPos(void *, void *, int, int, int, int, uint32_t)",
  );
  const pinPos = user.func(
    "int SetWindowPos(void *, intptr_t, int, int, int, int, uint32_t)",
  );
  const tid = user.func(
    "uint32_t GetWindowThreadProcessId(void *, _Out_ uint32_t *)",
  );
  const pid = (hwnd) => {
    const out = [0];
    return tid(hwnd, out) ? out[0] : 0;
  };
  const readRect = (fn, hwnd, arg) => {
    const buf = Buffer.alloc(16);
    const ok = arg === undefined ? fn(hwnd, buf) : fn(hwnd, arg, buf, 16) === 0;
    if (!ok) return null;
    const x = buf.readInt32LE(0);
    const y = buf.readInt32LE(4);
    const right = buf.readInt32LE(8);
    const bottom = buf.readInt32LE(12);
    return { x, y, right, bottom, width: right - x, height: bottom - y };
  };
  // Windows 11 draws an invisible resize border around windows; compensate for
  // it so tiled and snapped edges sit flush without a ~14px seam.
  const invisibleBorder = (hwnd) => {
    const win = readRect(rect, hwnd);
    const vis = readRect(dwmRect, hwnd, 9);
    if (!win || !vis) return { l: 0, t: 0, r: 0, b: 0 };
    const clamp = (n) => (n >= 0 && n <= 24 ? n : 0);
    return {
      l: clamp(vis.x - win.x),
      t: clamp(vis.y - win.y),
      r: clamp(win.right - vis.right),
      b: clamp(win.bottom - vis.bottom),
    };
  };
  const identify = require("./controls/front").windows();
  const cloakBuf = Buffer.alloc(4);
  function isCloaked(hwnd) {
    cloakBuf.writeUInt32LE(0, 0);
    return dwmRect(hwnd, 14, cloakBuf, 4) === 0 && cloakBuf.readUInt32LE(0) !== 0;
  }
  function matches(hwnd, app) {
    if (!hwnd || !visible(hwnd) || next(hwnd, 4) || isCloaked(hwnd)) return false;
    const buf = Buffer.alloc(512);
    const cls = buf.toString("utf16le", 0, 2 * name(hwnd, buf, 256));
    const exe = identify(hwnd)?.id;
    let title = "";
    if (
      !Object.hasOwn(apps, app) ||
      (titled[app] && exe?.toLowerCase() === "applicationframehost.exe")
    ) {
      const tbuf = Buffer.alloc(1024);
      title = tbuf.toString("utf16le", 0, 2 * text(hwnd, tbuf, 512));
    }
    return matchesWindow({ exe, cls, title }, app);
  }
  function matchingWindows(app) {
    const found = [],
      seen = new Set();
    for (
      let h = top(null);
      h && !seen.has(h) && seen.size < 4096;
      h = next(h, 2)
    ) {
      seen.add(h);
      if (matches(h, app)) found.push(h);
    }
    return found;
  }
  function select(app) {
    return choose(matchingWindows(app), active());
  }
  const ops = {
    key(hwnd) {
      try {
        return String(koffi.address(hwnd));
      } catch {
        return String(hwnd);
      }
    },
    listByExe(exeName) {
      const want = String(exeName || "").toLowerCase();
      const out = [];
      const seen = new Set();
      for (
        let h = top(null);
        h && !seen.has(h) && seen.size < 4096;
        h = next(h, 2)
      ) {
        seen.add(h);
        if (!h || !visible(h) || next(h, 4)) continue;
        const buf = Buffer.alloc(512);
        const cls = buf.toString("utf16le", 0, 2 * name(h, buf, 256));
        if (cls !== "Chrome_WidgetWin_1") continue;
        const exe = identify(h)?.id?.toLowerCase();
        if (want && exe !== want) continue;
        const tbuf = Buffer.alloc(1024);
        const title = tbuf.toString("utf16le", 0, 2 * text(h, tbuf, 512));
        out.push({ hwnd: h, key: ops.key(h), title });
      }
      return out;
    },
    async placeWindow(hwnd, box) {
      if (!hwnd) return false;
      if (iconic(hwnd) || zoomed(hwnd)) {
        show(hwnd, 9);
        await wait(140);
      }
      const b = invisibleBorder(hwnd);
      return !!place(
        hwnd,
        null,
        box.x - b.l,
        box.y - b.t,
        box.width + b.l + b.r,
        box.height + b.t + b.b,
        0x0044, // SWP_NOZORDER | SWP_SHOWWINDOW
      );
    },
  };
  const run = (app, op, area, background = false) => {
    if (background) {
      const front = active();
      const candidates = matchingWindows(app);
      const h = candidates[0];
      if (!front || candidates.length !== 1 || front === h)
        throw Error("Choose one uniquely named background app.");
      const boundPid = pid(h);
      return (check) =>
        backgroundWindow(
          op,
          {
            valid: () =>
              boundPid &&
              pid(h) === boundPid &&
              active() === front &&
              matches(h, app),
            minimized: () => !!iconic(h),
            maximized: () => !!zoomed(h),
            minimize: () => show(h, 7),
            work: () => area,
            read: () => readRect(dwmRect, h, 9) || readRect(rect, h),
            place: (box) => {
              const b = invisibleBorder(h);
              return place(
                h,
                null,
                box.x - b.l,
                box.y - b.t,
                box.width + b.l + b.r,
                box.height + b.t + b.b,
                0x0014,
              );
            },
          },
          check,
        );
    }
    const h = select(app);
    return async (check) => {
      await check();
      if (!matches(h, app) || select(app) !== h)
        throw Error("Window changed. Try again.");
      if (op === "close_window") {
        // SC_CLOSE respects the application's own unsaved-work prompt.
        if (!post(h, 0x112, 0xf060, 0))
          throw Error("Windows blocked the close request.");
        await wait(350);
        return matches(h, app)
          ? "Close requested. Check for a save prompt."
          : "Window closed";
      }
      const cmd = { minimize_window: 6, maximize_window: 3, restore_window: 9 }[
        op
      ];
      if (cmd) {
        if (cmd === 3 && iconic(h)) {
          show(h, 9);
          await wait(180);
        }
        if (!show(h, cmd)) throw Error("Windows blocked the window change.");
        const accepted = (hwnd) =>
          matches(hwnd, app) &&
          (cmd === 6
            ? iconic(hwnd)
            : cmd === 3
              ? zoomed(hwnd)
              : !iconic(hwnd) && !zoomed(hwnd));
        let settled = false;
        for (let i = 0; i < 6; i++) {
          await wait(i === 0 ? 150 : 90);
          if (accepted(h)) {
            settled = true;
            break;
          }
        }
        if (!settled)
          throw Error("The app did not accept the requested window state.");
        return (
          "Window " + { 6: "minimized", 3: "maximized", 9: "restored" }[cmd]
        );
      }
      if (op === "pin_window" || op === "unpin_window") {
        const topmost = op === "pin_window" ? -1 : -2;
        if (!pinPos(h, topmost, 0, 0, 0, 0, 0x0013))
          throw Error("Windows blocked pinning this window.");
        return op === "pin_window"
          ? "Window pinned on top"
          : "Window unpinned";
      }
      if (iconic(h) || zoomed(h)) {
        show(h, 9);
        await wait(260);
      }
      const box = placement(op, area);
      const b = invisibleBorder(h);
      const target = {
        x: box.x - b.l,
        y: box.y - b.t,
        width: box.width + b.l + b.r,
        height: box.height + b.t + b.b,
      };
      const start = readRect(rect, h);
      if (!start) throw Error("Cannot read window bounds.");
      const then = performance.now();
      for (;;) {
        await check();
        if (!matches(h, app)) throw Error("Window changed while moving.");
        const t = Math.min(1, (performance.now() - then) / 240);
        const v = t * t * (3 - 2 * t);
        const n = (k) => Math.round(start[k] + (target[k] - start[k]) * v);
        if (!place(h, null, n("x"), n("y"), n("width"), n("height"), 0x0014))
          throw Error("Windows blocked resizing.");
        if (t === 1) break;
        await wait(16);
      }
      const after = readRect(dwmRect, h, 9) || readRect(rect, h);
      if (
        !after ||
        Math.abs(after.x - box.x) > 16 ||
        Math.abs(after.right - (box.x + box.width)) > 16
      )
        throw Error("The app limits how far it can resize.");
      return (
        {
          snap_left: "Window on the left",
          snap_right: "Window on the right",
          snap_top_left: "Window in the top left",
          snap_top_right: "Window in the top right",
          snap_bottom_left: "Window in the bottom left",
          snap_bottom_right: "Window in the bottom right",
          snap_left_third: "Window in the left third",
          snap_center_third: "Window in the center third",
          snap_right_third: "Window in the right third",
          snap_left_two_thirds: "Window in the left two thirds",
          snap_right_two_thirds: "Window in the right two thirds",
        }[op] || "Window moved"
      );
    };
  };
  run.ops = ops;
  return run;
}
let windows;
function win32WindowOps() {
  if (process.platform !== "win32") return null;
  windows ??= windowsBackend();
  return windows.ops;
}
function planWindow(
  app,
  op,
  area,
  platform = process.platform,
  background = false,
) {
  if ((!Object.hasOwn(apps, app) && platform !== "win32") || !operations.includes(op))
    throw Error("Unsupported window command");
  if (platform === "win32")
    return (windows ??= windowsBackend())(app, op, area, background);
  if (background) throw Error("Background window control requires Windows.");
  if (platform !== "darwin")
    throw Error("Window commands require Windows or macOS.");
  return async (check) => {
    const { x, y, width, height } = placement(op, area);
    const name = apps[app][1];
    const action =
      op === "close_window"
        ? 'click (first button of w whose subrole is "AXCloseButton")'
        : op === "minimize_window"
          ? 'set value of attribute "AXMinimized" of w to true'
          : op === "restore_window"
            ? 'set value of attribute "AXMinimized" of w to false'
            : `set value of attribute "AXMinimized" of w to false
       set size of w to {${width},${height}}
       set position of w to {${x},${y}}`;
    await check();
    await require("node:util")
      .promisify(require("node:child_process").execFile)(
        "/usr/bin/osascript",
        [
          "-e",
          `tell application "System Events" to tell process "${name}"
        if (count windows) is not 1 and not frontmost then error "Select one window"
        set w to window 1
        ${action}
      end tell`,
        ],
        { timeout: 4000 },
      )
      .catch(() => {
        throw Error("Select the app window and check Accessibility access.");
      });
    return "Window change requested";
  };
}
module.exports = {
  apps,
  operations,
  placement,
  backgroundWindow,
  choose,
  matchesWindow,
  planWindow,
  win32WindowOps,
  windowCommand,
};
