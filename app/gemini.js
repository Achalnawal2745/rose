const WebSocket = require("ws");
const { ProxiedSocket } = require("./proxy");
const { isDeepStrictEqual } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const { validate, local, InvalidPlan, planAgain } = require("./commands");
const { matchLabel, readWords } = require("./pointing");
const { isLoud } = require("./speech");
const { google, router, usedUp } = require("./gemini-wire");
const { liveModels } = require("./providers");
const { untrusted } = require("./certificates");
const { operations: windowOps } = require("./window-control");
const { missedClick } = require("./controls/guard");

const jpeg = "data:image/jpeg;base64,";
const frameInterval = 1000;

// Before the socket opens, a transport error says nothing about the API key.
// Match only known codes. The error text can contain a credential or URL.
function openingFailure(code) {
  if (untrusted(code))
    return "Could not verify the Gemini Live server certificate. Check your device clock or contact your network administrator.";
  switch (code) {
    case "ECONNREFUSED":
      return "The Gemini Live connection was refused. Check your network or proxy settings.";
    case "ENETUNREACH":
    case "EHOSTUNREACH":
    case "ENETDOWN":
      return "Could not reach Gemini Live. Check your network or proxy settings.";
    default:
      return "Gemini Live connection failed. Try again.";
  }
}

const limitReached = "Gemini Live rate limit reached. Try again shortly.";
const stopped = "Gemini Live stopped. Try again soon.";
function ending(code, reason, model) {
  if (usedUp(reason)) return limitReached;
  const refused = code === 1007 || code === 1008;
  if (refused && !/invalid argument|not implemented|session not/i.test(reason))
    return "Check your API key and access to " + model + ".";
  return code && code !== 1006
    ? stopped
    : "Gemini Live disconnected. Start again to reconnect.";
}

// One capture at a time. Skip unchanged background frames.
// A tool result must never be paired with a frame taken before the action.
class ScreenStream {
  constructor(frame, send, error) {
    this.frame = frame;
    this.send = send;
    this.error = error;
    this.lastSent = -Infinity;
    this.controller = new AbortController();
  }
  close() {
    clearTimeout(this.timer);
    this.controller.abort();
    this.previous = null;
  }
  async update(inline = false) {
    const { signal } = this.controller;
    while (this.reading) await this.reading;
    if (signal.aborted) return;
    clearTimeout(this.timer);
    this.reading = this.capture(signal, inline);
    try {
      return await this.reading;
    } finally {
      this.reading = null;
      if (!signal.aborted && this.continuous)
        this.timer = setTimeout(
          () => this.update().catch(this.error),
          frameInterval,
        );
    }
  }
  async capture(signal, inline) {
    let frame = await this.frame(this.continuous);
    // Gemini's ordered content and tool responses accept an inline image.
    // This keeps a new observation tied to the exact request that needs it.
    if (inline && !signal.aborted) {
      if (!frame?.startsWith(jpeg))
        throw Error("Missing Gemini Live screen frame.");
      this.previous = frame;
      return frame.slice(jpeg.length);
    }
    if (signal.aborted || !frame || this.previous === frame) return;
    const wait = this.lastSent + frameInterval - performance.now();
    if (wait > 0) {
      // A just-completed action may still have the same view. In that case
      // we already returned above, without holding up the tool response.
      await delay(Math.ceil(wait), null, { signal }).catch(() => {});
      if (signal.aborted) return;
      frame = await this.frame(this.continuous);
    }
    if (signal.aborted || !frame || this.previous === frame) return;
    if (!frame.startsWith(jpeg))
      throw Error("Gemini Live needs a JPEG screen frame.");
    this.send(frame.slice(jpeg.length));
    this.lastSent = performance.now();
    this.previous = frame;
  }
}

