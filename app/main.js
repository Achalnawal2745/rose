const {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  Notification,
  ipcMain,
  screen,
  desktopCapturer,
  session,
  systemPreferences,
  safeStorage,
  clipboard,
  ClipboardItem,
  nativeImage,
  shell,
  powerSaveBlocker,
} = require("electron");
// The request must survive failed session detection. Exit before registering
// provider handlers or loading saved auto-listen preferences on any fallback.
const waylandOnly = process.env.OPENSKY_WAYLAND_LOCAL === "1";
const linux = process.platform === "linux";
const driver = linux ? require("./linux").linux() : require("./native");
const { wayland } = driver;
if (waylandOnly && !wayland) {
  console.error(
    "OPENSKY_WAYLAND_LOCAL requires a niri or Sway Wayland session.",
  );
  return app.exit(1);
}
app.commandLine?.appendSwitch("disable-renderer-backgrounding");

const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const {
  languageCatalog,
  languageCode,
  languageInstructions,
  nothingToAdd,
  whisperLanguage,
} = require("./languages");
const {
  LocalCommands,
  overlayActions,
  folders,
  programs,
  validate,
  local,
} = require("./commands");
const {
  windowsApps,
  openWindowsApp,
  hasStartApp,
  isOnScreenKeyboardExe,
} = require("./windows-apps");
const { runTileCommand } = require("./tile");
const Live = require("./realtime");
const { Gemini } = require("./gemini");
const LocalVision = require("./local-vision");
const MiniCPM = require("./minicpm");
const { Vercel, CustomGateway, gatewayModels } = require("./vercel");
const { DeepSeek, deepseekModels } = require("./deepseek");
const {
  ready,
  discover,
  transcribe,
  endpoint,
  usePackagedWhisper,
  WhisperUnavailable,
} = require("./local-services");
const { WhisperServer } = require("./whisper");
const { Subscription, Server } = require("./codex");
const { OpenRouter, OpenRouterText, catalog } = require("./openrouter");
const { OpenAI, Google } = require("./openai");
const { TrustedRouter, trustedRouterModels } = require("./trustedrouter");
const { AIMLAPI, aimlapiModels } = require("./aimlapi");
const appNotes = require("./app-notes");
const windowsControls = require("./controls/windows");
const logger = require("./logger");
const { redact } = require("./redact");
const { terminals } = require("./controls/cost");
const { QuickTools } = require("./quick-tools");

function syncAppLock() {
  windowsControls.setLock?.({
    privateApp: config.privateApp || "",
    excludeApps: config.excludeApps || [],
  });
}

function appAllowed() {
  if (!config.privateApp && !config.excludeApps?.length) return true;
  const front = frontApp();
  const key = appNotes.appKey(front?.name || front?.id || "");
  if (config.privateApp) {
    const lock = appNotes.appKey(config.privateApp);
    if (lock && key !== lock)
      throw Error("Paused · Locked to " + config.privateApp + ".");
  }
  if (config.excludeApps?.length && key) {
    const excluded = config.excludeApps.some(
      (name) => appNotes.appKey(name) === key,
    );
    if (excluded)
      throw Error("Paused · This app is excluded in Privacy settings.");
  }
  return true;
}
const {
  takeProviderEnvironment,
  availableKey,
  modelSettings,
  credentials,
  readKey,
  saveConfig,
  sharesControls,
  codexModels,
  liveModels,
  slots,
  reviewLevel,
  askLess,
  listensOnOpen,
} = require("./providers");
const { setOption } = require("./options");
const { checkKey, inspectServer } = require("./connections");
const { trouble, unanswered, unsure } = require("./trouble");
const { serviceName, isLive } = require("./ai");
const { Hotkey, labels } = require("./hotkey");
const { watchDoubleSpace } = require("./double-space");
const { useConnectorFolder, installConnector } = require("./connector");
const codex = require("./codex");
const { OnDevice } = require("./on-device");
const { Setup } = require("./setup-window");
const { Presence } = require("./presence");
const { normalizeBaseUrl } = require("./gateway-url");
const { Updates } = require("./updates");
const { permissions, requestMicrophone, OldAccess } = require("./permissions");
const {
  compact,
  dockStrip,
  nearTopCenter,
  BarBounds,
  onlyRoom,
} = require("./bar-bounds");
const { cleanUrl } = require("./url-clean");
const {
  Visibility,
  everywhere,
  letGo,
  mail,
  onTop,
  watchActiveWindow,
} = require("./visibility");
const { Pointer, Unseen } = require("./pointer");
const {
  Guard,
  Changed,
  needsReview,
  missedClick,
  needsFocus,
} = require("./controls/guard");
const { humanPath, settleBeforeClick, wheelPath } = require("./motion");
const { Answer } = require("./controls/answer");
const {
  frontApp,
  frontTitle,
  frontWindow,
  keepFront,
  settledWindow,
} = require("./controls/front");
const { checkOpened } = require("./open-check");
const { Desktop } = require("./desktop-state");
const { Journal } = require("./journal");
// Rose's own windows are never in the list.
const ownNames = () =>
  [
    process.execPath && path.basename(process.execPath),
    app.getName?.(),
    "app.rose.desktop",
  ].filter(Boolean);
let openWindows;
const desktop = () =>
(openWindows ??= new Desktop({
  platform: process.platform,
  self: ownNames(),
}));
const journal = new Journal();
function rememberAction(text) {
  if (config.shareDesktop === true) journal.add(text);
}
const { operations, planWindow } = require("./window-control");
const { TaskFiles, windowsChooser, gmailURL } = require("./task-files");
const taskFiles = new TaskFiles((name) => app.getPath(name));
const calculator = require("./calculator");
const { Numbers, numberCommand } = require("./controls/numbers");
const { platformAccess } = require("./controls/platform");
const { pointTarget } = require("./controls/map");
const { closeLabelWorker } = require("./pointing");
const { romanize } = require("./hinglish");
const { isWorkflow, managesWorkflows, workflow } = require("./workflows");
const {
  approve,
  patchMatches,
  smallChange,
  reviewing,
  reviewCount,
} = require("./controls/review");
const { followSystemProxy, followProxy } = require("./proxy");
const { paste } = require("./paste");
const { saveFile } = require("./save-file");
const { scrollCheck } = require("./controls/outcome");
const { compositorDetail } = require("./controls/detail");
const { validRegion } = require("./zoom");
const { computerCheck, desktopCommand } = require("./diagnostics");
const { portalDisplay, portalSource } = require("./gnome");
const { createShare, WorkScreen } = require("./share");
const { Login, LOGIN_FLAG } = require("./login");
const {
  pointerMode,
  movedDuringAction,
  watchSettling,
  alignWindowsPointer,
  foreground,
  typeWindowsText,
  macText,
  displayMoved,
} = require("./input-guard");
const { language, translate } = require("./i18n");
let locale = "en";
const tr = (text, values) =>
  translate(locale, text, values).replaceAll("Rose", "Rose");
const rose = require("./rose");
let hub;
let visibility, toBar;
const provider = () =>
  config.provider || availableKey(config, providerEnv) || "chatgpt";
let auth;
let chatAudioModels;
function rememberModels(models) {
  chatAudioModels = models.filter((m) => m.audio).map((m) => m.id);
  return models;
}
async function account(login) {
  auth?.close("Sign-in cancelled.");
  const client = (auth = new Server());
  try {
    const list = async () =>
      rememberModels(codexModels((await client.request("model/list")).data));
    if (await client.account()) return await list();
    if (!login) return [];
    const { authUrl, loginId } = await client.request("account/login/start", {
      type: "chatgpt",
    });
    const url = new URL(authUrl);
    if (url.origin !== "https://auth.openai.com")
      throw Error("Unexpected sign-in location.");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("Sign-in timed out. Try again.")),
        180000,
      );
      client.onError = (message) => {
        clearTimeout(timer);
        reject(Error(message));
      };
      client.onEvent = ({ method, params }) => {
        if (method !== "account/login/completed" || params.loginId !== loginId)
          return;
        clearTimeout(timer);
        if (params.success) resolve(true);
        else reject(Error("Sign-in was cancelled."));
      };
      shell.openExternal(authUrl).catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
    return await list();
  } finally {
    client.close();
    if (auth === client) auth = null;
  }
}
const localOnlyMessage = "Try scroll, screenshot, open or label.";
const movedTargetNote = "The target moved. No further input was sent.";
function setupHandler(name, fn) {
  if (!waylandOnly) ipcMain.handle(name, fn);
}
const shortcuts = new LocalCommands();
// Keep overlay bounds and input transparency under XWayland. Hyprland handles
// actual input and capture, including native Wayland clients.
// GNOME does the same through its desktop portal.
const compositor = Boolean(driver.hypr || driver.gnome);
if (compositor) app.commandLine.appendSwitch("ozone-platform", "x11");
// Electron selects Wayland or X11 before running this file. Let the GNOME
// relaunch pass the original environment to Rose itself, once.
const relaunch =
  driver.gnome &&
  !process.argv.includes("--stop") &&
  !process.argv.some((arg) => arg.startsWith("--ozone-platform="));
const providerEnv = relaunch ? {} : takeProviderEnvironment(process.env);
const mac = process.platform === "darwin";
let bar,
  overlay,
  presence,
  setup,
  hotkey,
  onDevice,
  live,
  voice = false,
  awaitingMic = false,
  // When the microphone was muted, or 0. Muted, nothing said leaves Rose.
  muted = 0,
  busy = false,
  waiting = false,
  epoch = 0,
  previous,
  escapeTime = 0,
  escapeTimer,
  idleTimer,
  clearMarks,
  stopActiveWatch;
// A custom port means someone runs their own speech server.
let whisper = null;
const packagedPrograms = (name) =>
  app.isPackaged
    ? path.join(process.resourcesPath, name)
    : path.join(
      __dirname,
      "../vendor",
      name,
      (mac ? "mac" : "win") + "-" + process.arch,
    );
function packagedWhisper() {
  if (linux || process.env.OPENSKY_WHISPER_PORT) return;
  const server = new WhisperServer(packagedPrograms("whisper"));
  server.incomplete = !server.available();
  // From source, people may not have built it. An installed app always has it.
  if (server.incomplete && !app.isPackaged) return;
  whisper = server;
  usePackagedWhisper(server);
}
let config = {},
  configPath,
  shortcut,
  barReady = false,
  startedAtLogin = false,
  stopSpaceWatch;
const ui = (name, data) => {
  if (hub) {
    if (name === "busy" && !data) hub.notify("sync");
    if (name === "busy" && data) hub.notify("busy", "Processing request");
    if (name === "review" && data)
      hub.notify("review", "Waiting for your approval");
    if (name === "reset") hub.notify("stop", "Desktop controls stopped");
    if (name === "prefs") hub.notify("prefs");
    // The dashboard plays the mute and unmute sounds.
    if (name === "muted")
      hub.notify(
        data ? "mute" : "unmute",
        data ? "Microphone muted" : "Microphone on",
      );
    if (name === "end")
      hub.notify(
        data.kind,
        {
          done: "Task complete",
          reply: "Response received",
          notice: "Check the floating bar",
          missed: "Try again",
          paused: "Paused for review",
        }[data.kind] || "Response available",
      );
  }
  if (!bar || bar.isDestroyed()) return;
  return toBar
    ? toBar("ui", name, data)
    : bar.webContents.send("ui", name, data);
};
// What the menu says while something happens.
let doingNow = "";
// "Notepad kholo aur usme hello likho": the parts still to do, in order.
let chain = [],
  chainTimer,
  chainId = 0,
  lastPart = "";
const status = (text) => {
  doingNow = text;
  ui("status", text);
};
// One tap on Space mutes Rose while it listens, and another unmutes it. The
// microphone stays open, so unmuting is instant, but what it hears goes
// nowhere: not to the AI or the question's answer.
function setMuted(on) {
  if (on && !voice) return;
  if (on === !!muted) return;
  muted = on ? performance.now() : 0;
  ui("muted", on);
}
// Rose's own key presses reach the same keyboard state as the person's. A
// Space that Rose sends (to pause a video, say) mustn't mute or stop it.
let ownKeysUntil = 0;
async function ownKeys(send) {
  ownKeysUntil = Infinity;
  try {
    return await send();
  } finally {
    ownKeysUntil = performance.now() + 700;
  }
}
// Show how a request ended: “done”, “reply”, “paused”, “missed” or “notice”.
function stepNote(text) {
  if (text) logger.info("step", text);
  hub?.notify("step", text);
}
function end(kind, data) {
  ui("end", {
    kind,
    ...(kind === "notice" ? { notice: data } : { text: data }),
  });
  // The practice in setup moves on when a request has worked.
  setup?.ended(kind);
}
// Messages reach us translated. Keep the original to tell what went wrong.
const originals = new Map();
const trace = (text, values) => {
  const out = tr(text, values);
  if (originals.size > 200) originals.clear();
  originals.set(out, text);
  return out;
};
// The request as it was typed or heard, so nobody has to repeat it.
let request = "",
  acted = false;
const paused = (message) => ({
  title: tr("Paused"),
  text: message.replace(/^[^·]+· /, ""),
  left: { label: tr("Stop"), act: "dismiss" },
  right: { label: tr("Carry on"), act: "carry" },
});
function problem(message) {
  const safeMessage = redact(message);
  const original = redact(originals.get(message) || safeMessage);
  logger.error("problem", original);
  if (original === "Action cancelled") {
    if (!answered || answered.why === "stop") return;
    return end("notice", unanswered(answered.why, answered.effect, tr));
  }
  if (original === "Paused · You took control")
    return end("paused", tr("Paused. You took over."));
  // There is nothing to carry on, set up or switch to in local-only mode.
  if (waylandOnly)
    return end("notice", {
      title: tr(
        original.startsWith("Paused · ") ? "Paused" : "That didn’t work",
      ),
      text: original.startsWith("Paused · ")
        ? tr(safeMessage).replace(/^[^·]+· /, "")
        : tr(safeMessage),
      right: { label: tr("OK"), act: "dismiss" },
    });
  if (original.startsWith("Paused · ") || original === "Cancelled")
    return end("notice", paused(tr(safeMessage)));
  end(
    "notice",
    trouble(safeMessage, {
      original,
      connection: provider(),
      platform: process.platform,
      tr,
    }),
  );
}
const primary = () => screen.getPrimaryDisplay();
const workScreen = new WorkScreen(screen);
const multiple = () => !linux && workScreen.all().length > 1;
// On GNOME the person picks which display to share.
const shared = () => {
  if (!driver.gnome) return workScreen.display();
  const display = portalDisplay(screen.getAllDisplays(), driver.portal.bounds);
  if (!display) throw Error("Can't verify the display selected in GNOME.");
  return display;
};
const apiKey = () => readKey(provider(), config, safeStorage, providerEnv);
const quickTools = new QuickTools({
  readClipboard: () => clipboard.readText(),
  onTimerDone: (label) => {
    try {
      new Notification({
        title: "Rose Timer",
        body: `Time’s up! (${label})`,
      }).show();
    } catch {}
    if (!busy && !voice && bar && !bar.isDestroyed())
      end("notice", {
        title: "Time’s up!",
        text: `${label} finished.`,
        left: { label: "OK", act: "dismiss" },
      });
  },
});
const guard = new Guard({
  access: platformAccess(),
  scrollChanged: scrollCheck(nativeImage),
  smallChange,
  multiple,
  longest: () => {
    const { width, height } = shared().bounds;
    return Math.max(width, height);
  },
  bounds: () => {
    if (
      compositor ||
      (mac && !systemPreferences.isTrustedAccessibilityClient(false))
    )
      return null;
    const display = shared();
    if (mac) return display.bounds;
    if (linux && display.scaleFactor !== 1) return null;
    return linux
      ? display.bounds
      : screen.dipToScreenRect(null, display.bounds);
  },
  showLabel: mark,
  read: () => media("frame"),
  front: frontApp,
  approve: async (proposal) => {
    let keyboard = false,
      clicked = false,
      touched = false;
    const spoken = await canHearAnswer(proposal.signal);
    const front = mac ? keepFront({ read: frontApp, delay }) : null;
    let allowed;
    try {
      allowed = await approve(proposal, tr, {
        locale,
        display: shared(),
        anchor:
          driver.gnome || workScreen.id != null ? undefined : layout.anchor(),
        globalKeys: !driver.gnome,
        listen: spoken ? listenForAnswer : undefined,
        onEnd: (why, question) => {
          answered = { why, question, effect: proposal.kind };
        },
        onStop: () => stop(),
        onVisible: (visible) => {
          ui("review", visible);
          visibility.review(visible);
        },
        onClick: (allow) => {
          touched = true;
          clicked = allow;
        },
        onShortcut: () => {
          keyboard = true;
        },
      });
      // Only a click in the question moves the keyboard. After a timeout the
      // person may be typing in the bar.
      // Clicking its text brings Rose forward too, whatever answers it.
      const forward = () => !bar.isFocused() && frontApp()?.pid === process.pid;
      if (front && (touched || forward())) {
        await front.restore(proposal.signal);
        // The bar couldn't hide again while it had the keyboard.
        visibility.review(false);
      }
    } finally {
      // Also when the question couldn't be shown.
      front?.stop();
    }
    if (allowed && keyboard && driver.waitForApprovalRelease)
      await waitKeys(driver.waitForApprovalRelease, {
        signal: proposal.signal,
      });
    // The click on Allow belongs to the review. Subsequent input still pauses.
    if (allowed && driver.gnome && !proposal.signal.aborted)
      await driver.reviewed();
    return allowed && (clicked ? "click" : keyboard ? "keys" : true);
  },
  clicks: () => driver.clicks?.(),
  strokes: () => driver.strokes?.(),
  inFront: frontNow,
  reviewMode,
  patchMatches: comparePatch,
});
// Rose is hands-free unless someone chose to review actions in Settings.
function reviewMode() {
  return config.reviewMode || "never";
}
// The answer to a question is always recognized on this computer. Without a
// speech server here, people click or use the keys. It never goes to an AI.
let answer, answered;
async function canHearAnswer(signal) {
  if (!voice || !whisperLanguage(config.language)) return false;
  return Promise.race([
    ready("whisper", fetch, signal).then(
      () => true,
      () => false,
    ),
    delay(600).then(() => false),
  ]);
}
function listenForAnswer({ words, answer: reply, level }) {
  const language = languageCode(config.language);
  const heard = new Answer({
    rate: live?.rate || 24000,
    words,
    level,
    answer: reply,
    transcribe: (audio, signal) =>
      transcribe(audio, fetch, signal, language, tr),
  });
  answer = heard;
  return {
    close() {
      heard.close();
      if (answer === heard) answer = null;
    },
  };
}
const numbers = new Numbers({
  guard,
  size: () => shared().bounds,
  show: (points) => mark({ action: "numbers", points }),
  hide: clearOverlay,
  click: (step) => act([step]),
  expire: () => {
    if (!busy && !voice) globalShortcut.unregister("Escape");
    if (!busy) end("note", tr("Numbers hidden."));
  },
});
let numberedEpoch;
async function navigate(command) {
  shortcuts.reset();
  if (command === "show" && voice && !live?.speech?.recognize)
    return tr("Stop live sharing before showing numbers.");
  const token = (numberedEpoch = epoch);
  try {
    if (command === "show" || Number.isInteger(command)) visibility.park();
    return tr(await numbers.run(command));
  } finally {
    if (numberedEpoch === token) numberedEpoch = undefined;
  }
}
const permissionState = () =>
  permissions(
    process.platform,
    systemPreferences,
    driver.hypr,
    undefined,
    undefined,
    driver.gnome,
  );
