const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { local, LocalCommands, validate } = require("../app/commands");
const { parse: calcParse } = require("../app/calculator");
const { placement } = require("../app/window-control");
const {
  parseTileCommand,
  gridDimensions,
  tileGrid,
  chromiumLastProfile,
} = require("../app/tile");
const { splitCommand, translateCommand } = require("../app/rose-commands");
const logger = require("../app/logger");

test("quarter snapping calculates bounds and parses English/Hinglish corner commands", () => {
  const box = { x: 100, y: 40, width: 1001, height: 801 };
  assert.deepEqual(placement("snap_top_left", box), {
    x: 100,
    y: 40,
    width: 500,
    height: 400,
  });
  assert.deepEqual(placement("snap_top_right", box), {
    x: 600,
    y: 40,
    width: 501,
    height: 400,
  });
  assert.deepEqual(placement("snap_bottom_left", box), {
    x: 100,
    y: 440,
    width: 500,
    height: 401,
  });
  assert.deepEqual(placement("snap_bottom_right", box), {
    x: 600,
    y: 440,
    width: 501,
    height: 401,
  });

  for (const [text, action, app] of [
    ["move chrome to top right", "snap_top_right", "chrome"],
    ["snap notepad to top-left corner", "snap_top_left", "notepad"],
    ["put vscode in the bottom right", "snap_bottom_right", "vscode"],
    ["chrome ko bottom left mein laga do", "snap_bottom_left", "chrome"],
  ]) {
    const step = local(text, "auto", "win32");
    assert.deepEqual(step, { action, text: app }, text);
    validate([step]);
  }
});

test("multi-window tiling parses grid, quarter, and corner commands safely", () => {
  const q4 = parseTileCommand(
    "open 4 browsers, top left YouTube, top right Gmail, bottom left ChatGPT, bottom right Maps",
  );
  assert.deepEqual(q4, {
    action: "tile_windows",
    count: 4,
    browser: "",
    urls: [
      "https://www.youtube.com/",
      "https://mail.google.com/",
      "https://chatgpt.com/",
      "https://maps.google.com/",
    ],
  });
  validate([q4]);

  const side = local("open YouTube, GitHub and Maps side by side", "auto", "win32");
  assert.deepEqual(side, {
    action: "tile_windows",
    count: 3,
    browser: "",
    urls: [
      "https://www.youtube.com/",
      "https://github.com/",
      "https://maps.google.com/",
    ],
  });
  validate([side]);

  const split = local("split my screen in quarters", "auto", "win32");
  assert.deepEqual(split, {
    action: "tile_windows",
    count: 4,
    browser: "",
    urls: [],
    splitOnly: true,
  });

  const corner = local("open YouTube on top right", "auto", "win32");
  assert.deepEqual(corner, {
    action: "tile_windows",
    count: 1,
    browser: "",
    urls: ["https://www.youtube.com/"],
    slots: [1],
  });

  assert.equal(parseTileCommand("open google chrome and safari"), undefined);
  assert.equal(parseTileCommand("don't open 4 browsers"), undefined);
  assert.equal(parseTileCommand("open ../etc/passwd side by side"), undefined);
  assert.throws(() =>
    validate([{ action: "tile_windows", count: 2, urls: ["file:///etc/passwd"] }]),
  );

  assert.deepEqual(gridDimensions(3), [3, 1]);
  assert.deepEqual(gridDimensions(4), [2, 2]);
  assert.deepEqual(tileGrid(4, { x: 0, y: 0, width: 1000, height: 800 }), [
    { x: 0, y: 0, width: 500, height: 400 },
    { x: 500, y: 0, width: 500, height: 400 },
    { x: 0, y: 400, width: 500, height: 400 },
    { x: 500, y: 400, width: 500, height: 400 },
  ]);
  assert.deepEqual(tileGrid(1, { x: 0, y: 0, width: 1000, height: 800 }, [1]), [
    { x: 500, y: 0, width: 500, height: 400 },
  ]);
});

test("chromiumLastProfile reads last active Chromium profile cleanly", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rose-profile-"));
  const userData = path.join(tmp, "Google", "Chrome", "User Data");
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(
    path.join(userData, "Local State"),
    JSON.stringify({ profile: { last_used: "Profile 2" } }),
  );
  assert.equal(chromiumLastProfile("chrome.exe", tmp), "Profile 2");
  assert.equal(chromiumLastProfile("msedge.exe", tmp), null);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("calculator parses Hinglish fractions, spoken numbers, and Line phrasing", () => {
  for (const [input, expr, calculator] of [
    ["use the calculator to do 34 into 45", "34*45", true],
    ["dedh sau plus pachaas", "150+50", false],
    ["dhai hazaar minus paanch sau", "2500-500", false],
    ["saadhe teen sau into 2", "350*2", false],
    ["do sau plus tees", "200+30", false],
  ]) {
    const res = calcParse(input);
    assert.equal(res?.expression, expr, input);
    assert.equal(res?.calculator, calculator, input);
  }
});

test("browser media shortcuts, STT cleanup, split guard, and repeat timing work", () => {
  assert.deepEqual(
    local("pause video", "auto", "win32", { id: "chrome.exe" }),
    { action: "press", text: "k" },
  );
  assert.deepEqual(
    local("mute video", "auto", "win32", { id: "msedge.exe" }),
    { action: "press", text: "m" },
  );
  assert.deepEqual(
    local("full screen", "auto", "win32", { id: "brave.exe" }),
    { action: "press", text: "f" },
  );
  assert.equal(local("pause video", "auto", "win32", { id: "notepad.exe" }), undefined);
  assert.equal(translateCommand("ozzit"), "pause it");
  assert.equal(translateCommand("pose it"), "pause it");

  let now = 1000;
  const cmds = new LocalCommands(() => now);
  cmds.completed({ action: "scroll", dy: 600 });
  now = 12000; // within 15s window
  assert.deepEqual(cmds.peek("a bit more"), { action: "scroll", dy: 200 });
  assert.deepEqual(cmds.peek("once more"), { action: "scroll", dy: 600 });

  assert.deepEqual(splitCommand("open YouTube, GitHub and Maps side by side"), [
    "open YouTube, GitHub and Maps side by side",
  ]);
});

test("logger.turn writes redacted per-turn JSONL records", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rose-turnlog-"));
  logger.init(tmp);
  logger.turn({
    route: "shortcut",
    heard: "open chrome Bearer sk-testsecret1234567890",
    actions: ["local open text=\"chrome\""],
    ok: true,
    reply: "Done",
    ms: 42,
  });
  const lines = fs
    .readFileSync(path.join(tmp, "turns.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].route, "shortcut");
  assert.equal(lines[0].ms, 42);
  assert.ok(!lines[0].heard.includes("sk-testsecret"));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("closing a browser tab uses primary+w instead of close_window", () => {
  for (const phrase of [
    "close tab",
    "close this tab",
    "close the current tab",
    "tab band karo",
    "is tab ko band kar do",
    "ye tab close karo",
    "टैब बंद करो",
  ]) {
    assert.deepEqual(
      local(phrase, "auto", "win32", { id: "chrome.exe" }),
      { action: "press", text: "primary+w" },
      phrase,
    );
  }
  assert.equal(
    local("close this tab", "auto", "win32", { id: "notepad.exe" }),
    undefined,
  );
  assert.deepEqual(local("close chrome", "auto", "win32", { id: "chrome.exe" }), {
    action: "close_window",
    text: "chrome",
  });
});
