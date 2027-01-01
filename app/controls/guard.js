const { setTimeout: wait } = require("node:timers/promises");
const {
  controlMap,
  hints,
  hit,
  pointTarget,
  findLabel,
  aim,
  nameScore,
} = require("./map");
const { cost, needsHand, cardNumber } = require("./cost");

const uncertain =
  "No visible change. Inspect the next image. Do not repeat this input or assume it worked.";
const uncertainClick =
  "No visible change near the click. Inspect the new image for effects elsewhere. Do not repeat the click or assume it worked.";
const nearby =
  "The window changed, but not near the click. Check in the new image whether the click did that before you decide what comes next.";
const elsewhere =
  "Something else may have the keyboard now. Inspect the new image before continuing.";
const changed =
  "The screen changed. Check the result in the new image before continuing.";
const missedClick = "Nothing was clicked: the screen changed before the click.";
const safeKey =
  /^(?:tab|shift\+tab|escape|left|right|up|down|home|end|pageup|pagedown|primary\+[lfta=\-1-9]|ctrl\+(?:shift\+)?tab)$/i;

// A model cannot grant itself permission with a "confirmed" flag or a reply.
// Unknown targets get the same review as explicitly sensitive ones.
function centerButton(step, item) {
  return (
    step.action === "click" &&
    item?.role === "button" &&
    Math.abs(step.x - item.x) <= 1 &&
    Math.abs(step.y - item.y) <= 1
  );
}
function needsReview(step) {
  // A control's name comes from the active app and cannot establish intent.
  if (step.action.includes("click")) return true;
  if (step.action === "press")
    return step.effect === "send" || !safeKey.test(step.text);
  return [
    "record",
    "copy_region",
    "type",
    "close_window",
    "save_screenshot",
  ].includes(step.action);
}
const mutates = (s) =>
  s.action.includes("click") ||
  [
    "type",
    "press",
    "scroll",
    "open",
    "focus",
    "gmail_compose",
    "attach_file",
    ...require("../window-control").operations,
  ].includes(s.action);
function signature({ action, x, y, dy, text }, item) {
  if (action.includes("click")) {
    if (!item) {
      return Number.isFinite(x) && Number.isFinite(y)
        ? { action, x, y }
        : JSON.stringify([action]);
    }
    return JSON.stringify([action, item.target.window, item.target.control.id]);
  }
  if (action === "scroll") return JSON.stringify([action, dy]);
  return JSON.stringify([action, text]);
}
function repeats(attempt, retry) {
  if (!retry || typeof retry !== "object" || typeof attempt !== "object")
    return attempt === retry;
  return (
    attempt.action === retry.action &&
    Math.abs(attempt.x - retry.x) < 5 &&
    Math.abs(attempt.y - retry.y) < 5
  );
}
const asClick = ({ x, y }) => ({ action: "click", x, y });
const changedMessage = "Paused · The target changed. Ask again.";
const needsFocus =
  "Paused · Click the window on the shared screen, then carry on.";
// The screen moved on before input was sent. Nothing was clicked or typed,
// so the caller can look again instead of stopping the person.
class Changed extends Error {
  constructor(message = changedMessage) {
    super(message);
    this.changed = true;
  }
}
// `reviewed`: the person had approved this exact step. That always stops.
const stale = (reviewed = false) => {
  throw Object.assign(new Changed(), { reviewed });
};
// Nothing was sent. In hands-free mode the model hears `recover` and looks
// again, instead of the person getting a pause they would have to click.
const halt = (message, recover) => Object.assign(Error(message), { recover });

// An answer this late may be about a control that wasn't chosen yet when the
// picture was taken.
const late = 400;
const everything = { x: 0, y: 0, w: 1000, h: 1000 };
// Where a control or window is, in thousandths of the screen like a step.
const place = (box, bounds) =>
  box && {
    x: ((box.x - bounds.x) * 1000) / bounds.width,
    y: ((box.y - bounds.y) * 1000) / bounds.height,
    w: (box.width * 1000) / bounds.width,
    h: (box.height * 1000) / bounds.height,
  };
// Less than a thousandth is rounding.
const still = (a, b) =>
  !!a && !!b && ["x", "y", "w", "h"].every((k) => Math.abs(a[k] - b[k]) < 1);
