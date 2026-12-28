const test = require("node:test");
const assert = require("node:assert/strict");
const { QuickTools, convertUnits } = require("../app/quick-tools");

test("convertUnits converts length, weight, data, time, and temperature accurately", () => {
  assert.equal(convertUnits("convert 10 km to miles"), "10 km = 6.2137 miles");
  assert.equal(convertUnits("100 f to c"), "100 °F = 37.7778 °C");
  assert.equal(convertUnits("0 c to k"), "0 °C = 273.15 °K");
  assert.equal(convertUnits("1024 mb to gb"), "1024 mb = 1 gb");
  assert.equal(convertUnits("5 kg in lbs"), "5 kg = 11.0231 lbs");
  assert.equal(convertUnits("2 hours to minutes"), "2 hours = 120 minutes");
  assert.equal(convertUnits("convert 5 apples to oranges"), null);
});

test("QuickTools manages focus timers, status, and cancellation without hanging", () => {
  let fakeNow = 10000;
  let doneLabel = null;
  const tools = new QuickTools({
    now: () => fakeNow,
    onTimerDone: (label) => {
      doneLabel = label;
    },
  });

  assert.equal(tools.run("timer status"), "No timer is running.");
  assert.equal(tools.run("pomodoro"), "Timer set for 25m focus.");
  fakeNow += 5 * 60 * 1000;
  assert.equal(tools.run("timer status"), "20m remaining (25m focus).");
  assert.equal(tools.run("stop timer"), "Timer cancelled.");
  assert.equal(tools.run("timer status"), "No timer is running.");

  assert.equal(tools.run("5 minute ka timer lagao"), "Timer set for 5m.");
  assert.equal(tools.run("timer band karo"), "Timer cancelled.");
  assert.equal(doneLabel, null);
});

test("QuickTools answers local time, date, and clipboard word count offline", () => {
  const tools = new QuickTools({
    now: () => new Date("2026-12-28T17:15:00").getTime(),
    readClipboard: () => "Hello Rose desktop assistant!",
  });

  assert.ok(tools.run("what time is it").length > 0);
  assert.match(tools.run("today's date"), /2026/);
  assert.equal(tools.run("word count"), "4 words · 29 chars · ~1 min read.");

  const empty = new QuickTools({ readClipboard: () => "   " });
  assert.equal(empty.run("count words"), "Clipboard is empty.");
});
