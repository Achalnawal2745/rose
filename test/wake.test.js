const test = require("node:test"),
  assert = require("node:assert/strict");
const { Listener } = require("../app/wake");
const { local } = require("../app/commands");
test("live wake accepts a named shortcut but never arms unprefixed follow-ups", () => {
  const s = new Listener();
  assert.equal(s.hear("Hey Rose, open Chrome", 1, true), "open chrome");
  assert.equal(s.hear("open calculator", 2, true), undefined);
  assert.equal(s.hear("Hey Rose", 3, true), "wake");
  assert.equal(s.hear("stop", 4, true), "stop");
});
test("standby ignores incidental commands", () => {
  const s = new Listener();
  assert.equal(s.hear("open chrome"), undefined);
  assert.equal(s.hear("hey rose don't open chrome"), undefined);
});
test("wake and follow-ups expire after silence", () => {
  const s = new Listener();
  assert.equal(s.hear("Hey ah roo", 0), "wake");
  assert.equal(s.hear("open calculator", 29000), "open calculator");
  assert.equal(s.hear("scroll down", 46000), "scroll down");
  assert.equal(s.hear("open chrome", 76001), undefined);
});
test("combined, capability question, sleep and stop", () => {
  const s = new Listener();
  assert.equal(s.hear("Hey Rose, notepad kholo"), "open notepad");
  assert.equal(s.hear("what can you do"), "help");
  assert.equal(s.hear("go to sleep"), "sleep");
  assert.equal(s.hear("open notepad"), undefined);
  assert.equal(s.hear("stop"), "stop");
});
test("only known non-destructive shortcuts accepted", () => {
  const s = new Listener();
  s.hear("hey rose");
  for (const x of [
    "open notepad",
    "open calculator",
    "open chrome",
    "scroll down",
    "scroll up",
  ])
    assert.ok(local(s.hear(x)));
  for (const x of ["click", "type yes", "press enter", "delete", "send"])
    assert.equal(s.hear(x), undefined);
});

test("Hi Rose and Hello Rose wake Rose too", () => {
  const { Listener } = require("../app/wake");
  const listener = new Listener();
  assert.equal(listener.hear("Hi Rose", 0), "wake");
  assert.equal(listener.hear("hello rose open notepad", 1), "open notepad");
});

test("fuzzy wake matcher handles 1-letter mishearings and splits one-sentence commands", () => {
  const { Listener, matchWakePrefix } = require("../app/wake");
  assert.deepEqual(matchWakePrefix("uh hey roes"), { prefix: "hey roes", rest: "" });
  assert.deepEqual(matchWakePrefix("Hi roze, open Downloads!"), { prefix: "hi roze", rest: "open Downloads!" });

  const listener = new Listener();
  assert.equal(listener.hear("Hey ros", 10), "wake");
  assert.equal(listener.hear("Ok rows, notepad kholo", 11), "open notepad");

  assert.deepEqual(
    listener.hearDetailed("Hey roes, open downloads", 12, {
      requirePrefix: true,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    { kind: "command", text: "open downloads", local: true },
  );
  assert.deepEqual(
    listener.hearDetailed("Hey Rose, check my inbox", 13, {
      requirePrefix: true,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    { kind: "command", text: "check my inbox", local: false },
  );
  assert.equal(
    listener.hearDetailed("Hey Rose, don't open downloads", 14, {
      requirePrefix: true,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    null,
  );
  // Saying "Hey Rose" alone arms a 30s unprefixed follow-up window when enabled.
  assert.deepEqual(
    listener.hearDetailed("Hey Rose", 1000, {
      requirePrefix: false,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    { kind: "listed", command: "wake" },
  );
  assert.deepEqual(
    listener.hearDetailed("open downloads", 2000, {
      requirePrefix: false,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    { kind: "command", text: "open downloads", local: true },
  );
  assert.deepEqual(
    listener.hearDetailed("summarize this screen", 3000, {
      requirePrefix: false,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    { kind: "command", text: "summarize this screen", local: false },
  );
  assert.equal(
    listener.hearDetailed("summarize this screen", 40000, {
      requirePrefix: false,
      allowFreeform: true,
      isLocal: (t) => Boolean(local(t, "auto", "win32")),
    }),
    null,
  );
});

test("Whistle downloader verifies SHA-256 checksums and rejects corrupted or HTTP downloads", async () => {
  const fs = require("node:fs");
  const fsp = require("node:fs/promises");
  const os = require("node:os");
  const path = require("node:path");
  const crypto = require("node:crypto");
  const { FILES, downloadWhistle, verifyWhistle } = require("../app/whistle");

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "rose-whistle-"));
  const orig = FILES.map((f) => ({ ...f }));
  try {
    const sampleA = Buffer.from("fake-whistle-model");
    const sampleB = Buffer.from("fake-needle-bin");
    FILES[0].sha256 = crypto.createHash("sha256").update(sampleA).digest("hex");
    FILES[0].max = 1024;
    FILES[1].sha256 = crypto.createHash("sha256").update(sampleB).digest("hex");
    FILES[1].max = 1024;

    await assert.rejects(
      () =>
        downloadWhistle(dir, {
          request: async () => new Response(Buffer.from("corrupted"), { status: 200 }),
        }),
      /Checksum mismatch/,
    );
    assert.equal(fs.existsSync(path.join(dir, "whistle.cact.part")), false);

    const progress = [];
    await downloadWhistle(dir, {
      onProgress: (p) => progress.push(p.percent),
      request: async (url) => {
        const body = url.includes("whistle.cact") ? sampleA : sampleB;
        return new Response(body, {
          status: 200,
          headers: { "content-length": String(body.length) },
        });
      },
    });
    assert.equal(await verifyWhistle(dir), true);
    assert.equal(progress.at(-1), 100);
  } finally {
    FILES.forEach((f, i) => Object.assign(f, orig[i]));
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
