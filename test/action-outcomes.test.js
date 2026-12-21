const test = require("node:test");
const assert = require("node:assert/strict");
const { Guard } = require("../app/controls/guard");
const { scrollMoved } = require("../app/controls/outcome");

const frame = (shift = 0, side = "all", noise = 0) => {
  const width = 240,
    height = 170;
  const bytes = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const row = y + (side === "all" || x > 165 ? shift : 0);
      const c =
        30 +
        (Math.abs(Math.floor(Math.sin(row * 45 + x * 113) * 100000)) % 180) +
        noise;
      const offset = (y * width + x) * 4;
      bytes.fill(c, offset, offset + 3);
      bytes[offset + 3] = 255;
    }
  }
  return { width, height, bytes };
};

test("verify vertical movement in the requested direction around the wheel target", () => {
  const a = frame();
  const at = { x: 200, y: 550, dy: 600 };
  assert.equal(scrollMoved(a, frame(37, "all", 4), at), true);
  assert.equal(scrollMoved(a, frame(-13), { ...at, dy: -130 }), true);
  assert.equal(scrollMoved(a, frame(-13), at), false);
  assert.equal(scrollMoved(a, frame(31, "right"), at), false);
  assert.equal(scrollMoved(a, frame(31, "right"), { ...at, x: 875 }), true);
  assert.equal(scrollMoved(a, frame(0, "all", 5), at), false);
  assert.equal(scrollMoved(a, { ...a, width: 180 }, at), false);
  assert.equal(scrollMoved(a, frame(18), { ...at, x: -100 }), false);
});

function desk(read, extra = {}) {
  return new Guard({
    access: { close() {}, run: async () => null },
    bounds: () => null,
    delay: async () => {},
    read,
    patchMatches: (a, b) => a === b,
    approve: async () => true,
    ...extra,
  });
}

const noop = async () => {};
const down = { action: "scroll", dy: 300 };

test("a failed wheel action holds back typing even when a clock changes", async () => {
  const guard = desk(async () => "clock", { scrollChanged: () => false });
  await guard.observe("first");
  await guard.before(down, noop);
  const answer = await guard.after(
    down,
    { action: "type", text: "private" },
    { hand: { scroll: { x: 500, y: 500 } } },
  );
  assert.match(answer, /Remaining actions were skipped/i);
  assert.equal(guard.unverified, true);
  await assert.rejects(
    guard.before({ action: "type", text: "private" }, noop),
    /Waiting/,
  );
});

test("a late scroll is verified with reads only", async () => {
  let reads = 0;
  const guard = desk(async () => (++reads === 1 ? "clock" : "moved"), {
    scrollChanged: (a, b) => b === "moved",
  });
  await guard.observe("first");
  await guard.before(down, noop);
  await guard.after(down, null, { hand: { scroll: { x: 500, y: 500 } } });
  assert.equal(reads, 2);
  assert.equal(guard.unverified, false);
});
