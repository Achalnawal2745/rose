const phrases = require("./phrases.json");

// The picker and the prompt use the same closed list. Never interpolate a raw
// setting as an instruction, or send an arbitrary locale to whisper-server.
const whisperCodes = new Set(
  `af am ar as az ba be bg bn bo br bs ca cs cy da de el en es et eu fa fi fr gl
   gu ha haw he hi hr ht hu hy id is it ja jw ka kk km kn ko la lb ln lo lt lv
   mg mi mk ml mn mr ms mt my ne nl nn no oc pa pl ps pt ro ru sa sd si sk sl
   sn so sq sr su sv sw ta te tg th tk tl tr tt uk ur uz vi yi yo zh fo`.split(
    /\s+/,
  ),
);

// These languages can be used with capable text and native audio models even
// when the bundled Whisper vocabulary has no corresponding language token.
const otherCodes = `ab ace ak ast awa az-Arab bal ban bem bho bm brx ckb co cv
 doi dyo dv dz ee eo ff fil fon fy ga gd gom gsw hil hmn ig ilo jv kab kam kg
 ki kok kr ks ku ky lg lu lua luo mai mni mos nd nds new nso ny om or os pcm
 raj rn rw sat sc scn se sg ss st syr ti tn ts ug ve wal wo xh yue za zgh zu
 zh-Hans zh-Hant pt-BR pt-PT sr-Latn pa-Arab nb hi-Latn`.split(/\s+/);

const writingSystems = {
  "zh-Hans": "Simplified Chinese",
  "zh-Hant": "Traditional Chinese",
  "sr-Latn": "Serbian (Latin)",
  "pa-Arab": "Punjabi (Shahmukhi)",
  "az-Arab": "Azerbaijani (Arabic script)",
  "hi-Latn": "Hinglish",
};
const aliases = { fil: "tl", jv: "jw", nb: "no" };
const supported = new Set([...whisperCodes, ...otherCodes]);
for (const code of ["tl", "jw", "no"]) supported.delete(code);
const english = new Intl.DisplayNames("en", {
  type: "language",
  fallback: "none",
});
const name = (code) => writingSystems[code] || english.of(code) || code;
function languageCode(value) {
  return supported.has(value) ? value : "auto";
}
function whisperLanguage(value) {
  const id = languageCode(value);
  if (id === "auto") return "auto";
  const base = id.split("-")[0];
  const token = aliases[base] || base;
  return whisperCodes.has(token) ? token : null;
}
function languageInstructions(value) {
  const id = languageCode(value);
  const rule =
    id === "hi-Latn"
      ? "Understand spoken and typed requests in Hindi, English or Hinglish. Always reply in Hinglish: natural spoken Hindi mixed with English words, written only in Latin (Roman) letters, never in Devanagari."
      : id === "auto"
        ? "Reply in the language of the latest spoken or typed request, regardless of the screen language."
        : "Expect spoken and typed requests in " +
          name(id) +
          " and reply in " +
          name(id) +
          ".";
  return (
    rule +
    " Honor explicit language requests. Preserve literal text, names and UI labels. Keep tool names, parameters, app IDs and shortcut keys unchanged."
  );
}
// Resolve UI wording only for scripts in the bundled phrasebook.
function phraseId(id) {
  if (Object.hasOwn(phrases, id)) return id;
  if (id === "zh-Hans") return "zh";
  if (id === "pt-PT") return "pt";
}
// Whisper uses zh for both scripts. Share only the exact shortcuts and
// keep the selected script for examples, status text and model replies.
function shortcutLanguage(id) {
  if (id === "hi-Latn") return "hi";
  return id === "zh-Hant" ? "zh" : phraseId(id);
}
function withoutTrailingPunctuation(text) {
  return text.replace(/[。.!！?？؟۔।።]+$/u, "");
}
function sentence(text) {
  return withoutTrailingPunctuation(
    text.replace(/\s+/gu, " ").trimEnd(),
  ).trim();
}
function normalize(text) {
  return sentence(
    text
      .normalize("NFC")
      .toLowerCase()
      .replaceAll("’", "'")
      .replace(/[\u064B-\u0652\u0640]/gu, ""),
  );
}
const stopText = (text) =>
  sentence(
    text
      .normalize("NFC")
      .toLowerCase()
      .replaceAll("’", "'")
      .replace(/^\s*¡/u, ""),
  );
const stops = new Set(
  Object.values(phrases).flatMap(({ stop }) =>
    stop ? [stop].flat().map(stopText) : [],
  ),
);
// Somebody in a hurry says it more than once.
const once = (text) => text.replace(/^(\p{L}.*?)(?:[\s\p{P}]*\1)+$/u, "$1");
// What people say first when they change their mind: “Wait, stop!”
const wait =
  /^(?:(?:wait|no|oh|ok|okay|hey|whoa|actually|never ?mind)(?![\p{L}\p{M}])[\s\p{P}]*)+(?=\p{L})/u;
