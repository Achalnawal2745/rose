const test = require("node:test");
const assert = require("node:assert/strict");
const { Numbers } = require("../app/controls/numbers");

test("show numbers preserves existing button numbers when asked again", async () => {
  const shown = [];
  let round = 0;
  const snapshots = [
    [
      { role: "button", name: "Save", left: 10, top: 10, w: 60, h: 30, x: 40, y: 25 },
      { role: "button", name: "Cancel", left: 80, top: 10, w: 60, h: 30, x: 110, y: 25 },
    ],
    [
      { role: "button", name: "New", left: 10, top: 10, w: 50, h: 30, x: 35, y: 25 },
      { role: "button", name: "Save", left: 70, top: 10, w: 60, h: 30, x: 100, y: 25 },
      { role: "button", name: "Cancel", left: 140, top: 10, w: 60, h: 30, x: 170, y: 25 },
    ],
  ];
  const numbers = new Numbers({
    guard: {
      signal: new AbortController().signal,
      access: { close() {} },
      map: async () => snapshots[round++],
      select: async () => {},
    },
    size: () => ({ width: 1000, height: 1000 }),
    show: (points) => shown.push(points),
    hide: () => {},
    click: async () => {},
  });

  await numbers.run("show");
  await numbers.run("show");
  assert.deepEqual(
    shown[1].map((p) => p.number),
    [3, 1, 2],
  );
  numbers.clear();
});
