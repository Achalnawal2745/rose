// Plain arithmetic, typed or spoken, is worked out here and entered into the
// Calculator with exact key presses. No model guesses the answer or clicks the
// on-screen buttons, so "8 into 5" always shows 40.

const small =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const tens = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};
// Spoken Hindi/Hinglish numbers. Ambiguous short words ("do", "so") only convert
// when paired with a multiplier so English phrases like "do 9*5" stay safe.
const hindiNumbers = {
  ek: 1,
  teen: 3,
  tin: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  chhah: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  terah: 13,
  chaudah: 14,
  pandrah: 15,
  solah: 16,
  satrah: 17,
  atharah: 18,
  unnis: 19,
  bees: 20,
  bis: 20,
  pachees: 25,
  pachchis: 25,
  tees: 30,
  chalees: 40,
  chalis: 40,
  pachaas: 50,
  pachas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
};
const hindiUnit = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9 };
const scales = { hundred: 100, sau: 100, so: 100, thousand: 1000, hazaar: 1000, hazar: 1000, hajar: 1000, lakh: 100000, lac: 100000 };
const MAX_KEYS = 40;

// "twenty one" → "21", "dedh sau" → "150", "eight" → "8", "८" → "8".
function digits(text) {
  let out = text
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(
      /\b(dedh|dhai|adhai|sava)\s+(sau|so|hazaar|hazar|hajar|lakh|lac)\b/g,
      (_, f, s) => String(Math.round({ dedh: 1.5, dhai: 2.5, adhai: 2.5, sava: 1.25 }[f] * scales[s])),
    )
    .replace(
      new RegExp(`\\b(sava|saadhe|sadhe)\\s+(${Object.keys(hindiUnit).join("|")})\\s+(sau|so|hazaar|hazar|hajar|lakh|lac)\\b`, "g"),
      (_, f, u, s) => String(Math.round((hindiUnit[u] + (f === "sava" ? 0.25 : 0.5)) * scales[s])),
    )
    .replace(
      new RegExp(`\\b(${Object.keys(hindiUnit).join("|")})\\s+(sau|so|hazaar|hazar|hajar|lakh|lac)\\b`, "g"),
      (_, u, s) => String(hindiUnit[u] * scales[s]),
    )
    .replace(
      new RegExp(
        "\\b(" +
          Object.keys(tens).join("|") +
          ")(?:[ -](" +
          small.slice(1, 10).join("|") +
          "))?\\b",
        "g",
      ),
      (_, t, o) => String(tens[t] + (o ? small.indexOf(o) : 0)),
    )
    .replace(new RegExp("\\b(" + small.join("|") + ")\\b", "g"), (w) =>
      String(small.indexOf(w)),
    )
    .replace(new RegExp("\\b(" + Object.keys(hindiNumbers).join("|") + ")\\b", "g"), (w) =>
      String(hindiNumbers[w]),
    );
  // Collapse spoken English compound numbers like "3 hundred 45" or "2 thousand 500".
  out = out.replace(/\b(\d+)\s+(hundred|thousand)\b(?:\s+(\d+))?/g, (_, n, scale, tail) =>
    String(Number(n) * scales[scale] + (tail ? Number(tail) : 0)),
  );
  return out;
}

const N = "(-?\\d[\\d,]*(?:\\.\\d+)?|-?\\.\\d+)";
// Whole-request forms such as "multiply 8 by 5".
const forms = [
  [new RegExp(`^(?:add|sum of) ${N} (?:and|to|with|plus) ${N}$`), "$1+$2"],
  [new RegExp(`^subtract ${N} from ${N}$`), "$2-$1"],
  [new RegExp(`^(?:multiply|product of) ${N} (?:by|and|with) ${N}$`), "$1*$2"],
  [new RegExp(`^divide ${N} by ${N}$`), "$1/$2"],
  [new RegExp(`^${N} ?(?:%|percent|per cent|pratishat) of ${N}$`), "$1/100*$2"],
  [
    new RegExp(`^(?:square of ${N}|${N} squared)$`),
    (_, a, b) => `${a ?? b}*${a ?? b}`,
  ],
];

// Spoken operators become symbols. Indian English often says "into" for
// times and "by" for divided by.
const words = [
  [/\b(?:multiplied by|multiply by|multiply|times|into|guna|x)\b|×/g, "*"],
  [/\b(?:divided by|divide by|over|by|bhag|bhaag)\b|÷/g, "/"],
  [/\b(?:plus|add|jama|jod)\b/g, "+"],
  [/\b(?:minus|ghata|ghatao)\b|−/g, "-"],
];