// The part of `a` that can be seen inside `b`.
function overlap(a, b) {
  if (!a || !b) return null;
  const x = Math.max(a.x, b.x, 0),
    y = Math.max(a.y, b.y, 0);
  const w = Math.min(a.x + a.w, b.x + b.w, 1000) - x,
    h = Math.min(a.y + a.h, b.y + b.h, 1000) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
// What has to look the same before keys are sent: the control that gets them.
// Without one, its whole window. Null means the whole screen, which is also
// the answer when the system couldn't say. False means keys would now go
// somewhere else, so nothing may be sent.
function keyArea(seen, now, touched = false) {
  if (!seen || !now) return null;
  if (seen.window !== now.window) return false;
  if (seen.field && now.field) {
    if (seen.field.id !== now.field.id || !still(seen.field, now.field))
      return false;
    const frame = seen.frame ?? everything;
    const area = overlap(seen.field, frame);
    // A browser can name the whole page for a moment, whichever box has the
    // keys. That says too little, so its window counts. So it does after the
    // person did something: the same box can now belong to another chat.
    // An editor can name only the spot at its cursor, which says too little too.
    const tiny = !!area && (area.w < 10 || area.h < 6);
    if (
      !touched &&
      !tiny &&
      (!area || area.w * area.h <= (frame.w * frame.h) / 2)
    )
      return area;
  }
  if (!seen.frame || !now.frame) return null;
  return still(seen.frame, now.frame) && overlap(seen.frame, everything);
}
// Whether keys clearly go to another window or control than before.
const left = (from, to) =>
  !!from &&
  !!to &&
  (from.window !== to.window ||
    (!!from.field && !!to.field && from.field.id !== to.field.id));
const sameWindow = (from, to) => !!from && !!to && from.window === to.window;
// A spreadsheet edits a cell in a box of its own, right on top of the cell.
const elsewhereNow = (from, to) =>
  left(from, to) &&
  (from.window !== to.window || !overlap(from.field, to.field));
const keys = (step) => step.action === "type" || step.action === "press";

class Guard {
  constructor({
    access,
    bounds,
    read,
    approve,
    patchMatches,
    smallChange = () => false,
    scrollChanged,
    showLabel,
    delay = wait,
    reviewMode = () => "all",
    front = () => null,
    clicks = () => null,
    strokes = () => null,
    inFront = () => null,
    multiple = () => false,
    // The longest side of the screen in the picture, in the units of its apps.
    longest = () => undefined,
  }) {
    Object.assign(this, {
      access,
      bounds,
      read,
      approve,
      patchMatches,
      smallChange,
      scrollChanged,
      showLabel,
      delay,
      reviewMode,
      front,
      clicks,
      strokes,
      inFront,
      multiple,
      longest,
    });
    this.reset();
  }
  asks(step, item, kind) {
    const mode = this.reviewMode();
    // Hands-free: the person already allowed everything they ask for,
    // sends included. Nothing waits for a click on Allow.
    if (mode === "never") return false;
    if (kind === "send" || step.effect === "send") return true;
    // A numbered selection is chosen locally from a badge, so it always gets
    // the preview and one-time approval promised in SECURITY.md.
    if (item?.number != null) return true;
    // Ask when a mistake would pay, send, delete, move or record something.
    if (mode === "matters") return !!kind;
    if (mode === "clicks") return step.action.includes("click");
    return true;
  }
  reset(keepAccess = false) {
    this.controller?.abort();
    this.controller = new AbortController();
    // A numbered selection spans two commands and needs the original AX references.
    if (!keepAccess) this.access.close();
    this.observation = this.retry = this.cached = this.attempt = null;
    this.hovered = this.aimed = this.newest = null;
    this.sights = new Map();
    this.unverified = false;
    this.unverifiedClick = false;
    this.lost = this.unseen = this.strayed = false;
    // Words typed for one request must never appear in a question about another.
    this.typed = null;
    this.typedBefore = false;
    this.backgroundWindow = this.backgroundAnchor = null;
    this.concurrent = false;
  }
  get signal() {
    return this.controller.signal;
  }
  // Remember what Rose typed and in which window, so “Send” can show the
  // exact words. A window that can't be identified leaves them out. So does
  // typing twice, because the last words may be only part of the message.
  wrote(text) {
    const app = this.front();
    const again = this.typedBefore;
    this.typedBefore = true;
    this.typed = null;
    if (!app || again) return;
    if (!this.observation?.map) this.map().catch(() => {});
    this.typed = {
      app: app.id,
      window: this.looked,
      text,
      at: performance.now(),
    };
  }
  // Look again right before the question. The person may have moved to another
  // window of the same app since the last screen was read.
  async written(app, item) {
    const last = this.typed;
    if (!last || !app || last.app !== app.id) return "";
    if (performance.now() - last.at >= 3e5) return "";
    return (await this.inWindow(await last.window, item)) ? last.text : "";
  }
  async inWindow(window, item) {
    if (!window) return false;
    if (item) {
      if (item.target.window !== window) return false;
      const same = await this.access.run("matches", item.target);
      // The helper on Windows was too slow to say. It names windows the same
      // way when it tells where the keys go.
      if (same === "late") return (await this.focused())?.window === window;
      return same === true;
    }
    await this.map();
    return (await this.looked) === window;
  }
  // How often the person has clicked and pressed a key. Null if nobody counts.
  hands() {
    return { clicks: this.clicks() ?? null, strokes: this.strokes() ?? null };
  }
  map(at = this.backgroundAnchor) {
    const bounds = this.bounds();
    const { signal } = this;
    const snapshot = (async () => {
      if (!bounds) return null;
      if (!at && this.multiple()) {
        const away = await this.otherScreen();
        if (signal.aborted || away == null) return null;
        if (away)
          at = {
            x: Math.floor(bounds.x + bounds.width / 2),
            y: Math.floor(bounds.y + bounds.height / 2),
          };
      }
      const found = await this.access.run("snapshot", at ? { at } : {});
      if (signal.aborted) return null;
      if (at && found?.window) {
        this.backgroundWindow ??= found.window;
        if (this.backgroundWindow !== found.window) return null;
        this.backgroundAnchor = at;
      }
      return found;
    })();
    this.looked = snapshot.then(
      (s) => s?.window || "",
      () => "",
    );
    return snapshot.then((s) => {
      const items = bounds ? controlMap(s, bounds) : [];
      if (at) for (const item of items) item.target.at = at;
      return items;
    });
  }
  // Only a window entirely outside the shared display counts as separate.
  // A window straddling displays, or an unknown keyboard target, is ambiguous.
  async otherScreen() {
    const { frame, field } = (await this.focused()) ?? {};
    if (!frame) return null;
    const inside = (box) =>
      box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.w <= 1000 &&
      box.y + box.h <= 1000;
    const mostly = (area, whole) =>
      !!area && 2 * area.w * area.h > whole.w * whole.h;
    const keysAt = (box, window) => {
      const x = Math.max(box.x, window.x),
        y = Math.max(box.y, window.y);
      const w = Math.min(box.x + box.w, window.x + window.w) - x,
        h = Math.min(box.y + box.h, window.y + window.h) - y;
      const seen = w > 0 && h > 0 ? { x, y, w, h } : null;
      return mostly(seen, window) ? null : seen;
    };
    if (!overlap(frame, everything) && !overlap(field, everything)) return true;
    const box = field && keysAt(field, frame);
    if (inside(frame) && (!box || inside(box))) return false;
    return null;
  }
  // When the person types in another window, the only safe click is a native
  // press on a visible button outside that window. Never retarget a known
  // control. A second window can be visible beside the one with the keyboard.
  async backgroundButton(step, item, observation) {
    const { signal } = this;
    if (!observation || step.action !== "click" || step.x == null) stale();
    const { frame } = (await this.focused()) ?? {};
    signal.throwIfAborted();
    if (
      !frame ||
      (step.x >= frame.x &&
        step.x < frame.x + frame.w &&
        step.y >= frame.y &&
        step.y < frame.y + frame.h)
    )
      stale();
    if (!item && !this.backgroundWindow) {
      const bounds = this.bounds();
      if (!bounds) stale();
      const at = {
        x: Math.floor(bounds.x + (step.x * bounds.width) / 1000),
        y: Math.floor(bounds.y + (step.y * bounds.height) / 1000),
      };
      const controls = await this.map(at);
      signal.throwIfAborted();
      item = hit(controls, step.x, step.y);
    }
    if (!centerButton(step, item)) throw Error(needsFocus);
    const { control, window } = item.target;
    this.backgroundWindow ??= window;
    if (this.backgroundWindow !== window) stale();
    item.target.at ??= {
      x: Math.floor(control.x + control.width / 2),
      y: Math.floor(control.y + control.height / 2),
    };
    this.backgroundAnchor = item.target.at;
    return item;
  }
  // Who would get a key now. Only an opaque ID and a place, never a name or text.
  async focused() {
    const bounds = this.access.focus && this.bounds();
    const hands = this.hands();
    const at = bounds && (await this.access.focus());
    if (!at) return null;
    const { window, field } = at;
    return {
      window,
      ...hands,
      frame: place(at.frame, bounds),
      field: field && { id: field.id, ...place(field, bounds) },
    };
  }
  // The same, for a picture that was just taken.
  async focusedIn(hands = this.hands()) {
    const asked = performance.now();
    const ask = () => this.focused().catch(() => null);
    let at = await ask();
    // A browser can name only its window the first time somebody asks. Another
    // window by then says nothing about this picture.
    for (let i = 0; i < 2 && at && !at.field; i++) {
      await this.delay(80);
      const again = await ask();
      // What the person did since the first answer still counts.
      if (again?.window === at.window)
        at = { ...again, clicks: at.clicks, strokes: at.strokes };
    }
    if (!at || performance.now() - asked <= late) return at;
    // It still counts if the person did nothing meanwhile.
    const now = this.hands();
    if (
      ["clicks", "strokes"].some((k) => now[k] == null || now[k] !== hands[k])
    )
      at.field = null;
    return at;
  }
  // Call this with each picture as soon as it's taken for a request. A model can
  // act on it seconds later, and by then somebody may have chosen another box.
  // Without an answer from that moment, the whole screen has to look the same.
  // `hands` is how often the person had clicked and pressed a key just before.
  saw(frame, hands) {
    const { sights } = this;
    if (frame) this.newest = frame;
    if (!frame || !this.access.focus || sights.has(frame)) return;
    const focus = this.focusedIn(hands).then((at) => {
      if (!at && sights.get(frame) === focus) sights.delete(frame);
      if (at) Object.assign(at, hands);
      return at;
    });
    sights.set(frame, focus);
    if (sights.size > 3) sights.delete(sights.keys().next().value);
  }
  // Bind the review to the exact control shown, even when several have
  // the same name. Never replace it with a new snapshot at this position.
  async select(item) {
    const { signal } = this;
    if ((await this.access.run("matches", item.target)) !== true) stale();
    signal.throwIfAborted();
    const frame = await this.read();
    signal.throwIfAborted();
    if (!frame || hit([item], item.x, item.y) !== item) stale();
    this.observation = { frame, map: [item] };
  }
  async point(text, language) {
    const target = pointTarget(text, language);
    if (!target) return false;
    const { signal } = this;
    const item = findLabel(await this.map(), target);
    if (
      !item ||
      signal.aborted ||
      (await this.access.run("matches", item.target)) !== true ||
      signal.aborted
    )
      return false;
    this.showLabel({
      action: "label",
      text: target.label,
      x: item.x,
      y: item.y,
    });
    return true;
  }
  // Start a read only for a command, never for idle live video. Without
  // permission to share labels, model inference starts without waiting for it.
  async observe(frame, share = false) {
    if (!frame) {
      this.observation = null;
      this.access.close();
      return "";
    }
    this.hovered = null;
    // The AI sees what became of its last steps, so it can tell how it went.
    if (frame === this.newest) {
      this.strayed = false;
      // It still has to hear about a step that changed nothing.
      if (this.lost) {
        this.lost = false;
        this.unverified = this.unseen;
        this.unverifiedClick &&= this.unseen;
      }
    }
    const current = (this.observation = {
      frame,
      map: this.map(),
      focus: this.sights.get(frame) ?? null,
    });
    if (!share) return "";
    const controls = await current.map;
    return this.observation === current ? hints(controls) : "";
  }
  // Put a model's click on the control it named, or on the middle of the
  // control it already hit. Uses the same local accessibility read as the
  // review, so nothing more leaves the computer.
  async aim(step) {
    const { signal, observation } = this;
    if (step.action.includes("click") && step.target && step.x == null) {
      const item = findLabel(await (observation?.map || this.map()), {
        label: step.target,
      });
      if (!item)
        throw new Changed(
          "No unique control with that name. Check the screen.",
        );
      await this.select(item);
      return { ...step, x: item.x, y: item.y };
    }
    if (
      !observation ||
      !step.action.includes("click") ||
      !Number.isFinite(step.x) ||
      !Number.isFinite(step.y)
    )
      return step;
    const bounds = this.bounds();
    if (!bounds) return step;
    let items;
    try {
      items = await (observation.map ??= this.map());
    } catch {
      return step;
    }
    signal.throwIfAborted();
    const found = aim(items, step, bounds);
    if (
      this.reviewMode() === "never" &&
      step.target &&
      !found?.named &&
      (found || items.some((item) => nameScore(item.name, step.target) === 3))
    )
      throw new Changed("The named control is not at this position.");
    if (!found) return step;
    return { ...step, x: found.x, y: found.y };
  }
  // Only for an unsent click. A new position must be independently identified
  // in the same window. A matching screenshot patch alone is insufficient.
  async refind(step, check) {
    const { signal, observation } = this;
    this.cached = null;
    const previous = await observation?.map;
    signal.throwIfAborted();
    const old = previous && hit(previous, step.x, step.y);
    const window = old?.target.window || previous?.[0]?.target.window;
    if (!window || old?.number != null) return null;
    const sameName = old && (!step.target || nameScore(old.name, step.target));
    const label = sameName ? old.name : step.target;
    if (!label) return null;
    await check();
    await this.delay(110);
    await check();
    const frame = await this.read();
    signal.throwIfAborted();
    if (!frame) return null;
    const items = await this.map();
    signal.throwIfAborted();
    await check();
    const item = findLabel(items, { label });
    if (
      !item ||
      item.target.window !== window ||
      (sameName && item.role !== old.role) ||
      (!step.target && item.target.control.id !== old.target.control.id) ||
      hit(items, item.x, item.y) !== item ||
      observation !== this.observation
    )
      return null;
    this.observation = { frame, map: items };
    return { ...step, x: item.x, y: item.y };
  }
  takeFrame() {
    const cached = this.cached;
    this.cached = null;
    if (!cached || performance.now() - cached.at >= 180) return null;
    return cached;
  }
  async before(
    step,
    check,
    {
      requireReview = false,
      usePointer = false,
      retargeted = false,
      background = false,
    } = {},
  ) {
    const { signal, observation } = this;
    this.cached = null;
    // What an earlier step knew about the person's clicks is out of date.
    this.aimed = null;
    signal.throwIfAborted();
    if (this.unverified && !observation?.map && mutates(step))
      throw halt(
        "Paused · Waiting for a new screen.",
        "Nothing was sent: the last input was not checked yet. Look at the new screenshot first.",
      );
    // The person clicked after Rose's last input, and nobody has looked at
    // where the keys would go now.
    if (this.strayed && keys(step))
      throw halt(
        "Paused · Waiting for a new screen.",
        "Nothing was sent: the active focus may have moved. Look at the new screenshot first.",
      );
    const click = step.action.includes("click");
    let item =
      click && step.x != null && observation
        ? hit(await (observation.map ??= this.map()), step.x, step.y)
        : null;
    signal.throwIfAborted();
    if (background) {
      // No global pointer fallback, even if the helper times out. A person
      // may have switched apps since the picture, so bind that same button
      // to its original window and hit-test it again without raising it.
      item = await this.backgroundButton(step, item, observation);
      signal.throwIfAborted();
    } else if (item?.target.at) stale();
    if (mutates(step)) {
      this.attempt = signature(step, item);
      if (repeats(this.attempt, this.retry))
        throw halt(
          "Paused · That action had no visible effect.",
          "Nothing was sent: this exact input was already tried and nothing changed. Do not repeat it. Look at the new screenshot and try another way: the correct element, a slightly different point inside it, double_click, the keyboard, or scrolling.",
        );
    }
    if (step.action === "type") {
      if (
        item?.isPassword ||
        /\b(?:pass[ ._-]?(?:word|code|phrase|wort)s?|passwd\d*)\b/i.test(
          item?.name || "",
        )
      )
        throw Error("That is a password field. Please type passwords yourself.");
      if (cardNumber(step.text))
        throw Error(
          "That looks like a card number. Please enter payment details yourself.",
        );
    }
    const review = needsReview(step, item);
    if (step.action === "move" && step.x != null && observation) {
      const now = await this.read();
      signal.throwIfAborted();
      return {
        hover: this.patchMatches(observation.frame, now, asClick(step)),
      };
    }
    if (!click && !review) return {};
    await check();
    const frame =
      (click && this.hoverFrame(step)) ||
      (observation?.frame ?? (await this.read()));
    signal.throwIfAborted();
    if (!frame) stale();
    this.aimed = null;
    const seen = keys(step)
      ? await (observation ? observation.focus : this.focusedIn())
      : null;
    signal.throwIfAborted();
    if (!observation && !this.observation)
      this.observation = { frame, map: null, focus: seen };
    // A saved sequence can outlive the connection for which someone
    // reduced model prompts. Always review its sensitive steps.
    const app = review && !background ? this.front() : null;
    const kind = review ? cost(step, { item, app }) : null;
    let reviewed = false;
    // Clicking Allow, or pressing its shortcut, is the person's doing too, but
    // it changes nothing else.
    let allowed;
    if (review && (requireReview || this.asks(step, item, kind))) {
      reviewed = true;
      const typed = this.typed;
      const words = await this.written(app, item);
      signal.throwIfAborted();
      const proposal = {
        step,
        item,
        frame,
        signal,
        kind,
        app,
        words,
        hand: needsHand(step, kind, item),
      };
      const answer = await this.approve(proposal);
      if (!answer) throw Error("Action cancelled");
      allowed = answer;
      signal.throwIfAborted();
      await this.delay(85);
      signal.throwIfAborted();
      await check(true);
      // The question was about this app. Never answer it in another one.
      if (app && this.front()?.id !== app.id) stale(true);
      // It also quoted words from one window, so the key must go to that one.
      if (words && !(await this.inWindow(await typed.window, item)))
        stale(true);
      signal.throwIfAborted();
    }
    // Windows binds Close to a specific native window and rechecks its
    // handle before posting SC_CLOSE. A moving page is still that window.
    if (step.action === "close_window" && process.platform === "win32")
      return { reviewed };
    // A target must still look as it did in the proposal after confirmation.
    // This also protects unlabelled controls and apps with no accessibility API.
    // The bar and the question can still be in the first picture after it closed,
    // so look again for a moment. A change that stays still stops the step.
    for (let looks = allowed ? 4 : 1; ;) {
      const now = await this.read();
      signal.throwIfAborted();
      let area = null;
      if (seen) {
        let at = await this.focused();
        // An app that is busy can fail to answer for a moment. Only reading.
        for (let i = 0; i < 2 && !at; i++) {
          await this.delay(50);
          at = await this.focused();
        }
        signal.throwIfAborted();
        // Where nobody counts, such as on Linux, it may have happened.
        const did = (what, own) =>
          at?.[what] == null ||
          seen[what] == null ||
          at[what] - seen[what] > +(allowed === own);
        const touched = did("clicks", "click") || did("strokes", "keys");
        area = keyArea(seen, at, touched);
        if (area === false) {
          if (reviewed || !click) stale(reviewed);
          const again = await this.relook(step, now, check);
          if (!again) stale();
          return again;
        }
        this.aimed = at;
      }
      if (this.patchMatches(frame, now, step, area)) break;
      if (!--looks) {
        if (
          retargeted &&
          usePointer &&
          item &&
          !reviewed &&
          this.reviewMode() === "never"
        )
          return { frame: now, target: item.target, reviewed };
        // What the person approved must be what is clicked. Otherwise the
        // page simply moved on since the model looked: find the control it
        // named on the current screen instead of giving up.
        if (reviewed || !click || this.reviewMode() === "never")
          stale(reviewed);
        const again = await this.relook(step, now, check);
        if (!again) stale();
        return again;
      }
      await this.delay(100);
      signal.throwIfAborted();
      await check();
    }
    await check();
    if (!item) return { frame, reviewed };
    if (!usePointer && centerButton(step, item)) {
      // Native activation can await a slow app. Preserve takeover while it runs.
      let paused;
      const poll = setInterval(
        () =>
          Promise.resolve()
            .then(() => check())
            .catch((error) => {
              if (!signal.aborted && !paused) {
                paused = error;
                this.access.close();
              }
            }),
        35,
      );
      let ok;
      const hands = this.hands();
      try {
        ok = await this.access.run("press", { ...item.target, check });
      } finally {
        clearInterval(poll);
      }
      if (paused) throw paused;
      signal.throwIfAborted();
      // Only a foreground button can fall back to the real pointer, and
      // only if the helper confirms it didn't send anything.
      if (ok === "unsent" && background) throw Error(needsFocus);
      if (ok === "unsent")
        return { frame, target: item.target, unanswered: true, reviewed };
      // A timed-out activation may have succeeded. Never send a second click.
      if (!ok)
        throw halt(
          "Paused · Couldn’t confirm this button. No second click was sent.",
          "The button was pressed but its result could not be confirmed. Look at the new screenshot and press it again only if it clearly did not work.",
        );
      return { pressed: true, hands };
    }
    return { frame, target: item.target, reviewed };
  }
  // Look at the current screen again and find the control the model named.
  // Only a named, unambiguous match close to the model's point counts, and
  // never one that would need the person's approval.
  async relook(step, frame, check) {
    const { signal } = this;
    if (!step.target || !Number.isFinite(step.x) || !Number.isFinite(step.y))
      return null;
    const bounds = this.bounds();
    if (!bounds) return null;
    let items;
    try {
      items = await this.map();
    } catch {
      return null;
    }
    signal.throwIfAborted();
    const found = aim(items, step, bounds);
    if (!found?.named) return null;
    const next = { ...step, x: found.x, y: found.y };
    if (
      needsReview(next) &&
      this.asks(
        next,
        found.item,
        cost(next, { item: found.item, app: this.front() }),
      )
    )
      return null;
    this.observation = { frame, map: Promise.resolve(items) };
    this.attempt = signature(next, found.item);
    await check();
    signal.throwIfAborted();
    return { frame, target: found.item.target, step: next };
  }
  // Typing takes a while, and by clicking the person can choose another box, or
  // another chat in the same one. Call this before each part of the text. A page
  // that moves on by itself, such as to the next box of a code, is fine.
  stays() {
    const seen = this.aimed?.clicks ?? this.clicks();
    return () => {
      if (seen != null && this.clicks() !== seen)
        throw Error("Paused · You took control");
    };
  }
  async recheck({ target, frame, unanswered, reviewed = false }, step, point) {
    const { signal } = this;
    const same =
      target &&
      (unanswered
        ? "late"
        : await this.access.run("matches", point ? { ...target, point } : target));
    signal.throwIfAborted();
    if (same === "late") {
      // The helper on Windows was too slow to say, which happens on a slow
      // computer. Then the picture decides, as it does for a control without a
      // name, and the button's window must still be the one with the keyboard.
      const at = await this.focused();
      signal.throwIfAborted();
      if (at?.window !== target.window) stale(reviewed);
    } else if (target && same !== true) {
      if (reviewed || !point || this.reviewMode() === "never") stale(reviewed);
    }
    if (same === true && point) return;
    signal.throwIfAborted();
    const now = await this.read();
    signal.throwIfAborted();
    if (!this.patchMatches(frame, now, step)) stale(reviewed);
  }
  // A button can light up under the pointer that Rose itself put there. The
  // spot looked the same right before, so its new look is what a click there
  // compares with. Everywhere else the earlier picture still counts.
  async hover(step, { hover } = {}) {
    if (!hover) return;
    const { signal } = this;
    let frame;
    for (let i = 0; i < 4; i++) {
      const last = frame;
      frame = await this.read();
      signal.throwIfAborted();
      if (last && this.patchMatches(last, frame, asClick(step))) break;
      await this.delay(100);
      signal.throwIfAborted();
    }
    this.hovered = { x: step.x, y: step.y, frame };
  }
  hoverFrame({ x, y }) {
    const at = this.hovered;
    return at && Math.abs(at.x - x) < 5 && Math.abs(at.y - y) < 5
      ? at.frame
      : null;
  }
  // `arrived` means the pointer was on the target when the click went out. Then
  // an unchanged picture doesn't stop what follows, such as typing into the box
  // that was clicked. The same click still can't be sent again.
  // `more` is the step that comes next, if there is one.
  // `hand` tells how often the person had clicked and pressed a key when Rose
  // sent its input, how many of each that input added, whether keys follow,
  // which window was in front, if the system says so right away, and whether the
  // app was there.
  async after(step, more, { arrived = false, settle = false, hand } = {}) {
    if (!mutates(step)) return "";
    this.newest = null;
    // Any other input can send the words or open another conversation.
    if (!["type", "scroll"].includes(step.action)) this.typed = null;
    const { signal, observation } = this;
    const earlier = this.hoverFrame(step) || observation?.frame;
    this.hovered = null;
    if (!observation) return "";
    let hands;
    const next = async () => {
      signal.throwIfAborted();
      hands = this.hands();
      const frame = await this.read();
      signal.throwIfAborted();
      if (!frame) throw Error("No current screen. Paused.");
      return frame;
    };
    const local =
      step.action.includes("click") &&
      Number.isFinite(step.x) &&
      Number.isFinite(step.y);
    const scrolling =
      step.action === "scroll" && this.scrollChanged && hand?.scroll;
    const unchanged = (frame) =>
      frame === earlier ||
      (local && this.patchMatches(earlier, frame, step)) ||
      (scrolling &&
        !this.scrollChanged(earlier, frame, { ...scrolling, dy: step.dy }));
    let frame = await next();
    let same = unchanged(frame);
    if (same) {
      await this.delay(120);
      frame = await next();
      same = unchanged(frame);
    }
    // A click can fade something in, such as the ring around a text box. An app
    // that opens draws itself bit by bit, and a text box completes a word. Let it
    // finish, or the next step takes it for a change made by someone else. The
    // wait is bounded, because a video never stops.
    const opening = step.action === "open";
    const following = more?.action ? more : null;
    // Only the control that gets the next keys matters to them.
    const narrow = following ? keys(following) : step.action === "type";
    // Nothing is compared before a step such as scrolling or an arrow key, and
    // scrolling by itself has nothing to wait for.
    const compared = following
      ? needsReview(following)
      : step.action !== "scroll" || !!scrolling;
    // With nothing left to do, the AI looks next. A tab can change at once and
    // its page a moment later, so a tiny change isn't the result yet.
    const looking =
      !more && (step.action === "press" || step.action.includes("click"));
    const turned = () => !this.patchMatches(earlier, frame, { action: "wait" });
    let at = null,
      waiting = false,
      quiet = 0,
      previous = earlier;
    if (
      settle &&
      (looking || (local ? arrived || !same : opening || (!same && compared)))
    ) {
      const before = opening ? await observation.focus : null;
      // An app can take seconds to open the first time. What follows is for it,
      // so wait longer, but only while the old window is still in front.
      const behind = () =>
        hand?.window
          ? [null, hand.window].includes(this.inFront() ?? null)
          : !!before && before.window === at?.window;
      const patience = following && !hand?.there ? 3000 : 0;
      // Its window can be in front before anything is drawn in it. Only that
      // part of the screen tells. A clock elsewhere can change any time.
      const blank = () => {
        const area = overlap(at?.frame, everything);
        if (at?.frame && !area) return same;
        return this.patchMatches(earlier, frame, { action: "wait" }, area);
      };
      const [rounds, limit] = opening
        ? !more
          ? [4, 600]
          : [patience ? 45 : 6, 1500]
        : local
          ? [4, 700]
          : [3, 500];
      const until = performance.now() + limit;
      at = await this.focused();
      let moved = looking && turned();
      for (let i = 0; i < rounds; i++) {
        await this.delay(100);
        const last = frame,
          from = at;
        previous = last;
        [frame, at] = await Promise.all([next(), this.focused()]);
        same &&= unchanged(frame);
        moved ||= looking && turned();
        waiting = opening && !hand?.there && behind();
        const early = opening && patience > 0 && (waiting || blank());
        const area = keyArea(from, at);
        const calm =
          area !== false &&
          !from === !at &&
          (frame === last ||
            (this.patchMatches(
              last,
              frame,
              { action: "wait" },
              narrow ? area : null,
            ) &&
              (!local || this.patchMatches(last, frame, step))));
        quiet = calm ? quiet + 1 : 0;
        const done = looking
          ? moved || i > 2
          : !early && ((!same && !waiting) || i > (opening ? 4 : 1));
        if (done && quiet >= (opening || looking ? 2 : 1)) break;
        if (performance.now() >= until + (early ? patience : 0)) break;
      }
    }
    const sent = same && local && arrived;
    // It can light up under the mouse, which says nothing about what it did.
    const button = { ...step, longest: this.longest() };
    const whole = overlap(at?.frame, everything);
    const spared = hand?.there ? null : button;
    const shows = () =>
      !this.patchMatches(earlier, frame, { action: "wait" }, whole) ||
      (this.smallChange(earlier, frame, whole, spared) &&
        !this.smallChange(previous, frame, whole, spared));
    const beside =
      sent &&
      !more &&
      quiet > 1 &&
      (!step.effect || step.effect === "none") &&
      !this.strayed &&
      !!whole &&
      sameWindow((await observation.focus) ?? {}, at) &&
      shows();
    // What follows would go to the wrong place if the old window still has the
    // keys after opening an app, or another box after typing. Look again first.
    // So would they after the person clicked something meanwhile.
    // Keys can also come in another call that the AI made without looking. Only
    // a click says again where they go.
    const again = this.strayed && !step.action.includes("click");
    const did = (what) =>
      hand?.[what] != null && this[what]() - hand[what] > (hand.own[what] ?? 0);
    this.strayed = again || did("clicks") || did("strokes");
    const clicked = this.strayed && !!hand?.keys;
    const lost =
      !!more &&
      (clicked ||
        waiting ||
        (step.action === "type" && elsewhereNow(this.aimed, at)));
    this.lost = lost;
    this.unseen = same && !sent;
    this.unverified = this.unseen || lost;
    this.unverifiedClick =
      (this.unverified && local) ||
      (sent && !more && !beside && (frame === earlier || !turned()));
    this.retry = same && !beside ? this.attempt : null;
    this.cached = { frame, hands, at: performance.now() };
    // Another complete call can arrive in this same model response.
    // Keep its baseline, but never reuse the previous control identities.
    this.observation = { frame, map: null, focus: at };
    // What was seen before this input no longer counts.
    this.sights.clear();
    if (at) this.sights.set(frame, Promise.resolve(at));
    if (lost && (clicked || !same))
      return elsewhere + " Remaining actions were skipped.";
    if (sent) return beside ? nearby : uncertainClick;
    return this.unverified
      ? (local ? uncertainClick : uncertain) +
          (more ? " Remaining actions were skipped." : "")
      : changed;
  }
}
module.exports = {
  Guard,
  Changed,
  needsReview,
  mutates,
  missedClick,
  needsFocus,
};
