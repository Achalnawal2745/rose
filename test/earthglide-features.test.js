const { test } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  discoverStartMenuApps,
  openWindowsApp,
  cleanShortcutName,
} = require("../app/windows-apps");
const { cost, cardNumber } = require("../app/controls/cost");
const { Guard } = require("../app/controls/guard");

test("Start Menu shortcut discovery filters unsafe entries and launches valid .lnk files", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rose-start-"));
  const menu = path.join(tmp, "Microsoft", "Windows", "Start Menu", "Programs");
  const tools = path.join(menu, "Tools");
  fs.mkdirSync(tools, { recursive: true });
  const vlc = path.join(tools, "VLC media player.lnk");
  const uninstall = path.join(tools, "Uninstall VLC.lnk");
  const ps = path.join(tools, "Windows PowerShell.lnk");
  fs.writeFileSync(vlc, "");
  fs.writeFileSync(uninstall, "");
  fs.writeFileSync(ps, "");

  const found = discoverStartMenuApps({
    env: { ProgramData: tmp },
    exists: (p) => fs.existsSync(p),
  });
  assert.equal(found.get("vlc media player"), vlc);
  assert.equal(found.has("uninstall vlc"), false);
  assert.equal(found.has("windows powershell"), false);
  assert.equal(cleanShortcutName("Adobe Reader!!"), "adobe reader");
  assert.equal(cleanShortcutName("Command Prompt"), "");

  let launched = null;
  const explorer = "C:\\Windows\\explorer.exe";
  await openWindowsApp("vlc media player", {
    env: { SystemRoot: "C:\\Windows", ProgramData: tmp },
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
  fs.rmSync(tmp, { recursive: true, force: true });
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
