const spec = require("./wake.json");

const GREETINGS = new Set(["hey", "hi", "hello", "ok", "okay", "okey", "oaky", "okie"]);
const EXTRA_PREFIXES = ["ah roo", "a roo"];
const HOMOPHONES = new Set(["rose", "rows", "roes", "aru", "arrow", "rosey", "rose's", "rosie"]);
const NEGATED = /\b(?:don't|dont|do not|never|mat|nahi)\b|नहीं|मत/iu;

// One character insertion, deletion, or substitution from `target`.
function near(word, target) {
  if (!word || !target) return false;
  if (Math.abs(word.length - target.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < word.length && j < target.length) {
    if (word[i] === target[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (word.length > target.length) i++;
    else if (target.length > word.length) j++;
    else {
      i++;
      j++;
    }
  }
  if (i < word.length || j < target.length) edits++;
  return edits <= 1;
}

function tokenize(raw) {
  const words = [];
  const re = /[\p{L}\p{N}']+/gu;
  let m;
  while ((m = re.exec(raw))) {
    words.push({
      start: m.index,
      end: m.index + m[0].length,
      lower: m[0].toLowerCase(),
    });
  }
  return words;
}

function isRoseWord(word) {
  if (HOMOPHONES.has(word)) return true;
  if (word.length < 3) return false;
  return near(word, "rose") || near(word, "aru");
}

// Finds the last wake phrase anywhere in a sentence at word boundaries.
// Returns `{ prefix, rest }` using the original casing for `rest`.
function matchWakePrefix(raw) {
  const s = String(raw || "");
  const tokens = tokenize(s);
  if (!tokens.length) return null;

  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    if (i >= 2 && GREETINGS.has(tokens[i - 2].lower)) {
      const two = tokens[i - 1].lower + " " + t.lower;
      if (EXTRA_PREFIXES.includes(two)) {
        return {
          prefix: tokens[i - 2].lower + " " + two,
          rest: s.slice(t.end).replace(/^[\s,.!?।]+/u, "").trim(),
        };
      }
    }
    if (i >= 1 && GREETINGS.has(tokens[i - 1].lower) && isRoseWord(t.lower)) {
      return {
        prefix: tokens[i - 1].lower + " " + t.lower,
        rest: s.slice(t.end).replace(/^[\s,.!?।]+/u, "").trim(),
      };
    }
  }

  const normalized = s.trim().toLowerCase().replace(/[,.!?]+/g, "").replace(/\s+/g, " ");
  const exact = spec.wake.find((p) => normalized === p || normalized.startsWith(p + " "));
  if (exact) {
    return {
      prefix: exact,
      rest: normalized.slice(exact.length).trim(),
    };
  }
  return null;
}

function normalize(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[,.!?]+/g, "")
    .replace(/\s+/g, " ");
}

function matchListedCommand(text) {
  const s = normalize(text);
  return Object.keys(spec.commands).find((k) => spec.commands[k].includes(s));
}

class Listener {
  until = 0;

  hear(raw, now = Date.now(), requirePrefix = false) {
    const match = matchWakePrefix(raw);
    const body = match ? match.rest : normalize(raw);
    const command = matchListedCommand(body);
    if (command === "stop") return "stop";
    if (!match && (requirePrefix || now >= this.until)) return;
    if (command === "sleep") {
      this.until = 0;
      return command;
    }
    if (!command && (!match || body)) return;
    this.until = now + 30000;
    return command || "wake";
  }

  // Supports one-sentence commands after a fuzzy wake prefix:
  // "Hey roes, open downloads" -> { kind: "command", text: "open downloads" }.
  hearDetailed(raw, now = Date.now(), { requirePrefix = false, allowFreeform = false, isLocal } = {}) {
    const listed = this.hear(raw, now, requirePrefix);
    if (listed) return { kind: "listed", command: listed };

    const match = matchWakePrefix(raw);
    const inWindow = !requirePrefix && now < this.until;
    const text = match ? match.rest : inWindow ? String(raw || "").trim() : "";
    if (!text) return null;
    if (NEGATED.test(text)) return null;

    if (typeof isLocal === "function" && isLocal(text)) {
      this.until = now + 30000;
      return { kind: "command", text, local: true };
    }
    if (allowFreeform) {
      this.until = now + 30000;
      return { kind: "command", text, local: false };
    }
    return null;
  }

  // A phrase heard without enough confidence never runs. Stop still stops.
  // A command said with the wake words is named back, so the person can say
  // it again. Anything else, such as noise near the wake words, is ignored.
  doubt(raw) {
    const match = matchWakePrefix(raw);
    const rest = match ? match.rest : normalize(raw);
    const command = matchListedCommand(rest);
    if (command === "stop") return "stop";
    if (match && command) return command;
  }
}

module.exports = { Listener, matchWakePrefix };
