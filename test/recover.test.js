const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { compileFunction } = require("node:vm");
const { EventEmitter } = require("node:events");

// The real batch dispatcher and Guard, as in keyboard-approval.test.js, with
// the person's review level as a parameter.
function desktop(platform, reviewMode) {
  const state = { focus: "editor", frame: 1, keys: [], approvals: [], x: 500 };
  const driver = {
    typing: () => false,
    move() {},
    click() {
      state.focus = "editor";
      state.frame++;
    },
    press: (key) => state.keys.push([state.focus, key]),
    type: (text) => state.keys.push([state.focus, text]),
    ...(platform === "win32"
      ? { active: () => state.focus }
      : { keyboardTarget: async () => state.focus }),
  };
  const ipcMain = new EventEmitter();
  ipcMain.handle = () => {};
  const bounds = { x: 0, y: 0, width: 1000, height: 1000 };
  const mocks = {
    electron: {
      app: { requestSingleInstanceLock: () => false, quit() {}, on() {} },
      ipcMain,
      globalShortcut: { unregister() {} },
      screen: {
        getPrimaryDisplay: () => ({ bounds }),
        getCursorScreenPoint: () => ({ x: state.x, y: 500 }),
        dipToScreenPoint: (point) => point,
        dipToScreenRect: (_, rect) => rect,
      },
    },
    "./native": driver,
    "./linux": { linux: () => driver },
    "./updates": { Updates: class {} },
    "./controls/platform": {
      platformAccess: () => ({ close() {}, run: async () => null }),
    },
    "./controls/front": { frontApp: () => null },
    "./controls/review": {
      reviewing: () => false,
      patchMatches: (a, b) => a === b,
      async approve({ step }) {
        state.approvals.push(step.action);
        if (step.action !== "click") await state.onReview?.();
        return true;
      },
    },
    "node:timers/promises": { setTimeout: async () => {} },
  };
  const filename = require.resolve("../app/main");
  const load = createRequire(filename);
  // Skip native startup and replace only the display, timing and input.
  const boot = compileFunction(
    readFileSync(filename, "utf8") +
      `\nconfig = { reviewMode: ${JSON.stringify(reviewMode)} };
      bar = { isDestroyed: () => false, isFocused: () => false, webContents: { send() {} } };
      visibility = { park: () => false, restore() {} };
      guard.read = async () => String(state.frame);
      guard.delay = async () => {};
      return {
        act,
        cancel,
        stop: () => ipcMain.emit("stop", { sender: bar.webContents }),
        observe: (frame) => guard.observe(frame),
        actWithMovingScreen(steps) {
          guard.read = async () => String(state.frame++);
          return act(steps);
        },
      };`,
    ["require", "process", "state", "reviewMode"],
    { filename },
  );
  const api = boot(
    (name) => mocks[name] ?? load(name),
    { platform, env: {}, argv: [] },
    state,
    reviewMode,
  );
  return Object.assign(state, api, { driver });
}

const type = { action: "type", text: "hello", effect: "none" };
const click = { action: "click", x: 500, y: 500, effect: "none" };

test("a lost window reports back to the model instead of pausing", async () => {
  const desk = desktop("win32", "matters");
  desk.focus = null;
  const result = await desk.act([type, { ...type, text: "more" }]);
  assert.match(result, /active window changed/);
  assert.match(result, /new screenshot/);
  assert.match(result, /Remaining actions were skipped/);
  assert.deepEqual(desk.keys, []);
});

test("a screen that moved before an unnamed click reports back without clicking", async () => {
  const desk = desktop("win32", "matters");
  let clicks = 0;
  desk.driver.click = () => clicks++;
  desk.guard = undefined;
  const result = await desk.actWithMovingScreen([click]);
  assert.match(result, /Nothing was clicked/);
  assert.equal(clicks, 0);
});

test("someone who reviews every action still gets the pause", async () => {
  const desk = desktop("win32", "all");
  desk.focus = null;
  await assert.rejects(desk.act([type]), /target changed/);
  assert.deepEqual(desk.keys, []);
});

test("hands-free never asks, even when the screen keeps moving", async () => {
  const desk = desktop("win32", "never");
  let clicks = 0;
  desk.driver.click = () => clicks++;
  for (let i = 0; i < 3; i++) {
    const result = await desk.actWithMovingScreen([click]);
    assert.match(result, /Nothing was clicked/);
  }
  assert.deepEqual(desk.approvals, []);
  assert.equal(clicks, 0);
});

test("a click that changed nothing twice is reported back only in hands-free", async () => {
  for (const mode of ["never", "matters"]) {
    const desk = desktop("win32", mode);
    let clicks = 0;
    // The click lands but the screen stays the same.
    desk.driver.click = () => clicks++;
    await desk.act([click]);
    await desk.observe(String(desk.frame));
    const again = desk.act([click, type]);
    if (mode === "never") {
      const result = await again;
      assert.match(result, /already tried/);
      assert.match(result, /Remaining actions were skipped/);
    } else await assert.rejects(again, /no visible effect/);
    assert.equal(clicks, 1, mode);
    assert.deepEqual(desk.approvals, [], mode);
    assert.deepEqual(desk.keys, [], mode);
  }
});
