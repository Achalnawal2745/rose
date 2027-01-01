const path = require("node:path");
const {
  BrowserWindow,
  ipcMain,
  globalShortcut,
  screen,
  nativeImage,
} = require("electron");
const { question } = require("./question");
const { everywhere, onTop } = require("../visibility");
const logger = require("../logger");

// Compare the same patch of the proposed and current view. This catches a
// moving target even when the app offers no usable accessibility metadata.
// `area` is the place that gets the keys, in thousandths of the screen like a
// step. Its edge is included, where a ring or a warning would be drawn.
const edge = 4;
function region(frame, step, marker, area) {
  const image = nativeImage.createFromDataURL(frame);
  const { width, height } = image.getSize();
  if (!width || !height) throw Error("Cannot check the current screen.");
  if (area) {
    const left = Math.max(0, Math.floor((area.x * width) / 1000) - edge),
      top = Math.max(0, Math.floor((area.y * height) / 1000) - edge);
    const right = Math.ceil(((area.x + area.w) * width) / 1000) + edge,
      bottom = Math.ceil(((area.y + area.h) * height) / 1000) + edge;
    return image.crop({
      x: left,
      y: top,
      width: Math.min(width, right) - left,
      height: Math.min(height, bottom) - top,
    });
  }
  if (!step.action.includes("click")) return image;
  const w = Math.min(240, width),
    h = Math.min(108, height);
  const x = Math.min(
    width - w,
    Math.max(0, Math.round((step.x * width) / 1000 - w / 2)),
  );
  const y = Math.min(
    height - h,
    Math.max(0, Math.round((step.y * height) / 1000 - h / 2)),
  );
  if (marker) {
    marker.x = Math.min(width - 1, Math.round((step.x * width) / 1000)) - x;
    marker.y = Math.min(height - 1, Math.round((step.y * height) / 1000)) - y;
  }
  return image.crop({ x, y, width: w, height: h });
}
// The captured screen includes our own mouse pointer. `ignore` lists the
// pointer's area in each picture, as {left, top, right, bottom} from 0 to
// 1000, so moving onto a target never looks like the target changing.
function patchMatches(old, current, step, ignore = [], area) {
  if (!old || !current) return false;
  if (!Array.isArray(ignore)) {
    if (area === undefined) area = ignore;
    ignore = [];
  }
  if (old === current) return !nativeImage.createFromDataURL(old).isEmpty();
  const origin = {};
  const a = region(old, step, origin, area),
    b = region(current, step, null, area);
  const size = a.getSize(),
    other = b.getSize();
  if (size.width !== other.width || size.height !== other.height) return false;
  const first = a.toBitmap(),
    second = b.toBitmap();
  if (!first.length || first.length !== second.length) return false;
  const full = nativeImage.createFromDataURL(old).getSize();
  // region() reports the marker relative to the patch. Recover the patch origin.
  const left = Math.round((step.x * full.width) / 1000) - (origin.x ?? 0),
    top = Math.round((step.y * full.height) / 1000) - (origin.y ?? 0);
  const boxes = (Array.isArray(ignore) ? ignore : [])
    .filter(
      (r) => r && [r.left, r.top, r.right, r.bottom].every(Number.isFinite),
    )
    .map((r) => ({
      left: (r.left * full.width) / 1000 - left,
      top: (r.top * full.height) / 1000 - top,
      right: (r.right * full.width) / 1000 - left,
      bottom: (r.bottom * full.height) / 1000 - top,
    }));
  const skip = (x, y) =>
    boxes.some((r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom);
  // Ignore small JPEG fluctuations and a blinking caret, not a new button.
  // A text box is small, so it gets what a click's patch gets: 78 pixels.
  let different = 0;
  const limit = Math.min(
    320,
    Math.max(area ? 78 : 0, Math.ceil((first.length / 4) * 0.003)),
  );
  for (let i = 0; i < first.length; i += 4) {
    if (
      Math.abs(first[i] - second[i]) +
        Math.abs(first[i + 1] - second[i + 1]) +
        Math.abs(first[i + 2] - second[i + 2]) >
        84 &&
      !(
        boxes.length &&
        skip((i / 4) % size.width, Math.floor(i / 4 / size.width))
      ) &&
      ++different > limit
    )
      return false;
  }
  return true;
}

const besideArea = { width: 360, height: 108 };
function litUp(size, click) {
  const { width, height } = size;
  const scale = Math.min(1, Math.max(width, height) / (click.longest || 1));
  return around(size, click, {
    width: Math.round(besideArea.width * scale),
    height: Math.round(besideArea.height * scale),
  });
}
function around({ width, height }, { x, y }, patch) {
  const w = Math.min(patch.width, width),
    h = Math.min(patch.height, height);
  const at = (middle, length, most) =>
    Math.min(most - length, Math.max(0, Math.round(middle - length / 2)));
  return {
    x: at((x * width) / 1000, w, width),
    y: at((y * height) / 1000, h, height),
    width: w,
    height: h,
  };
}
// Whether anything there changed that patchMatches lets through, such as one
// digit in the display of a calculator. A blinking cursor doesn't count. With
// `except`, nor does what's around that click, where a button can light up.
function smallChange(old, current, area, except) {
  if (!old || !current || old === current) return false;
  const step = { action: "wait" };
  const a = region(old, step, null, area),
    b = region(current, step, null, area);
  const { width, height } = a.getSize(),
    other = b.getSize();
  if (width !== other.width || height !== other.height) return false;
  const full = nativeImage.createFromDataURL(old).getSize();
  const left = area ? Math.max(0, Math.floor((area.x * full.width) / 1000) - edge) : 0;
  const top = area ? Math.max(0, Math.floor((area.y * full.height) / 1000) - edge) : 0;
  const own =
    except && Number.isFinite(except.x) && Number.isFinite(except.y)
      ? litUp(full, except)
      : null;
  const spared = (x, y) =>
    x >= own.x && y >= own.y && x < own.x + own.width && y < own.y + own.height;
  const first = a.toBitmap(),
    second = b.toBitmap();
  const columns = new Set(),
    rows = new Set();
  for (let i = 0; i < first.length; i += 4) {
    if (
      Math.abs(first[i] - second[i]) +
        Math.abs(first[i + 1] - second[i + 1]) +
        Math.abs(first[i + 2] - second[i + 2]) <=
      84
    )
      continue;
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width);
    if (own && spared(left + x, top + y)) continue;
    columns.add(x);
    rows.add(y);
  }
  return columns.size > 3 && rows.size > 1 && columns.size * 4 >= rows.size;
}