const calculatorName = /\b(?:calculator|calc)(?: app)?\b/;
const lead = [
  /^(?:open|launch|start)(?: the)? (?:calculator|calc)(?: app)?(?:,| and then| and| then| aur)? */,
  /^(?:use)(?: the)? (?:calculator|calc)(?: app)? (?:to )?(?:do|calculate|compute|solve|find)? */,
  /^(?:calculator|calc)(?: app)? (?:kholo|khol do|kholke|khol ke|open karo|open kar do|open karke)(?:,| aur| and| or)? */,
  /^(?:in|on|using|with)(?: the)? (?:calculator|calc)(?: app)?,? */,
  /^(?:calculator|calc)(?: app)? (?:mein|me|main|pe|par|par se|se),? */,
];
const verb =
  /^(?:calculate|calc\b|compute|evaluate|solve|work out|figure out|find|tell me|what is|what's|whats|how much is)(?: the)?(?: value of| result of| answer (?:to|of)| sum of(?= .+ and))?,? */;
const tail = [
  / (?:in|on|using|with)(?: the)? (?:calculator|calc)(?: app)?$/,
  / (?:in|on) it$/,
  / (?:calculator|calc)(?: app)? (?:mein|me|main|pe|par|se)$/,
  / ?(?:calculate|calculation|compute|solve)? ?(?:karo|kar do|kariye|kijiye|karke dikhao|karke batao|batao|bata do|kya hai|kitna hai|kitna hota hai|kitna hoga|hota hai|hoga)$/,
  / ?(?:equals|equal to|is what|=)$/,
  / (?:for me|please)$/,
];

function stripFraming(input) {
  let text = input;
  let asked = false;
  for (let changed = true; changed;) {
    changed = false;
    for (const pattern of [...lead, verb, ...tail]) {
      const next = text.replace(pattern, "").trim();
      if (next !== text) {
        if (pattern === verb || tail.includes(pattern)) asked = true;
        text = next;
        changed = true;
      }
    }
  }
  return { text, asked };
}

// Returns { expression, calculator } or undefined. `calculator` is true when
// the request names the Calculator, which then opens if it isn't in front.
function parse(input) {
  const raw = String(input)
    .toLowerCase()
    .replace(/[?!]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (raw.length > 200) return;
  const calculator = calculatorName.test(raw);
  // Strip calculator/question framing before converting spoken words so phrases
  // like "use the calculator to do 34 into 45" never trip on "do".
  const first = stripFraming(raw);
  const second = stripFraming(digits(first.text));
  let text = second.text;
  let asked = first.asked || second.asked;
  text = text.replace(/\.$/, "");
  for (const [pattern, replacement] of forms) {
    if (pattern.test(text)) {
      text = text.replace(pattern, replacement);
      asked = true;
      break;
    }
  }
  for (const [pattern, symbol] of words) text = text.replace(pattern, symbol);
  text = text.replace(/(\d),(?=\d{2,3}\b)/g, "$1").replace(/\s+/g, "");
  if (!/^[\d.+\-*/()]+$/.test(text)) return;
  // Needs an operator between two numbers, so "click 7" or "tab 3" never match.
  if (!/\d[)]*[+\-*/][(\-]*[\d.]/.test(text)) return;
  // A bare "8*5" or "8 plus 5" counts, but a stray "2-3" in a longer
  // sentence never reaches here because every word must have been consumed.
  const tree = expression(text);
  if (!tree) return;
  return { expression: text, calculator, asked };
}

// Recursive descent with the usual precedence. Returns null for anything
// malformed. Never uses eval.
function expression(text) {
  const tokens = text.match(/\d+(?:\.\d+)?|\.\d+|[+\-*/()]/g);
  if (!tokens || tokens.join("") !== text) return null;
  let i = 0;
  const peek = () => tokens[i];
  function primary() {
    const t = tokens[i++];
    if (t === "-") {
      const inner = primary();
      if (!inner) return null;
      return inner.n !== undefined
        ? { n: -inner.n, text: "-" + inner.text }
        : { neg: inner };
    }
    if (t === "(") {
      const inner = sum();
      if (!inner || tokens[i++] !== ")") return null;
      return inner;
    }
    if (t !== undefined && /^[\d.]/.test(t)) return { n: Number(t), text: t };
    return null;
  }
  function product() {
    let left = primary();
    while (left && (peek() === "*" || peek() === "/")) {
      const op = tokens[i++];
      const right = primary();
      left = right && { op, a: left, b: right };
    }
    return left;
  }
  function sum() {
    let left = product();
    while (left && (peek() === "+" || peek() === "-")) {
      const op = tokens[i++];
      const right = product();
      left = right && { op, a: left, b: right };
    }
    return left;
  }
  const tree = sum();
  return tree && i === tokens.length ? tree : null;
}

function value(node) {
  if (node.n !== undefined) return node.n;
  if (node.neg) return -value(node.neg);
  const a = value(node.a),
    b = value(node.b);
  if (node.op === "/" && b === 0) throw Error("Can't divide by zero.");
  return { "+": a + b, "-": a - b, "*": a * b, "/": a / b }[node.op];
}

function format(n) {
  if (!Number.isFinite(n)) throw Error("That number is too big.");
  if (Object.is(n, -0) || Math.abs(n) < 1e-12) return "0";
  const abs = Math.abs(n);
  if (abs >= 1e15 || abs < 1e-6)
    return n.toPrecision(10).replace(/\.?0+e/, "e");
  return String(Number(n.toPrecision(12)));
}

const symbols = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const rank = { "+": 1, "-": 1, "*": 2, "/": 2 };
function show(node, parent = 0, right = false) {
  if (node.n !== undefined)
    return node.n < 0 && right
      ? "(−" + node.text.slice(1) + ")"
      : node.text.replace(/^-/, "−");
  if (node.neg) return "−(" + show(node.neg) + ")";
  const r = rank[node.op];
  const body =
    show(node.a, r) + " " + symbols[node.op] + " " + show(node.b, r, true);
  return r < parent || (right && r === parent) ? "(" + body + ")" : body;
}

// Calculators work left to right: 2 + 3 × 4 = shows 20 on most of them. Enter
// a sequence that gets the right answer anyway, or none if it can't.
function sequence(node, first = true) {
  if (node.n !== undefined)
    return node.n < 0
      ? first
        ? ["-", node.text.slice(1)]
        : null
      : [node.text];
  if (node.neg) return null;
  const leaf = (n) => n.n !== undefined;
  let a = node.a,
    b = node.b;
  if (!leaf(b) && "+*".includes(node.op) && leaf(a)) [a, b] = [b, a];
  if (!leaf(b) || b.n < 0) return null;
  const head = sequence(a, first);
  return head && [...head, node.op, b.text];
}
function replay(keys) {
  let total = 0,
    op = "+",
    entry = "";
  const apply = () => {
    const n = Number(entry || 0);
    total = { "+": total + n, "-": total - n, "*": total * n, "/": total / n }[
      op
    ];
    entry = "";
  };
  for (const k of keys) {
    if ("+-*/".includes(k)) {
      apply();
      op = k;
    } else entry += k;
  }
  apply();
  return total;
}

const pressName = {
  "+": "add",
  "-": "subtract",
  "*": "multiply",
  "/": "divide",
};
// Everything Rose needs to answer and to drive the Calculator.
function plan(text) {
  const tree = expression(String(text ?? ""));
  if (!tree) throw Error("Rose couldn't read that calculation.");
  const result = value(tree);
  const answer = show(tree) + " = " + format(result).replace(/^-/, "−");
  let keys = sequence(tree);
  if (
    keys &&
    (keys.join("").length > MAX_KEYS ||
      Math.abs(replay(keys) - result) > 1e-9 * Math.max(1, Math.abs(result)))
  )
    keys = null;
  const presses = keys && [
    ...keys.flatMap((k) =>
      pressName[k] ? [pressName[k]] : [...k].map((c) => c),
    ),
    "=",
  ];
  return { answer, result, presses };
}

// The front window is the Calculator. On Windows it runs inside
// ApplicationFrameHost, so the window title says which app it is.
const titles =
  /^(?:calculator|calculadora|calculatrice|rechner|calcolatrice|calculadora|kalkulator|kalkulačka|rekenmachine|kalkulaator|कैलकुलेटर|计算器|計算機|電卓|계산기|калькулятор|hesap makinesi|máy tính)$/i;
function isCalculator(app, title = "") {
  const id = String(app?.id || "").toLowerCase();
  const name = String(app?.name || "").toLowerCase();
  if (/^(?:calculatorapp|calc|win32calc|calculator)(?:\.exe)?$/.test(id))
    return true;
  if (id === "com.apple.calculator" || /calculator/.test(name)) return true;
  if (/^applicationframehost(?:\.exe)?$/.test(id))
    return titles.test(title.trim());
  return false;
}

module.exports = { parse, plan, isCalculator, expression };