const inShort = (text) => once(stopText(stopText(text).replace(wait, "")));
const offIt = /^(?:never ?mind|forget it)$/;
const onlyStop = (text) => {
  const words = inShort(text);
  return stops.has(words) || offIt.test(words);
};
// “If you find an error, stop” is a request, and so is “Select start, then stop”.
const condition =
  /(?:^|\s)(?:if|when|once|until|till|unless)\s|(?:^|[,;] |\sand )(?:after|before|while|as soon as|at the end)(?!\p{L})|(?:^|\s)(?:then|and|or|click|press|hit|tap|select|choose|says?)$|^(?:wenn|sobald|falls|als|wanneer|zodra|si|quand|dès|lorsque|cuando|se|quando|hvis|når|om|när)\s/u;
const typed = /^(?:type|label)(?![\p{L}\p{M}])/iu;
const bareRequest = (text) =>
  text
    .trim()
    .replace(/^(?:(?:hey|ok|okay)\s+)?rose\b[\s,.:!?-]*/i, "");
// “Fill that in. Stop!” takes a request back in the same breath.
function takenBack(text) {
  const whole = bareRequest(text);
  if (onlyStop(whole) || typed.test(whole)) return;
  const from = Math.max(0, whole.length - 80);
  const pauses = /[,;–—.!?…]\s+|[。！？।؟]\s*/gu;
  for (const pause of whole.slice(from).matchAll(pauses)) {
    const end = from + pause.index;
    const words = whole.slice(end + pause[0].length);
    if (!onlyStop(words)) continue;
    const said = inShort(words);
    const sure = offIt.test(said) || wait.test(stopText(words));
    const before = whole
      .slice(0, end)
      .split(/[.!?…]\s/)
      .at(-1);
    if (!sure && condition.test(before.toLowerCase())) return;
    if (/^[,;–—]/.test(pause[0]) && !sure && !said.startsWith("stop")) return;
    return words;
  }
}
const spokenStop = (text) => onlyStop(text) || takenBack(text) !== undefined;
const cancels = (text) => /^cancel(?: that)?$/.test(inShort(text));
// Never fuzzy-match a transcript or treat a fragment of a request as an action.
// Keep the phrasebook limited to scroll and opening two known applications.
const shortcuts = new Map();
for (const [code, row] of Object.entries(phrases)) {
  for (const command of ["up", "down", "calculator", "browser"]) {
    for (const text of [row[command]].flat()) {
      const key = normalize(text);
      const prior = shortcuts.get(key);
      if (prior && prior.command !== command)
        throw Error("Conflicting shortcut: " + text);
      if (!prior) shortcuts.set(key, { command, languages: new Set() });
      shortcuts.get(key).languages.add(shortcutLanguage(code));
    }
  }
}
// An AI that has nothing to add says “Done”, in any language, or names the step
// that people just watched, such as “Opened Chrome.” Anything else can be an
// answer, however short: “15”, “Yes” or “Clicked 6 times”.
const doneWords = new Set(
  [
    ...Object.values(phrases).map(({ done }) => done),
    ...["all done", "all set", "it's done", "that's done", "finished"],
    ...["completed", "ok", "okay", "hecho", "feito", "c'est fait", "fertig"],
    ...["gedaan", "zrobione", "сделано", "完了しました", "完了です"],
    ...["완료했습니다", "완료되었습니다", "已完成", "完成了"],
  ].map(normalize),
);
const didStep =
  /^(?:i(?:'ve| have)? )?(?:just )?(?:opened|closed|clicked|pressed|scrolled|typed|switched|moved|minimized|maximized|started|stopped)(?: [\p{L}\p{M}'-]+){0,4}$/u;
const nothingToAdd = (text) => {
  const words = normalize(text);
  return !/[?？؟]/.test(text) && (doneWords.has(words) || didStep.test(words));
};

function quickCommand(text, language) {
  const hit = shortcuts.get(normalize(text));
  if (!hit) return;
  const id = languageCode(language);
  if (
    id !== "auto" &&
    !hit.languages.has(shortcutLanguage(id)) &&
    !hit.languages.has("en")
  )
    return;
  if (hit.command === "up" || hit.command === "down")
    return { action: "scroll", dy: hit.command === "up" ? -600 : 600 };
  return { action: "open", text: hit.command };
}
let catalog;
function languageCatalog() {
  catalog ??= [...supported]
    .map((id) => {
      const label = name(id);
      const native =
        writingSystems[id] === "Hinglish"
          ? "Hinglish"
          : new Intl.DisplayNames(id, {
              type: "language",
              fallback: "none",
            }).of(id);
      const row = phrases[phraseId(id)];
      const examples =
        row &&
        [row.down, row.up, row.calculator, row.browser].map((s) =>
          Array.isArray(s) ? s[0] : s,
        );
      const status = row && {
        listening: row.listening,
        working: row.working,
        done: row.done,
      };
      return {
        id,
        label,
        native,
        whisper: !!whisperLanguage(id),
        examples,
        status,
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, "en"));
  return catalog;
}
module.exports = {
  languageCatalog,
  nothingToAdd,
  languageInstructions,
  languageCode,
  whisperLanguage,
  spokenStop,
  takenBack,
  cancels,
  quickCommand,
};
