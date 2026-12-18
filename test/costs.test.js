const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { hourly, geminiHourly, scenarios, table } = require("../scripts/costs");
test("published spending examples match the calculator", () => {
  // docs/costs.md comes from the upstream Opensky repository. Compare against
  // it only when it exists.
  const file = require("node:path").join(__dirname, "../docs/costs.md");
  if (fs.existsSync(file)) assert(fs.readFileSync(file, "utf8").includes(table()));
  const regular = hourly(scenarios[1]);
  assert.equal(regular.realtime.toFixed(2), "1.33");
  assert.equal(regular.gateway.toFixed(2), "0.92");
  assert.equal(regular.router.toFixed(2), "0.55");
  assert.equal(regular.deepseek.toFixed(2), "0.02");
  assert.equal(geminiHourly(scenarios[1]).toFixed(2), "0.63");
  assert.equal(geminiHourly(scenarios[1], 120).toFixed(2), "3.08");
  assert.equal(hourly(scenarios[1], 0).realtime.toFixed(2), "2.55");
});