class Gemini {
  constructor(key, callbacks, Socket = ProxiedSocket) {
    Object.assign(this, callbacks);
    this.Socket = Socket;
    this.direct = this.provider === "gemini";
    if (!liveModels[this.provider]?.includes(this.model))
      throw Error("Choose a Gemini Live model in Settings.");
    if (
      !key ||
      (!this.direct && !key.startsWith("sk-or-")) ||
      (this.direct && key.startsWith("sk-"))
    )
      throw Error(
        this.direct
          ? "Add a Google Gemini API key in Settings."
          : "Add an OpenRouter API key in Settings.",
      );
    this.wire = (this.direct ? google : router)(
      key,
      this.model,
      this.preferences,
    );
    this.rate = this.wire.rate;
    this.seen = new Set();
  }
  async voiceReady() {
    await this.connect();
  }
  connect() {
    if (this.closed) return Promise.resolve();
    return (this.connection ??= this.open());
  }
  open(retry = true) {
    return new Promise((resolve, reject) => {
      const { url, headers } = this.wire;
      const ws = (this.ws = new this.Socket(url, {
        headers,
        perMessageDeflate: false,
        handshakeTimeout: 10000,
      }));
      const current = () => !this.closed && ws === this.ws;
      const fail = (message) => {
        if (!current()) return;
        if (this.ready) this.fail(message);
        else {
          reject(Error(message));
          this.disconnect();
        }
      };
      const setup = () => this.send(this.wire.setup(this.handle));
      this.finishConnect = resolve;
      this.timeout = setTimeout(
        () => fail("Gemini Live connection timed out."),
        15000,
      );
      const retryHandshake = () => {
        // No session was established, so no input or action is replayed.
        this.finishConnect = null;
        this.disconnect({ keepDeadline: true });
        const retrying = delay(400).then(() =>
          this.closed || this.connection !== retrying
            ? undefined
            : this.open(false),
        );
        this.connection = retrying;
        resolve(retrying);
      };
      let opened = false;
      ws.on("open", () => {
        opened = true;
        if (current() && this.direct) setup();
      });
      ws.on("error", (error) => {
        if (!current()) return;
        // The socket URL may contain a key. Never display the raw error.
        // ws emits a code-less handshake timeout before the setup timer fires.
        if (
          !opened &&
          (error?.code === "ETIMEDOUT" ||
            error?.message === "Opening handshake has timed out")
        )
          return fail("Gemini Live connection timed out.");
        switch (error?.code) {
          case "ECONNRESET":
            if (retry && !opened) return retryHandshake();
            return fail(
              "Gemini Live connection was reset. Check your network and try again.",
            );
          case "ENOTFOUND":
          case "EAI_AGAIN":
            return fail(
              "Could not resolve the Gemini Live server. Check your network and DNS.",
            );
          default:
            if (!opened) {
              const message = openingFailure(error?.code);
              return fail(this.tr?.(message) ?? message);
            }
            fail(
              "Gemini Live connection failed. Check your network and API key.",
            );
        }
      });
      ws.on("unexpected-response", (_, res) => {
        res.resume();
        if (!current()) return;
        if (retry && res.statusCode === 503) return retryHandshake();
        fail(
          {
            401: "Check your Gemini Live provider key.",
            402: "OpenRouter needs more credits.",
            403: "Check your API key and access to this Live model.",
            429: "Gemini Live rate limit reached. Try again shortly.",
            503: "Gemini Live is temporarily unavailable. Try again shortly.",
          }[res.statusCode] ||
            "Gemini Live refused the connection (" + res.statusCode + ").",
        );
      });
      ws.on("close", (code, reason) => {
        if (!current()) return;
        // Google doesn't know that conversation any more. Start a new one.
        if (opened && !this.ready && this.handle) {
          this.handle = this.before = null;
          return retryHandshake();
        }
        fail(ending(code, String(reason ?? ""), this.model));
      });
      ws.on("message", (data) => {
        if (!current()) return;
        let event;
        try {
          event = this.wire.read(JSON.parse(data));
        } catch {
          return fail("Invalid Gemini Live message.");
        }
        if (event.error) return fail(event.limit ? limitReached : stopped);
        if (event.setup) return setup();
        if (event.ready && !this.ready) {
          clearTimeout(this.timeout);
          this.ready = true;
          this.finishConnect = null;
          if (this.handle && this.cut) this.send(this.wire.cutOff);
          this.screen = new ScreenStream(
            // Whether somebody asked for something, or it's only listening.
            (background) => this.frame(background, !!this.turn),
            (data) => this.send(this.wire.image(data)),
            (e) => fail(e.message),
          );
          if (this.streaming) this.startVideo();
          resolve();
          return;
        }
        if (this.ready) this.receive(event).catch((e) => fail(e.message));
      });
    });
  }
  send(message) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(message));
  }
  startVideo() {
    const screen = this.screen;
    screen.continuous = true;
    screen.update().catch((e) => {
      if (screen === this.screen) this.fail(e.message);
    });
  }
  audio(bytes) {
    if (this.closed || !this.ready) return;
    const data = Buffer.from(bytes);
    if (data.length !== this.rate / 25) return;
    if (!this.streaming) {
      this.streaming = true;
      this.startVideo();
    }
    // Bound the backlog on a slow uplink. Acting on seconds-old input is unsafe.
    if (this.ws.bufferedAmount > 1024 * 1024)
      return this.fail("Gemini Live upload stalled. Check your connection.");
    this.send(this.wire.audio(data.toString("base64")));
    // Some utterances get no server event at all. Use the 20 ms microphone
    // blocks only for feedback, never to authorize a desktop action.
    if (!this.turn && this.missed) {
      if (isLoud(data)) {
        this.inputRun = (this.inputRun || 0) + 1;
        if (this.inputRun >= 8 || this.quietBlocks != null)
          this.quietBlocks = 0;
      } else {
        this.inputRun = 0;
        if (this.quietBlocks != null && ++this.quietBlocks >= 300) {
          this.quietBlocks = null;
          this.speaking = false;
          this.missed();
          this.renewIfIdle();
        }
      }
    }
    // OpenRouter can deliver speech_stopped without a speech_started event.
    // Cancel a running batch locally while the provider detects the new turn.
    if (!this.direct && this.turn) {
      this.loud = isLoud(data) ? this.loud + 1 : 0;
      if (this.loud >= 4) this.barge();
    }
  }
  begin() {
    this.inputRun = 0;
    this.quietBlocks = null;
    this.turn?.controller.abort();
    // Google gives out no new handle during a request. After a pause, this one
    // still leads back to the conversation, with this request in it.
    this.before = this.handle ?? this.before;
    const turn = (this.turn = {
      rounds: 0,
      reply: "",
      controller: new AbortController(),
    });
    this.loud = 0;
    this.arm();
    this.prepare?.();
    this.status("Thinking…");
    this.deadline(turn);
    return turn;
  }
  // Count only pauses after delivered characters. Reserving time for the
  // whole string would also extend approval waits and stalled actions.
  typingPause(ms) {
    if (this.turn?.pending) this.turn.pacing += ms;
  }
  deadline(turn) {
    clearTimeout(this.timer);
    turn.pacing = 0;
    const expire = () => {
      if (this.turn !== turn) return;
      if (turn.pacing) {
        this.timer = setTimeout(expire, turn.pacing);
        turn.pacing = 0;
        return;
      }
      this.fail("Gemini Live timed out. Start again to retry.");
    };
    this.timer = setTimeout(expire, 30000);
  }
  async ask(text) {
    if (this.closed) return;
    const turn = this.begin();
    turn.preparing = true;
    await this.connect();
    if (this.turn !== turn) return;
    const data = await this.screen.update(this.direct);
    if (this.turn !== turn) return;
    if (!this.screen.previous?.startsWith(jpeg))
      throw Error("Gemini Live needs a JPEG screen frame.");
    this.expect(turn, text);
    const hint = this.observe && (await this.observe(this.screen.previous));
    if (this.turn !== turn) return;
    turn.observed = true;
    turn.preparing = false;
    for (const message of this.wire.text(
      hint ? hint + "\n" + text : text,
      data,
    ))
      this.send(message);
  }
  // Only constrain the next tool call. A transcript never triggers input by itself.
  expect(turn, raw) {
    if (turn.rounds || typeof raw !== "string") return;
    const text = raw
      .trim()
      .replace(/[.!?]+$/, "")
      .trim();
    const step = local(text, this.language);
    // A spoken sum is worked out by Rose, whatever buttons the model meant to
    // click, so the Calculator and the reply always agree.
    turn.builtin =
      step?.action === "scroll" ||
      step?.action === "calculate" ||
      ["save_screenshot", "select_file", "attach_file"].includes(
        step?.action,
      ) ||
      /^press space$/i.test(text) ||
      windowOps.includes(step?.action)
        ? step
        : null;
    turn.target = /^(?:point (?:at|to)|highlight) (?:the )?(.{1,120})$/i.exec(
      text,
    )?.[1];
    if (turn.target && this.screen?.previous) {
      turn.reading = this.findLabel(
        this.screen.previous,
        turn.target,
        turn.controller.signal,
        turn,
      );
    }
  }
  // Transcript fragments refine the target on one frame. Read its words once
  // per turn, so the cache ends with the turn.
  findLabel(frame, text, signal, turn = {}) {
    if (turn.ocr?.frame !== frame)
      turn.ocr = { frame, words: this.readWords(frame, signal) };
    return turn.ocr.words.then(
      (r) => r && matchLabel(r.words, text, r.width, r.height),
    );
  }
  readWords(frame, signal) {
    return readWords(frame, signal);
  }
  async receive(e) {
    if (e.resume) this.handle = e.resume.resumable ? e.resume.newHandle : null;
    if (e.renew) {
      this.renew = true;
      return this.renewIfIdle();
    }
    if (e.cost != null) this.cost?.(e.cost);
    if (e.started) this.speaking = true;
    if (
      e.started ||
      e.interrupted ||
      e.cancelled?.some((id) => this.turn?.pending?.has(id)) ||
      (this.streaming &&
        typeof e.transcript === "string" &&
        /\b(?:stop|ruko)\b|रुको/i.test(e.transcript))
    ) {
      this.barge();
      // A new utterance may arrive alongside cancellation of the previous one.
      if (!e.transcript?.trim()) return;
      e = { spoken: true, transcript: e.transcript };
    }
    if (e.spoken && this.streaming) {
      this.speaking = false;
      if (!this.turn) this.begin();
    }
    const turn = this.turn;
    // Never let a frame, a greeting or a late response initiate desktop input.
    if (!turn || turn.preparing) return;
    if (e.transcript && this.streaming) {
      // Google streams input transcription in fragments; OpenRouter sends it whole.
      turn.heard = this.direct
        ? (turn.heard || "") + e.transcript
        : e.transcript;
      this.expect(turn, turn.heard);
      this.heard?.(turn.heard);
      this.deadline(turn);
    }
    if (turn.toolTurn && !turn.pending && (e.delta || e.audio?.length))
      turn.toolTurn = false;
    if (this.streaming && e.audio?.length) {
      for (const chunk of e.audio) {
        if (isLoud(chunk)) turn.audible = true;
        this.playAudio?.(chunk);
      }
      this.deadline(turn);
    }
    if (e.delta) {
      turn.reply += e.delta;
      this.status(turn.reply);
      // Audio playback can outlast the transcript by more than a second.
      if (!turn.previewed && !turn.rounds && turn.reply.trim()) {
        turn.previewed = true;
        this.preview?.(turn.reply);
      }
      this.deadline(turn);
    }
    if (e.calls?.length) return this.execute(turn, e.calls);
    if (e.done) {
      // Native NON_BLOCKING tools close the originating model turn before
      // generating a follow-up. The router folds the calls into response.done.
      if (turn.toolTurn) {
        turn.toolTurn = false;
        return;
      }
      if (turn.pending) return;
      turn.controller.abort();
      this.turn = null;
      if (!lost) this.cut = false;
      clearTimeout(this.timer);
      const reply = turn.reply.trim();
      // A rejected plan or a click held for a new picture is still missing.
      const unfinished = turn.corrected || turn.partly;
      if (this.streaming && !turn.rounds && !reply && !turn.audible) {
        if (this.missed) this.missed();
        else this.done("Didn’t catch that. Try again?");
      } else if (reply || !unfinished)
        this.done(
          reply || (turn.audible && !turn.rounds ? "Voice reply" : "Done"),
        );
      else this.done("Paused. Ask to continue.");
      this.renewIfIdle();
    }
  }
  renewIfIdle() {
    if (!this.renew || this.turn || this.speaking || this.closed) return;
    this.renew = false;
    this.disconnect();
    this.connect().catch((err) => this.fail(err.message));
  }
  async execute(turn, calls) {
    if (calls.every((c) => this.seen.has(c.id))) return;
    const single = !!(turn.builtin || turn.target);
    if (single && turn.pending) return;
    // A call that overlaps a running one, or one past the step limit, is
    // answered as skipped. Closing the session would end hands-free voice.
    if (turn.pending || turn.rounds + calls.length > 40) {
      const fresh = calls.filter((c) => typeof c.id === "string" && c.id);
      for (const c of fresh) this.seen.add(c.id);
      const output = turn.pending
        ? "Skipped: another action is still running. Wait for its result."
        : "Stopped after many steps. Tell the user in one short sentence what is left.";
      if (fresh.length)
        for (const message of this.wire.results(
          fresh.map((c) => ({
            id: c.id,
            name: "desktop",
            response: { output },
          })),
          null,
          true,
        ))
          this.send(message);
      if (turn.pending) return;
      this.turn = null;
      turn.controller.abort();
      clearTimeout(this.timer);
      this.done("Stopped after many steps. Say continue to go on.");
      this.renewIfIdle();
      return;
    }
    const ids = new Set();
    let wrong;
    const batches = calls.map((c) => {
      if (
        c.name !== "desktop" ||
        typeof c.id !== "string" ||
        !c.id ||
        ids.has(c.id) ||
        this.seen.has(c.id)
      )
        throw Error("Invalid Gemini Live tool call.");
      ids.add(c.id);
      // An exact spoken close request identifies the app. Never pass a
      // generic Alt+F4 keystroke to whichever app happens to be focused.
      const steps = c.args?.steps;
      if (
        turn.builtin?.action === "close_window" &&
        Array.isArray(steps) &&
        steps.length === 1 &&
        steps[0]?.action === "press" &&
        typeof steps[0].text === "string" &&
        /^alt\s*\+\s*f4$/i.test(steps[0].text)
      )
        return validate([turn.builtin]);
      try {
        return validate(c.args?.steps);
      } catch (e) {
        if (single || turn.corrected || !(e instanceof InvalidPlan)) throw e;
        wrong ??= e;
        return [];
      }
    });
    if (!this.screen.previous && this.streaming && this.screen.reading) {
      await this.screen.reading;
      if (this.turn !== turn || turn.pending) return;
    }
    if (!this.screen.previous)
      throw Error("Waiting for a screen image. Retry your request.");
    if (single) {
      const first = batches[0][0];
      if (turn.builtin) {
        // Use the named window instead of sending a shortcut to the wrong app.
        const windowOp = windowOps.includes(turn.builtin.action);
        if (
          turn.builtin.action !== "calculate" &&
          first.action !== turn.builtin.action &&
          !(
            turn.builtin.action === "save_screenshot" &&
            first.action === "copy_region"
          ) &&
          !(
            windowOp &&
            [
              "click",
              "press",
              "move",
              "open",
              "focus",
              "tile_windows",
              ...windowOps.filter(
                (op) => op !== "close_window" || turn.builtin.action === "close_window",
              ),
            ].includes(first.action)
          )
        )
          throw Error("Action did not match the spoken command.");
        batches[0] = validate([turn.builtin]);
      } else if (!["label", "box"].includes(first.action)) {
        throw Error("A pointing request can only draw a marker.");
      } else batches[0] = [first];
    }
    // Live providers can retry an action with a new call ID before the
    // updated screen arrives. Don't apply an identical input twice.
    const repeat =
      !wrong &&
      batches.flat().some((s) => s.action !== "wait") &&
      isDeepStrictEqual(turn.previous, batches);
    if (repeat && turn.skipped) {
      this.turn = null;
      if (!lost) this.cut = false;
      clearTimeout(this.timer);
      this.done("Paused a repeated action. Ask to continue.");
      this.renewIfIdle();
      return;
    }
    turn.corrected = !!wrong;
    if (!wrong) {
      turn.previous = batches;
      turn.skipped = repeat;
    }
    turn.pending = ids;
    turn.toolTurn = this.direct;
    turn.rounds += calls.length;
    for (const id of ids) this.seen.add(id);
    const results = [];
    try {
      // Live audio has no initial text turn. Keep the first lookup local.
      if (!turn.observed && this.observe) {
        await this.observe(this.screen.previous, false);
        if (this.turn !== turn) return;
        turn.observed = true;
      }
      let needsScreen = false;
      for (const [i, steps] of batches.entries()) {
        if (needsScreen && !single) {
          results.push({
            id: calls[i].id,
            name: "desktop",
            response: {
              output:
                "Skipped. Inspect the current screen before continuing this task.",
            },
          });
          continue;
        }
        const skip = wrong || repeat || (i > 0 && single);
        let input = steps;
        if (!skip && turn.target && turn.reading) {
          const point = await turn.reading;
          if (this.turn !== turn) return;
          if (point)
            input = validate([
              { action: "label", text: turn.target, ...point },
            ]);
        }
        const output = wrong
          ? planAgain(wrong)
          : skip
            ? "This action already ran. The duplicate was skipped. Stop and wait for a new request."
            : await this.act(input);
        const missed =
          typeof output === "string" && output.includes(missedClick);
        // A moved button can have the same label on the refreshed screen.
        // Only a single unsent click can be reissued, never a partial batch.
        if (
          missed &&
          batches.length === 1 &&
          input.length === 1 &&
          input[0].action.includes("click") &&
          !turn.retriedMiss
        ) {
          turn.previous = null;
          turn.retriedMiss = true;
        }
        needsScreen =
          missed ||
          input.some(
            (s) =>
              ["gmail_compose", "select_file", "attach_file"].includes(
                s.action,
              ) ||
              (s.action === "save_screenshot" && s.text === "choose") ||
              s.effect === "send",
          );
        if (this.turn !== turn) return;
        results.push({
          id: calls[i].id,
          name: "desktop",
          response: { output: output || "Executed" },
        });
      }
      // The app already knows when an exact one-step request is complete.
      // Acknowledge it without asking the model to act or narrate again.
      if (single) {
        for (const message of this.wire.results(results, null, true))
          this.send(message);
        this.turn = null;
        this.cut = false;
        turn.controller.abort();
        clearTimeout(this.timer);
        const output = results[0].response.output;
        if (/^(That request|The \w+ step) did not work:/.test(output)) {
          this.done(output.split(" Look at the new screenshot")[0]);
          this.renewIfIdle();
          return;
        }
        if (this.streaming && !turn.audible) this.acknowledge?.();
        this.done(
          turn.target
            ? "Marked · " + turn.target
            : turn.builtin?.action === "calculate" ||
                windowOps.includes(turn.builtin?.action) ||
                ["save_screenshot", "select_file", "attach_file"].includes(
                  turn.builtin?.action,
                )
              ? results[0]?.response.output || "Done"
              : "Done",
        );
        this.renewIfIdle();
        return;
      }
      this.arm();
      const data = await this.screen.update(this.direct);
      if (this.turn !== turn) return;
      const hint = this.observe && (await this.observe(this.screen.previous));
      if (this.turn !== turn) return;
      if (hint) results.at(-1).response.output += "\n" + hint;
      turn.pending = null;
      this.deadline(turn);
      // It can send the same again because it heard that the rest is missing.
      if (!wrong && !repeat)
        turn.partly = results.some(({ response }) =>
          /\bnot sent\b/i.test(response.output),
        );
      for (const message of this.wire.results(results, data))
        this.send(message);
    } catch (e) {
      if (this.turn === turn) throw e;
    }
  }
  barge() {
    this.speaking = false;
    this.onBarge?.();
    this.stopAudio?.();
    if (!this.turn) return;
    this.turn.controller.abort();
    this.turn = null;
    this.cut = true;
    clearTimeout(this.timer);
    this.cancel();
    this.done("Listening…");
  }
  interrupt() {
    this.stopAudio?.();
    this.turn?.controller.abort();
    this.cancel();
    if (this.turn || this.speaking) {
      const { handle = null, cut = false } = this.past() ?? {};
      Object.assign(this, { handle, cut });
      this.turn = null;
      this.speaking = false;
      this.disconnect();
      if (this.streaming) this.connect().catch((e) => this.fail(e.message));
    }
  }
  disconnect({ keepDeadline = false } = {}) {
    this.inputRun = 0;
    this.quietBlocks = null;
    clearTimeout(this.timeout);
    if (!keepDeadline) clearTimeout(this.timer);
    this.screen?.close();
    this.screen = null;
    this.ready = false;
    this.connection = null;
    const ws = this.ws;
    this.ws = null;
    ws?.close();
    this.finishConnect?.();
    this.finishConnect = null;
  }
  // Google keeps the conversation for a while. This only says where to go on,
  // and whether its last request never got an answer.
  past() {
    const handle = (!this.turn && this.handle) || this.before;
    return handle ? { handle, cut: !!(this.turn || this.cut) } : null;
  }
  close() {
    this.stopAudio?.();
    this.turn?.controller.abort();
    this.before = (!this.turn && this.handle) || this.before;
    this.cut ||= !!this.turn;
    this.closed = true;
    this.turn = null;
    this.disconnect();
    this.handle = null;
  }
  fail(message) {
    if (this.closed) return;
    this.close();
    this.error(message);
  }
}
module.exports = { Gemini };