const login = new Login({ app });
const updates = new Updates({
  tr,
  app,
  shell,
  Notification,
  busy: () => busy || voice || reviewing() || hub?.occupied(),
  beforeRestart: () => stop(),
  // The bar asks, so the answer is one of its two buttons.
  ask: async ({ title, text, action }) => {
    await show();
    confirmUpdate?.(false);
    return new Promise((resolve) => {
      confirmUpdate = resolve;
      end("notice", {
        updateRequest: ++updateSequence,
        title,
        text,
        ...(action && { left: { label: tr("Later"), act: "dismiss" } }),
        right: action
          ? { label: action, act: "update" }
          : { label: tr("OK"), act: "dismiss" },
      });
    });
  },
  // An update is waiting, or was taken back.
  offered: () => {
    presence?.refresh();
    if (bar?.isVisible()) updates.offer ? tellNews() : ui("offer");
  },
  progress: (text, percent) => {
    updateProgress = text;
    if (percent !== undefined)
      ui("update", { title: text, text: tr("You can keep working."), percent });
    refreshSettings();
  },
});
let updateProgress = "";
updates.changed = () => hub?.notify("updates");
updates.announce = (version) => {
  if (!Notification.isSupported()) return;
  const notice = new Notification({
    title: "Rose " + version + " is available",
    body: "Open Rose to review the update.",
  });
  notice.on("click", () => hub?.show());
  notice.show();
};
function scheduleUpdates() {
  updates.schedule(config.automaticUpdates !== false, () => updates.scan(true));
}
// What the bar mentions when it has nothing else to say, one at a time. That it
// asks less since the update, that it keeps itself up to date, and then each
// update that’s waiting.
let quietOpen = false;
function tellNews() {
  if (waylandOnly || !config.onboarded || setup?.active) return;
  // They’ve read enough when setup closes. It waits for the next time.
  if (quietOpen) return void (quietOpen = false);
  if (config.asksLess === false)
    return ui("offer", {
      title: tr("Rose asks less now"),
      text: tr(
        "It checks with you only when it matters, like before paying or deleting. You can go back to approving every step.",
      ),
      seen: "asks:seen",
      left: { label: tr("Change"), act: "settings", page: "ask" },
      right: { label: tr("OK"), act: "dismiss" },
    });
  if (updates.shouldTell(config.automaticUpdates))
    return ui("offer", {
      ...(updates.installs()
        ? {
          title: tr("Rose keeps itself up to date"),
          text: tr(
            "Once a day, it gets new versions from GitHub and installs them when you quit. GitHub sees your internet address, but nothing you say or do.",
          ),
        }
        : {
          title: tr("Rose checks for updates"),
          text: tr(
            "Once a day, it asks GitHub if there’s a new version. GitHub sees your internet address, but nothing you say or do.",
          ),
        }),
      seen: "daily:on",
      left: { label: tr("Turn off"), act: "daily:off" },
      right: { label: tr("Keep on"), act: "dismiss" },
    });
  const update = updates.offer;
  if (!update) return;
  const { version } = update;
  ui("offer", {
    ...(updates.ready
      ? {
        title: tr("Rose {version} is ready", { version }),
        text: tr("It restarts in a few seconds and keeps your settings."),
        right: { label: tr("Restart"), act: "update:restart" },
      }
      : {
        title: tr("Rose {version} is available", { version }),
        text: tr("This copy can’t update itself. Download the new one."),
        right: { label: tr("View release"), act: "update:page" },
      }),
    close: "update:later",
    left: { label: tr("Later"), act: "update:later" },
  });
}
async function checkForUpdates() {
  if (hub) {
    hub.show();
    return updates.scan();
  }
  await updates.check();
}
function write(next) {
  saveFile(configPath, JSON.stringify(next));
  config = next;
}
// The text of a setting's window never decides more than that setting.
function change(name, value) {
  if (!linux && name === "workScreen") {
    workScreen.choose(value);
    // Discard the old stream, pending shares, context and any Carry on.
    stop();
    request = "";
    refreshSettings();
    return settings();
  }
  const next = setOption(config, name, value);
  if (name === "autoListen" && value && config.voice === false)
    throw Error("Turn on Voice first.");
  write(next);
  if (name === "wakeWord") hub?.setWake?.(value);
  if (name === "automaticUpdates") scheduleUpdates();
  if (name === "show") applyPresence();
  if (name === "privateApp" || name === "excludeApps") syncAppLock();
  // These shape a session, so the next request starts a new one.
  if (
    [
      "language",
      "preferences",
      "speed",
      "localVoice",
      "voice",
      "reviewMode",
      "privateApp",
      "excludeApps",
    ].includes(name)
  )
    stop();
  refreshSettings();
  return settings();
}
function settings() {
  if (waylandOnly)
    return {
      wayland: true,
      locale,
      platform: process.platform,
      language: languageCode(config.language),
      languages: languageCatalog(),
    };
  // A broken autostart path must not stop the rest of Settings from loading.
  const loginStatus = login.status();
  const connection = provider();
  return {
    version: app.getVersion(),
    packaged: app.isPackaged,
    automaticUpdates: config.automaticUpdates !== false,
    updatesItself: updates.installs(),
    updateProgress,
    provider: connection,
    configured: configured(),
    chatAudioModels,
    model: modelSettings(config, providerEnv)[connection] || chosen,
    models: modelSettings(config, providerEnv),
    locale,
    credentials: credentials(config, providerEnv),
    customBaseUrl: config.customBaseUrl || "",
    // Who turns speech into text: this computer or the AI itself.
    hears: hearsDirectly() ? "ai" : "here",
    language: languageCode(config.language),
    languages: languageCatalog(),
    preferences: config.preferences || "",
    slow: !!config.slow,
    privateApp: config.privateApp || "",
    excludeApps: config.excludeApps || [],
    reviewMode: reviewMode(),
    shareControls: sharesControls(config, provider()),
    // Only these desktops can name their buttons.
    controlNames: !driver.hypr && !driver.gnome,
    pointerMode: pointerMode(config.pointerMode),
    speed: config.speed || "",
    shortcut,
    shortcutKeys: labels(shortcut),
    shortcutFixed: !!driver.gnome,
    show: config.show || "both",
    screens: linux ? [] : workScreen.options(),
    startAtLogin: loginStatus.enabled,
    startAtLoginAvailable: loginStatus.available,
    startAtLoginError: loginStatus.error,
    startedAtLogin,
    voice: config.voice !== false,
    autoListen: listensOnOpen(config, {
      voiceHere: !!whisper,
      direct: hearsDirectly(),
    }),
    packagedVoice: !!whisper,
    wakeWord: config.wakeWord || false,
    wakeStatus: hub?.wakeStatus?.() || null,
    onboarded: !!config.onboarded,
    setupStep: config.setupStep || "",
    platform: process.platform,
    hypr: !!driver.hypr,
    gnome: !!driver.gnome,
    permissions: permissionState(),
  };
}
function hearsDirectly() {
  const id = provider();
  return (
    isLive(id) ||
    (id === "openrouter" && !!config.routerAudio) ||
    (id === "chatgpt" && !config.localVoice)
  );
}
function refreshSettings() {
  if (waylandOnly) return;
  const data = settings();
  ui("prefs", data);
  setup?.send("prefs", data);
}
// Handlers answer only Rose's own bar and setup window, never a frame
// inside them.
const ours = (event) =>
  setup?.owns(event) ||
  (bar &&
    !bar.isDestroyed() &&
    event.sender === bar.webContents &&
    event.senderFrame === bar.webContents.mainFrame);
function handle(name, fn) {
  setupHandler(name, (event, ...args) => {
    if (!ours(event)) throw Error("Unknown window.");
    return fn(...args);
  });
}
handle("set", change);
handle("account", (login) => account(login === true));
handle("checkUpdates", checkForUpdates);
handle("startAtLogin", (enabled) => {
  if (typeof enabled !== "boolean") throw Error("Choose on or off.");
  login.set(enabled);
  refreshSettings();
  return settings();
});
handle("openLink", (address) => {
  const url = URL.parse(address);
  if (url?.protocol !== "https:" || url.username || url.password)
    throw Error("Rose only opens secure web addresses.");
  return shell.openExternal(url.href);
});
function openSetup(step) {
  if (voice || busy) stop();
  return setup.open(step);
}
handle("openSetup", openSetup);
handle("openDashboard", () => {
  if (!hub) return false;
  hub.show();
  tuckBar();
  return true;
});
// Setup reports where it is. Once somebody reaches the practice, Rose is
// ready to use, so closing the window there doesn't start it over next time.
const onboard = (next) => ({
  ...next,
  onboarded: true,
  reviewMode: next.reviewMode || reviewMode(),
});
function remember(step) {
  const next = setOption(config, "setupStep", step);
  write(["practice", "ready"].includes(step) ? onboard(next) : next);
  presence?.refresh();
}
handle("setup", async (action, value) => {
  if (action === "begin") return setup.begin();
  if (action === "card") return setup.card;
  if (action === "helperKind") return setup.kind;
  if (action === "helper" && ["ctl", "scr"].includes(value))
    return setup.showHelper(value);
  if (action === "listen") {
    if (!whisperLanguage(config.language)) throw Error("Typing only.");
    return setup.startTrial(
      (signal) => ready("whisper", fetch, signal),
      (trialId) => {
        bar.showInactive();
        ui("listen", trialId);
      },
    );
  }
  if (action === "quiet") return setup.stopTrial();
  if (action === "showBar") return show();
  if (action === "finish") {
    const next = onboard(config);
    delete next.setupStep;
    write(next);
    setup.close();
    refreshSettings();
    // They’ve read enough for now. Mention update checks next time.
    quietOpen = true;
    return show();
  }
});
// ChatGPT's own sign-in program. People who already have one keep it.
handle("connector", async () => {
  try {
    return void codex.command();
  } catch {
    let last = 0;
    await installConnector({
      progress: (done, total) => {
        if (done < total && Date.now() - last < 150) return;
        last = Date.now();
        setup.send("connector", { done, total });
      },
    }).catch((error) => {
      throw Error(
        {
          space: "There isn’t enough free space for the ChatGPT connector.",
          changed:
            "The ChatGPT connector didn’t arrive intact, so Rose threw it away. Try again.",
        }[error.kind] ||
        "The ChatGPT connector couldn’t be downloaded. Check your internet connection.",
      );
    });
  }
});
handle("onDevice", (action) => {
  if (action === "download") onDevice.download();
  else if (action === "cancel") onDevice.cancel();
  return onDevice.state();
});
handle("shortcut", async (action, value) => {
  if (action === "record") hotkey.pause();
  else if (action === "cancel") hotkey.resume();
  else if (action === "change") {
    const result = await hotkey.change(value);
    if (result.value) {
      shortcut = result.value;
      write({ ...config, shortcut });
      refreshSettings();
    }
    return result.error ? { ...result, keys: labels(value) } : result;
  }
});
// Connect only after the service accepted the key. Until then, the AI that
// worked before stays in place. Only the latest choice can replace it.
let connectionRequest = 0;
handle("connect", async (choice) => {
  const request = ++connectionRequest;
  const { connection, model, key = "", address } = choice || {};
  if (typeof key !== "string" || typeof model !== "string")
    throw Error("Choose a model first.");
  const same = connection === provider() && config.provider;
  const prepare = () =>
    saveConfig(
      config,
      {
        ...config,
        provider: connection,
        model,
        key: key.trim(),
        baseUrl: address ?? config.customBaseUrl,
        preferences: config.preferences || "",
        reviewMode: reviewMode(),
        shareControls: same ? config.shareControls : false,
      },
      safeStorage,
      providerEnv,
    );
  // Check the form first, so a key is only ever sent to its own service.
  const original = config;
  let next = prepare();
  const secret = readKey(connection, next, safeStorage, providerEnv);
  if (slots[connection] && connection !== "custom" && (key || !same)) {
    try {
      await checkKey(connection, model, secret);
    } catch (error) {
      if (request !== connectionRequest) return null;
      throw error.text ? Error(tr(error.text, error.values)) : error;
    }
    if (request !== connectionRequest) return null;
    // Keep settings and setup progress saved during the check.
    if (config !== original) next = prepare();
  }
  // A new AI never inherits permission to be sent sound as soon as the
  // bar opens. A “no” to listening stays a no.
  if (!same && next.autoListen) delete next.autoListen;
  // Speech stays here whenever Rose brings its own speech server.
  next.routerAudio =
    connection === "openrouter" &&
    !whisper &&
    !!routerList?.find((m) => m.id === model)?.audio;
  next.onboarded = !!config.onboarded;
  if (!same) {
    next.shareDesktop = false;
    journal.clear();
  }
  const before = reviewMode();
  write(next);
  chosen = "";
  stop();
  refreshSettings();
  // “Never ask” was a choice for the AI they had. Say that it ended.
  if (next.reviewMode !== before)
    end("notice", {
      title: tr("Rose asks again"),
      text: tr(
        "You switched AI, so it checks with you before anything that matters.",
      ),
      left: { label: tr("Change"), act: "settings", page: "ask" },
      right: { label: tr("OK"), act: "dismiss" },
    });
  return settings();
});
handle("forgetKey", () => {
  const slot = slots[provider()];
  if (!slot) return settings();
  connectionRequest++;
  const next = { ...config };
  if (next.autoListen) delete next.autoListen;
  delete next[slot];
  write(next);
  stop();
  refreshSettings();
  return settings();
});
handle("inspectServer", (address, key, name) =>
  inspectServer(
    address,
    typeof key === "string" && key ? key.trim() : readSavedServerKey(address),
    fetch,
    name,
  ).catch((error) => {
    throw error.text ? Error(tr(error.text, error.values)) : error;
  }),
);
// A saved key belongs to one address and is never sent to another.
function readSavedServerKey(address) {
  const next = { ...config, customBaseUrl: normalizeBaseUrl(address) };
  return readKey("custom", next, safeStorage, providerEnv) || "";
}
let routerList;
// Everything the current service offers, for people who want another model.
handle("models", async () => {
  const id = provider();
  const list = {
    openrouter: async () => (routerList = await catalog()),
    trustedrouter: trustedRouterModels,
    aimlapi: aimlapiModels,
    vercel: gatewayModels,
    deepseek: async () =>
      deepseekModels(readKey("deepseek", config, safeStorage, providerEnv)),
    chatgpt: () => account(false),
    ollama: async () =>
      (await discover("ollama", fetch, false)).models.map((id) => ({ id })),
    custom: async () =>
      (
        await inspectServer(
          config.customBaseUrl,
          readSavedServerKey(config.customBaseUrl),
        )
      ).models.filter((m) => m.sees !== false),
  }[id];
  return list ? (await list()).map((m) => ({ id: m.id })) : [];
});
const openMicrophone = () =>
  shell.openExternal(
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
  );
const oldAccess =
  mac && app.isPackaged
    ? new OldAccess(path.join(process.resourcesPath, "../Info.plist"))
    : null;