let pending,
  counter = 0;
const shortcut = "CommandOrControl+Shift+Enter";
const width = 352;
const wait = 24000;
// A click that was already on its way shouldn't answer a new question.
const settle = 400;

function pictureOf(step, frame, item) {
  if (step.action.includes("click")) {
    const marker = {};
    const picture = region(frame, step, marker).toDataURL();
    // Ring the whole control when its size is known.
    if (item) {
      const size = nativeImage.createFromDataURL(frame).getSize();
      marker.w = (item.w * size.width) / 1000 || 0;
      marker.h = (item.h * size.height) / 1000 || 0;
    }
    return { picture, marker };
  }
  if (step.action !== "copy_region") return {};
  const image = region(frame, step),
    size = image.getSize();
  const picture = image
    .crop({
      x: Math.floor((size.width * step.x) / 1000),
      y: Math.floor((size.height * step.y) / 1000),
      width: Math.max(1, Math.floor((size.width * step.w) / 1000)),
      height: Math.max(1, Math.floor((size.height * step.h) / 1000)),
    })
    .resize(
      size.width * step.w > size.height * step.h
        ? { width: 320 }
        : { height: 180 },
    )
    .toDataURL();
  return { picture };
}

function approve(
  proposal,
  tr,
  {
    locale = "en",
    display,
    anchor,
    globalKeys = true,
    listen: listener,
    onClick,
    onShortcut,
    onVisible,
    onEnd,
    onStop,
  } = {},
) {
  const { step, frame, signal } = proposal;
  if (signal.aborted || pending) return Promise.resolve(false);
  const mac = process.platform === "darwin";
  const listen = typeof listener === "function" ? listener : undefined;
  const words = question(proposal, tr, {
    voice: !!listen,
    keys: globalKeys ? (mac ? "⌘ ⇧ Return" : "Ctrl + Shift + Enter") : "",
  });
  const { picture, marker } = pictureOf(step, frame, proposal.item);
  return new Promise((resolve) => {
    const { workArea } = display || screen.getPrimaryDisplay();
    const { x, y, height } = workArea;
    // Place right below the bar so the approval dialog is never covered by it.
    const center = anchor?.center ?? x + workArea.width / 2;
    const top = anchor ? anchor.top + 48 : y + 7;
    const panelX = Math.round(
      Math.max(x, Math.min(center - width / 2, x + workArea.width - width)),
    );
    const panel = new BrowserWindow({
      focusable: false,
      frame: false,
      transparent: true,
      resizable: false,
      hasShadow: mac,
      show: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      width,
      height: 200,
      x: panelX,
      y: Math.round(top),
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        // The hidden panel must decode the preview before it can be shown.
        backgroundThrottling: false,
        preload: path.join(__dirname, "review-preload.js"),
      },
    });
    let registered = false,
      ready = 0,
      read = false,
      voice;
    const trusted = (event) =>
      !panel.isDestroyed() &&
      event.sender === panel.webContents &&
      event.senderFrame === panel.webContents.mainFrame;
    const respond = (event, answer) => {
      if (!trusted(event)) return;
      onClick?.(answer === true);
      if (answer === "stop") {
        finish(false, "stop");
        onStop?.();
      } else if (answer !== true) finish(false, "no");
      else if (read && performance.now() - ready >= settle)
        finish(true, "allow");
    };
    const reached = (event) => {
      if (trusted(event)) read = true;
    };
    const painted = (event, size) => {
      if (!trusted(event) || ready || pending !== panel) return;
      const tall = Math.min(
        height - 24,
        Math.max(120, Number.isFinite(size) ? Math.ceil(size) : 200),
      );
      const panelY = Math.round(Math.max(y, Math.min(top, y + height - tall)));
      panel.setBounds({
        x: panelX,
        y: panelY,
        width,
        height: tall,
      });
      onVisible?.(true);
      panel.setAlwaysOnTop(true, "pop-up-menu");
      panel.showInactive();
      panel.moveTop?.();
      ready = performance.now();
      logger.info("review", `shown title="${words.title}" bounds=${panelX},${panelY} ${width}x${tall}`);
      registered =
        globalKeys &&
        globalShortcut.register(shortcut, () => {
          if (pending !== panel || signal.aborted || !read) return;
          onShortcut?.();
          finish(true, "allow");
        });
      // Start after the question is on screen. Only a whole “Allow” counts,
      // and paying, deleting and running commands can’t be allowed this way.
      voice = listen?.({
        words: { yes: words.yes, no: words.no },
        answer: (yes) => {
          if (pending !== panel) return;
          if (!yes) finish(false, "no");
          else if (words.spoken && read) finish(true, "allow");
        },
        level: (value) =>
          panel.isDestroyed() || panel.webContents.send("level", value),
      });
    };
    const finish = (answer = false, why = "gone") => {
      if (pending !== panel) return;
      pending = null;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      ipcMain.off("opensky:review", respond);
      ipcMain.off("opensky:painted", painted);
      ipcMain.off("opensky:read", reached);
      if (registered) globalShortcut.unregister(shortcut);
      voice?.close();
      if (!panel.isDestroyed()) panel.destroy();
      if (ready) onVisible?.(false);
      const allowed = answer && !!ready && !signal.aborted;
      onEnd?.(allowed ? "allow" : why, words);
      resolve(allowed);
    };
    const cancel = () => finish(false);
    pending = panel;
    counter++;
    const timer = setTimeout(() => finish(false, "timeout"), wait);
    signal.addEventListener("abort", cancel, { once: true });
    ipcMain.on("opensky:review", respond);
    ipcMain.on("opensky:painted", painted);
    ipcMain.on("opensky:read", reached);
    panel.webContents.once("preload-error", (_, err) => {
      logger.error("review", "preload-error: " + (err?.message || err));
      cancel();
    });
    panel.on("closed", cancel);
    panel.webContents.once("render-process-gone", (_, details) => {
      logger.error("review", "renderer-gone: " + details?.reason);
      cancel();
    });
    panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    panel.webContents.on("will-navigate", (e) => e.preventDefault());
    onTop(panel);
    everywhere(panel);
    logger.info("review", `opening title="${words.title}"`);
    panel
      .loadFile(path.join(__dirname, "review.html"))
      .then(() => {
        if (pending !== panel) return;
        panel.webContents.send("proposal", {
          ...words,
          locale,
          picture,
          marker,
          platform: process.platform,
          waiting: tr("Waiting for you"),
          stop: tr("Stop"),
          scroll: tr("Scroll to the end first"),
        });
      })
      .catch(cancel);
  });
}
module.exports = {
  approve,
  patchMatches,
  smallChange,
  reviewing: () => !!pending,
  reviewCount: () => counter,
};
