const { test } = require("node:test");
const assert = require("node:assert/strict");
const { search, translateCommand } = require("../app/rose-commands");
const { local } = require("../app/commands");
test("YouTube launch, follow-up search and Calculator", () => {
  for (const phrase of ["open YouTube", "YouTube kholo", "YouTube khol do"])
    assert.equal(search(phrase), "https://www.youtube.com/");
  for (const phrase of [
    "search for jazz",
    "usmein jazz search kar do",
    "YouTube pe jazz search karo",
    "search jazz on youtube",
  ])
    assert.equal(
      search(phrase, "youtube"),
      "https://www.youtube.com/results?search_query=jazz",
    );
  assert.equal(search("search for jazz"), undefined);
  assert.equal(search("youtube search karo"), "query");
  assert.equal(local("calculator khol do").text, "calculator");
});
test("Hinglish and Hindi shortcuts", () => {
  for (const [phrase, action, text] of [
    ["Notepad kholo", "open", "notepad"],
    ["Chrome kholo", "open", "chrome"],
    ["Rose, likho Hello", "type", "Hello"],
    ["लिखो नमस्ते", "type", "नमस्ते"],
    ["agla tab", "press", "ctrl+tab"],
  ]) {
    const v = local(phrase);
    assert.equal(v.action, action);
    assert.equal(v.text, text);
  }
  assert.equal(local("upar karo").dy, -600);
  assert.equal(translateCommand("numbers dikhao"), "show numbers");
  assert.equal(translateCommand("4 pe click karo"), "click 4");
});
test("ambiguous launch, chained or negated actions stay unmatched", () => {
  for (const s of [
    "Notepad mat kholo",
    "Chrome kholo aur delete karo",
    "chrome.exe /x",
    "run cmd.exe",
  ])
    assert.equal(local(s), undefined);
});
test("encoded queries stay on allowlisted hosts", () => {
  for (const s of [
    "YouTube par AI tutorials search karo",
    "Google par &x=1# search karo",
    "YouTube https://example.org/hello",
  ]) {
    const u = new URL(search(s));
    assert.ok(["www.youtube.com", "www.google.com"].includes(u.host));
    assert.equal(u.searchParams.size, 1);
  }
  assert.equal(
    search("youtube par AI tutorials search karo"),
    "https://www.youtube.com/results?search_query=AI%20tutorials",
  );
  assert.equal(search("https://example.org/"), undefined);
});
