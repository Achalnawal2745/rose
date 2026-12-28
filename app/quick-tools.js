// Instant offline utilities: focus timer/pomodoro, time/date, unit converter,
// and local clipboard word count. Runs without screenshots or AI calls.

const UNIT_GROUPS = {
  length: {
    m: 1,
    meter: 1,
    meters: 1,
    km: 1000,
    kilometer: 1000,
    kilometers: 1000,
    cm: 0.01,
    mm: 0.001,
    mi: 1609.344,
    mile: 1609.344,
    miles: 1609.344,
    yd: 0.9144,
    yard: 0.9144,
    yards: 0.9144,
    ft: 0.3048,
    foot: 0.3048,
    feet: 0.3048,
    in: 0.0254,
    inch: 0.0254,
    inches: 0.0254,
  },
  weight: {
    g: 1,
    gram: 1,
    grams: 1,
    kg: 1000,
    kilogram: 1000,
    kilograms: 1000,
    mg: 0.001,
    lb: 453.59237,
    lbs: 453.59237,
    pound: 453.59237,
    pounds: 453.59237,
    oz: 28.349523125,
    ounce: 28.349523125,
    ounces: 28.349523125,
  },
  data: {
    b: 1,
    byte: 1,
    bytes: 1,
    kb: 1024,
    mb: 1024 ** 2,
    gb: 1024 ** 3,
    tb: 1024 ** 4,
  },
  time: {
    s: 1,
    sec: 1,
    secs: 1,
    second: 1,
    seconds: 1,
    min: 60,
    mins: 60,
    minute: 60,
    minutes: 60,
    h: 3600,
    hr: 3600,
    hrs: 3600,
    hour: 3600,
    hours: 3600,
    day: 86400,
    days: 86400,
  },
};

const TEMP_ALIASES = {
  c: "C",
  celsius: "C",
  centigrade: "C",
  f: "F",
  fahrenheit: "F",
  k: "K",
  kelvin: "K",
};

function formatNumber(value) {
  if (Math.abs(value - Math.round(value)) < 1e-9) return String(Math.round(value));
  return Number(value.toFixed(4)).toString();
}

function convertUnits(raw) {
  const match =
    /^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in|into)\s+([a-z]+)$/i.exec(
      raw,
    );
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  const fromKey = match[2].toLowerCase();
  const toKey = match[3].toLowerCase();

  const fromTemp = TEMP_ALIASES[fromKey];
  const toTemp = TEMP_ALIASES[toKey];
  if (fromTemp && toTemp) {
    const celsius =
      fromTemp === "C"
        ? amount
        : fromTemp === "F"
          ? ((amount - 32) * 5) / 9
          : amount - 273.15;
    const out =
      toTemp === "C"
        ? celsius
        : toTemp === "F"
          ? (celsius * 9) / 5 + 32
          : celsius + 273.15;
    return `${formatNumber(amount)} °${fromTemp} = ${formatNumber(out)} °${toTemp}`;
  }

  for (const group of Object.values(UNIT_GROUPS)) {
    if (group[fromKey] !== undefined && group[toKey] !== undefined) {
      const result = (amount * group[fromKey]) / group[toKey];
      return `${formatNumber(amount)} ${fromKey} = ${formatNumber(result)} ${toKey}`;
    }
  }
  return null;
}

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return s > 0 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

function parseTimerDuration(text) {
  if (/^(?:start\s+)?(?:pomodoro|focus\s+mode)(?:\s+timer)?$/i.test(text)) {
    return { ms: 25 * 60 * 1000, label: "25m focus" };
  }
  const patterns = [
    /^(?:set\s+)?(?:a\s+)?(?:focus\s+|pomodoro\s+)?timer\s+(?:for\s+|of\s+)?(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/i,
    /^focus\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)$/i,
    /^(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)\s+(?:ka\s+)?(?:focus\s+)?timer(?:\s+lagao|\s+laga do|\s+set karo)?$/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const val = Number(m[1]);
    const unit = m[2].toLowerCase();
    const mult = unit.startsWith("h")
      ? 3600_000
      : unit.startsWith("m")
        ? 60_000
        : 1000;
    const ms = Math.round(val * mult);
    if (ms >= 1000 && ms <= 12 * 3600_000) {
      return { ms, label: formatDuration(ms) };
    }
  }
  return null;
}

