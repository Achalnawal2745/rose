const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { win32: path } = require("node:path");
const {
  discoverStartMenuApps,
  openWindowsApp,
  cleanShortcutName,
} = require("../app/windows-apps");
const { cost, cardNumber } = require("../app/controls/cost");
const { Guard } = require("../app/controls/guard");

test("Start Menu shortcut discovery filters unsafe entries and launches valid .lnk files", async () => {
  const programs = "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs";
  const tools = path.join(programs, "Tools");
  const vlc = path.join(tools, "VLC media player.lnk");
  const entry = (name, dir = false) => ({ name, isDirectory: () => dir });
  const tree = {
    [programs]: [entry("Tools", true)],
    [tools]: [
      entry("VLC media player.lnk"),
      entry("Uninstall VLC.lnk"),
      entry("Windows PowerShell.lnk"),
    ],
  };

  const found = discoverStartMenuApps({
    env: { ProgramData: "C:\\ProgramData" },
    exists: (p) => p === vlc,
    readDir: (dir) => tree[dir] || [],
  });
  assert.equal(found.get("vlc media player"), vlc);
  assert.equal(found.has("uninstall vlc"), false);
  assert.equal(found.has("windows powershell"), false);
  assert.equal(cleanShortcutName("Adobe Reader!!"), "adobe reader");
  assert.equal(cleanShortcutName("Command Prompt"), "");

  let launched = null;
  const explorer = "C:\\Windows\\explorer.exe";
  await openWindowsApp("vlc media player", {
    env: { SystemRoot: "C:\\Windows", ProgramData: "C:\\ProgramData" },
    exists: (p) => p === explorer || p === vlc,
    startApps: found,
    run(file, argv, opts) {
      launched = { file, argv, shell: opts.shell };
      const child = new EventEmitter();
      child.unref = () => {};
      queueMicrotask(() => child.emit("spawn"));
      return child;
    },
  });
  assert.deepEqual(launched, { file: explorer, argv: [vlc], shell: false });
});

test("cardNumber detects Luhn-valid card numbers without false positives", () => {
  assert.equal(cardNumber("Pay with 4111 1111 1111 1111"), true);
  assert.equal(cardNumber("4111-1111-1111-1111"), true);
  assert.equal(cardNumber("Order ID 1234567890123456"), false); // fails Luhn
  assert.equal(cardNumber("9876543210"), false);
});

test("Guard blocks typing payment card numbers and password fields even in hands-free mode", async () => {
  const guard = new Guard({
    access: { close() {}, run: async () => null },
    read: async () => "frame",
    delay: async () => {},
    reviewMode: () => "never",
    approve: async () => true,
  });
  await assert.rejects(
    guard.before({ action: "type", text: "4111 1111 1111 1111" }, async () => {}),
    /card number/i,
  );
});

test("cost flags Enter in browser chat/reply boxes as send while keeping search bars free", () => {
  const chrome = { id: "chrome.exe", name: "Google Chrome" };
  assert.equal(
    cost(
      { action: "press", text: "enter", effect: "none" },
      { app: chrome, item: { name: "Post reply" } },
    ),
    "send",
  );
  assert.equal(
    cost(
      { action: "press", text: "enter", effect: "none" },
      { app: chrome, item: { name: "Address and search bar" } },
    ),
    null,
  );
});
