const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parse, plan, isCalculator } = require("../app/calculator");
const { local, validate } = require("../app/commands");

test("spoken and typed sums are understood in English and Hinglish", () => {
  for (const [input, expression, calculator] of [
    ["open calculator and calculate 8*5", "8*5", true],
    ["Hey Rose, open the calculator app and multiply 12 by 7", "12*7", true],
    ["calculator kholo aur 8 into 5 karo", "8*5", true],
    ["calculator mein 45 minus 12 batao", "45-12", true],
    ["calculate 8 + 5 in calculator", "8+5", true],
    ["calculate 8+5", "8+5", false],
    ["8 into 5 kitna hota hai", "8*5", false],
    ["what is 2 + 3 * 4?", "2+3*4", false],
    ["eight times five", "8*5", false],
    ["twenty one plus four", "21+4", false],
    ["10 by 2", "10/2", false],
    ["subtract 3 from 10", "10-3", false],
    ["15% of 200", "15/100*200", false],
    ["9 squared", "9*9", false],
    ["1,000 plus 250", "1000+250", false],
  ]) {
    const sum = parse(input.replace(/^hey rose, /i, ""));
    assert.equal(sum?.expression, expression, input);
    assert.equal(sum.calculator, calculator, input);
  }
});

test("ordinary commands are never taken for sums", () => {
  for (const input of [
    "click 7",
    "tab 3",
    "scroll down 2 pages",
    "open chrome",
    "type 8*5",
    "what is the weather",
    "8 plus",
    "show numbers",
    "zoom in",
  ])
    assert.notEqual(local(input, "auto", "win32")?.action, "calculate", input);
});

test("answers are exact and keys give the same answer on a left-to-right calculator", () => {
  for (const [expression, answer, keys] of [
    ["8*5", "8 × 5 = 40", "8 multiply 5 ="],
    ["8+5", "8 + 5 = 13", "8 add 5 ="],
    ["2+3*4", "2 + 3 × 4 = 14", "3 multiply 4 add 2 ="],
    ["(2+3)*4", "(2 + 3) × 4 = 20", "2 add 3 multiply 4 ="],
    ["0.1+0.2", "0.1 + 0.2 = 0.3", "0 . 1 add 0 . 2 ="],
    ["-5*3", "−5 × 3 = −15", "subtract 5 multiply 3 ="],
    ["100/3", "100 ÷ 3 = 33.3333333333", "1 0 0 divide 3 ="],
  ]) {
    const result = plan(expression);
    assert.equal(result.answer, answer, expression);
    assert.equal(result.presses.join(" "), keys, expression);
    // Every key is one the desktop drivers accept.
    validate(
      result.presses.map((text) => ({ action: "press", text })).slice(0, 8),
    );
  }
  // Two products can't be keyed left to right without memory, so Rose only answers.
  assert.equal(plan("2*3+4*5").presses, null);
  assert.equal(plan("2*3+4*5").answer, "2 × 3 + 4 × 5 = 26");
  assert.throws(() => plan("10/0"), /divide by zero/);
  assert.throws(() => plan("2+"), /couldn't read/);
});

test("a local calculate step is validated by parsing it again", () => {
  const step = local("open calculator and calculate 8*5", "auto", "win32");
  assert.deepEqual(step, {
    action: "calculate",
    expression: "8*5",
    calculator: true,
  });
  validate([step]);
  for (const expression of ["process.exit()", "8**5", "", 5])
    assert.throws(() =>
      validate([{ action: "calculate", expression, calculator: true }]),
    );
  assert.throws(
    () => validate([step, { action: "press", text: "enter" }]),
    /on its own/,
  );
});

test("the Calculator is recognised on each platform", () => {
  assert.ok(isCalculator({ id: "CalculatorApp.exe" }));
  assert.ok(isCalculator({ id: "ApplicationFrameHost.exe" }, "Calculator"));
  assert.ok(isCalculator({ id: "ApplicationFrameHost.exe" }, "कैलकुलेटर"));
  assert.ok(!isCalculator({ id: "ApplicationFrameHost.exe" }, "Settings"));
  assert.ok(isCalculator({ id: "com.apple.calculator", name: "Calculator" }));
  assert.ok(
    !isCalculator(
      { id: "chrome.exe", name: "chrome" },
      "Calculator - Google Search",
    ),
  );
  assert.ok(!isCalculator(null));
});