handle("permissions", async (action) => {
  // Only for something that's off, and only after a press on its button.
  const off = { input: "allow", screen: "allow", mic: "settings" }[action];
  const cleared =
    off && oldAccess && permissionState()[action] === off
      ? await oldAccess.clear(action)
      : false;
  if (action === "input" && mac) {
    systemPreferences.isTrustedAccessibilityClient(true);
    if (!systemPreferences.isTrustedAccessibilityClient(false))
      shell.openExternal(
        "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
      );
  }
  if (action === "input" && driver.gnome) await testSharing();
  if (action === "screen" && mac)
    shell.openExternal(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    );
  // Ask with the system's own prompt. A “no” comes back as the new state.
  if (action === "askMic" && mac)
    await requestMicrophone(systemPreferences, null).catch(() => { });
  if (action === "mic" && mac)
    // With the old entry gone, macOS can ask again in its own window.
    await requestMicrophone(
      systemPreferences,
      cleared && permissionState().mic === "allow" ? null : openMicrophone,
    ).catch(() => { });
  if (action === "mic" && process.platform === "win32")
    shell.openExternal("ms-settings:privacy-microphone");
  if (action === "help" && linux)
    shell.openExternal(
      "https://github.com/" +
      /github\.com\/([^/]+\/[^/.]+)/.exec(
        require("../package.json").repository.url,
      )[1] +
      "#readme",
    );
  return permissionState();
});
// One check for everything. The picture is measured here and then dropped.
handle("testAccess", async () => {
  if (driver.gnome) await testSharing();
  const frame = await media("frame");
  const image = nativeImage.createFromDataURL(frame);
  if (image.isEmpty()) throw Error("Rose couldn’t see the screen.");
  if (!busy && !voice) ui("release");
  const state = permissionState();
  if (config.voice !== false && !hearsDirectly() && !linux)
    await ready("whisper");
  refreshSettings();
  return state;
});
const layout = new BarBounds();
let barDocked = false;
let barHoverOpen = false;
let topEdgeTimer = null;
let hoverAwaySince = 0;
let blurDockTimer = null;
let dockAnimTimer = null;
let keepAwakeChild = null;
let keepAwakeBlockerId = null;

function useTopEdge() {
  return !waylandOnly && process.platform === "win32" && config.topBar !== false;
}
function clearTopEdgeWatch() {
  clearInterval(topEdgeTimer);
  topEdgeTimer = null;
  clearTimeout(blurDockTimer);
  blurDockTimer = null;
  clearTimeout(dockAnimTimer);
  dockAnimTimer = null;
  hoverAwaySince = 0;
}
function topRevealBounds(area) {
  const placed = layout.place(area, null, compact);
  return useTopEdge() ? { ...placed, y: area.y } : placed;
}
function ensureTopEdgeWatch() {
  if (topEdgeTimer || !useTopEdge()) return;
  topEdgeTimer = setInterval(() => {
    if (!bar || bar.isDestroyed() || !useTopEdge()) return clearTopEdgeWatch();
    if (setup?.active || busy || voice || reviewing()) return;
    const area = primary().workArea;
    const strip = dockStrip(area);
    const pt = screen.getCursorScreenPoint();
    if (barDocked) {
      if (nearTopCenter(pt, strip, 18, 6)) expandFromTopEdge({ focus: false });
      return;
    }
    if (!barHoverOpen) return clearTopEdgeWatch();
    if (bar.isFocused()) {
      barHoverOpen = false;
      return clearTopEdgeWatch();
    }
    const b = bar.getBounds();
    const inside =
      (pt.x >= b.x - 16 &&
        pt.x <= b.x + b.width + 16 &&
        pt.y >= area.y &&
        pt.y <= b.y + b.height + 16) ||
      nearTopCenter(pt, strip, 18, 6);
    if (inside) {
      hoverAwaySince = 0;
    } else if (!hoverAwaySince) {
      hoverAwaySince = Date.now();
    } else if (Date.now() - hoverAwaySince >= 420) {
      dockTopBar();
    }
  }, 70);
  topEdgeTimer.unref?.();
}
function dockTopBar(immediate = false) {
  if (!bar || bar.isDestroyed()) return;
  if (!useTopEdge() || setup?.active || busy || voice || reviewing()) return;
  clearTopEdgeWatch();
  barHoverOpen = false;
  const finishDock = () => {
    if (!bar || bar.isDestroyed() || !useTopEdge()) return;
    if (setup?.active || busy || voice || reviewing() || bar.isFocused()) return;
    barDocked = true;
    ui("dock", true);
    bar.setBounds(dockStrip(primary().workArea));
    bar.showInactive();
    ensureTopEdgeWatch();
  };
  if (immediate || barDocked) return finishDock();
  ui("dock", "tuck");
  dockAnimTimer = setTimeout(finishDock, 200);
  dockAnimTimer.unref?.();
}
function expandFromTopEdge({ focus = false } = {}) {
  if (!bar || bar.isDestroyed()) return;
  const wasDocked = barDocked;
  clearTopEdgeWatch();
  barDocked = false;
  barHoverOpen = !focus;
  bar.setBounds(topRevealBounds(primary().workArea));
  ui("dock", wasDocked ? "open" : false);
  if (focus) {
    bar.show();
    bar.focus();
    ui("focus");
  } else {
    bar.showInactive();
    ensureTopEdgeWatch();
  }
}
function tuckBar() {
  if (!bar || bar.isDestroyed()) return;
  if (useTopEdge() && !setup?.active) return dockTopBar();
  barDocked = false;
  barHoverOpen = false;
  clearTopEdgeWatch();
  bar.hide();
}
function stopKeepAwake() {
  if (keepAwakeChild) {
    try {
      keepAwakeChild.stdin?.write("stop\n");
      keepAwakeChild.kill();
    } catch {}
    keepAwakeChild = null;
  }
  if (keepAwakeBlockerId !== null) {
    try {
      if (powerSaveBlocker.isStarted(keepAwakeBlockerId))
        powerSaveBlocker.stop(keepAwakeBlockerId);
    } catch {}
    keepAwakeBlockerId = null;
  }
}
function setKeepAwake(enabled) {
  if (!enabled) {
    stopKeepAwake();
    return "Sleep allowed again";
  }
  const bin =
    process.platform === "win32" && windowsControls.nativeHelperPath?.();
  if (bin && !keepAwakeChild) {
    try {
      const child = require("node:child_process").spawn(bin, ["--keep-awake"], {
        windowsHide: true,
        stdio: ["pipe", "ignore", "ignore"],
      });
      child.once("exit", () => {
        if (keepAwakeChild === child) keepAwakeChild = null;
      });
      keepAwakeChild = child;
    } catch {}
  }
  if (keepAwakeBlockerId === null) {
    keepAwakeBlockerId = powerSaveBlocker.start("prevent-display-sleep");
  }
  return "Keeping your PC and display awake";
}
function position(size) {
  if (barDocked) return;
  const bounds = bar.getBounds();
  const next = layout.fit(screen, bounds, size);
  if (Object.keys(next).some((key) => next[key] !== bounds[key]))
    bar.setBounds(next);
  // macOS draws the shadow from the shape of the window's contents.
  if (mac) bar.invalidateShadow();
}
// The icon, the shortcut and a second launch all lead here.
function open() {
  if (waylandOnly || config.onboarded) return show();
  if (setup.active) return setup.returnToWindow();
  return setup.open(config.setupStep || "welcome");
}
// What the menu says. Trouble comes first, with the way to fix it.
function presenceState() {
  const state = {
    tr,
    keys: labels(shortcut),
    busy: busy || reviewing(),
    listening: waylandOnly || config.voice === false ? undefined : voice,
    updates: !waylandOnly,
    updateReady: !!updates.ready,
    settings: !waylandOnly,
    text: tr("Ready"),
  };
  if (waylandOnly) return state;
  const off = (text, label, id) =>
    Object.assign(state, { kind: "warn", text: tr(text), fix: { id, label } });
  const { mic, input, screen } = permissionState();
  if (reviewing())
    Object.assign(state, { kind: "warn", text: tr("Waiting for you") });
  else if (busy)
    Object.assign(state, { kind: "busy", text: doingNow || tr("Working") });
  else if (voice) Object.assign(state, { kind: "busy", text: tr("Listening") });
  else if (!config.onboarded)
    off("Setup isn’t finished", tr("Finish setup"), "setup");
  else if (config.voice !== false && ["settings", "restricted"].includes(mic)) {
    off("Microphone is off", tr("Turn on microphone"), "mic");
    state.listening = undefined;
  } else if (mac && (input !== "ready" || screen !== "ready"))
    off("Some access is off", tr("Turn on access"), "access");
  return state;
}
function applyPresence() {
  presence.apply(config.show || "both");
}
function choose(id) {
  if (id === "stop") return stop();
  if (id === "quit") return app.quit();
  if (id === "updates") return checkForUpdates();
  if (id === "setup") return open();
  if (id === "access") return setup.open("access");
  if (id === "mic") return openMicrophone();
  if (id === "show") return open();
  // Settings has boxes to type in, such as for a key. While Rose listens,
  // the bar would give the keyboard back to another app at the first sound.
  if (id === "settings" && voice) stop();
  if (id === "dashboard") return hub ? hub.show() : open();
  show({ listen: false });
  if (id === "listen") ui("listen");
  if (id === "settings") ui("open", "main");
}
// Opening the bar starts listening. Coming back to one that was only out of
// the way, or opening it for something else, doesn't.
async function show({ listen = true } = {}) {
  if (!bar || bar.isDestroyed()) return;
  const wasDocked = barDocked;
  barDocked = false;
  barHoverOpen = false;
  clearTopEdgeWatch();
  if (wasDocked) bar.setBounds(topRevealBounds(primary().workArea));
  ui("dock", wasDocked ? "open" : false);
  const opened =
    listen &&
    (wasDocked || !bar.isVisible()) &&
    !visibility?.parked &&
    !setup?.active;
  if (visibility) visibility.parked = false;
  if (!bar.isFocused()) {
    if (waylandOnly) {
      if (busy) stop();
      const { signal } = guard;
      const target = await wayland.target(signal).catch((error) => ({ error }));
      if (signal.aborted || bar.isDestroyed()) return;
      previous = target;
    } else {
      const win = driver.active?.();
      if (!presence?.holds(win)) previous = win;
    }
  }
  bar.show();
  bar.focus();
  guard.access.warm?.();
  ui("focus");
  if (waylandOnly && previous?.error) problem(previous.error.message);
  tellNews();
  if (opened && !busy && !voice) ui("opened");
}
// The bar stays above other windows, so it would cover GNOME's dialog.
async function share() {
  if (!driver.gnome) return;
  const token = epoch;
  if (!driver.ready() && bar.isVisible()) {
    visibility.parked = true;
    bar.hide();
  }
  try {
    await driver.open();
  } finally {
    // After Stop, the bar may be hidden for the next request instead.
    if (token === epoch) visibility.restore();
  }
}
// Checking the permission isn't a reason to keep sharing.
async function testSharing() {
  const token = epoch;
  try {
    await share();
    if (token !== epoch) throw Error("Cancelled");
    await capture();
    if (token !== epoch) throw Error("Cancelled");
  } finally {
    if (token === epoch) {
      if (!busy && !voice) driver.close();
      show({ listen: false });
    }
  }
}
// While Rose waits for the first words, the bar keeps the keyboard, so
// people can type instead. It hands it back as soon as they speak.
let holding = false;
// When a window gets the keyboard back, the ring around its text box fades in
// again. The first picture waits for that, or the next one looks different.
let handedBack = -Infinity;
const rested = () => delay(Math.max(0, handedBack + 250 - performance.now()));
function handBack() {
  if (!holding || holding === "interrupted") return;
  holding = false;
  if (!bar || bar.isDestroyed() || !bar.isFocused()) return;
  handedBack = performance.now();
  letGo(bar, previous, driver.focus);
}
// People can click the bar between two spoken requests. Nothing is running then,
// so it isn't a takeover. The bar keeps the keyboard until they speak again. If
// they typed in it, such as in Settings, it stays there. Their next letters must
// not end up in another app, so the request pauses instead.
function barFocused() {
  if (voice && !busy && !linux) holding = "clicked";
  // Refocusing during work must pause it. Remember the click for the
  // *next* spoken request only, if the person hasn't started typing.
  if (voice && busy && process.platform === "win32") holding = "interrupted";
}
function barTyped({ type }) {
  if (
    type === "keyDown" &&
    (holding === "clicked" || holding === "interrupted")
  )
    holding = false;
}
async function release() {
  await share();
  if (!bar || bar.isDestroyed()) return;
  if (!bar.isFocused()) {
    if (driver.gnome) await driver.release();
    return;
  }
  handedBack = performance.now();
  if (driver.hypr) {
    await driver.release();
    return;
  }
  if (linux) {
    bar.hide();
    bar.showInactive();
    if (driver.gnome) await driver.release();
    return;
  }
  // Remember the window only if Windows agreed to give it the keyboard.
  let window;
  const forced = letGo(bar, previous, (target) => {
    window = driver.focus?.(target) ? target : undefined;
    return window;
  });
  return { forced, window };
}
function watchEscape() {
  if (!globalShortcut.isRegistered("Escape"))
    globalShortcut.register("Escape", () => {
      const now = Date.now();
      if (now - escapeTime < 1000) {
        stop();
        tuckBar();
      } else {
        stop();
        watchEscape();
        clearTimeout(escapeTimer);
        escapeTimer = setTimeout(() => {
          if (!busy && !voice && !numbers.active)
            globalShortcut.unregister("Escape");
        }, 1050);
        end("note", tr("Stopped. Press Esc again to hide."));
      }
      escapeTime = now;
    });
}
function clearOverlay() {
  clearTimeout(clearMarks);
  clearTimeout(pointerTimer);
  if (overlay && !overlay.isDestroyed()) {
    overlay.hide();
    if (pointing) overlay.setContentProtection(false);
    pointing = false;
    overlay.webContents.send("clear");
  }
}
const sharing = createShare(async () => {
  const selected = driver.gnome && driver.portal.bounds;
  if (driver.gnome && !selected) return null;
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 0, height: 0 },
  });
  if (!driver.gnome) return workScreen.source(sources, driver.primaryScreen);
  return selected === driver.portal.bounds
    ? portalSource(sources, screen.getAllDisplays(), selected)
    : null;
});
function cancel() {
  // Whisper interrupts at speech onset, before we know the next command.
  guard.reset(numbers.active);
  disarm();
  epoch++;
  ui("cancel");
  if (!numbers.active) clearOverlay();
}
const onlyPaused = (original) =>
  /^(?:Paused · |(?:Action c|C)ancelled$)/.test(original);
// What a live conversation was about when it paused. Stop, another AI, or ten
// minutes end it for good.
let unfinished = null;
const chosenAI = () =>
  provider() + " " + modelSettings(config, providerEnv)[provider()];
function keepConversation(message) {
  const past = live?.past?.();
  if (!onlyPaused(originals.get(message) || message)) unfinished = null;
  else if (past)
    unfinished = { past, ai: chosenAI(), until: Date.now() + 600000 };
}
function takeConversation() {
  const last = unfinished;
  unfinished = null;
  if (last?.ai === chosenAI() && Date.now() < last.until) return last.past;
}
function stop(message = "") {
  setup?.stopTrial();
  if (message) logger.info("stop", message);
  flushTurn({ ok: !message, error: message || "Stopped" });
  dropChain();
  numbers.clear();
  shortcuts.reset();
  clearTimeout(idleTimer);
  clearTimeout(escapeTimer);
  cancel();
  sharing.end();
  keepConversation(message);
  live?.close();
  live = null;
  // Ends GNOME's screen sharing. Only a new command or voice session opens it.
  driver.close?.();
  windowsControls.releaseHeldKeys?.();
  windowsControls.stopCapture?.();
  // Release the OCR pool with the session; a new one is built on demand.
  closeLabelWorker();
  const listened = voice;
  voice = busy = waiting = holding = false;
  awaitingMic = false;
  muted = 0;
  // The dashboard plays the closing chime and listens for Hey Rose again.
  if (listened) hub?.notify("ended", "Voice session ended");
  visibility?.restore();
  presence?.setToolTip("Rose");
  globalShortcut.unregister("Escape");
  ui("reset");
  if (message) problem(message);
}
function listeningTip() {
  return liveModels[provider()] || provider() === "minicpm"
    ? tr("Rose · Sharing screen and microphone")
    : tr("Rose · Listening");
}
const samePlace = (a, b) => a.x === b.x && a.y === b.y;
function finish(message, kind = "done") {
  // Hands-free: the model already heard that nothing changed and answered.
  if ((guard.unverified || guard.unverifiedClick) && reviewMode() !== "never") {
    kind = "notice";
    // It held the rest back, because the keys would have gone somewhere else.
    message = guard.lost
      ? paused(tr("Paused · The target changed. Ask again."))
      : unsure(tr);
  }
  logger.info("finish", `kind=${kind} text="${message}"`);
  flushTurn({
    ok: !["notice", "problem"].includes(kind),
    reply: message,
    error: ["notice", "problem"].includes(kind) ? message : "",
  });
  guard.reset(numbers.active);
  restPointer();
  visibility?.restore();
  presence?.setToolTip(voice ? listeningTip() : "Rose");
  disarm();
  busy = waiting = false;
  if (holding === "interrupted") holding = "clicked";
  end(kind, message);
  if (kind === "reply" || kind === "done") hub?.speakReply(message);
  // The next part of "X kholo aur usme Y" starts once this part is done. A
  // question, a note or a problem stops the rest.
  const carryOn = kind === "done" && !message.includes("?");
  if (chain.length && carryOn && !voice) {
    scheduleNext(lastPart, 250);
  } else if (chain.length) dropChain();
  ui("busy", false);
  if (!voice) {
    windowsControls.stopCapture?.();
    if (!numbers.active && !chainTimer) globalShortcut.unregister("Escape");
    ui("release");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      live?.close();
      live = null;
    }, 90000);
  }
}
// Only monitor physical input while a model is deciding what to do.
const cursor = () =>
  compositor ? driver.cursor() : screen.getCursorScreenPoint();