class QuickTools {
  constructor({ now = () => Date.now(), readClipboard = () => "", onTimerDone = () => {} } = {}) {
    this.now = now;
    this.readClipboard = readClipboard;
    this.onTimerDone = onTimerDone;
    this.activeTimer = null;
  }

  clearTimer() {
    if (!this.activeTimer) return false;
    clearTimeout(this.activeTimer.handle);
    this.activeTimer = null;
    return true;
  }

  run(input) {
    if (typeof input !== "string") return null;
    const text = input
      .trim()
      .replace(/^(?:hey\s+)?rose[,\s]+/i, "")
      .replace(/[.!?]+$/g, "")
      .trim();
    if (!text) return null;

    // 1. Timer stop / status / start
    if (
      /^(?:stop|cancel|clear)\s+(?:the\s+)?timer$|^timer\s+(?:band|cancel|stop)\s*(?:karo|kar do)?$/i.test(
        text,
      )
    ) {
      return this.clearTimer() ? "Timer cancelled." : "No timer is running.";
    }
    if (
      /^(?:timer\s+status|time\s+left|kitna\s+time\s+bacha(?:\s+hai)?|remaining\s+time)$/i.test(
        text,
      )
    ) {
      if (!this.activeTimer) return "No timer is running.";
      const left = this.activeTimer.endsAt - this.now();
      return left > 0
        ? `${formatDuration(left)} remaining (${this.activeTimer.label}).`
        : "Timer finishing now.";
    }
    const timerSpec = parseTimerDuration(text);
    if (timerSpec) {
      this.clearTimer();
      const endsAt = this.now() + timerSpec.ms;
      const handle = setTimeout(() => {
        const label = timerSpec.label;
        this.activeTimer = null;
        this.onTimerDone(label);
      }, timerSpec.ms);
      handle.unref?.();
      this.activeTimer = { handle, endsAt, label: timerSpec.label };
      return `Timer set for ${timerSpec.label}.`;
    }

    // 2. Local Time & Date
    if (
      /^(?:what(?:'s| is)\s+(?:the\s+)?time|what\s+time\s+is\s+it|current\s+time|time\s+kya\s+hua(?:\s+hai)?|kitne\s+baje(?:\s+hain)?)$/i.test(
        text,
      )
    ) {
      return new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(this.now()));
    }
    if (
      /^(?:what(?:'s| is)\s+today(?:'s)?\s+date|today(?:'s)?\s+date|what\s+day\s+is\s+it|aaj\s+ki\s+date(?:\s+kya\s+hai)?|aaj\s+kya\s+din\s+hai)$/i.test(
        text,
      )
    ) {
      return new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(new Date(this.now()));
    }

    // 3. Offline Unit Converter
    const converted = convertUnits(text);
    if (converted) return converted;

    // 4. Local Clipboard Word Count
    if (/^(?:word\s+count|count\s+words|clipboard\s+words)$/i.test(text)) {
      const clip = String(this.readClipboard() || "").trim();
      if (!clip) return "Clipboard is empty.";
      const words = clip.split(/\s+/).filter(Boolean).length;
      const chars = clip.length;
      const mins = Math.max(1, Math.round(words / 200));
      return `${words} ${words === 1 ? "word" : "words"} · ${chars} chars · ~${mins} min read.`;
    }

    return null;
  }
}

module.exports = { QuickTools, convertUnits, parseTimerDuration, formatDuration };
