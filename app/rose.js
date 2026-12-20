const { BrowserWindow, ipcMain, app, shell } = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { promisify } = require("node:util"),
  { spawn, execFile } = require("node:child_process");

const {
  translateCommand,
  search,
  splitCommand,
  followUp,
} = require("./rose-commands");
const { local } = require("./commands");
const {
  hasWhistleFiles,
  verifyWhistle,
  downloadWhistle,
} = require("./whistle");
const { nativeHelperPath } = require("./controls/windows");
const wakeSpec = require("./wake.json");
const logger = require("./logger");
function speechErrorMessage(code) {
  const c = String(code || "").trim();
  if (c === "PRIVACY_POLICY")
    return "Turn on Online speech recognition in Windows Settings → Privacy & security → Speech, or click Download Offline Speech (19 MB) in Voice.";
  if (c === "NO_RECOGNIZER")
    return "Install an English Speech pack in Time & language → Speech, or click Download Offline Speech (19 MB) in Voice.";
  if (c === "MIC")
    return "Microphone unavailable or blocked. Allow microphone access in Windows Settings → Privacy & security → Microphone.";
  if (c === "MISSING_WHISTLE")
    return "Offline speech files are missing. Download Offline Speech (19 MB) in Voice.";
  return c
    ? "Windows speech failed: " + c
    : "Check microphone permission and Windows English speech settings.";
}
function parseSpeechLine(line) {
  const raw = String(line || "").trim();
  if (!raw) return null;
  if (raw.startsWith("{")) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.type === "string") return obj;
    } catch {}
  }
  if (raw === "READY") return { type: "ready", engine: "windows" };
  if (raw.startsWith("ERR ")) return { type: "error", code: raw.slice(4).trim(), message: "" };
  if (raw.startsWith("UNSURE ")) return { type: "unsure", text: raw.slice(7) };
  if (raw.startsWith("HEARD ")) return { type: "heard", text: raw.slice(6), confidence: "High" };
  if (raw.startsWith("TEXT ")) return { type: "heard", text: raw.slice(5), confidence: "High" };
  return null;
}
function chrome() {
  for (const key of ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]) {
    const root = process.env[key];
    if (!root) continue;
    const exe = path.join(
      root,
      "Google",
      "Chrome",
      "Application",
      "chrome.exe",
    );
    if (fs.existsSync(exe)) return exe;
  }
  throw Error("Chrome installation not found.");
}
// Open a page in Chrome and say where it opened. chrome() only knows the
// Windows install folders. macOS finds Chrome by name, and without Chrome the
// page opens in the default browser, as it does on Linux.
async function openPage(url, platform = process.platform) {
  if (platform === "win32") {
    await new Promise((resolve, reject) => {
      const child = spawn(chrome(), ["--new-tab", url], {
        stdio: "ignore",
        detached: true,
      });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
    return "Chrome";
  }
  if (platform === "darwin")
    try {
      await promisify(execFile)("/usr/bin/open", ["-a", "Google Chrome", url]);
      return "Chrome";
    } catch {
      // Chrome isn't installed. The default browser will do.
    }
  await shell.openExternal(url);
  return "your browser";
}
// PowerShell can't read scripts inside the app archive. They ship unpacked.
const script = (name) =>
  path
    .join(__dirname, name)
    .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
const windows = process.platform === "win32";
// The offline Freefall test needs the developer's Python environment.
const labPython = path.resolve(__dirname, "../../.rose-env/Scripts/python.exe");
function start(adapter) {
  const { nativeTheme } = require("electron");
  const themePath = path.join(app.getPath("userData"), "rose-theme.txt");
  const themes = ["system", "dark", "light"];
  try {
    const t = fs.readFileSync(themePath, "utf8");
    if (themes.includes(t)) nativeTheme.themeSource = t;
  } catch {}
  // A soft chime tells the person Rose heard them, like a smart speaker.
  const soundPath = path.join(app.getPath("userData"), "rose-sound.txt");
  let sound = true;
  try {
    sound = fs.readFileSync(soundPath, "utf8") !== "off";
  } catch {}
  const whistleDir = path.join(app.getPath("userData"), "whistle");
  let listener,
    wakeState = "off",
    quitting = false,
    // "live" or "local" while the person wants Hey Rose. An AI voice session
    // pauses the listener; it comes back when that session ends.
    wakeMode = null,
    wakePaused = "",
    wakeError = "",
    whistleReady = windows && hasWhistleFiles(whistleDir),
    whistleDownloading = false,
    whistlePercent = 0,
    whistlePromise = null,
    speechEngine = whistleReady ? "whistle" : "windows",
    idle,
    pending = false;
  if (windows) {
    verifyWhistle(whistleDir)
      .then((ok) => {
        whistleReady = ok;
        speechEngine = ok ? "whistle" : "windows";
        if (!w.isDestroyed()) notify("sync", "");
      })
      .catch(() => {});
  }
  const state = () => ({
    ...adapter.state(),
    theme: nativeTheme.themeSource,
    wake: wakeState,
    wakeMode: wakeMode || false,
    wakePaused,
    wakeError,
    whistleReady,
    whistleDownloading,
    whistlePercent,
    speechEngine,
    sound,
    // Hey Rose, dictation and spoken replies use Windows speech or offline Whistle.
    windows,
    lab: windows && fs.existsSync(labPython),
  });
  function speechSpawnArgs(dictateOnce, forceEngine = "") {
    const helper = windows ? nativeHelperPath() : null;
    if (forceEngine !== "windows" && helper && whistleReady) {
      return {
        cmd: helper,
        args: dictateOnce
          ? ["--dictate-whistle", whistleDir]
          : ["--listen-whistle", whistleDir, "Hey Rose", "Rose", ...wakeSpec.wake.slice(0, 6)],
        engine: "whistle",
        stdio: ["pipe", "pipe", "pipe"],
      };
    }
    if (!forceEngine && helper) {
      return {
        cmd: helper,
        args: [dictateOnce ? "--dictate-winrt" : "--listen-winrt"],
        engine: "winrt",
        stdio: ["pipe", "pipe", "pipe"],
      };
    }
    const { SystemRoot } = process.env;
    return {
      cmd: path.join(SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      args: ["-NoProfile", "-NonInteractive", "-File", script(dictateOnce ? "dictate.ps1" : "wake.ps1")],
      engine: "windows",
      stdio: ["ignore", "pipe", "pipe"],
    };
  }
  function ensureWhistle() {
    if (whistlePromise) return whistlePromise;
    if (!windows) return Promise.reject(Error("Offline Whistle speech is for Windows."));
    whistleDownloading = true;
    whistlePercent = 0;
    logger.info("whistle", "downloading offline speech model (19 MB)");
    notify("wake", "Setting up offline Hey Rose (19 MB)…");
    whistlePromise = downloadWhistle(whistleDir, {
      onProgress: ({ file, percent }) => {
        whistlePercent = percent;
        notify("sync", `Downloading ${file} (${percent}%)`);
      },
    })
      .then(() => {
        const prevEngine = speechEngine;
        whistleReady = true;
        speechEngine = "whistle";
        wakeError = "";
        logger.info("whistle", "offline speech ready");
        notify("sync", "Offline speech ready (Whistle 19 MB)");
        if (wakeMode && listener && prevEngine !== "whistle") {
          disableWake();
          enableWake(wakeMode === "live");
        }
        return true;
      })
      .catch((err) => {
        whistleReady = false;
        const msg = err?.message || "Offline speech download failed.";
        wakeError = msg;
        logger.warn("whistle", msg);
        notify("error", msg);
        return false;
      })
      .finally(() => {
        whistleDownloading = false;
        whistlePromise = null;
        notify("sync", "");
      });
    return whistlePromise;
  }
  let chimed = 0;
  function chime(kind = "on") {
    if (!sound || pulse.isDestroyed()) return;
    const now = Date.now();
    // Hey Rose followed by the voice session starting is one moment, one sound.
    if (kind === "on" && now - chimed < 1500) return;
    chimed = now;
    pulse.webContents.send("rose:chime", kind);
  }
  function disableWake() {
    clearTimeout(idle);
    wakeState = "off";
    wakePaused = "";
    if (listener) {
      listener.kill();
      listener = null;
    }
  }
  async function enableWake(cloud, attemptEngine = "") {
    const desired = cloud ? "live" : "local";
    wakeMode = desired;
    wakePaused = "";
    wakeError = "";
    if (windows) {
      whistleReady = await verifyWhistle(whistleDir).catch(() => false);
      if (wakeMode !== desired || w.isDestroyed()) return;
      if (!whistleReady && !attemptEngine && nativeHelperPath()) {
        const downloaded = await ensureWhistle();
        if (wakeMode !== desired || w.isDestroyed()) return;
        if (!downloaded) attemptEngine = "windows";
      }
      speechEngine = whistleReady
        ? "whistle"
        : attemptEngine || (nativeHelperPath() ? "winrt" : "windows");
    }
    const { Listener } = require("./wake");
    const session = new Listener();
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const target = speechSpawnArgs(false, attemptEngine);
    speechEngine = target.engine;
    logger.info("wake", `starting mode=${desired} engine=${target.engine}`);
    const child = (listener = spawn(target.cmd, target.args, {
      env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
      windowsHide: true,
      stdio: target.stdio,
    }));
    wakeState = "starting";
    notify(
      "wake",
      speechEngine === "whistle"
        ? "Starting offline speech (Whistle)"
        : "Starting local speech recognition",
    );
    let wakeFailure = "";
    let readySeen = false;
    const failed = async () => {
      if (listener !== child) return;
      disableWake();
      const canFallback =
        !readySeen &&
        windows &&
        wakeMode === desired &&
        (!wakeFailure ||
          ["PRIVACY_POLICY", "NO_RECOGNIZER", "COMPILE", "MISSING_WHISTLE"].includes(wakeFailure) ||
          /0x80045509|privacy|topic|recognizer/i.test(wakeFailure));
      if (canFallback && target.engine === "winrt") {
        enableWake(cloud, "windows");
        return;
      }
      if (canFallback && !whistleReady && nativeHelperPath()) {
        const downloaded = await ensureWhistle();
        if (downloaded && wakeMode === desired && !w.isDestroyed()) {
          enableWake(cloud);
          return;
        }
        if (wakeMode === desired) {
          wakeMode = null;
          adapter.setWakePref?.(false);
        }
        return;
      }
      wakeMode = null;
      adapter.setWakePref?.(false);
      wakeError = speechErrorMessage(wakeFailure);
      notify("error", wakeError);
    };
    child.stderr?.on("data", (buf) => {
      const msg = String(buf || "").trim();
      if (msg) logger.warn("wake", msg);
    });
    child.on("error", (err) => {
      logger.warn("wake", err?.message || "spawn error");
      failed();
    });
    child.on("exit", (code) => {
      if (code && listener === child)
        logger.warn("wake", "exit code=" + code + (wakeFailure ? " " + wakeFailure : ""));
      failed();
    });
    require("node:readline")
      .createInterface({ input: child.stdout })
      .on("line", async (line) => {
        if (listener !== child) return;
        const ev = parseSpeechLine(line);
        if (!ev) return;
        if (ev.type === "error") {
          wakeFailure = ev.code || ev.message || "";
          logger.warn("wake", "ERR " + wakeFailure + (ev.message ? " " + ev.message : ""));
          return;
        }
        const standby = () => {
          wakePaused = "";
          wakeState = cloud ? "armed" : "standby";
          notify(
            "wake",
            cloud ? "Say Hey Rose to start AI voice" : "Say Hey Rose to wake",
          );
        };
        if (ev.type === "ready") {
          readySeen = true;
          wakeError = "";
          if (ev.engine) speechEngine = ev.engine;
          logger.info("wake", `ready engine=${speechEngine}`);
          standby();
          return;
        }
        if (ev.type === "pause") {
          wakePaused = ev.reason || "paused";
          logger.info("wake", `paused reason=${wakePaused}`);
          const labels = {
            muted: "Wake paused · Mic is muted",
            locked: "Wake paused · PC locked or away",
            fullscreen: "Wake paused · Fullscreen app active",
          };
          notify("wake", labels[wakePaused] || "Wake paused");
          return;
        }
        if (ev.type === "resume") {
          wakePaused = "";
          standby();
          return;
        }
        // Heard without enough confidence: never run it. Stop still stops.
        if (ev.type === "unsure") {
          const doubt = session.doubt(ev.text || "");
          if (doubt === "stop") {
            chime("off");
            halt();
          } else if (doubt)
            notify("wake", "Did you say “" + doubt + "”? Say it again.");
          return;
        }
        if (ev.type !== "heard") return;
        const rich = session.hearDetailed(ev.text || "", Date.now(), {
          requirePrefix: cloud && !!adapter.state().direct,
          allowFreeform: cloud || !!adapter.state().configured,
          isLocal: (phrase) =>
            Boolean(local(phrase, "auto", process.platform) || translateCommand(phrase)),
        });
        if (!rich) return;
        const isFreeform = rich.kind === "command";
        const cmd = isFreeform ? rich.text : rich.command;
        if (cmd === "stop") {
          chime("off");
          halt();
          return;
        }
        const startLive = !isFreeform && cloud && cmd === "wake" && !!adapter.state().direct;
        clearTimeout(idle);
        if (!isFreeform && cmd === "sleep") {
          chime("off");
          generation++;
          standby();
          return;
        }
        chime("on");
        wakeState = startLive ? "armed" : "awake";
        idle = setTimeout(standby, 30000);
        if (!isFreeform && cmd === "help") {
          notify(
            "wake",
            "Try open Notepad, open Chrome, open calculator, scroll down or show numbers.",
          );
          return;
        }
        if (!isFreeform && cmd === "wake" && !startLive) {
          notify(
            "wake",
            cloud && adapter.state().configured
              ? "Listening for AI command for 30 seconds"
              : "Listening for commands for 30 seconds",
          );
          return;
        }
        if (pending || openingPage || adapter.state().active) {
          notify("wake", "Busy. Repeat when ready.");
          return;
        }
        const token = ++generation;
        pending = true;
        if (startLive) {
          disableWake();
          notify(
            "wake",
            "Starting AI voice. Wait for Listening before speaking.",
          );
        } else notify("wake", "Heard · " + cmd);
        try {
          if (!isFreeform && cmd === "youtube search") {
            disableWake();
            show();
            await new Promise((r) => setTimeout(r, 300));
            if (token === generation && !w.isDestroyed())
              dictate("YouTube par ");
            return;
          }
          if (!isFreeform && cmd === "open youtube") {
            await web(cmd);
            return;
          }
          if (w.isFocused()) w.minimize();
          await new Promise((r) => setTimeout(r, 400));
          if (
            token !== generation ||
            w.isDestroyed() ||
            adapter.state().active ||
            (!cloud && listener !== child) ||
            (startLive && !adapter.state().direct)
          )
            return;
          if (!isFreeform && startLive) {
            await adapter.dispatch("voice", "");
          } else {
            await adapter.dispatch("send", cmd);
          }
        } catch {
          notify("error", "Command interrupted");
        } finally {
          pending = false;
        }
      });
  }
  // Fit the dashboard on small or scaled screens, centered in the work area.
  const area = require("electron").screen.getPrimaryDisplay().workArea;
  const width = Math.min(1060, area.width - 48),
    height = Math.min(738, area.height - 48);
  const w = new BrowserWindow({
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    minWidth: Math.min(920, width),
    minHeight: Math.min(600, height),
    show: false,
    backgroundColor: "#090c16",
    autoHideMenuBar: true,
    title: "Rose",
    icon: path.join(__dirname, "../assets/rose.png"),
    webPreferences: {
      preload: path.join(__dirname, "rose-preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  let generation = 0,
    lab,
    openingPage = false,
    dictation,
    fade,
    speaker,
    speak = false;
  function speakReply(text) {
    if (!speak || listener || dictation || adapter.state().voice || !text)
      return;
    if (speaker) speaker.kill();
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const p = (speaker = spawn(
      path.join(SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-File", script("speak.ps1")],
      {
        env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
        windowsHide: true,
        stdio: ["pipe", "ignore", "ignore"],
      },
    ));
    p.on("error", () => notify("error", "Speech unavailable"));
    p.on("exit", (code) => {
      if (speaker === p) {
        speaker = null;
        if (code) notify("error", "Windows speech could not play");
      }
    });
    p.stdin.on("error", () => {});
    p.stdin.end(String(text).slice(0, 450));
  }
  const pulse = new BrowserWindow({
    width: 340,
    height: 84,
    show: false,
    frame: false,
    transparent: true,
    focusable: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "pulse-preload.js"),
      // The chime plays without a click, even while the card is hidden.
      autoplayPolicy: "no-user-gesture-required",
      backgroundThrottling: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  pulse.setIgnoreMouseEvents(true);
  pulse.setContentProtection(true);
  pulse.loadFile(path.join(__dirname, "pulse.html"));
  w.on("restore", () => pulse.isDestroyed() || pulse.hide());
  const notify = (kind, text = "") => {
    if (kind === "voice") disableWake();
    if (kind === "voice") chime("on");
    if (kind === "mute" || kind === "unmute") chime(kind);
    if (kind === "ended" || (kind === "stop" && wakeMode && !listener && !adapter.state().voice)) {
      if (kind === "ended") chime("off");
      // Hands-free: resume Hey Rose listening once an AI voice turn ends or resets.
      if (wakeMode && !listener && !w.isDestroyed())
        setTimeout(() => {
          if (
            wakeMode &&
            !listener &&
            !w.isDestroyed() &&
            !adapter.state().voice
          )
            enableWake(wakeMode === "live");
        }, 900);
    }
    if (!w.isDestroyed())
      w.webContents.send("rose:event", { kind, text, ...state() });
    if (["wake", "error"].includes(kind) || (kind === "sync" && text.includes("speech")))
      adapter.onWakeChange?.();
    if (pulse.isDestroyed() || w.isDestroyed()) return;
    if (kind === "stop") {
      pulse.hide();
      return;
    }
    if (
      !w.isFocused() &&
      [
        "voice",
        "heard",
        "missed",
        "wake",
        "error",
        "step",
        "busy",
        "done",
        "review",
        "notice",
        "reply",
        "paused",
      ].includes(kind)
    ) {
      const a = require("electron").screen.getPrimaryDisplay().workArea;
      const [width, height] = pulse.getSize();
      pulse.setPosition(a.x + a.width - width - 8, a.y + a.height - height - 8);
      pulse.webContents.send("rose:pulse", { kind, text });
      pulse.showInactive();
      clearTimeout(fade);
      // A question or a pause stays until the next event; news fades.
      const keep = ["review", "paused", "notice", "error"].includes(kind);
      fade = setTimeout(
        () => {
          if (pulse.isDestroyed()) return;
          pulse.webContents.send("rose:pulse", null);
          fade = setTimeout(() => pulse.isDestroyed() || pulse.hide(), 260);
        },
        keep ? 9000 : kind === "voice" || kind === "wake" ? 4200 : 3200,
      );
    }
  };
  function halt(persist = true) {
    wakeMode = null;
    if (persist) adapter.setWakePref?.(false);
    expires = 0;
    disableWake();
    generation++;
    if (speaker) {
      speaker.kill();
      speaker = null;
    }
    if (dictation) {
      dictation.kill();
      dictation = null;
    }
    if (lab) {
      lab.kill();
      lab = null;
    }
    adapter.stop();
    notify("stop", "Session stopped");
  }
  function dictate(prefix = "") {
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const target = speechSpawnArgs(true);
    const p = (dictation = spawn(target.cmd, target.args, {
      env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
      windowsHide: true,
      stdio: target.stdio,
    }));
    notify(
      "dictating",
      target.engine === "whistle"
        ? "Starting offline speech (Whistle) • English"
        : "Starting Windows speech • English",
    );
    let dictateFailure = "";
    p.stderr?.on("data", (buf) => {
      const msg = String(buf || "").trim();
      if (msg) logger.warn("dictate", msg);
    });
    const resumeToken = generation;
    async function end(text) {
      if (dictation !== p) return;
      dictation = null;
      p.kill();
      if (prefix) {
        if (text?.trim()) await web(prefix + text.trim().slice(0, 300));
        else
          notify(
            "error",
            dictateFailure
              ? speechErrorMessage(dictateFailure)
              : "I missed the search. Say YouTube search again.",
          );
        if (
          !w.isDestroyed() &&
          !listener &&
          !adapter.state().active &&
          resumeToken === generation
        )
          enableWake(wakeMode === "live");
        return;
      }
      if (text)
        w.webContents.send(
          "rose:transcript",
          prefix + text.slice(0, prefix ? 300 : 1500),
        );
      notify(
        text ? "dictated" : "error",
        text
          ? "Voice draft ready • review and send"
          : dictateFailure
            ? speechErrorMessage(dictateFailure)
            : "No speech detected. Check your Windows microphone.",
      );
    }
    require("node:readline")
      .createInterface({ input: p.stdout })
      .on("line", (s) => {
        if (dictation !== p) return;
        const ev = parseSpeechLine(s);
        if (!ev) return;
        if (ev.type === "error") {
          dictateFailure = ev.code || ev.message || "";
          logger.warn("dictate", "ERR " + dictateFailure);
          return;
        }
        if (ev.type === "ready" && prefix)
          notify("dictating", "What should I search for on YouTube?");
        else if (ev.type === "ready")
          notify("dictating", "Listening locally • one English command");
        if (ev.type === "heard" && ev.text) end(ev.text);
      });
    p.on("exit", () => end());
    p.on("error", () => end());
    setTimeout(() => end(), 20000).unref();
  }
  function show() {
    if (!w.isDestroyed()) {
      w.restore();
      w.show();
      w.focus();
    }
  }
  function demo() {
    const env = {
      SystemRoot: process.env.SystemRoot,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      APPDATA: process.env.APPDATA,
      USERPROFILE: process.env.USERPROFILE,
      PATH: process.env.PATH,
      TEMP: process.env.TEMP,
    };
    const child = (lab = spawn(
      labPython,
      ["-B", path.join(__dirname, "lab.py")],
      { env, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    ));
    notify("lab", "Freefall • starting offline test");
    require("node:readline")
      .createInterface({ input: child.stdout })
      .on("line", (s) => {
        if (lab === child && s.length < 120) notify("lab", s);
      });
    child.on("error", () => {
      if (lab === child) {
        lab = null;
        notify("error", "Freefall environment unavailable");
      }
    });
    child.on("exit", (code) => {
      if (lab === child) {
        lab = null;
        notify(
          code ? "error" : "done",
          code ? "Freefall test failed" : "Offline test completed",
        );
      }
    });
  }
  let lastSite,
    expires = 0;
  async function web(text, chained = false) {
    const dest = search(text, Date.now() < expires ? lastSite : undefined);
    if (!dest) return false;
    if (openingPage || adapter.state().active) {
      notify("error", "Finish the current task first.");
      return "blocked";
    }
    if (!chained) adapter.dropChain?.();
    if (dest === "query") {
      show();
      w.webContents.send(
        "rose:transcript",
        /google/i.test(text) ? "Google par " : "YouTube par ",
      );
      notify(
        "error",
        "Enter your search after the site name, then press Send.",
      );
      return "blocked";
    }
    const id = generation;
    openingPage = true;
    adapter.webCommand?.();
    try {
      // The site is open already: use that tab instead of a new one.
      const reused = await adapter.reusePage?.(dest);
      if (id !== generation) return "blocked";
      const where = reused ? "the tab that was open" : await openPage(dest);
      if (id === generation) {
        adapter.opened?.(dest, where);
        lastSite = dest.startsWith("https://www.youtube.com/")
          ? "youtube"
          : "google";
        expires = Date.now() + 120000;
        notify("done", "Opened " + lastSite + " in " + where);
        return "opened";
      }
    } catch {
      if (id === generation)
        notify("error", "Browser action interrupted. Check the active window.");
    } finally {
      openingPage = false;
    }
    return "blocked";
  }
  ipcMain.handle("rose:action", async (e, op, data) => {
    if (
      w.isDestroyed() ||
      e.sender !== w.webContents ||
      e.senderFrame !== w.webContents.mainFrame
    )
      return;
    if (op === "state") return state();
    if (
      [
        "chooseFile",
        "showFile",
        "forgetFile",
        "routine",
        "spaceShortcuts",
        "shareDesktop",
      ].includes(op)
    ) {
      if (!w.isFocused() || adapter.state().active || occupied())
        return "Stop the current task first.";
      await adapter.taskSetting(op, data, w);
      return state();
    }
    if (op === "scan" || op === "install" || op === "daily") {
      if (op === "daily" && typeof data === "boolean") adapter.daily(data);
      if (op === "scan") await adapter.scan();
      if (op === "install" && typeof data === "string")
        await adapter.install(data);
      return state();
    }
    if (op === "theme" && themes.includes(data)) {
      nativeTheme.themeSource = data;
      fs.writeFileSync(themePath, data);
      return state();
    }
    if (op === "sound") {
      sound = data === true;
      fs.writeFileSync(soundPath, sound ? "on" : "off");
      if (sound) {
        chimed = 0;
        chime("on");
      }
      return state();
    }
    if (op === "liveReplies" && typeof data === "boolean" && w.isFocused()) {
      adapter.liveReplies?.(data);
      return state();
    }
    if (op === "speak") {
      speak = data === true;
      if (!speak && speaker) {
        speaker.kill();
        speaker = null;
      }
      notify(
        "note",
        speak ? "Spoken replies enabled for text tasks" : "Replies muted",
      );
      return;
    }
    if (
      op === "stop" ||
      (op === "send" &&
        typeof data === "string" &&
        /^(stop|ruko|रुको)$/i.test(data.trim()))
    )
      return halt();
    if (op === "quit") return app.quit();
    if (
      op === "send" &&
      typeof data === "string" &&
      data.length <= 1500 &&
      adapter.queueFollowUp?.(data)
    )
      return;
    if (op === "download-whistle") {
      if (!windows) return "Offline Whistle speech is for Windows.";
      ensureWhistle();
      return state();
    }
    if (op === "wake") {
      if (listener || wakeMode) {
        halt();
        return state();
      }
      if (openingPage || lab || dictation || pending)
        return "Stop the current task first.";
      const cloud = data === "live";
      if (cloud && !adapter.state().configured)
        return "Connect an AI provider first, or choose Local commands.";
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      adapter.setWakePref?.(cloud ? "live" : "local");
      enableWake(cloud);
      return state();
    }
    if (openingPage || lab || dictation || pending || adapter.state().active)
      return "Stop the current task first.";
    if (listener && op !== "bar") {
      if (!["stop", "send"].includes(op)) {
        disableWake();
        notify("sync", "Wake listening paused");
      }
    }
    if (op === "voice-settings") {
      await adapter.panel("voice");
      return;
    }
    if (op === "dictate" || op === "voice") {
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      if (op === "dictate" || !adapter.state().direct) {
        dictate();
        return;
      }
    }
    if (op === "demo") {
      demo();
      return;
    }
    if (op === "logs") {
      const logger = require("./logger");
      const dir =
        logger.dir() ||
        logger.init(path.join(app.getPath("userData"), "logs"));
      if (dir) await require("electron").shell.openPath(dir);
      return;
    }
    if (op === "set-lock" && data && typeof data === "object") {
      adapter.setLock?.(data.privateApp || "", data.excludeApps || "");
      notify("sync", data.privateApp ? "Locked to " + data.privateApp : "Privacy lock updated");
      return;
    }
    if (op === "note-add" && data && typeof data === "object") {
      try {
        adapter.note?.("add", data.appName, data.note);
        notify("sync", "Saved note for " + data.appName);
      } catch (err) {
        return err.message;
      }
      return;
    }
    if (op === "note-remove" && typeof data === "string") {
      adapter.note?.("remove", data);
      notify("sync", "Removed notes for " + data);
      return;
    }
    if (
      !["bar", "voice", "ai", "main", "ask", "send", "key", "server"].includes(
        op,
      )
    )
      return;
    const id = ++generation;
    const text = op === "send" && typeof data === "string" ? data.trim() : "";
    if (op === "send" && (!text || text.length > 1500))
      return "Use a command up to 1,500 characters.";
    if (op === "send" && (await web(text))) return;
    if (["main", "ai", "ask", "key", "server"].includes(op)) {
      await adapter.panel(op);
      return;
    }
    notify(
      "route",
      op === "bar"
        ? "Floating controls opened"
        : op === "voice"
          ? "Voice requested"
          : "Command submitted",
    );
    // Keep foreground permission until Windows has activated the chosen app.
    // Minimizing first can hand the keyboard to an unrelated window.
    if (op === "send" && adapter.directOpen?.(text)) {
      await adapter.dispatch(op, text);
      return;
    }
    w.minimize();
    await new Promise((r) => setTimeout(r, 360));
    if (id === generation && !w.isDestroyed()) await adapter.dispatch(op, text);
  });
  app.on("before-quit", () => {
    quitting = true;
  });
  w.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      w.hide();
    }
  });
  w.once("closed", () => {
    disableWake();
    if (speaker) speaker.kill();
    if (dictation) dictation.kill();
    if (lab) lab.kill();
    clearTimeout(fade);
    app.quit();
  });
  w.once("ready-to-show", () => {
    if (!adapter.hidden) show();
    notify("ready", "Windows controller ready");
  });
  w.loadFile(path.join(__dirname, "rose.html"));
  const occupied = () =>
    !!(openingPage || lab || dictation || pending || speaker);
  return {
    notify,
    show,
    speakReply,
    web,
    window: w,
    occupied,
    acknowledge: () => chime("complete"),
    wakeStatus: () => ({
      wake: wakeState,
      wakeMode: wakeMode || false,
      wakePaused,
      wakeError,
      whistleReady,
      whistleDownloading,
      whistlePercent,
      speechEngine,
    }),
    setWake: (mode) => {
      if (!windows) return;
      if (mode !== "local" && mode !== "live") {
        if (listener || wakeMode) halt(false);
        return;
      }
      const cloud = mode === "live" && !!adapter.state().configured;
      if (wakeMode === (cloud ? "live" : "local") && (listener || whistleDownloading))
        return;
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      enableWake(cloud);
    },
  };
}
module.exports = {
  start,
  translateCommand,
  search,
  splitCommand,
  followUp,
  chrome,
};
