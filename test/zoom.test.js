const test = require("node:test");
const assert = require("node:assert/strict");
const { View, desktopTool, validRegion } = require("../app/zoom");
const { detailRect } = require("../app/screen-sample");

const png = (ch = "A") =>
  "data:image/png;base64," + Buffer.from(ch.repeat(6)).toString("base64");

test("validRegion enforces integer 0..1000 bounds and 10..500 size", () => {
  assert.equal(validRegion({ x: 100, y: 200, w: 300, h: 150 }), true);
  assert.equal(validRegion({ x: 900, y: 900, w: 200, h: 100 }), false);
  assert.equal(validRegion({ x: 0, y: 0, w: 9, h: 50 }), false);
  assert.equal(validRegion({ x: 0, y: 0, w: 501, h: 50 }), false);
});

test("detailRect computes pixel crop and normalized region inside bounds", () => {
  const { rect, region } = detailRect(1920, 1080, {
    x: 250,
    y: 500,
    w: 200,
    h: 100,
  });
  assert.deepEqual(rect, { x: 480, y: 540, width: 384, height: 108 });
  assert.deepEqual(region, { x: 250, y: 500, w: 200, h: 100 });
});

test("desktopTool exposes zoom only when client supports zoom", () => {
  assert.equal(
    desktopTool({}).parameters.properties.steps.items.properties.action.enum.includes(
      "zoom",
    ),
    false,
  );
  assert.equal(
    desktopTool({ zoom: async () => ({}) }).parameters.properties.steps.items
      .properties.action.enum.includes("zoom"),
    true,
  );
});

test("View translates close-up click coordinates back to full-screen space", async () => {
  const acted = [];
  const full = png("A");
  const crop = png("B");
  const view = new View({
    frame: async () => full,
    zoom: async (box, src) => {
      assert.equal(src, full);
      return {
        frame: full,
        image: crop,
        region: box,
        bounds: { width: 1920, height: 1080 },
      };
    },
    act: async (steps) => {
      acted.push(steps);
      return "Executed";
    },
  });

  const first = await view.read(() => true);
  assert.equal(first.image, full);
  const req = view.resolve([
    { action: "zoom", x: 200, y: 300, w: 200, h: 100, effect: "none" },
  ]);
  assert.deepEqual(req.box, { x: 200, y: 300, w: 200, h: 100 });

  const detail = await view.read(() => true, req.box);
  assert.equal(detail.image, crop);
  assert.match(detail.prompt, /Close-up only/);

  const translated = view.resolve([{ action: "click", x: 500, y: 500 }]);
  await view.act(translated.steps);
  assert.deepEqual(acted, [[{ action: "click", x: 300, y: 350 }]]);
});
