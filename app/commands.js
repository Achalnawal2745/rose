const { quickCommand } = require("./languages");
const { shortcut } = require("./shortcuts");
const { windowsApps, hasStartApp } = require("./windows-apps");
const windows = require("./window-control");
const { parseTileCommand } = require("./tile");
const { fileActions, validateFile } = require("./task-files");
const logger = require("./logger");
const { parse: calculation, expression: arithmetic } = require("./calculator");
const folders = ["desktop", "downloads", "documents", "pictures", "videos"];
const programs = {
  calendar: ["Calendar", "outlookcal:"],
  mail: ["Mail", "mailto:"],
  calculator: ["Calculator", "calc.exe"],
  notes: ["Notes", "notepad.exe"],
  files: ["Finder", "explorer.exe"],
  browser: ["Safari", "https://www.google.com"],
  settings: ["System Settings", "ms-settings:"],
  music: ["Music", "spotify:"],
  camera: ["Photo Booth", "microsoft.windows.camera:"],
  spotify: ["Spotify", "spotify:"],
  chrome: ["Google Chrome", "chrome.exe"],
  slack: ["Slack", "slack:"],
  textedit: ["TextEdit", "notepad.exe"],
  notepad: ["TextEdit", "notepad.exe"],
};
const appNames = [...Object.keys(programs), ...folders];
if (process.platform === "win32") appNames.push(...windowsApps);
// Names models often use for the same programs.
const aliases = {
  safari: "browser",
  "web browser": "browser",
  "default browser": "browser",
  "google chrome": "chrome",
  "microsoft edge": "edge",
  "microsoft word": "word",
  "microsoft excel": "excel",
  "microsoft teams": "teams",
  "visual studio code": "vscode",
  "vs code": "vscode",
  "antigravity ide": "antigravity",
  finder: "files",
  "file explorer": "files",
  explorer: "files",
  "windows explorer": "files",
  "this pc": "files",
  "my computer": "files",
  folder: "files",
  "system settings": "settings",
  "system preferences": "settings",
  "photo booth": "camera",
  "apple music": "music",
};
// "Chrome", "Google Chrome.app" and "Safari" mean listed programs.
function appName(text) {
  const name = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\.app$/, "");
  return Object.hasOwn(aliases, name) ? aliases[name] : name;
}
function windowTarget(text) {
  const name = appName(text);
  if (folders.includes(name)) return "files";
  if (name === "notes" || name === "textedit") return "notepad";
  return name;
}
// Every desktop driver accepts these chords.
const chordPattern =
  "(?:(?:primary|ctrl|alt|shift|meta)\\s*\\+\\s*){0,4}(?:[a-z0-9,./=[\\]-]|space|enter|tab|escape|backspace|delete|home|end|left|right|up|down|pageup|pagedown|multiply|add|subtract|divide|meta)";
const chordOnly = new RegExp("^" + chordPattern + "$", "i");
// Models and people spell the same keys many ways. Map every alias onto a
// canonical chord the drivers and chordPattern already accept.
const aliasKeys = {
  control: "ctrl",
  ctl: "ctrl",
  cmd: "primary",
  command: "primary",
  win: "meta",
  windows: "meta",
  super: "meta",
  os: "meta",
  gui: "meta",
  option: "alt",
  opt: "alt",
  return: "enter",
  cr: "enter",
  esc: "escape",
  del: "delete",
  bs: "backspace",
  spacebar: "space",
  "space bar": "space",
  arrowup: "up",
  arrow_up: "up",
  "arrow up": "up",
  arrowdown: "down",
  arrow_down: "down",
  "arrow down": "down",
  arrowleft: "left",
  arrow_left: "left",
  "arrow left": "left",
  arrowright: "right",
  arrow_right: "right",
  "arrow right": "right",
  pgup: "pageup",
  page_up: "pageup",
  "page up": "pageup",
  prior: "pageup",
  pgdn: "pagedown",
  page_down: "pagedown",
  "page down": "pagedown",
  next: "pagedown",
  equal: "=",
  equals: "=",
  minus: "-",
  dash: "-",
  hyphen: "-",
  comma: ",",
  period: ".",
  dot: ".",
  slash: "/",
  forwardslash: "/",
  bracketleft: "[",
  leftbracket: "[",
  bracketright: "]",
  rightbracket: "]",
  "*": "multiply",
  asterisk: "multiply",
  times: "multiply",
  plus: "add",
  "numpad+": "add",
  "numpad-": "subtract",
  "numpad*": "multiply",
  "numpad/": "divide",
  numpad_multiply: "multiply",
  numpad_add: "add",
  numpad_subtract: "subtract",
  numpad_divide: "divide",
  numpad_decimal: ".",
  decimal: ".",
  ...Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [
      ["numpad" + i, String(i)],
      ["numpad_" + i, String(i)],
      ["num" + i, String(i)],
    ]).flat(),
  ),
};
// Empty components stay in the result so chordOnly and the drivers reject
// "+delete", "ctrl++a" and "ctrl+enter+" instead of dropping them. A literal
// plus stays unsupported: unshifted "=" types "=" on a US layout.
function normalizeShortcut(value) {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\+\s*/g, "+")
    .split("+")
    .map((part) => (Object.hasOwn(aliasKeys, part) ? aliasKeys[part] : part))
    .join("+");
}

