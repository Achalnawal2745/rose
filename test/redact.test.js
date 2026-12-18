const { test } = require("node:test");
const assert = require("node:assert/strict");
const { redact, MARK } = require("../app/redact");
const logger = require("../app/logger");

test("redact scrubs Bearer/Basic tokens, query keys, headers, raw API keys, and proxy URLs", () => {
  const sample = [
    "Authorization: Bearer sk-secret1234567890",
    "https://generativelanguage.googleapis.com/v1?key=AIzaSyDummySecretValue1234&alt=json",
    "x-goog-api-key: my-super-secret-header-token",
    "proxy=http://alice:hunter2password@proxy.internal:8080/path",
    "Azure SAS ?sig=base64SignatureHere%3D",
  ].join(" | ");
  const out = redact(sample);
  assert.doesNotMatch(out, /sk-secret1234567890/);
  assert.doesNotMatch(out, /AIzaSyDummySecretValue1234/);
  assert.doesNotMatch(out, /my-super-secret-header-token/);
  assert.doesNotMatch(out, /alice:hunter2password/);
  assert.doesNotMatch(out, /base64SignatureHere/);
  assert.ok(out.includes(MARK));
  assert.ok(out.includes("proxy.internal:8080/path"));
});

test("redact removes configured runtime environment secret values", () => {
  process.env.TEST_ROSE_API_KEY = "super-secret-value-99";
  try {
    const cleaned = redact("Gateway failed with key super-secret-value-99 on port 443");
    assert.equal(cleaned, `Gateway failed with key ${MARK} on port 443`);
    assert.doesNotMatch(logger.stepSummary({ action: "type", text: "super-secret-value-99" }), /super-secret-value-99/);
  } finally {
    delete process.env.TEST_ROSE_API_KEY;
  }
});
