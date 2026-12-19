const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanUrl } = require("../app/url-clean");
const { local, validate } = require("../app/commands");
const {
  discoverShellApps,
  isOnScreenKeyboardExe,
} = require("../app/windows-apps");
const { dockStrip, nearTopCenter } = require("../app/bar-bounds");
const { placement } = require("../app/window-control");

test("cleanUrl strips global and site trackers while keeping functional params", () => {
  const yt = cleanUrl(
    "https://www.youtube.com/watch?v=abc123&t=42s&si=deadbeef&utm_source=x",
  );
  assert.equal(yt.changed, true);
  assert.equal(yt.removed, 2);
  assert.equal(yt.url, "https://www.youtube.com/watch?v=abc123&t=42s");

  const tw = cleanUrl("https://x.com/user/status/123?s=20&t=xyz");
  assert.equal(tw.changed, true);
  assert.equal(tw.url, "https://x.com/user/status/123");

  const clean = cleanUrl("https://github.com/Achalnawal2745/rose");
  assert.equal(clean.changed, false);
  assert.equal(clean.url, "https://github.com/Achalnawal2745/rose");

  assert.equal(cleanUrl("not a url").changed, false);
});

test("dockStrip and nearTopCenter compute top-edge auto-hide strip accurately", () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const strip = dockStrip(area);
  assert.deepEqual(strip, { x: 872, y: 0, width: 176, height: 10 });
  assert.equal(nearTopCenter({ x: 960, y: 3 }, strip), true);
  assert.equal(nearTopCenter({ x: 960, y: 40 }, strip), false);
  assert.equal(nearTopCenter({ x: 100, y: 3 }, strip), false);
});

test("window thirds, two-thirds, and pin commands parse and compute geometry", () => {
  assert.deepEqual(local("snap chrome left third", "auto", "win32"), {
    action: "snap_left_third",
    text: "chrome",
  });
  assert.deepEqual(local("vscode right two thirds", "auto", "win32"), {
    action: "snap_right_two_thirds",
    text: "vscode",
  });
  assert.deepEqual(local("pin chrome on top", "auto", "win32"), {
    action: "pin_window",
    text: "chrome",
  });
  assert.deepEqual(local("unpin chrome", "auto", "win32"), {
    action: "unpin_window",
    text: "chrome",
  });

  const box = { x: 0, y: 0, width: 1200, height: 900 };
  assert.deepEqual(placement("snap_left_third", box), {
    x: 0,
    y: 0,
    width: 400,
    height: 900,
  });
  assert.deepEqual(placement("snap_center_third", box), {
    x: 400,
    y: 0,
    width: 400,
    height: 900,
  });
  assert.deepEqual(placement("snap_right_two_thirds", box), {
    x: 400,
    y: 0,
    width: 800,
    height: 900,
  });
});

test("local url cleaner, app audio mixer, and keep awake validate cleanly", () => {
  assert.deepEqual(local("clean this link", "auto", "win32"), {
    action: "clean_url",
  });
  assert.deepEqual(local("keep my pc awake", "auto", "win32"), {
    action: "keep_awake",
    enabled: true,
  });
  assert.deepEqual(local("allow sleep", "auto", "win32"), {
    action: "keep_awake",
    enabled: false,
  });
  assert.deepEqual(local("mute chrome", "auto", "win32"), {
    action: "app_audio",
    op: "mute",
    text: "chrome",
  });
  assert.deepEqual(local("set spotify volume to 35%", "auto", "win32"), {
    action: "app_audio",
    op: "volume",
    text: "spotify",
    value: 35,
  });
  assert.equal(local("mute mic", "auto", "win32"), undefined);
  assert.throws(() => validate([{ action: "app_audio", op: "volume", text: "spotify", value: 150 }]));
});

test("discoverShellApps parses AppsFolder entries safely and filters shells", () => {
  const apps = discoverShellApps({
    helper: "fake-rose-win.exe",
    exec: () =>
      JSON.stringify([
        { id: "SpotifyAB.SpotifyMusic_z!Spotify", name: "Spotify", target: "" },
        { id: "Microsoft.WindowsTerminal", name: "Windows Terminal", target: "" },
        { id: "Evil.Uninstall", name: "Uninstall App", target: "" },
      ]),
  });
  assert.equal(apps.get("spotify"), "SpotifyAB.SpotifyMusic_z!Spotify");
  assert.equal(apps.has("windows terminal"), false);
  assert.equal(apps.has("uninstall app"), false);

  assert.equal(isOnScreenKeyboardExe("C:\\Windows\\System32\\osk.exe"), true);
  assert.equal(isOnScreenKeyboardExe("TextInputHost.exe"), true);
  assert.equal(isOnScreenKeyboardExe("chrome.exe"), false);
});