// Workflows also accept these prefixes but their values are case-sensitive.
function withoutCommandPrefix(input) {
  return input
    .replace(
      /^(?:(?:hey|hi|hello|okay|ok),?\s+(?:rose|rows)|rose),?\s+/i,
      "",
    )
    .replace(/^(?:please,?\s+)?(?:can|could)\s+you\s+/i, "")
    .replace(/^please,?\s+/i, "");
}
function spoken(input) {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .trim()
    .replace(/\s+/g, " ");
  return withoutCommandPrefix(text).replace(/,? please$/, "");
}
const chineseCommands = (language = "auto") =>
  ["auto", "zh", "zh-Hans", "zh-Hant"].includes(language);
const arrows = { 左: "left", 右: "right", 上: "up", 下: "down" };

function local(input, language, platform = process.platform, frontApp = null) {
  input = require("./rose-commands").translateCommand(input, platform);
  const typed = /^type ([\s\S]+)$/i.exec(input.trimStart());
  if (typed && typed[1].trim()) return { action: "type", text: typed[1] };
  const label = /^label ([\s\S]+)$/i.exec(input.trim());
  if (label) return { action: "label", text: label[1], x: 500, y: 400 };
  // Arithmetic is worked out locally and keyed into the Calculator.
  const sum = calculation(withoutCommandPrefix(input.trim()));
  if (sum)
    return {
      action: "calculate",
      expression: sum.expression,
      calculator: sum.calculator,
    };
  if (chineseCommands(language)) {
    if (
      /^(?:打开|打開|开启|開啟) *(?:Google +)?Chrome[。！.!]?$/i.test(
        input.trim(),
      )
    )
      return { action: "open", text: "chrome" };
    const arrow = /^按下?向([左右上下])[键鍵][。！.!]?$/.exec(input.trim());
    if (arrow) return { action: "press", text: arrows[arrow[1]] };
  }
  const text = spoken(input);
  if (
    /^(?:save (?:a |the )?screenshot here|screenshot (?:yahan|yaha|idhar) (?:pe |par )?save (?:karo|kar do|kar de))$/.test(
      text,
    )
  )
    return { action: "save_screenshot", text: "choose" };
  const folder =
    /^(?:save (?:a |the )?screenshot (?:to|in|on) (?:my )?|screenshot (?:leke |le kar |lekar )?)(desktop|downloads|pictures|documents)(?: (?:mein|me|pe|par) save (?:kar do|karo|kar de))?$/.exec(
      text,
    );
  if (folder) return { action: "save_screenshot", text: folder[1] };
  if (
    /^(?:choose a file|select (?:a |this )?file|(?:is |ye |yeh )?file (?:ko )?(?:yahan |yaha )?(?:select|choose) (?:karo|kar lo|kar le|kar do))$/.test(
      text,
    )
  )
    return { action: "select_file" };
  if (
    /^(?:attach (?:the |this )?(?:file|screenshot)|(?:file|screenshot) attach (?:karo|kar do))$/.test(
      text,
    )
  )
    return { action: "attach_file" };
  if (
    /^(?:clean(?: this| the| my)? (?:link|url)|strip tracking|link clean(?: kar do| karo)?|url clean(?: karo)?)$/.test(
      text,
    )
  )
    return { action: "clean_url" };
  if (
    /^(?:keep(?: my| the)? (?:pc|computer|screen|display) awake|stay awake|don't sleep|pc ko jagaye rakho)$/.test(
      text,
    )
  )
    return { action: "keep_awake", enabled: true };
  if (
    /^(?:stop keeping awake|allow sleep|let(?: my| the)? (?:pc|computer|screen) sleep|sleep allow karo)$/.test(
      text,
    )
  )
    return { action: "keep_awake", enabled: false };
  if (platform !== "linux") {
    const windowStep = windows.windowCommand(text);
    if (windowStep) return windowStep;
    const tileStep = parseTileCommand(text);
    if (tileStep) return tileStep;
  }
  if (
    /^(?:save (?:a |the )?screenshot|take (?:a )?screenshot and save it|screenshot (?:le(?: lo)?(?: aur)? )?save (?:karo|kar do|kar de)|screenshot (?:lo|le lo|le)|स्क्रीनशॉट (?:ले लो|लो|सेव करो))$/u.test(
      text,
    )
  )
    return { action: "save_screenshot" };
  // "Open up Safari", "open the calculator app" and "open my pictures folder".
  const open =
    /^open (?:up )?(?:(?:my|the) )?([a-z ]+?)(?: (app|folder))?$/.exec(text);
  if (open) {
    const name = appName(open[1]);
    const kind = open[2];
    if (
      (kind !== "app" && folders.includes(name)) ||
      (kind !== "folder" &&
        (Object.hasOwn(programs, name) ||
          (platform === "win32" &&
            !folders.includes(name) &&
            (windowsApps.includes(name) || hasStartApp(name)))))
    )
      return { action: "open", text: name };
  }
  const step = shortcut(text, platform, frontApp);
  if (step) return step;
  if (platform === "win32") {
    const muteApp = /^(mute|unmute) (?:the )?([a-z][a-z0-9 ]{0,24})$/.exec(text) ||
      /^([a-z][a-z0-9 ]{0,24}) (?:ko )?(mute|unmute)(?: kar do| kar de| karo)?$/.exec(text);
    if (muteApp) {
      const isPrefix = muteApp[1] === "mute" || muteApp[1] === "unmute";
      const op = isPrefix ? muteApp[1] : muteApp[2];
      const rawTarget = (isPrefix ? muteApp[2] : muteApp[1]).trim();
      const target = appName(rawTarget);
      if (
        target &&
        !["mic", "microphone", "rose", "sound", "audio", "tab", "video", "player"].includes(target)
      )
        return { action: "app_audio", op, text: target };
    }
    const volApp =
      /^(?:set )?([a-z][a-z0-9 ]{0,24}) volume (?:to )?(\d{1,3})\s*%?$/.exec(text) ||
      /^set volume of ([a-z][a-z0-9 ]{0,24}) (?:to )?(\d{1,3})\s*%?$/.exec(text);
    if (volApp) {
      const target = appName(volApp[1].trim());
      const value = Math.max(0, Math.min(100, Number(volApp[2])));
      if (target && Number.isInteger(value))
        return { action: "app_audio", op: "volume", text: target, value };
    }
  }
  // Keep punctuation keys (press primary+.) intact and accept key aliases.
  // Normalize and validate each candidate in order: the raw text, then
  // prefixes stripped with the literal period kept, then the spoken form.
  // An invalid candidate falls through, so negations and added actions that
  // merely contain "press ..." stay rejected.
  const key = /^press ([\s\S]+)$/i;
  const spaced = input.trim().replace(/\s+/g, " ");
  for (const candidate of [input.trim(), withoutCommandPrefix(spaced), text]) {
    const chord = key.exec(candidate);
    if (!chord) continue;
    // Speech often omits the plus signs. Only split leading modifiers,
    // leaving names like "page down" and the model's grammar intact.
    let press = normalizeShortcut(chord[1]);
    if (!press.includes("+") && press.includes(" ")) {
      const words = press.split(" ");
      const modifiers = [];
      while (modifiers.length < 4 && words.length > 1) {
        const key = normalizeShortcut(words[0]);
        if (!/^(primary|ctrl|alt|shift|meta)$/.test(key)) break;
        modifiers.push(key);
        words.shift();
      }
      const name = words
        .join(" ")
        .replace(/^(left|right|up|down) arrow(?: key)?$/, "$1");
      press = [...modifiers, normalizeShortcut(name)].join("+");
    }
    if (chordOnly.test(press)) return { action: "press", text: press };
  }
  if (text === "click") return { action: "click" };
  const record = /^record (\d+)(?: seconds?)?$/.exec(text);
  if (record) return { action: "record", seconds: +record[1] };
  return quickCommand(input, language);
}