// On a Mac and on Windows, Rose has its own pointer, so people can keep
// using their mouse. On Linux it still drives the only one there is, and
// moving that takes over.
const ownPointer = !linux;
const pointer = new Pointer({
  driver,
  cursor: () => screen.getCursorScreenPoint(),
  toScreen: (p) => (mac ? p : screen.dipToScreenPoint(p)),
});
const tookMouse = (from, to) =>
  !ownPointer && movedDuringAction(config.pointerMode, from, to);
let monitor,
  voiceStrokes,
  // A click on the bar leaves a hand on the mouse. It may still drift away
  // from the button before the model has decided anything.
  settleUntil = 0;
// A whole keystroke can fit between two timer ticks. Only compare counts
// while the model is working, never across our own keys or an approval.
const typedDuringVoice = () =>
  voiceStrokes != null && driver.strokes() !== voiceStrokes;
const settleAfterBarClick = () => {
  settleUntil = performance.now() + 350;
};
function disarm() {
  clearInterval(monitor);
  monitor = null;
  voiceStrokes = null;
}
function arm() {
  handBack();
  disarm();
  if (voice && ownPointer) {
    countInput();
    voiceStrokes = driver.strokes?.();
  }
  const moved = watchSettling(config.pointerMode, settleUntil);
  let reading = false;
  const id = (monitor = setInterval(
    async () => {
      if (reading) return;
      reading = true;
      let current, typing;
      try {
        current = await cursor();
        if (id !== monitor) return;
        if (bar.isDestroyed()) return disarm();
        typing = driver.typing() || typedDuringVoice();
        if (typing && ownPointer && !bar.isFocused()) {
          // Keep following the request, but reserve the keyboard for the
          // person until the turn ends, including gaps between keystrokes.
          const separate =
            guard.concurrent ||
            (voice
              ? (await guard.focused())?.frame
              : multiple() && (await guard.otherScreen()) === true);
          if (separate) {
            if (id !== monitor) return;
            guard.concurrent = true;
            typing = false;
          }
        }
      } catch (e) {
        if (id === monitor) stop(e.message);
        return;
      } finally {
        reading = false;
      }
      if (id !== monitor) return;
      if (bar.isDestroyed()) return disarm();
      if ((!ownPointer && moved(current)) || typing || bar.isFocused()) {
        // A local lookup can still be waiting before a client exists.
        if (live) live.interrupt();
        else cancel();
        finish(tr("Paused. You took over."), "paused");
      }
    },
    driver.hypr ? 140 : 45,
  ));
}
let requestId = 0;
const requests = new Map();
// Only the bar captures the screen. No other window may hand in a picture.
ipcMain.on("result", (event, id, value, error) => {
  if (ours(event)) requests.get(id)?.(value, error);
});
async function capture() {
  const output = await driver.monitor();
  const shot = await driver.screenshot(output.name);
  const img = driver.gnome
    ? nativeImage.createFromBitmap(shot.image, {
      width: shot.width,
      height: shot.height,
    })
    : nativeImage.createFromBuffer(shot);
  if (img.isEmpty()) throw Error("No screen image from the desktop.");
  return img;
}
// The captured screen includes our own pointer. Remember where it was for
// recent frames, so before/after comparisons leave it out.
const pointerAreas = new Map();
function pointerArea() {
  if (compositor) return null;
  const p = screen.getCursorScreenPoint(),
    b = shared().bounds;
  // An arrow pointer extends right and down from its tip. Allow large sizes.
  return {
    left: ((p.x - 8 - b.x) * 1000) / b.width,
    top: ((p.y - 8 - b.y) * 1000) / b.height,
    right: ((p.x + 44 - b.x) * 1000) / b.width,
    bottom: ((p.y + 60 - b.y) * 1000) / b.height,
  };
}
// A declaration, because the guard is created before this line runs.
function comparePatch(a, b, step, area) {
  return patchMatches(
    a,
    b,
    step,
    [...(pointerAreas.get(a) || []), ...(pointerAreas.get(b) || [])],
    area,
  );
}
// Every picture of the screen, without Rose's own pointer in it.
const media = (kind, arg) =>
  unseen && kind !== "record"
    ? unseen.read(() => takeMedia(kind, arg))
    : takeMedia(kind, arg);
async function takeMedia(kind, arg) {
  if (kind !== "frame") return grab(kind, arg);
  const before = pointerArea();
  const frame = await grab(kind, arg);
  if (typeof frame === "string") {
    pointerAreas.delete(frame);
    pointerAreas.set(frame, [before, pointerArea()].filter(Boolean));
    while (pointerAreas.size > 24)
      pointerAreas.delete(pointerAreas.keys().next().value);
  }
  return frame;
}
async function grab(kind, arg) {
  if (driver.gnome && kind === "record") shared();
  if (
    process.platform === "win32" &&
    (kind === "frame" || kind === "zoom") &&
    !driver.gnome &&
    windowsControls.nativeHelperPath?.()
  ) {
    const started = Date.now();
    const rect = screen.dipToScreenRect(null, shared().bounds);
    const frame = await windowsControls.captureFrame?.(config.privateApp, rect);
    if (frame) {
      const elapsed = Date.now() - started;
      if (activeTurn) activeTurn.captureMs += elapsed;
      logger.info("capture", `rust d3d11 ${elapsed}ms`);
      if (kind === "zoom") {
        const img = nativeImage.createFromDataURL(frame);
        if (!img.isEmpty()) return compositorDetail(img, arg);
      } else {
        return frame;
      }
    }
  }
  if (compositor && kind !== "record") {
    let img = await capture();
    if (kind === "zoom") return compositorDetail(img, arg);
    const { width, height } = img.getSize();
    if (kind === "crop") {
      const x = Math.floor((width * arg.x) / 1000),
        y = Math.floor((height * arg.y) / 1000);
      return img
        .crop({
          x,
          y,
          width: Math.max(1, Math.floor((width * arg.w) / 1000)),
          height: Math.max(1, Math.floor((height * arg.h) / 1000)),
        })
        .toDataURL();
    }
    if (Math.max(width, height) > 1440)
      img = img.resize(width >= height ? { width: 1440 } : { height: 1440 });
    return "data:image/jpeg;base64," + img.toJPEG(78).toString("base64");
  }
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const timer = setTimeout(
      () => requests.get(id)?.(null, "Screen capture timed out."),
      25000,
    );
    requests.set(id, (value, error) => {
      clearTimeout(timer);
      requests.delete(id);
      if (error) reject(Error(error));
      else resolve(value);
    });
    ui("media", { id, kind, arg, fresh: driver.gnome && kind === "record" });
  });
}
function mark(s) {
  if (!overlay || overlay.isDestroyed()) return;
  if (!overlay.isVisible()) overlay.setBounds(shared().bounds);
  overlay.showInactive();
  overlay.webContents.send("mark", s);
  clearTimeout(clearMarks);
  clearTimeout(pointerTimer);
  if (!s.keep && s.action !== "numbers" && s.action !== "erase")
    clearMarks = setTimeout(clearOverlay, 7000);
}
// Rose's own pointer glides to where it's about to act. It's kept out of
// screenshots, or the check that nothing changed there would see it.
let pointing = false,
  pointerTimer,
  unseen;