// Only exact, single navigation commands can bypass a ChatGPT turn.
function navigation(step) {
  return (
    step?.action === "scroll" ||
    step?.action === "open" ||
    step?.action === "calculate" ||
    (step?.action === "press" &&
      /^(?:primary\+[0-9tfl=-]|ctrl\+(?:shift\+)?tab|pageup|pagedown|left|right|up|down)$/.test(
        step.text,
      ))
  );
}

// Resolve a short follow-up only after a successful local scroll. Never infer
// clicks, target coordinates, or a direction from a model's previous actions.
class LocalCommands {
  constructor(now = () => performance.now()) {
    this.now = now;
  }
  reset() {
    this.previous = null;
  }
  match(input, language = "auto", frontApp = null) {
    const step = this.peek(input, language, frontApp);
    this.reset();
    return step;
  }
  // The same answer, without using up the follow-up.
  peek(input, language = "auto", frontApp = null) {
    const { previous } = this;
    const s = spoken(input);
    if (previous && this.now() - previous.at < 15000) {
      if (
        /^(?:a little more|a bit more|scroll a little more|scroll a bit more)$/.test(
          s,
        ) ||
        (chineseCommands(language) &&
          /^(?:再滚动一点|再滾動一點|再捲動一點)[。！？.!?]?$/.test(
            input.trim(),
          ))
      )
        return { action: "scroll", dy: previous.direction * 200 };
      if (/^(?:again|once more|one more time|keep scrolling)$/.test(s))
        return { action: "scroll", dy: previous.dy || previous.direction * 600 };
      if (/^(?:another|one more|next)(?: full)? (?:page|screen)$/.test(s))
        return {
          action: "scroll",
          dy:
            Math.abs(previous.dy || 0) >= 400
              ? previous.dy
              : previous.direction * 850,
        };
    }
    return local(input, language, process.platform, frontApp);
  }
  completed(step) {
    if (step.action === "scroll" && step.dy)
      this.previous = {
        at: this.now(),
        direction: Math.sign(step.dy),
        dy: step.dy,
      };
  }
}
const actions = [
  ...windows.operations,
  "tile_windows",
  ...fileActions,
  "open",
  "focus",
  "move",
  "click",
  "double_click",
  "right_click",
  "scroll",
  "press",
  "type",
  "label",
  "box",
  "line",
  "circle",
  "ellipse",
  "arrow",
  "step",
  "card",
  "pen",
  "marker",
  "answer",
  "erase",
  "copy_region",
  "record",
  "wait",
];
const overlayActions = [
  "label",
  "box",
  "line",
  "circle",
  "ellipse",
  "arrow",
  "step",
  "card",
  "pen",
  "marker",
  "answer",
  "erase",
];
const SAFE_COLOR = /^(?:[a-z]{3,20}|#[0-9a-f]{6}(?:[0-9a-f]{2})?)$/i;
const { effects } = require("./controls/cost");
const number = { type: "number", minimum: 0, maximum: 1000 };
const maxSteps = 8;
const tool = {
  type: "function",
  name: "desktop",
  description: `Perform 1–${maxSteps} ordered actions per call, including waits and rich overlay guides (box, circle, ellipse, arrow, step, card, pen, marker, answer, erase). All positions and dimensions use 0 to 1000 on each axis. Inspect the new screen before the next batch.`,
  parameters: {
    type: "object",
    required: ["steps"],
    properties: {
      steps: {
        type: "array",
        minItems: 1,
        maxItems: maxSteps,
        items: {
          type: "object",
          required: ["action", "effect"],
          properties: {
            action: { type: "string", enum: actions },
            id: { type: "string", description: "Optional mark id for updating or erase" },
            color: { type: "string", description: "CSS color or #RRGGBB" },
            keep: { type: "boolean", description: "Keep mark until erased or cleared" },
            straight: { type: "boolean", description: "Draw arrow without curve" },
            width: { type: "number", minimum: 1, maximum: 24 },
            step: { type: "integer", minimum: 1, maximum: 99 },
            r: number,
            x: number,
            y: number,
            w: number,
            h: number,
            x2: number,
            y2: number,
            points: {
              type: "array",
              minItems: 2,
              maxItems: 48,
              items: { type: "array", minItems: 2, maxItems: 2, items: number },
            },
            text: {
              type: "string",
              description:
                "For focus give words of a title from the open windows list. For window commands use a named app (" +
                Object.keys(windows.apps).join(", ") +
                "). For save_screenshot omit text or use desktop, documents, downloads, pictures or choose. For select_file give a basename or omit it for a picker. For gmail_compose provide one email address. Omit text for attach_file. Otherwise literal typing, label, card, answer markdown, shortcut or app name: " +
                appNames.join(", "),
            },
            target: {
              type: "string",
              description:
                "For clicks: the visible text or accessible name of the element to click, e.g. Search or Subscribe. Used to land exactly on it.",
            },
            dy: {
              type: "integer",
              description: "Scroll amount. Positive down.",
            },
            seconds: {
              type: "number",
              description: "Recording length, 1–15 seconds",
            },
            effect: {
              type: "string",
              enum: effects,
              description:
                "What this step itself causes. pay: buys, books or orders. delete: removes anything. send: sends, posts, publishes or shares. move: moves or renames files. run: runs a command. agree: accepts terms, installs or grants access. Accepting cookies is none, not agree. Otherwise none. Rose asks the person first.",
            },
          },
        },
      },
    },
  },
};
class InvalidPlan extends Error {
  constructor(message, hint = "") {
    super(message);
    this.hint = hint;
  }
}
const planAgain = ({ message, hint }) =>
  [
    `Nothing ran. ${message.replace(/\.$/, "")}.`,
    hint,
    "Do not repeat earlier actions. Send a corrected plan in a new desktop call, or answer if no action is needed.",
  ]
    .filter(Boolean)
    .join(" ");
function validate(steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > maxSteps)
    throw new InvalidPlan(
      `Expected 1–${maxSteps} actions`,
      `Send 1 to ${maxSteps} steps in steps.`,
    );
  for (const s of steps) {
    // "calculate" never comes from the model's tool list, only from local
    // commands. Its expression is parsed again here and before it runs.
    if (s?.action === "calculate") {
      if (
        typeof s.expression !== "string" ||
        s.expression.length > 200 ||
        !arithmetic(s.expression)
      )
        throw Error("Rose couldn't read that calculation.");
      if (steps.length > 1) throw Error("Calculate runs on its own.");
      s.calculator = s.calculator === true;
      continue;
    }
    // "tile_windows" only comes from local grid/corner tiling rules.
    if (s?.action === "tile_windows") {
      if (!Number.isInteger(s.count) || s.count < 1 || s.count > 9)
        throw Error("Expected 1–9 tiled windows.");
      if (
        s.urls !== undefined &&
        (!Array.isArray(s.urls) ||
          s.urls.length > 9 ||
          !s.urls.every(
            (u) =>
              typeof u === "string" &&
              (u === "" || /^https?:\/\//i.test(u)),
          ))
      )
        throw Error("Invalid tile URL");
      continue;
    }
    if (s?.action === "clean_url") {
      if (steps.length > 1) throw Error("Clean link runs on its own.");
      continue;
    }
    if (s?.action === "keep_awake") {
      if (steps.length > 1 || typeof s.enabled !== "boolean")
        throw Error("Invalid keep_awake action.");
      continue;
    }
    if (s?.action === "app_audio") {
      if (
        steps.length > 1 ||
        !["mute", "unmute", "volume"].includes(s.op) ||
        typeof s.text !== "string" ||
        !s.text.trim()
      )
        throw Error("Invalid app_audio action.");
      if (
        s.op === "volume" &&
        (!Number.isInteger(s.value) || s.value < 0 || s.value > 100)
      )
        throw Error("Volume must be 0–100.");
      continue;
    }
    if (!s || !actions.includes(s.action)) throw Error("Unsupported action");
    const { action: a, x, y, w, h } = s;
    if (fileActions.includes(a)) validateFile(s);
    if (windows.operations.includes(a)) {
      const target =
        typeof s.text === "string" ? windowTarget(s.text) : "";
      const dynamicWin =
        process.platform === "win32" &&
        target.length >= 2 &&
        target.length <= 80 &&
        !/\.exe$/i.test(target) &&
        !/[\p{Cc}\p{Cf}]/u.test(target);
      if (!target || (!Object.hasOwn(windows.apps, target) && !dynamicWin)) {
        logger.warn("validate", "Unsupported window target: " + String(s.text ?? ""));
        throw Error("Unsupported window target");
      }
      s.text = target;
    }
    if (
      ["open", "type", "press", "label", "card", "answer"].includes(a) &&
      (typeof s.text !== "string" || !s.text || s.text.length > 5000)
    )
      throw Error("Invalid text");
    if (s.color !== undefined) {
      if (typeof s.color === "string" && SAFE_COLOR.test(s.color.trim()))
        s.color = s.color.trim();
      else delete s.color;
    }
    if (s.id !== undefined) {
      if (typeof s.id === "string" && s.id.trim()) s.id = s.id.trim().slice(0, 48);
      else delete s.id;
    }
    if (s.width !== undefined && (!Number.isFinite(s.width) || s.width < 1 || s.width > 24))
      delete s.width;
    if (a === "step" && (!Number.isInteger(s.step) || s.step < 1 || s.step > 99))
      throw Error("Invalid step");
    if (["pen", "marker"].includes(a)) {
      if (
        !Array.isArray(s.points) ||
        s.points.length < 2 ||
        s.points.length > 48 ||
        !s.points.every(
          (pt) =>
            Array.isArray(pt) &&
            pt.length === 2 &&
            pt.every((n) => Number.isFinite(n) && n >= 0 && n <= 1000),
        )
      )
        throw Error("Invalid stroke");
    }
    // An optional hint for local targeting. Drop anything unusable instead
    // of failing the whole call.
    if (s.target !== undefined) {
      const target =
        typeof s.target === "string"
          ? s.target
              .replace(/[\p{Cc}\p{Cf}]/gu, " ")
              .trim()
              .slice(0, 120)
          : "";
      if (target && a.includes("click")) s.target = target;
      else delete s.target;
    }
    if (a === "focus") {
      const words =
        typeof s.text === "string"
          ? s.text
              .replace(/[\p{Cc}\p{Cf}]/gu, " ")
              .trim()
              .slice(0, 120)
          : "";
      if (!words) throw Error("Invalid window name");
      s.text = words;
    }
    if (a === "open") {
      const name = appName(s.text);
      if (!appNames.includes(name) && !(process.platform === "win32" && hasStartApp(name))) {
        logger.warn("validate", "Unsupported app: " + s.text);
        throw Error("Unsupported app");
      }
      s.text = name;
    }
    if (a === "press") {
      const raw = s.text;
      s.text = normalizeShortcut(s.text);
      // Models sometimes "press" a symbol or a whole sum, like "+" or "8*5".
      // Those are characters to type, not shortcuts, so type them instead of
      // failing the whole request.
      if (!chordOnly.test(s.text) && /^[0-9+\-*/=.()% ]{1,40}$/.test(raw.trim())) {
        s.action = "type";
        s.text = raw.trim();
        continue;
      }
      if (!chordOnly.test(s.text)) {
        logger.warn("validate", "Unsupported shortcut: raw=" + raw + " norm=" + s.text);
        throw Error("Unsupported shortcut");
      }
    }
    if (a === "scroll" && (!Number.isInteger(s.dy) || Math.abs(s.dy) > 3000))
      throw Error("Invalid scroll amount");
    if (
      a === "record" &&
      (!Number.isInteger(s.seconds) || s.seconds < 1 || s.seconds > 15)
    )
      throw Error("Record 1–15 seconds");
    if (
      ["move", "label", "line", "box", "circle", "ellipse", "arrow", "step", "card", "answer", "copy_region"].includes(a) ||
      (a !== "pen" && a !== "marker" && a !== "erase" && (x != null || y != null))
    ) {
      if (![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000))
        throw Error("Invalid position");
    }
    if (a === "circle" && (!Number.isFinite(s.r) || s.r <= 0 || s.r > 1000))
      throw Error("Invalid circle");
    if (a === "arrow") {
      const hasEnd = Number.isFinite(s.x2) && s.x2 >= 0 && s.x2 <= 1000 && Number.isFinite(s.y2) && s.y2 >= 0 && s.y2 <= 1000;
      const hasBox = Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0 && x + w <= 1000 && y + h <= 1000;
      if (!hasEnd && !hasBox) throw Error("Invalid arrow");
    }
    if (
      ["box", "line", "ellipse", "copy_region"].includes(a) &&
      (![w, h].every((n) => Number.isFinite(n) && n > 0) ||
        x + w > 1000 ||
        y + h > 1000)
    )
      throw Error("Invalid region");
  }
  return steps;
}
module.exports = {
  chineseCommands,
  spoken,
  withoutCommandPrefix,
  local,
  navigation,
  normalizeShortcut,
  LocalCommands,
  programs,
  folders,
  validate,
  InvalidPlan,
  planAgain,
  overlayActions,
  tool,
  maxSteps,
};