async function showPointer({ x, y }) {
  if (!overlay || overlay.isDestroyed()) return;
  clearTimeout(pointerTimer);
  clearTimeout(clearMarks);
  if (!overlay.isVisible()) overlay.setBounds(shared().bounds);
  pointing = true;
  overlay.setContentProtection(true);
  overlay.showInactive();
  const slow = !!config.slow;
  overlay.webContents.send("mark", { action: "pointer", x, y, slow });
  await delay(slow ? 720 : 80);
}
function tapPointer() {
  if (pointing) overlay.webContents.send("mark", { action: "tap" });
}
// It stays between steps and leaves soon after the work ends.
function restPointer() {
  if (!pointing) return;
  clearTimeout(pointerTimer);
  pointerTimer = setTimeout(clearOverlay, 900);
}
function spawnDetached(file, args = []) {
  return new Promise((resolve, reject) => {
    const child = require("node:child_process").spawn(file, args, {
      detached: true,
      stdio: "ignore",
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
async function openExternalTarget(name, target) {
  try {
    await shell.openExternal(target);
  } catch (error) {
    if (!/0x483|No application is associated/i.test(error?.message || ""))
      throw error;
    const localFiles = {
      music: process.env.APPDATA && path.join(process.env.APPDATA, "Spotify", "Spotify.exe"),
      spotify: process.env.APPDATA && path.join(process.env.APPDATA, "Spotify", "Spotify.exe"),
      slack: process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "slack", "slack.exe"),
    };
    const localExe = localFiles[name];
    if (localExe && fs.existsSync(localExe)) return spawnDetached(localExe);
    const webFallbacks = {
      browser: "https://www.google.com",
      music: "https://open.spotify.com",
      spotify: "https://open.spotify.com",
    };
    const url = webFallbacks[name];
    if (url) {
      try {
        return await spawnDetached(rose.chrome(), ["--new-tab", url]);
      } catch {
        // Fall through to the readable error message if Chrome isn't available.
      }
    }
    const labels = {
      calendar: "No Calendar app is set up in Windows.",
      mail: "No default email app is set in Windows Settings -> Default apps.",
      camera: "Windows Camera app isn't available on this PC.",
      music: "Spotify isn't installed on this PC.",
      spotify: "Spotify isn't installed on this PC.",
      slack: "Slack isn't installed on this PC.",
      browser: "No default web browser is set in Windows Settings -> Default apps.",
    };
    throw Error(labels[name] || "No Windows app is associated with " + name + ".");
  }
}
async function openProgram(name) {
  if (process.platform === "win32" && name === "chrome")
    return spawnDetached(rose.chrome());
  if (folders.includes(name)) {
    const error = await shell.openPath(app.getPath(name));
    if (error) throw Error("Could not open the " + name + " folder.");
    return;
  }
  if (linux) return driver.launch(name);
  if (
    process.platform === "win32" &&
    (windowsApps.includes(name) || hasStartApp(name))
  )
    return openWindowsApp(name);
  const target = programs[name][mac ? 0 : 1];
  if (mac) await promisify(execFile)("/usr/bin/open", ["-a", target]);
  else if (target.endsWith(".exe")) await spawnDetached(target);
  else await openExternalTarget(name, target);
}
// Whether opening this app brings back a window that's in front already. On
// Windows, most apps open another one, and text has to wait for that.
function alreadyThere(name) {
  const target = programs[name]?.[mac ? 0 : 1];
  const app = target && frontApp();
  if (!app) return false;
  if (mac) return app.file === target + ".app";
  return (
    app.id.toLowerCase() === target.replace(/:$/, ".exe") && /:$/.test(target)
  );
}
// What the bar says while something happens. Never the words being typed.
function doing({ action, text }) {
  if (operations.includes(action))
    return action.replace(/_/g, " ") + " · " + text;
  if (action === "tile_windows") return "Tiling windows";
  if (action === "clean_url") return "Cleaning copied link";
  if (action === "keep_awake") return "Updating power state";
  if (action === "app_audio") return "Adjusting app audio";
  if (action === "gmail_compose") return "Opening Gmail";
  if (action === "select_file") return "Selecting file";
  if (action === "save_screenshot") return "Saving screenshot";
  if (action === "attach_file") return "Checking attachment";
  if (action === "focus") return tr("Switching to {name}", { name: text });
  if (action === "open")
    return tr("Opening {name}", {
      name: text.replace(/^\w/, (c) => c.toUpperCase()),
    });
  return tr(
    {
      move: "Moving the mouse",
      click: "Clicking",
      double_click: "Clicking",
      right_click: "Clicking",
      type: "Typing",
      press: "Pressing keys",
      scroll: "Scrolling",
      copy_region: "Taking a screenshot",
      record: "Recording",
    }[action] || "Working",
  );
}
// Connections report these steps in English. Anything else is a reply that
// is still being written.
const steps = {
  "Transcribing locally…": "Working",
  "Looking…": "Looking at your screen",
  "Thinking…": "Thinking",
  "Thinking locally…": "Thinking",
  "Checking…": "Checking the result",
  "Connecting to ChatGPT…": "Connecting to ChatGPT",
};
function progress(text) {
  if (text === "Listening…") return ui("listening");
  if (Object.hasOwn(steps, text)) return status(tr(steps[text]));
  ui("answering", text);
}
let executing;
// Count the person's clicks and keys as they come, from the first picture until
// nothing is running and the microphone is off. A Mac does that itself. Windows
// forgets a short click that brought another window to the front.
let counting;
function countInput() {
  if (counting || process.platform !== "win32") return;
  counting = setInterval(() => {
    driver.clicks?.();
    driver.strokes?.();
    if (busy || voice || executing !== undefined) return;
    clearInterval(counting);
    counting = undefined;
  }, 10);
  counting.unref?.();
}
const calculatorInFront = () =>
  calculator.isCalculator(frontApp(), frontTitle());
// Opens the Calculator if needed, waits until it is really in front, clears
// it, then keys in the sum. The answer is worked out here, so what Rose says
// always matches what it typed.
async function calculate(step) {
  const token = epoch;
  const { answer, presses } = calculator.plan(step.expression);
  // Linux can't name the front app, so only drive the Calculator when asked.
  let front = !linux && calculatorInFront();
  if (!step.calculator && !front) return answer;
  if (!presses)
    return (
      answer +
      " · " +
      tr("Calculator works left to right, so Rose didn’t type this one.")
    );
  if (!front) {
    status(tr("Opening {name}", { name: "Calculator" }));
    await openProgram("calculator");
    // A new Calculator window can take a couple of seconds to appear.
    for (let waited = 0; waited < 8000 && !front; waited += 150) {
      await delay(150);
      if (token !== epoch) throw Error("Cancelled");
      front = linux ? waited >= 1500 : calculatorInFront();
    }
    if (!front)
      throw Error(
        tr("Calculator didn’t come to the front. Click it, then ask again."),
      );
    await delay(250);
  }
  acted = true;
  await runBatch(
    [
      { action: "press", text: "escape" },
      ...presses.map((text) => ({ action: "press", text })),
    ],
    true,
    undefined,
    undefined,
    true,
  );
  return answer;
}
async function act(steps, localOnly = false, expectedWindow) {
  const summary = (localOnly ? "local " : "ai ") + steps.map(logger.stepSummary).join(" | ");
  logger.info("act", summary);
  if (activeTurn) activeTurn.actions.push(summary);
  validate(steps);
  if (steps[0]?.action === "calculate") return calculate(steps[0]);
  if (steps[0]?.action === "clean_url") {
    const res = cleanUrl(clipboard.readText());
    if (res.changed) clipboard.writeText(res.url);
    const msg = res.changed
      ? `Cleaned link (removed ${res.removed} tracker${res.removed === 1 ? "" : "s"}) and copied to clipboard.`
      : "Clipboard link is already clean.";
    rememberAction(msg);
    hub?.notify("done", msg);
    return msg;
  }
  if (steps[0]?.action === "keep_awake") {
    const msg = setKeepAwake(steps[0].enabled);
    rememberAction(msg);
    hub?.notify("done", msg);
    return msg;
  }
  if (steps[0]?.action === "app_audio") {
    const msg = windowsControls.runAppAudio(steps[0]);
    rememberAction(msg);
    hub?.notify("done", msg);
    return msg;
  }
  if (!steps.every((s) => ["label", "line", "box", "wait"].includes(s.action)))
    acted = true;
  return runBatch(steps, localOnly, undefined, expectedWindow);
}
// A workflow resolves names as the desktop changes. Keep ownership of the
// desktop and the expected pointer for the entire sequence, including waits.
async function runBatch(
  steps,
  localOnly,
  resolveStep,
  expectedWindow,
  skipBefore = false,
) {
  if (executing === epoch || reviewing())
    throw Error("Paused · Another action is pending.");
  const token = (executing = epoch);
  countInput();
  try {
    return await execute(
      steps,
      localOnly,
      resolveStep,
      expectedWindow,
      skipBefore,
    );
  } finally {
    if (executing === token) executing = undefined;
  }
}
// The same without waiting, or null. Only Windows can tell at once.
function frontNow() {
  const window = process.platform === "win32" && driver.active();
  return window && !driver.passing?.(window) ? window : null;
}
// The window that has the keyboard, once Windows has finished moving it.
const inFront = (check, expected) =>
  foreground(driver.active, check, delay, {
    expected,
    passing: driver.passing,
  });
async function keyboardTarget(signal, check, expected) {
  signal.throwIfAborted();
  let target;
  if (process.platform === "win32") target = await inFront(check, expected);
  else if (mac) target = await settledWindow(frontWindow, expected, delay);
  else if (driver.keyboardTarget) target = await driver.keyboardTarget(signal);
  else return null;
  signal.throwIfAborted();
  if (!target) throw new Changed("Paused · The target changed. Ask again.");
  return target;
}
async function screenForInput(signal, check) {
  const starting = process.platform === "win32" && guard.access.warm?.(signal);
  if (!starting) return guard.otherScreen();
  const before = guard.hands();
  const target = await inFront(check);
  const ready = await starting;
  signal.throwIfAborted();
  if (!ready) throw Error(needsFocus);
  const away = await guard.otherScreen();
  signal.throwIfAborted();
  const now = guard.hands();
  if (
    bar.isFocused() ||
    !target ||
    target !== driver.active() ||
    now.clicks !== before.clicks ||
    driver.pressing()
  )
    throw Error("Paused · You took control");
  if (now.strokes !== before.strokes || driver.typing()) {
    if (!voice) throw Error("Paused · You took control");
    guard.concurrent = true;
  }
  return away;
}
async function execute(
  steps,
  localOnly,
  resolveStep,
  expectedWindow,
  skipBefore = false,
) {
  if (typedDuringVoice()) guard.concurrent = true;
  disarm();
  if (!localOnly) shortcuts.reset();
  const token = epoch;
  const { signal } = guard;
  const bounds = compositor ? await driver.monitor() : shared().bounds;
  const split = multiple();
  const checkPoint = ({ x, y }) => {
    if (
      !(
        x >= bounds.x &&
        y >= bounds.y &&
        x < bounds.x + bounds.width &&
        y < bounds.y + bounds.height
      )
    )
      throw Error(needsFocus);
  };
  let background = false,
    physical = false,
    away = false;
  const mode = pointerMode(config.pointerMode);
  let last = await cursor(),
    result = "";
  const check = async (reviewed = false) => {
    if (token !== epoch) throw Error("Cancelled");
    // The question just closed. Its app may not have the keyboard back yet.
    if (reviewed && process.platform === "win32") await inFront(() => check());
    if (split && physical && (await guard.otherScreen()) !== away)
      throw Error(needsFocus);
    const current = await cursor();
    if (reviewed && !ownPointer) last = current;
    if (token !== epoch) throw Error("Cancelled");
    const osk =
      process.platform === "win32" &&
      isOnScreenKeyboardExe(frontApp()?.id || "");
    if (
      tookMouse(last, current) ||
      bar.isFocused() ||
      (!osk &&
        driver.typing() &&
        !background &&
        (physical || !guard.concurrent))
    )
      throw Error("Paused · You took control");
    return current;
  };
  // After one out-of-date look, the retried step is shown to the person.
  let askNext = false;
  let retryClick;
  let retriedIndex = -1;
  for (let index = 0; index < steps.length; index++) {
    away = background = physical = false;
    const step = steps[index];
    let approved = false;
    let s = retryClick || step;
    const retargeted = !!retryClick;
    retryClick = null;
    let inputSent = false;
    try {
      stepNote(
        doing(step) + (step.target ? " · " + step.target.slice(0, 40) : ""),
      );
      if (resolveStep && !retargeted) {
        await check();
        s = await resolveStep(step, check);
        await check();
        if (!s) continue;
        validate([s]);
      }
      const a = s.action;
      const inspectNext = () => {
        if (index < steps.length - 1)
          result +=
            " Remaining actions were skipped. Inspect the new screen and continue the requested task.";
      };
      if (token !== epoch) throw Error("Cancelled");
      if (a !== "open" && a !== "wait") appAllowed();
      // A model's click lands on the control it meant, not a few pixels off.
      if (
        !localOnly &&
        !retargeted &&
        a.includes("click") &&
        (s.x != null || s.target)
      ) {
        s = await guard.aim(s);
        if (token !== epoch) throw Error("Cancelled");
      }
      const pointerInput = a.includes("click") || a === "scroll";
      physical = pointerInput || ["press", "type", "move", "open"].includes(a);
      if (voice && ownPointer && driver.typing()) guard.concurrent = true;
      if (split && physical) {
        away = await screenForInput(signal, () => check());
        signal.throwIfAborted();
        if (away == null) throw Error(needsFocus);
        if (pointerInput && s.x == null) checkPoint(last);
      }
      if (physical && (away || guard.concurrent || guard.backgroundWindow)) {
        if (localOnly || a !== "click" || s.x == null) throw Error(needsFocus);
        background = true;
      }
      let observed;
      if (!["label", "line", "box", "open", "record"].includes(a))
        observed = await check();
      status(doing(s));
      const windowAction = operations.includes(a)
        ? planWindow(
          s.text,
          a,
          process.platform === "win32"
            ? screen.dipToScreenRect(null, shared().workArea)
            : shared().workArea,
        )
        : null;
      // An approval can move the pointer away from the intended click.
      if ((!localOnly || hub) && a.includes("click") && s.x == null) {
        const x = ((last.x - bounds.x) * 1000) / bounds.width,
          y = ((last.y - bounds.y) * 1000) / bounds.height;
        if (!(x >= 0 && y >= 0 && x < 1000 && y < 1000))
          throw Error("Pointer outside the shared display.");
        s = { ...s, x, y };
        // For a local "click here", bind the control at the original
        // pointer instead of guessing where it went after a layout shift.
        if (localOnly && reviewMode() === "never") {
          const frame = await guard.read();
          signal.throwIfAborted();
          await guard.observe(frame);
        }
      }
      // Bind each key step before review. An earlier click may legitimately
      // select a window, but approval must never transfer to another one.
      const target =
        a === "type" || a === "press"
          ? await keyboardTarget(signal, check)
          : null;
      if (expectedWindow && target !== expectedWindow)
        throw Error("Paused · You took control");
      const checkKeys = async () => {
        const changedMsg = "Paused · The target changed. Ask again.";
        if (
          target &&
          process.platform !== "win32" &&
          (await keyboardTarget(signal, check, target)) !== target
        )
          throw new Changed(changedMsg);
        await stays?.();
        // A focus lookup can itself await a helper. Check takeover again.
        await check();
        // The window can be away for a moment. A click meanwhile still counts.
        const both = async () => {
          await check();
          await stays?.();
        };
        if (
          process.platform === "win32" &&
          (await inFront(both, target)) !== target
        )
          throw new Changed(changedMsg);
        await stays?.();
      };
      // It arrives while the target is checked, and before any question.
      const shown =
        ownPointer && !background && s.x != null && (a === "move" || pointerInput)
          ? showPointer(s)
          : null;
      const before =
        localOnly &&
        (skipBefore ||
          !(
            hub &&
            [
              "type",
              "press",
              "click",
              "right_click",
              "double_click",
              "record",
              "copy_region",
              "save_screenshot",
              "close_window",
            ].includes(a)
          ))
          ? {}
          : await guard.before(s, check, {
            retargeted,
            requireReview:
              (!!resolveStep && reviewMode() !== "never") || askNext,
            usePointer:
              !background &&
              process.platform === "win32" &&
              !require("./controls/windows").nativeHelperPath(),
            background,
          });
      if (token !== epoch) throw Error("Cancelled");
      if (background && !before.pressed) throw Error(needsFocus);
      approved = !!before.reviewed;
      // The guard looked again and found the named control somewhere else.
      if (before.step) s = before.step;
      let arrived = false;
      // What the person does from here on isn't part of this step. `own` is what
      // Rose is about to add to the counts. A Mac counts its shortcuts too.
      let hand;
      const starts = (own = {}) => {
        hand = {
          ...guard.hands(),
          scroll:
            a === "scroll"
              ? {
                  x: s.x ?? ((last.x - bounds.x) * 1000) / bounds.width,
                  y: s.y ?? ((last.y - bounds.y) * 1000) / bounds.height,
                }
              : null,
          own,
          window: frontNow(),
          there: a === "open" && alreadyThere(s.text),
          // Whether keys follow. They must not go where the person just clicked.
          keys: steps
            .slice(index + 1)
            .some(({ action }) => action === "type" || action === "press"),
        };
      };
      const clicking = async (place) => {
        const double = a === "double_click" ? 2 : 1;
        // Windows tells that a button went down, not how often.
        starts({ clicks: mac ? double : 1 });
        await driver.click(place, a === "right_click" ? "right" : "left", double);
        // Look once, so the next press counts by itself.
        driver.clicks?.();
      };
      starts({ strokes: mac && a === "press" ? 1 : 0 });
      const stays = !localOnly && target ? guard.stays() : null;
      const verify = async () => {
        if (localOnly) return;
        if (token !== epoch) throw Error("Cancelled");
        if (a === "move") return guard.hover(s, before);
        const feedback = await guard.after(s, steps[index + 1], {
          arrived,
          settle: true,
          hand,
        });
        if (feedback) result = [result, feedback].filter(Boolean).join(" ");
      };
      if (windowAction) {
        result = await windowAction(check);
        rememberAction(`${result} (${s.text})`);
        if (index < steps.length - 1) await verify();
        if (guard.unverified) break;
        continue;
      }
      if (a === "tile_windows") {
        const area =
          process.platform === "win32"
            ? screen.dipToScreenRect(null, shared().workArea)
            : shared().workArea;
        result = await runTileCommand(s, { area, spawnDetached, check });
        rememberAction(result);
        if (index < steps.length - 1) await verify();
        if (guard.unverified) break;
        continue;
      }
      if (a === "save_screenshot") {
        taskFiles.current = null;
        if (visibility.park()) await delay(80);
        await check();
        const image = await media("crop", { x: 0, y: 0, w: 1000, h: 1000 });
        await check();
        let directory;
        if (s.text === "choose") {
          const picked = await dialog.showOpenDialog({
            title: "Where should Rose save the screenshot?",
            properties: ["openDirectory", "createDirectory"],
          });
          if (picked.canceled || !picked.filePaths[0])
            throw Error("Save cancelled.");
          directory = picked.filePaths[0];
          await check(true);
        }
        const file = await taskFiles.save(image, s.text, signal, directory);
        result =
          "Screenshot saved in " +
          (directory ? "chosen folder" : s.text || "Pictures/Rose") +
          ": " +
          file;
        stepNote(result);
        if (directory) {
          inspectNext();
          break;
        }
        continue;
      }
      if (a === "select_file") {
        const file = await taskFiles.select(
          s.text,
          async () => {
            const picked = await dialog.showOpenDialog({
              title: "Choose a file for Rose",
              properties: ["openFile"],
            });
            return picked.canceled ? null : picked.filePaths[0];
          },
          signal,
        );
        result = "File selected: " + file;
        stepNote(result);
        inspectNext();
        break;
      }
      if (a === "gmail_compose") {
        await check();
        await shell.openExternal(gmailURL(s.text));
        result =
          "Gmail compose requested. Check the recipient and wait for Gmail to load.";
        await delay(850);
        await verify();
        inspectNext();
        break;
      }
      if (a === "attach_file") {
        const selected = taskFiles.current;
        const file = await taskFiles.verified(selected);
        if (process.platform !== "win32")
          throw Error("Choose the selected file in the browser upload dialog.");
        const attach = windowsChooser();
        // Hands-free attaches straight away. Other modes confirm first.
        if (reviewMode() !== "never") {
          const { response } = await dialog.showMessageBox({
            type: "question",
            title: "Rose",
            message: "Attach this file to the current browser page?",
            detail:
              file +
              "\n\nCheck the site and recipient before uploading. A website may receive the file immediately.",
            buttons: ["Cancel", "Attach file"],
            cancelId: 0,
            defaultId: 0,
            noLink: true,
          });
          if (response !== 1) throw Error("Action cancelled");
          await delay(150);
        }
        await check(true);
        await taskFiles.verified(selected);
        await attach(file, signal);
        result =
          "File picker submitted. Verify the file name and wait for upload completion before sending.";
        await verify();
        inspectNext();
        break;
      }
      if (before.pressed) {
        inputSent = true;
        Object.assign(hand, before.hands);
        tapPointer();
        await delay(config.slow ? 120 : 20);
        await verify();
        if (guard.unverified) break;
        continue;
      }
      if (overlayActions.includes(a)) {
        mark(s);
        continue;
      }
      if (a === "copy_region") {
        if (visibility.park()) await delay(55);
        const data = await media("crop", s);
        await check();
        const prefix = "data:image/png;base64,";
        if (!data.startsWith(prefix)) throw Error("Expected a PNG screenshot");
        const image = new Blob(
          [Buffer.from(data.slice(prefix.length), "base64")],
          {
            type: "image/png",
          },
        );
        await clipboard.write([new ClipboardItem({ "image/png": image })]);
        result = localOnly ? tr("Screenshot copied") : "Screenshot copied";
        continue;
      }
      if (a === "record") {
        ui("record", s.seconds);
        const data = await media("record", s.seconds);
        if (token !== epoch) return;
        const file = path.join(
          app.getPath("videos"),
          "Rose-" + Date.now() + ".webm",
        );
        await fs.promises.writeFile(file, Buffer.from(data));
        result = localOnly
          ? tr(mac ? "Saved to Movies" : "Saved to Videos")
          : "Saved " + path.basename(file);
        continue;
      }
      if (a === "open") {
        if (!localOnly) await check();
        signal.throwIfAborted();
        // Already open: switch to it instead of opening a second copy. On a
        // Mac, opening an app that runs already does this by itself.
        const open =
          process.platform === "win32" && !folders.includes(s.text)
            ? await desktop().findApp(s.text)
            : null;
        if (token !== epoch) throw Error("Cancelled");
        const switched = open && (await desktop().focus(open));
        if (token !== epoch) throw Error("Cancelled");
        if (open && !switched)
          throw Error(
            "The app is already open but could not be brought to the front.",
          );
        if (switched) {
          rememberAction(`Switched to ${s.text}, which was already open`);
          if (!localOnly)
            result = [
              result,
              `${s.text} was already open, so Rose switched to it instead of opening another.`,
            ]
              .filter(Boolean)
              .join(" ");
          await delay(150);
          await verify();
          if (guard.unverified) break;
          continue;
        }
        const openedBefore = frontApp();
        await openProgram(s.text);
        // Say so when another app came to the front instead of this one.
        const opened = await checkOpened(s.text, {
          front: frontApp,
          before: openedBefore,
          self: ownNames(),
          signal,
        });
        if (token !== epoch) throw Error("Cancelled");
        if (opened?.ok === false) {
          const values = { name: s.text, found: opened.found };
          const note = localOnly
            ? tr("{found} opened instead of {name}", values)
            : "Another application is in front. Inspect the new screen before continuing. Leave unrelated windows alone.";
          result = [result, note].filter(Boolean).join(" ");
        }
        rememberAction(
          opened?.ok === false
            ? `Tried to open ${s.text}, but ${opened.found} came to the front`
            : `Opened ${s.text}`,
        );
        if (!localOnly) await delay(80);
        await verify();
        if (opened?.ok === false) {
          inspectNext();
          break;
        }
        if (guard.unverified) break;
        continue;
      }
      if (a === "focus") {
        const win = await desktop().findWindow(s.text);
        if (token !== epoch) throw Error("Cancelled");
        if (!win)
          throw Error(
            "No unique matching window. Use a more specific window title.",
          );
        if (!(await desktop().focus(win)))
          throw Error(
            "The window did not come to the front. Click it instead.",
          );
        rememberAction(
          `Switched to ${win.name}${win.title && win.title !== win.name ? ": " + win.title : ""}`,
        );
        await delay(150);
        await verify();
        if (guard.unverified) break;
        continue;
      }
      if (a === "wait") {
        await delay(400);
        continue;
      }
      if (mac && !systemPreferences.isTrustedAccessibilityClient(false))
        throw Error("Allow Accessibility in Settings to control apps.");
      const p = s.x != null &&
        (a === "move" || pointerInput) && {
        x:
          bounds.x +
          Math.min(bounds.width - 1, Math.round((s.x * bounds.width) / 1000)),
        y:
          bounds.y +
          Math.min(
            bounds.height - 1,
            Math.round((s.y * bounds.height) / 1000),
          ),
      };
      if (ownPointer && (a === "move" || pointerInput)) {
        // Without a place, it means where the person is pointing.
        const at = p || (await check());
        if (p) last = p;
        await shown;
        await check();
        if (pointerInput && visibility.park(at)) {
          await delay(35);
          observed = await check();
        }
        if (a.includes("click") && (!localOnly || before.frame)) {
          const clickPoint =
            process.platform === "win32" ? pointer.toScreen(at) : undefined;
          await guard.recheck(before, s, clickPoint);
        }
        const scrollWheel = async () => {
          const wheel =
            process.platform === "win32" && config.slow
              ? wheelPath(s.dy)
              : [{ dy: s.dy }];
          for (const tick of wheel) {
            if (tick.delay) await delay(tick.delay);
            await check();
            await driver.scroll(tick.dy);
          }
        };
        const send = (place) => {
          if (a === "scroll") return scrollWheel();
          tapPointer();
          inputSent = true;
          return clicking(place);
        };
        if (p && pointerInput) {
          await pointer.borrow(at, check, send);
          arrived = true;
        } else {
          await pointer.free(check);
          if (pointerInput) {
            const current = pointer.cursor();
            if (split) {
              checkPoint(at);
              checkPoint(current);
            }
            // “Click” has no target other than the person's pointer. Don't
            // jump back to where a drag started or click what it landed on.
            if (a.includes("click") && !samePlace(at, current))
              throw Error("Paused · You took control");
            await send(pointer.toScreen(at));
          } else {
            // Hovering only works while the real pointer stays there.
            await driver.move(pointer.toScreen(at));
          }
        }
      } else if (p) {
        const start = last;
        const frames = config.slow ? 16 : 1;
        if (pointerInput && visibility.park(p)) await delay(35);
        const route = Array.from({ length: frames }, (_, i) => ({
          x: Math.round(start.x + ((p.x - start.x) * (i + 1)) / frames),
          y: Math.round(start.y + ((p.y - start.y) * (i + 1)) / frames),
          t: i * 12,
        }));
        const started = performance.now();
        for (let i = 0; i < route.length; i++) {
          const point = route[i];
          const wait = started + point.t - performance.now();
          if (wait > 0) await delay(wait);
          // Compare before the pointer gets there. A link that lights up under
          // it is Rose's own doing.
          if (
            i === route.length - 1 &&
            a.includes("click") &&
            (!localOnly || before.frame)
          )
            await guard.recheck(before, s);
          await check();
          last = { x: point.x, y: point.y };
          await driver.move(compositor ? last : screen.dipToScreenPoint(last));
        }
        if (a.includes("click")) await delay(15);
        if (a.includes("click")) observed = await check();
      }
      if (!ownPointer && pointerInput) {
        if (!p && visibility.park(last)) {
          await delay(35);
          observed = await check();
        }
        if (a.includes("click")) {
          if (!p && (!localOnly || before.frame)) {
            await guard.recheck(before, s);
            await check();
          }
          inputSent = true;
          await clicking(last);
        }
        if (a === "scroll") {
          const wheel =
            process.platform === "win32" && config.slow
              ? wheelPath(s.dy)
              : [{ dy: s.dy }];
          for (const tick of wheel) {
            if (tick.delay) await delay(tick.delay);
            await check();
            await driver.scroll(tick.dy);
          }
        }
      }
      if (a === "press") {
        await checkKeys();
        // Otherwise our global stop shortcut intercepts Escape before it
        // reaches the active app (e.g. leaving a text box in Excalidraw).
        const sendEscape =
          s.text.trim().toLowerCase() === "escape" &&
          globalShortcut.isRegistered("Escape");
        if (sendEscape) globalShortcut.unregister("Escape");
        try {
          await ownKeys(() => driver.press(s.text, signal));
          // A text expander or keyboard remapper looks at each key first and
          // passes it on a moment later; wait before re-arming Escape.
          if (sendEscape) await delay(150);
        } finally {
          if (sendEscape && token === epoch && (busy || voice)) watchEscape();
        }
      }
      if (a === "type" && driver.gnome && !(await driver.typable(s.text)))
        // Terminals paste from the selection, other apps from the clipboard.
        await paste(s.text, {
          places: [clipboard, clipboard.selection],
          ClipboardItem,
          signal,
          beforeSend: async () => {
            await delay(60);
            await checkKeys();
          },
          send: async () => {
            await driver.paste();
            await delay(250);
          },
        });
      else if (a === "type" && (process.platform === "win32" || mac)) {
        let pasted = false;
        if (
          (s.text.length > 24 || /[\r\n]/.test(s.text)) &&
          typeof clipboard?.read === "function"
        ) {
          try {
            await paste(s.text, {
              places: [clipboard],
              ClipboardItem,
              signal,
              beforeSend: async () => {
                await check();
                await stays?.();
              },
              send: async () => {
                const chord =
                  !mac && terminals.test(frontApp()?.id || "")
                    ? "shift+insert"
                    : "primary+v";
                await ownKeys(() => driver.press(chord));
                await delay(120);
              },
            });
            pasted = true;
            logger.info("type", "via=paste");
          } catch (error) {
            if (
              !/^Couldn’t save your clipboard/.test(error?.message || "")
            )
              throw error;
          }
        }
        if (!pasted && process.platform === "win32")
          await ownKeys(() =>
            typeWindowsText(
              s.text,
              driver,
              async () => {
                await check();
                await stays?.();
              },
              (ms) => {
                if (!localOnly && token === epoch) live?.typingPause?.(ms);
                return delay(ms);
              },
              target,
            ),
          );
        else if (!pasted) {
          for (const chunk of macText(s.text)) {
            await checkKeys();
            await ownKeys(() => driver.type(chunk, signal));
            await delay(12);
          }
        }
      }
      else if (a === "type") {
        for (const chunk of mac
          ? macText(s.text)
          : driver.gnome
            ? s.text.match(/.{1,60}/gsu)
            : [s.text]) {
          await checkKeys();
          await ownKeys(() => driver.type(chunk, signal));
          await delay(12);
        }
      }
      if (a === "type") guard.wrote(s.text);
      if (!localOnly) await delay(config.slow ? 250 : 20);
      await verify();
      changedStreak = 0;
      askNext = false;
      if (guard.unverified) break;
    } catch (error) {
      if (
        error?.changed &&
        !approved &&
        !error.reviewed &&
        !inputSent &&
        reviewMode() === "never" &&
        token === epoch &&
        !signal.aborted &&
        s?.action.includes("click") &&
        retriedIndex !== index
      ) {
        retriedIndex = index;
        stepNote("Finding the control again");
        retryClick = await guard.refind(s, check);
        logger.warn("fix", `refind step=${logger.stepSummary(s)} found=${Boolean(retryClick)}`);
        if (retryClick) {
          index--;
          continue;
        }
      }
      // A saved sequence has no model to read recovery instructions.
      // It must not report completion if this step could not be verified.
      if (resolveStep && reviewMode() === "never") {
        if (error?.changed)
          throw Error("Could not verify the workflow target.");
        throw error;
      }
      if (localOnly && error?.changed && reviewMode() === "never")
        return movedTargetNote;
      const next = await recoverChange(error, step, {
        localOnly,
        token,
        asked: askNext,
        approved: approved || error?.reviewed === true,
        remaining: index < steps.length - 1,
      });
      if (next === "ask") {
        askNext = true;
        index--;
        continue;
      }
      if (typeof next !== "string") throw error;
      result = [result, next].filter(Boolean).join(" ");
      break;
    }
  }
  return result;
}
// The person pressed Stop or Esc, cancelled a picker, or moved the mouse or
// typed. That always ends the task, even hands-free.
function stoppedByPerson(error) {
  return (
    error?.name === "AbortError" ||
    /^(?:Cancelled|Action cancelled|Save cancelled|File selection cancelled|Paused · You took control)/.test(
      String(error?.message ?? ""),
    )
  );
}
const fixItYourself =
  " Look at the new screenshot, work out what went wrong and fix it another way: the right element, the keyboard, waiting for the page to load, closing a popup in the way, or undoing a wrong step. Then finish the task. Do not ask the user.";
// Hands-free: a step that failed goes back to the model with the reason, so
// it can correct itself instead of the person getting a pause to click.
function failedStep(step, error) {
  const why = String(error?.message || "Unknown error")
    .replace(/^Paused · /, "")
    .slice(0, 200);
  return (
    "The " + step.action + " step did not work: " + why + "." + fixItYourself
  );
}
// The screen moved on between the model's look and the input. Nothing was
// sent, so don't stop the person with a pause. Tell the model what happened;
// it gets a fresh screenshot with the result and looks again. If that keeps
// happening, show the person the current screen and ask once.
let changedStreak = 0;
async function recoverChange(
  error,
  step,
  { localOnly, token, asked, approved, remaining },
) {
  if (localOnly || token !== epoch || guard.signal.aborted) return null;
  const handsFree = reviewMode() === "never";
  const skipped = remaining ? " Remaining actions were skipped." : "";
  // Hands-free, or asked only about what matters: nothing was sent, so the
  // model looks again and tries another way. Nobody is asked to click anything.
  if (
    (handsFree || reviewMode() === "matters") &&
    typeof error?.recover === "string"
  ) {
    logger.warn("fix", `step=${logger.stepSummary(step)} recover="${error.recover}"`);
    stepNote("Looking at the screen again");
    return error.recover + skipped;
  }
  if (!error?.changed) {
    if (!handsFree || stoppedByPerson(error)) return null;
    const reply = failedStep(step, error) + skipped;
    logger.warn("fix", `step=${logger.stepSummary(step)} error="${error?.message || error}" reply="${reply}"`);
    stepNote("Something went wrong · fixing it");
    return reply;
  }
  // Someone who reviews every action, or who approved this one, hears about
  // a change. The retried step shown after an out-of-date look is the
  // exception: it reports back instead of stopping a second time.
  if (reviewMode() === "all" || (approved && !asked)) return null;
  changedStreak++;
  const click = step.action.includes("click") && step.x != null;
  if (!handsFree && click && !asked && changedStreak >= 2) {
    const frame = await media("frame").catch(() => null);
    if (frame && token === epoch && !guard.signal.aborted) {
      await guard.observe(frame);
      stepNote("Screen changed · asking with a fresh picture");
      return "ask";
    }
  }
  logger.warn(
    "fix",
    `changed=true streak=${changedStreak} step=${logger.stepSummary(step)} error="${error?.message || ""}"`,
  );
  stepNote("Screen changed · looking again");
  const what =
    step.action === "type"
      ? "The active window changed while typing, so typing stopped. Some of the text may already be there."
      : step.action === "press"
        ? "The active window changed, so the key was not sent."
        : missedClick;
  return (
    what +
    (click
      ? " Locate the intended control again in the new screenshot. Use its current label and center. Never guess or reuse stale coordinates. Continue the task only once it is clearly identified."
      : " Look at the new screenshot and continue only if it is still needed.") +
    skipped
  );
}
const handsFree =
  "Hands-free mode: the user has already allowed every action they ask for, including clicks, typing, key presses such as meta+d, closing or minimizing windows, uploads and sends. Never ask for permission or confirmation and never ask whether you should do it: do it right away, without narrating between steps. If a step fails, a click misses, the wrong thing opens, nothing changes or a popup gets in the way, look at the new screenshot, work out what went wrong, undo it if needed (escape, alt+left, closing what opened by mistake) and try another way until the requested task is done. Another way never means opening an app, site or window the user did not ask for. Ask a question only when the request is missing something you cannot see or work out, such as an email address. Stop at once when the user says stop, presses Esc or takes over the mouse or keyboard.";
// Hinglish is shown in Latin letters, even when speech comes back in Devanagari.
const latin = (text) =>
  languageCode(config.language) === "hi-Latn" ? romanize(text) : text;
// The model ChatGPT picked when nobody chose one.
let chosen = "";
function configured() {
  return Boolean(config.provider || availableKey(config, providerEnv));
}
function connect(voiceSession = false) {
  if (waylandOnly) throw Error(tr(localOnlyMessage));
  if (!configured())
    throw Error(
      tr(
        "Choose a connection in Settings and save before sharing your screen.",
      ),
    );
  clearTimeout(idleTimer);
  // A prewarmed text thread cannot accept audio just because the mic was clicked.
  if (
    live &&
    voiceSession &&
    provider() === "chatgpt" &&
    !config.localVoice &&
    !live.hasAudio
  ) {
    live.close();
    live = null;
  }
  if (live) return live;
  const mode = provider();
  const key = apiKey();
  if (slots[mode] && mode !== "custom" && !key)
    throw Error("Check your " + serviceName(mode) + " API key.");
  const Client = {
    chatgpt: Subscription,
    openai: OpenAI,
    google: Google,
    api: Live,
    gemini: Gemini,
    routerlive: Gemini,
    here: LocalVision,
    ollama: LocalVision,
    studio: LocalVision,
    minicpm: MiniCPM,
    openrouter: config.routerAudio ? OpenRouter : OpenRouterText,
    trustedrouter: TrustedRouter,
    aimlapi: AIMLAPI,
    vercel: Vercel,
    deepseek: DeepSeek,
    custom: CustomGateway,
  }[mode];
  let settled;
  // Only when a request is on its way. While somebody is still talking, the
  // bar stays, with Stop in reach.
  function prepare() {
    if (!reviewing() && visibility.park()) {
      presence?.setToolTip(voice ? listeningTip() : tr("Rose · Working"));
      settled = delay(55);
    }
  }
  const client = new Client(key, {
    ...takeConversation(),
    prepare,
    voiceSession,
    catalog: mode === "chatgpt" ? rememberModels : undefined,
    tr: trace,
    provider: mode,
    model: modelSettings(config, providerEnv)[mode],
    ...(mode === "custom" ? { baseUrl: config.customBaseUrl } : {}),
    ...(mode === "here" ? { server: () => onDevice.start() } : {}),
    speed: config.speed,
    selected: (model) => {
      chosen = model;
      refreshSettings();
    },
    audioEnabled: !!config.routerAudio,
    localVoice: mode === "chatgpt" && !!config.localVoice,
    language: languageCode(config.language),
    preferences: [
      languageInstructions(config.language),
      reviewMode() === "never" && handsFree,
      appNotes.forApp(frontApp()),
      config.preferences,
    ]
      .filter(Boolean)
      .join("\n"),
    onBarge: () => {
      ui("silence");
      hub?.notify("wake", "Listening…");
    },
    cancel,
    shortcuts,
    workflow: (text) => {
      request = text;
      acted = false;
      return isWorkflow(text) ? runWorkflow(text, true) : undefined;
    },
    // Window titles and recent actions require their own permission.
    observe: async (frame, share = true) => {
      const started = Date.now();
      const names = share && sharesControls(config, provider());
      const includeDesktop =
        frame &&
        share &&
        config.shareDesktop === true &&
        provider() !== "minicpm";
      const [windows, controls] = await Promise.all([
        includeDesktop ? desktop().describe() : "",
        guard.observe(frame, names),
      ]);
      const elapsed = Date.now() - started;
      if (activeTurn) activeTurn.observeMs += elapsed;
      logger.info(
        "observe",
        `front=${frontApp()?.name || "-"} ms=${elapsed} names=${Boolean(names)} desktop=${Boolean(includeDesktop && config.shareDesktop)} controlsLen=${String(controls || "").length}`,
      );
      if (!includeDesktop || !config.shareDesktop) return controls;
      return [journal.describe(), windows, controls].filter(Boolean).join("\n");
    },
    zoom: async (box, frame) => {
      if (!validRegion(box)) throw Error("Invalid region");
      if (reviewing()) throw Error("Paused · The target changed. Ask again.");
      const hands = guard.hands();
      const shot = await media("zoom", box);
      if (
        reviewing() ||
        !shot?.image ||
        !patchMatches(frame, shot.frame, { action: "wait" }, box)
      )
        throw Error("Paused · The target changed. Ask again.");
      guard.saw(shot.frame, hands);
      const { width, height } = shared().bounds;
      return { ...shot, bounds: { width, height } };
    },
    point: (text) => guard.point(text, config.language),
    partial: (text) => {
      handBack();
      ui("partial", latin(text));
    },
    heard: (text) => {
      if (!voice || reviewing()) return;
      const words = latin(text).slice(-160);
      ui("heard", words);
      hub?.notify("heard", words);
    },
    playAudio: (chunk) => {
      if (voice && config.liveReplies !== false && !reviewing())
        ui("voiceAudio", chunk);
    },
    stopAudio: () => ui("silence"),
    acknowledge: () => {
      if (voice && config.liveReplies !== false) hub?.acknowledge();
    },
    numbers: (text) => {
      const command = numberCommand(text, numbers.active, config.language);
      if (command !== undefined) return navigate(command);
      numbers.clear();
    },
    act: async (steps, localOnly) => {
      const token = epoch;
      const started = Date.now();
      try {
        const res = await act(
          steps,
          !!localOnly && !steps.some((s) => needsReview(s)),
        );
        if (activeTurn) activeTurn.actMs += Date.now() - started;
        if (res) logger.info("send", `act_result="${res}"`);
        return res;
      } catch (error) {
        if (activeTurn) activeTurn.actMs += Date.now() - started;
        // Hands-free: a request the desktop couldn't carry out (an unknown
        // app, a bad step) goes back to the model to correct, not to a pause.
        if (
          reviewMode() !== "never" ||
          token !== epoch ||
          guard.signal.aborted ||
          stoppedByPerson(error) ||
          /^Paused · Another action/.test(String(error?.message ?? ""))
        ) {
          logger.warn(
            "act_err",
            `steps=[${(steps || []).map(logger.stepSummary).join(" | ")}] error="${error?.message || error}"`,
          );
          throw error;
        }
        const reply =
          "That request did not work: " +
          String(error?.message || "Unknown error")
            .replace(/^Paused · /, "")
            .slice(0, 200) +
          "." +
          fixItYourself;
        logger.warn(
          "fix",
          `steps=[${(steps || []).map(logger.stepSummary).join(" | ")}] error="${error?.message || error}" reply="${reply}"`,
        );
        stepNote("Something went wrong · fixing it");
        return reply;
      }
    },
    done: (message) => {
      waiting = false;
      logger.info("ai_reply", message);
      if (message.startsWith("Paused · ")) return stop(message);
      const words = message.replace(/\*\*([^*\n]+)\*\*/g, "$1");
      const brief =
        acted &&
        words.length <= 48 &&
        !/[\n?]/.test(words) &&
        nothingToAdd(words);
      return finish(
        latin(tr(brief ? words : message)),
        brief ? "done" : "reply",
      );
    },
    missed: () => finish(tr("Didn’t catch that. Try again?"), "missed"),
    preview: () => visibility?.restore(),
    error: (message) => {
      if (waiting || voice) return stop(message);
      if (live === client) live = null;
    },
    status: (text) => {
      // They started to speak. A pause in the sentence no longer hides the bar,
      // so give the keyboard back now, well before anything is sent.
      if (text === "Listening…") handBack();
      if (/^(?:Listening…|Transcribing locally…|Looking…|Thinking…|Checking…|Connecting to ChatGPT…)$/.test(text))
        logger.info("ai_state", text);
      busy = waiting = true;
      ui("busy", true);
      watchEscape();
      progress(latin(text));
    },
    frame: async (background = false, working = false) => {
      const token = epoch;
      // Keep the sharing indicator and Stop button visible between commands.
      if (background !== true) prepare();
      await settled;
      if (background !== true) await rested();
      if (token !== epoch || reviewing()) return "";
      const count = reviewCount();
      countInput();
      // A picture from a moment ago comes with the counts from back then.
      const { frame, hands } = (background !== true && guard.takeFrame()) || {
        hands: guard.hands(),
        frame: await media("frame"),
      };
      if (token === epoch && (background !== true || working))
        guard.saw(frame, hands);
      const out =
        token === epoch && count === reviewCount() && !reviewing() ? frame : "";
      if (out)
        logger.info(
          "send",
          `frame background=${Boolean(background)} working=${Boolean(working)} bytes=${out.length}`,
        );
      return out;
    },
    arm,
  });
  return (live = client);
}
ipcMain.handle("settings", (event) => {
  if (!ours(event)) throw Error("Unknown window.");
  return settings();
});
const links = {
  openai: "https://platform.openai.com/api-keys",
  google: "https://aistudio.google.com/apikey",
  openrouter: "https://openrouter.ai/settings/keys",
  vercel:
    "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys&title=AI+Gateway+API+Keys",
  deepseek: "https://platform.deepseek.com/api_keys",
  trustedrouter: "https://trustedrouter.com/console/api-keys",
  aimlapi: "https://aimlapi.com/app/keys",
  voiceGuide:
    "https://github.com/" +
    /github\.com\/([^/]+\/[^/.]+)/.exec(
      require("../package.json").repository.url,
    )[1] +
    "#readme",
};
handle("getKey", (id) => {
  if (Object.hasOwn(links, id)) return shell.openExternal(links[id]);
});
ipcMain.on("resize", (event, width, height) => {
  if (
    !bar ||
    bar.isDestroyed() ||
    event.sender !== bar.webContents ||
    !Number.isFinite(width) ||
    !Number.isFinite(height)
  )
    return;
  position({ width, height });
});
ipcMain.on("stop", (event, reason) => {
  if (setup?.trial) return setup.failedTrial();
  if (event.sender === bar?.webContents && reason === "microphone")
    return stop("Voice stopped. Check your microphone and try again.");
  stop();
});
ipcMain.on("quit", (event) => {
  if (event.sender === bar?.webContents) app.quit();
});
ipcMain.on("hide", (event) => {
  if (!ours(event)) return;
  stop();
  tuckBar();
});
// Only the bar's microphone speaks to the AI.
ipcMain.on("audio", (event, bytes) => {
  if (!bar || bar.isDestroyed() || event.sender !== bar.webContents) return;
  if (setup?.trial) return setup.audio(bytes);
  if (!voice) return;
  if (awaitingMic && bytes?.byteLength === (live?.rate || 24000) / 25) {
    awaitingMic = false;
    hub?.notify(
      "voice",
      live?.sessionModel
        ? "Listening with " + live.sessionModel
        : "Listening session started",
    );
  }
  if (muted) {
    // A second of silence lets the AI end a turn cut off mid-word. After
    // that nothing is sent until Rose is unmuted.
    if (!reviewing() && performance.now() - muted < 1000)
      live?.audio(new Uint8Array(bytes?.byteLength || 0));
    return;
  }
  // While a question is open, nothing said reaches the AI.
  if (reviewing()) answer?.audio(bytes);
  else live?.audio(bytes);
});
ipcMain.handle("voice", async (event, automatic = false, trialId) => {
  if (event.sender !== bar?.webContents) return;
  // A delayed trial request must never open a regular voice session.
  if (trialId !== undefined && (!setup?.trial || trialId !== setup.trialId))
    return;
  // Trying the voice in setup uses the same microphone, and nothing else.
  if (setup?.trial) {
    if (mac) {
      const { trial } = setup;
      const allowed = await requestMicrophone(systemPreferences, null).then(
        () => true,
        () => false,
      );
      if (setup.trial !== trial) return;
      if (!allowed) return setup.failedTrial("microphone");
    }
    return { capture: false, rate: 16000 };
  }
  const requested = epoch;
  try {
    return await startListening(requested, automatic === true);
  } catch (error) {
    if (requested === epoch) stop(error.message);
  }
});
async function startListening(requested, automatic) {
  dropChain();
  if (waylandOnly) throw Error(localOnlyMessage);
  if (config.voice === false) return;
  if (!configured()) {
    setup.open("ai");
    return;
  }
  if (!hearsDirectly() && !whisperLanguage(config.language))
    throw Error(
      "Rose can’t turn this language into text on this computer yet. Type instead, or choose another language.",
    );
  if (mac)
    await requestMicrophone(systemPreferences, null).catch((error) => {
      // Opening at login shouldn't greet anyone with a problem.
      if (automatic) return Promise.reject(Error("Cancelled"));
      throw error;
    });
  if (requested !== epoch) return;
  request = "";
  driver.beginInput?.();
  waiting = true;
  const client = connect(true);
  if (requested !== epoch) return;
  if (!client.speech?.recognize) numbers.clear();
  if (client.voiceReady) {
    watchEscape();
    busy = true;
    ui("busy", true);
    status(
      hearsDirectly()
        ? tr("Connecting to {service}", { service: serviceName(provider()) })
        : tr("Starting voice…"),
    );
    try {
      await client.voiceReady();
    } catch (error) {
      if (requested !== epoch) return;
      stop();
      if (!(error instanceof WhisperUnavailable)) throw error;
      end("notice", {
        title: tr("Voice couldn’t start"),
        text: tr(error.text, { url: endpoint("whisper") }),
        left: { label: tr("Type instead"), act: "dismiss" },
        right: { label: tr("Try again"), act: "listen" },
      });
      return;
    }
    busy = false;
  }
  if (requested !== epoch) return;
  const target = previous;
  holding = automatic && !linux && !hearsDirectly() && bar.isFocused();
  let forced = false;
  try {
    if (!holding) forced = (await release())?.forced;
    if (forced)
      await inFront(() => {
        if (requested !== epoch) throw Error("Cancelled");
      }, target);
  } catch (e) {
    // Stop closes the GNOME session that release() was waiting for.
    if (requested === epoch) throw e;
  }
  if (requested !== epoch) return;
  // Windows wouldn't let go of the bar at first. Make sure that the window
  // people came from has the keyboard. A later refocus still interrupts.
  if (forced && (!target || bar.isFocused() || driver.active() !== target)) {
    stop("Paused · Click the window you want to use, then try again.");
    return;
  }
  voice = true;
  muted = 0;
  awaitingMic = true;
  ui("busy", false);
  presence?.setToolTip(listeningTip());
  watchEscape();
  return { capture: !compositor, rate: client.rate || 24000 };
}
// Prepare the local CLI during typing. No microphone, frames or prompt are sent.
ipcMain.on("warm", (event) => {
  if (
    !ours(event) ||
    waylandOnly ||
    !configured() ||
    provider() !== "chatgpt" ||
    live ||
    busy ||
    voice
  )
    return;
  try {
    const candidate = connect();
    const report = candidate.error;
    candidate.error = (message) => {
      if (busy || voice) report(message);
      else if (live === candidate) {
        live = null;
      }
    };
    idleTimer = setTimeout(() => {
      if (live === candidate) {
        candidate.close();
        live = null;
      }
    }, 90000);
  } catch {
    // Reported when they send the request.
  }
});
function runWorkflow(input, voice, failed) {
  shortcuts.reset();
  numbers.clear();
  return workflow(input, {
    directory: app.getPath("userData"),
    voice,
    guard,
    run: (steps, resolveStep) => {
      // The bar can retain focus on Windows when no other window is open.
      // Pure labels use the same validated path as a direct overlay command.
      // Even one non-label step requires takeover checks from the start.
      if (steps.every((step) => step.action === "label")) return act(steps);
      return runBatch(steps, false, resolveStep);
    },
  }).catch((error) => {
    failed?.();
    return error.message;
  });
}
// Only direct bar submissions can run these commands. Never fall through
// to model requests, numbered controls or the normal desktop driver.
async function waylandCommand(event, input) {
  if (!bar?.isFocused() || event.sender !== bar.webContents) return;
  const step = shortcuts.match(input, config.language, frontApp());
  if (!["scroll", "copy_region", "open", "label"].includes(step?.action))
    return end("note", tr(localOnlyMessage));
  cancel();
  const token = epoch;
  busy = true;
  waiting = false;
  ui("busy", true);
  try {
    validate([step]);
    if (step.action === "open" || step.action === "label") {
      bar.hide();
      if (step.action === "open") await openProgram(step.text);
      else mark(step);
    } else {
      if (previous?.error) throw previous.error;
      if (!previous) throw Error("Focus a window before opening Rose.");
      await wayland.send(step, previous, guard.signal, () => {
        if (!bar.isFocused() || !previous)
          throw Error("Paused · The target changed. Ask again.");
        bar.hide();
      });
    }
    if (token !== epoch) return;
    shortcuts.completed(step);
    finish(tr(step.action === "copy_region" ? "Screenshot copied" : "Done"));
  } catch (e) {
    if (token === epoch) stop(e.message);
  }
}
// Wait until the keys that started this are up and a window has the keyboard.
// Windows can name none for a moment, or the taskbar, but another one, or
// anything else the person presses, is a takeover. `window` is the one that was
// given the keyboard. Without it, the first one that shows up has to stay.
async function waitKeys(lifted, { signal, window, ...options }) {
  const origin = screen.getCursorScreenPoint();
  const interrupted = () => {
    let now = driver.active();
    if (now && now !== window && driver.passing?.(now)) now = null;
    window ||= now;
    return (
      bar?.isDestroyed() ||
      bar?.isFocused() ||
      (!!now && now !== window) ||
      tookMouse(origin, screen.getCursorScreenPoint())
    );
  };
  await lifted({ ...options, signal, interrupted });
  const now = await inFront(() => {
    signal.throwIfAborted();
    if (interrupted() || driver.typing() || driver.pressing())
      throw Error("Paused · You took control");
  }, window);
  if (!now || (window && now !== window))
    throw Error("Paused · The target changed. Ask again.");
}
ipcMain.on("command", (event, input) => {
  if (event.sender !== bar?.webContents || typeof input !== "string") return;
  if (!input.trim()) return;
  if (waylandOnly) return waylandCommand(event, input);
  request = input;
  settleAfterBarClick();
  return submitBar(input).catch((err) => {
    console.error("Command failed", err?.name);
    stop("Command failed. Try again.");
  });
});
async function submitBar(input) {
  if (hub && (await hub.web(input))) return;
  const cmd = desktopCommand(input);
  if (cmd === "window") {
    if (config.privateApp) {
      change("privateApp", "");
      finish("Unlocked privacy app lock.");
      return;
    }
    const front = frontApp();
    const target = front?.name || front?.id || "";
    if (!target) {
      finish("Focus a window first, then type “use this window”.");
      return;
    }
    change("privateApp", target);
    finish("Locked to " + target + ".");
    return;
  }
  if (cmd === "invalid") {
    finish("Type “check my computer” or “use this window” by itself.");
    return;
  }
  if (cmd === "check") {
    status("Checking computer…");
    const report = await computerCheck({
      signal: guard.signal,
      permissions: permissionState(),
      restricted: !!config.privateApp,
      capture: async () => {
        const frame = await media("frame");
        return !nativeImage.createFromDataURL(frame).isEmpty();
      },
      display: () => shared(),
      focus: compositor
        ? undefined
        : () =>
            mac
              ? frontWindow()?.match(/:[1-9]\d*$/)
              : linux
                ? driver.keyboardTarget?.(guard.signal)
                : driver.active?.(),
      pointer: cursor,
      voice: config.voice === false ? "off" : direct() ? "remote" : "local",
      speech: async () => {
        if (process.platform === "win32") {
          const whistleDir = require("node:path").join(
            app.getPath("userData"),
            "whistle",
          );
          if (await require("./whistle").verifyWhistle(whistleDir)) return true;
        }
        await ready("whisper", fetch, guard.signal);
        return true;
      },
    });
    const okCount = report.rows.filter((r) => r.ok).length;
    const summary = report.rows
      .map((r) => `${r.ok ? "✓" : "✗"} ${r.name}: ${r.detail}`)
      .join(" · ");
    finish(`Computer check (${okCount}/${report.rows.length}): ${summary}`);
    return;
  }
  return run(input);
}
// Buttons in the bar only name a step. They never carry a request or approve.
let confirmUpdate;
let updateSequence = 0;
ipcMain.on("next", (event, act, updateRequest) => {
  if (event.sender !== bar?.webContents || typeof act !== "string") return;
  if (act === "update" || act === "dismiss") {
    if (updateRequest !== updateSequence) return;
    const answer = confirmUpdate;
    confirmUpdate = null;
    return answer?.(act === "update");
  }
  if (waylandOnly) return;
  if (act === "asks:seen") return write({ ...config, asksLess: true });
  if (act === "daily:on") {
    // The message is on screen, so checks can start. Seeing an old one must
    // not undo a choice made in Settings since.
    if (typeof config.automaticUpdates !== "boolean")
      change("automaticUpdates", true);
    return;
  }
  if (act === "daily:off") return void change("automaticUpdates", false);
  if (act === "update:later") return updates.later();
  if (act === "update:page") return updates.page();
  if (act === "update:restart") return updates.restart();
  if (act.startsWith("setup:")) return openSetup(act.slice(6));
  if (act === "listen") return ui("listen");
  if (act !== "retry" && act !== "carry") return;
  // The microphone may still be streaming after a manual pause. Relinquish
  // focus from the Carry on button and listen for a fresh voice instruction.
  if (!request && voice) {
    if (busy || reviewing()) return;
    const token = epoch;
    return release()
      .then(() => {
        if (token !== epoch || !voice || busy) return;
        if (bar.isFocused()) {
          bar.hide();
          bar.showInactive();
        }
        ui("listening");
        ui("partial", "Listening — repeat your request");
      })
      .catch((e) => {
        if (token === epoch) stop(e.message);
      });
  }
  if (!request) return ui("listen");
  const local =
    shortcuts.match(request, config.language, frontApp()) || isWorkflow(request);
  settleAfterBarClick();
  run(
    act === "retry" || local
      ? request
      : "Carry on with this request. Part of it may already be done, so look at the screen first: " +
      request,
  );
});
// Windows: a Chrome window already showing the site gets the new address in
// that tab. False means open a new tab as usual.
async function reusePage(url) {
  if (process.platform !== "win32" || busy || voice || reviewing())
    return false;
  const token = epoch;
  const win = await desktop().findSite(url);
  if (token !== epoch) throw Error("Cancelled");
  if (!win) return false;
  const focused = await desktop().focus(win);
  if (token !== epoch) throw Error("Cancelled");
  if (!focused) throw Error("The browser window did not come to the front.");
  const target = driver.active();
  if (!target || String(require("koffi").address(target)) !== win.id)
    throw Error("Window changed");
  rememberAction("Switched to " + new URL(url).hostname);
  // Only the site was asked for: what plays there now stays.
  const { pathname, search } = new URL(url);
  if (pathname === "/" && !search) return true;
  // Once input has started, cancellation must never open another tab.
  const result = await act(
    [
      { action: "press", text: "primary+l", effect: "none" },
      { action: "type", text: url, effect: "none" },
      { action: "press", text: "enter", effect: "none" },
    ],
    true,
    target,
  );
  if (token !== epoch || result) throw Error("Window changed");
  return true;
}
function dropChain() {
  clearTimeout(chainTimer);
  chainTimer = null;
  chain = [];
  chainId++;
}
function scheduleNext(after, ms) {
  const id = chainId;
  const next = chain.shift();
  chainTimer = setTimeout(async () => {
    chainTimer = null;
    if (id !== chainId || busy || voice) return;
    try {
      await continueChain(next, after, id);
    } catch {
      if (id === chainId) stop("Could not continue this command.");
    } finally {
      if (!chainTimer && !numbers.active && !busy && !voice)
        globalShortcut.unregister("Escape");
    }
  }, ms);
}
// A site goes straight to Chrome. Anything else runs as a command that knows
// what was just done.
async function continueChain(text, after, id) {
  const handled = hub && (await hub.web(text, true));
  if (id !== chainId || busy || voice) return;
  if (handled) {
    if (handled !== "opened") return dropChain();
    if (chain.length) scheduleNext(text, 1500);
    return;
  }
  return run(text, after);
}
function queueFollowUp(input) {
  const later = rose.followUp.exec(input.trim());
  if (
    !later ||
    (!busy && !chainTimer) ||
    voice ||
    reviewing() ||
    chain.length >= 20
  )
    return false;
  chain.push(later[1]);
  stepNote(tr("Next: {text}", { text: later[1] }));
  return true;
}
function directOpen(text) {
  if (process.platform !== "win32" || isWorkflow(text)) return false;
  return local(rose.splitCommand(text)[0], config.language)?.action === "open";
}
let activeTurn = null;
function beginTurn(heard) {
  activeTurn = {
    startedAt: Date.now(),
    heard,
    route: "",
    actions: [],
    captureMs: 0,
    observeMs: 0,
    actMs: 0,
  };
}
function setTurnRoute(route) {
  if (activeTurn && !activeTurn.route) activeTurn.route = route;
}
function flushTurn({ ok = true, reply = "", error = "" } = {}) {
  if (!activeTurn) return;
  const current = activeTurn;
  activeTurn = null;
  logger.turn({
    route: current.route,
    heard: current.heard,
    actions: current.actions,
    ok,
    reply,
    error,
    ms: Date.now() - current.startedAt,
    captureMs: current.captureMs,
    observeMs: current.observeMs,
    actMs: current.actMs,
  });
}

async function run(input, after) {
  if (after === undefined) {
    if (queueFollowUp(input)) return;
    dropChain();
  }
  beginTurn(input);
  // Do the first part now when it is a command of its own, and the rest after.
  if (!isWorkflow(input)) {
    const [head, rest] = rose.splitCommand(input);
    if (rest && local(head, config.language)) {
      input = head;
      chain.unshift(rest);
    }
  }
  lastPart = input;
  acted = false;
  changedStreak = 0;
  const command = numberCommand(
    rose.translateCommand(input),
    numbers.active,
    config.language,
  );
  if (command === undefined) numbers.clear();
  const step =
    command === undefined
      ? shortcuts.match(input, config.language, frontApp())
      : { action: "numbers", command };
  const target = !step && pointTarget(input, config.language);
  const saved = isWorkflow(input);
  // File operations stay local on GNOME. Replay still requests sharing.
  const localWorkflow = driver.gnome && saved && managesWorkflows(input);
  if (!saved && !step && !configured() && !target) {
    ui("draft", input);
    setup.open("ai");
    return;
  }
  if (live) live.interrupt();
  else cancel();
  watchEscape();
  clearTimeout(idleTimer);
  const token = epoch;
  busy = true;
  waiting = false;
  ui("busy", true);
  try {
    // Only grant a release window to Enter already held at submission.
    // A button submit or a later keypress must use the normal input guard.
    driver.beginInput?.();
    const enterHeld = driver.enterHeld?.();
    const keys = enterHeld ? driver.heldKeys?.() : [];
    let window;
    // Wayland has no local control map. Don't open GNOME's screen-sharing
    // dialog just to report that a number command has no matching control.
    if (!localWorkflow && (command === undefined || !compositor))
      window = (await release())?.window;
    if (token !== epoch) return;
    // Keys must reach the window people came from, however they sent this.
    if (enterHeld || (window && ["press", "type"].includes(step?.action))) {
      await waitKeys(driver.waitForEnterRelease, {
        signal: guard.signal,
        window,
        keys,
      });
      if (token !== epoch) return;
    }

    const quickReply = !saved && quickTools.run(input);
    if (quickReply) {
      setTurnRoute("quick");
      logger.info("run", "route=quick");
      if (token === epoch) finish(quickReply, "reply");
      return;
    }
    if (saved) {
      setTurnRoute("workflow");
      logger.info("run", "route=workflow");
      await delay(35);
      if (token !== epoch) return;
      const { signal } = guard;
      let kind = "done";
      const result = await runWorkflow(input, false, () => (kind = "reply"));
      if (token !== epoch || signal.aborted) return;
      // Taking over pauses a workflow like any other request.
      if (result.startsWith("Paused · ")) stop(result);
      else finish(tr(result), kind);
    } else if (step) {
      setTurnRoute("shortcut");
      logger.info("run", "route=shortcut " + logger.stepSummary(step));
      if (!["label", "open", "record"].includes(step.action)) await delay(35);
      if (token !== epoch) return;
      const result =
        step.action === "numbers"
          ? await navigate(step.command)
          : await act([step], true);
      if (token === epoch) {
        shortcuts.completed(step);
        const done = tr("Done");
        // Advice about the numbers isn't a success. It goes in the bar.
        // So is another app opening in place of the one asked for.
        const note =
          result === movedTargetNote ||
          (step.action === "open" && !!result) ||
          (step.action === "numbers" && result && result !== done);
        finish(result || done, note ? "note" : "done");
      }
    } else {
      if (target) {
        arm();
        status(tr("Looking at your screen"));
      }
      if (await guard.point(input, config.language)) {
        setTurnRoute("point");
        logger.info("run", "route=point");
        if (token === epoch) finish(tr("Marked"));
        return;
      }
      if (token !== epoch) return;
      if (!configured()) {
        setTurnRoute("unconfigured");
        logger.info("run", "route=unconfigured");
        finish(tr("Couldn’t find that on your screen."), "reply");
        return;
      }
      setTurnRoute("ai");
      const prompt = after
        ? `Already done: "${after}". It is on the screen now. Next: ${input}`
        : input;
      logger.info("run", "route=ai provider=" + provider() + " input=" + input);
      logger.info("send", `ai_prompt="${prompt}"`);
      const client = connect();
      waiting = true;
      const request = client.ask(prompt);
      // Realtime starts its own epoch synchronously inside ask().
      const requestEpoch = epoch;
      await request.catch((e) => {
        logger.error("ai", e.message);
        if (requestEpoch === epoch) client.fail(e.message);
      });
    }
  } catch (e) {
    logger.error("run", e?.stack || e?.message || String(e));
    if (token === epoch) {
      if (e?.changed && reviewMode() === "never")
        finish(movedTargetNote, "note");
      else stop(e.message);
    }
  }
}
function windowFor(file, options) {
  const win = new BrowserWindow({
    frame: false,
    transparent: true,
    resizable: false,
    hasShadow: false,
    show: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      sandbox: true,
      contextIsolation: true,
      backgroundThrottling: false,
    },
    ...options,
  });
  onTop(win);
  everywhere(win);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, file + ".html"));
  return win;
}
function cleanup() {
  stopSpaceWatch?.();
  clearTopEdgeWatch();
  stopKeepAwake();
  dropChain();
  numbers.clear();
  guard.reset();
  epoch++;
  disarm();
  stopActiveWatch?.();
  stopActiveWatch = null;
  clearTimeout(idleTimer);
  clearTimeout(escapeTimer);
  clearTimeout(clearMarks);
  updates.close();
  driver.close?.();
  windowsControls.closeDaemon?.();
  closeLabelWorker();
  live?.close();
  live = null;
  auth?.close();
  auth = null;
  whisper?.close();
  onDevice?.close();
  setup?.close();
}
if (relaunch) {
  app.relaunch({
    // An AppImage unmounts its own executable when it exits.
    execPath: process.env.APPIMAGE || process.execPath,
    args: [...process.argv.slice(1), "--ozone-platform=x11"],
  });
  app.exit();
} else if (
  !app.requestSingleInstanceLock({ waylandOnly }) ||
  process.argv.includes("--stop")
)
  app.quit();
else
  app.whenReady().then(() => {
    logger.init(path.join(app.getPath("userData"), "logs"));
    appNotes.init(path.join(app.getPath("userData"), "app-notes.json"));
    followSystemProxy(session.defaultSession);
    const refreshProxy = () => followProxy(provider());
    refreshProxy();
    app.on("browser-window-focus", refreshProxy);
    logger.info(
      "startup",
      `version=${app.getVersion()} platform=${process.platform} nativeUIA=${!!require("./controls/windows").nativeHelperPath()}`,
    );
    startedAtLogin = login.launchedAtLogin();
    locale = language(app.getPreferredSystemLanguages()[0] || app.getLocale());
    configPath = path.join(app.getPath("userData"), "preferences.json");
    if (driver.gnome) {
      const file = path.join(app.getPath("userData"), "gnome-session");
      driver.portal.token = {
        load: () => {
          try {
            return fs.readFileSync(file, "utf8");
          } catch {
            return null;
          }
        },
        save: (token) => saveFile(file, token),
      };
      // GNOME has its own stop button. Stop listening too, not just sharing.
      driver.portal.ended = (message) => {
        if (busy || voice) stop(message);
      };
    }
    if (fs.existsSync(configPath)) {
      try {
        const saved = JSON.parse(fs.readFileSync(configPath, "utf8"));
        if (saved && typeof saved === "object")
          config = waylandOnly ? { language: saved.language } : askLess(saved);
      } catch {
        console.warn("Could not read preferences. Using defaults.");
      }
    }
    packagedWhisper();
    useConnectorFolder(path.join(app.getPath("userData"), "connector"));
    // Voice works with every model here. Keep the choice of anyone who made one.
    if (whisper) config = { localVoice: true, ...config };
    if (!waylandOnly)
      config = {
        slow: false,
        ...config,
        onboarded: true,
        reviewMode: config.reviewMode || "never",
      };
    syncAppLock();
    session.defaultSession.setDisplayMediaRequestHandler((req, callback) => {
      if (waylandOnly || req.frame !== bar.webContents.mainFrame)
        return callback(null);
      sharing.answer(callback);
    });
    // GNOME forgets skipTaskbar when a window hides, then announces that it
    // “is ready” each time it returns. A toolbar never gets that notification.
    const type = driver.gnome ? { type: "toolbar" } : {};
    overlay = windowFor("overlay", {
      focusable: false,
      ...(mac ? { type: "panel" } : type),
      ...primary().bounds,
    });
    overlay.setIgnoreMouseEvents(true);
    if (process.platform === "win32") {
      overlay.setContentProtection(true);
      const needed = !driver.leftOut(overlay.getNativeWindowHandle());
      overlay.setContentProtection(false);
      unseen = new Unseen({ win: overlay, needed, showing: () => pointing });
    }
    bar = windowFor("bar", {
      ...compact,
      ...(mac ? { type: "panel" } : type),
    });
    toBar = mail(bar.webContents);
    visibility = new Visibility(bar);
    if (waylandOnly)
      bar.on("blur", () => {
        previous = undefined;
      });
    bar.on("focus", () => {
      barHoverOpen = false;
      clearTopEdgeWatch();
      barFocused();
    });
    bar.on("blur", () => {
      if (!useTopEdge() || busy || voice || reviewing() || setup?.active) return;
      clearTimeout(blurDockTimer);
      blurDockTimer = setTimeout(() => {
        if (
          bar &&
          !bar.isDestroyed() &&
          useTopEdge() &&
          !bar.isFocused() &&
          !busy &&
          !voice &&
          !reviewing() &&
          !setup?.active
        )
          dockTopBar();
      }, 220);
    });
    bar.webContents.on("before-input-event", (_, input) => barTyped(input));
    bar.setBounds(layout.place(primary().workArea, null));
    if (process.platform === "win32")
      stopActiveWatch = watchActiveWindow(bar, () => {
        previous = driver.active();
      });
    if (!waylandOnly) {
      onDevice = new OnDevice({
        programs: packagedPrograms("llama"),
        folder: path.join(app.getPath("userData"), "models"),
        changed: (state) => setup?.send("onDevice", state),
      });
      setup = new Setup({
        permissions: permissionState,
        transcribe: (audio, signal) =>
          transcribe(audio, fetch, signal, languageCode(config.language), tr),
        isScroll: (text) =>
          shortcuts.match(text, config.language, frontApp())?.action === "scroll",
        stopListening: () => {
          ui("reset");
          tuckBar();
        },
        showBar: show,
        remember,
      });
    }
    const toggle = () => {
      if (!bar.isVisible() && setup?.pressed()) return;
      if (!barDocked && bar.isVisible() && bar.isFocused()) {
        stop();
        tuckBar();
      } else {
        open();
      }
    };
    hotkey = new Hotkey(globalShortcut, toggle);
    // Two quick taps on Space turn Rose on, and off again. One tap on its
    // own mutes or unmutes it while it listens.
    function updateSpaceWatch() {
      stopSpaceWatch?.();
      stopSpaceWatch = null;
      if (!driver.spaceKey || waylandOnly || !config.spaceShortcuts) return;
      stopSpaceWatch = watchDoubleSpace(
        driver.spaceKey,
        () => {
          if (
            bar.isDestroyed() ||
            performance.now() < ownKeysUntil ||
            reviewing() ||
            hub?.occupied()
          )
            return;
          if (busy || voice) {
            stop();
            bar.hide();
            return;
          }
          if (setup?.pressed()) return;
          open();
          if (config.onboarded && isLive(provider())) ui("listen");
        },
        {
          onSingle: () => {
            if (setup?.trial || reviewing() || performance.now() < ownKeysUntil)
              return;
            if (voice) setMuted(!muted);
          },
        },
      );
    }
    updateSpaceWatch();
    // GNOME and the Wayland-only mode set their shortcut in the desktop.
    if (!driver.gnome && !waylandOnly)
      hotkey.start(config.shortcut).then((value) => {
        shortcut = value;
        refreshSettings();
        presence.refresh();
      });
    presence = new Presence({
      state: presenceState,
      choose,
      open: show,
      tr,
      shrink: driver.shrink,
    });
    applyPresence();
    if (!waylandOnly) updates.schedule(config.automaticUpdates);
    // macOS activates the app on its first launch. That must not reveal a
    // login start; a later Dock click still opens the bar.
    app.on("activate", (_, visible) => {
      if (setup?.active) return visible ? undefined : setup.returnToWindow();
      if (!startedAtLogin || barReady) open();
    });
    app.on("second-instance", (_, argv, _cwd, data) => {
      if (argv.includes("--stop")) {
        stop();
        tuckBar();
      } else if (argv.includes("--settings") && !waylandOnly)
        choose("settings");
      else if (
        !argv.includes(LOGIN_FLAG) &&
        Boolean(data?.waylandOnly) === waylandOnly
      )
        hub ? hub.show() : open();
    });
    function displayChanged(_, display, changedMetrics) {
      if (bar.isDestroyed()) return;
      if (onlyRoom(changedMetrics)) return position();
      if (
        displayMoved(changedMetrics) &&
        (busy || voice || reviewing() || numbers.active || numberedEpoch === epoch)
      )
        stop(tr("Display changed. Ask again."));
      if (!linux) refreshSettings();
      position();
    }
    screen.on("display-metrics-changed", displayChanged);
    screen.on("display-removed", (event, display) => {
      workScreen.removed(display.id);
      displayChanged(event, display);
    });
    if (!linux || waylandOnly) screen.on("display-added", displayChanged);
    // A login launch waits in the tray; the shortcut and tray menu still work.
    bar.once("ready-to-show", () => {
      barReady = true;
      if (app.isPackaged && process.platform === "win32")
        windowsControls.startWatchdog?.();
      if (startedAtLogin && waylandOnly) return;
      if (!waylandOnly) {
        hub = rose.start({
          hidden: startedAtLogin || !!config.onboarded,
          taskSetting: async (op, value, win) => {
            if (op === "spaceShortcuts" && typeof value === "boolean") {
              write({ ...config, spaceShortcuts: value });
              updateSpaceWatch();
            }
            if (op === "topBar" && typeof value === "boolean") {
              write({ ...config, topBar: value });
              if (value) dockTopBar();
              else {
                barDocked = false;
                barHoverOpen = false;
                clearTopEdgeWatch();
                ui("dock", false);
                if (!bar.isFocused() && !busy && !voice) bar.hide();
              }
            }
            if (op === "shareDesktop" && typeof value === "boolean") {
              journal.clear();
              write({ ...config, shareDesktop: value });
            }
            if (op === "routine" && typeof value === "boolean")
              change("reviewMode", value ? "never" : "all");
            if (op === "forgetFile") taskFiles.current = null;
            if (op === "showFile")
              shell.showItemInFolder(
                await taskFiles.verified(taskFiles.current),
              );
            if (op === "chooseFile") {
              taskFiles.current = null;
              const selection = await dialog.showOpenDialog(win, {
                title: "Choose a file for Rose",
                properties: ["openFile"],
              });
              if (!selection.canceled && !busy && !voice)
                await taskFiles.remember(selection.filePaths[0], guard.signal);
            }
          },
          setWakePref: (value) => {
            if ((config.wakeWord || false) === value) return;
            write(setOption(config, "wakeWord", value));
            if (hub) refreshSettings();
          },
          onWakeChange: () => {
            if (hub) refreshSettings();
          },
          liveReplies: (enabled) => {
            write({ ...config, liveReplies: enabled });
            if (!enabled) ui("silence");
          },
          stop,
          scan: () => updates.scan(),
          install: (version) => updates.install(version),
          daily: (enabled) => change("automaticUpdates", enabled),
          state: () => ({
            taskFile:
              taskFiles.current && path.basename(taskFiles.current.file),
            chatAudioModels,
            update: updates.status || { phase: "idle" },
            version: updates.current,
            daily: config.automaticUpdates !== false,
            packaged: app.isPackaged,
            configured: configured(),
            provider: configured() ? provider() : "local",
            model:
              voice && live?.sessionModel
                ? live.sessionModel
                : configured()
                  ? modelSettings(config, providerEnv)[provider()] || chosen
                  : "",
            direct: configured() && hearsDirectly() && config.voice !== false,
            active: !!(busy || voice || reviewing()),
            voice: !!voice,
            muted: !!muted,
            topBar: config.topBar !== false,
            spaceShortcuts: !!config.spaceShortcuts,
            spaceSupported: !!driver.spaceKey,
            shareDesktop: !!config.shareDesktop,
            startingMic: awaitingMic,
            liveReplies: config.liveReplies !== false,
            review: reviewMode(),
            privateApp: config.privateApp || "",
            excludeApps: config.excludeApps || [],
            appNotes: appNotes.list(),
            shortcut: shortcut ? labels(shortcut).join(" + ") : "",
          }),
          setLock: (privateApp, excludeApps) => {
            const cleaned = Array.isArray(excludeApps)
              ? excludeApps.map((s) => String(s).trim()).filter(Boolean)
              : String(excludeApps || "")
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
            change("privateApp", String(privateApp || "").trim());
            change("excludeApps", cleaned);
          },
          note: (action, appName, line) => {
            if (action === "add") return appNotes.addNote(appName, line);
            if (action === "remove") return appNotes.removeApp(appName);
            return appNotes.list();
          },
          panel: async (page) => {
            if (["key", "server"].includes(page)) {
              bar.hide();
              setup.open(page);
              return;
            }
            await show();
            ui("open", page === "ai" && !configured() ? "switch" : page);
          },
          reusePage,
          dropChain,
          queueFollowUp,
          directOpen,
          opened: (url, where) =>
            rememberAction("Opened " + new URL(url).hostname + " in " + where),
          dispatch: async (op, text) => {
            if (op === "send" && directOpen(text)) {
              previous = driver.active?.();
              ui("prepare");
              request = text;
              settleAfterBarClick();
              await run(text);
              return;
            }
            await show();
            ui("prepare");
            if (op === "voice") ui("listen");
            else if (op === "send") {
              request = text;
              settleAfterBarClick();
              await run(text);
            }
          },
        });
        scheduleUpdates();
        if (["local", "live"].includes(config.wakeWord) && config.voice !== false)
          hub.setWake(config.wakeWord);
        if (useTopEdge() && !startedAtLogin && config.onboarded)
          dockTopBar(true);
        return;
      }
      if (!waylandOnly && !config.onboarded)
        return setup.open(config.setupStep || "welcome");
      if (process.argv.includes("--settings") && !waylandOnly)
        return choose("settings");
      visibility.showOnReady(show, voice);
    });
    bar.on("closed", () => {
      cleanup();
      app.quit();
    });
  });
app.on("will-quit", () => {
  cleanup();
  globalShortcut.unregisterAll();
});
