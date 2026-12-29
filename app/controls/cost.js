// Decides whether a mistake would cost something. Local facts come first: the
// control's own name, the app in front and the key. A model can say that a step
// pays, sends or deletes, and that only ever adds a question. It can't remove one.
const declared = ["pay", "delete", "run", "send", "move", "agree"];
// The first match wins, so the most expensive reading is the one we ask about.
const order = ["pay", "delete", "run", "send", "record", "move", "agree"];
const effects = ["none", ...declared];

// Words on buttons. Latin words need a boundary, so “Bookmarks” isn’t “Book”.
// Scripts without spaces match anywhere in the name.
const latin = {
  pay: [
    "pay(?:ment)?",
    "buy",
    "purchase",
    "check ?out",
    "subscribe",
    "donate",
    "transfer",
    "withdraw",
    "bid",
    "book(?: (?:now|it|this|room|flight|ticket|table).*)?",
    "reserve",
    "order(?: now)?$",
    "(?:place|complete|submit|confirm) (?:your |my |the )?(?:order|booking|payment|purchase)",
    "pagar",
    "comprar",
    "payer",
    "acheter",
    "commander",
    "bezahlen",
    "kaufen",
    "kostenpflichtig",
    "paga",
    "acquista",
    "betalen",
    "kopen",
    "оплатить",
    "купить",
    "zapłać",
    "kup",
    "kharid(?:o|en)",
    "bhugtan",
  ],
  delete: [
    "delete",
    "remove",
    "erase",
    "trash",
    "discard",
    "uninstall",
    "wipe",
    "destroy",
    "don[’']?t save",
    "clear (?:all|history|data)",
    "empty (?:trash|bin|recycle bin)",
    "(?:close|deactivate) account",
    "reset (?:all|everything|settings|device|this pc)",
    "format (?:disk|drive|card)",
    "eliminar",
    "borrar",
    "supprimer",
    "effacer",
    "löschen",
    "entfernen",
    "excluir",
    "apagar",
    "elimina",
    "verwijderen",
    "удалить",
    "usuń",
    "hata(?:o|yen|en)",
    "mita(?:o|yen|en)",
  ],
  send: [
    "send",
    "post",
    "publish",
    "share",
    "submit",
    "tweet",
    "invite",
    "enviar",
    "publicar",
    "compartir",
    "compartilhar",
    "envoyer",
    "publier",
    "partager",
    "senden",
    "veröffentlichen",
    "teilen",
    "invia",
    "pubblica",
    "condividi",
    "verzenden",
    "delen",
    "отправить",
    "опубликовать",
    "wyślij",
    "bhej(?:o|en)",
    "sajha",
  ],
  move: ["move", "rename", "new folder with selection", "replace"],
  agree: [
    "allow",
    "authori[sz]e",
    "approve",
    "grant",
    "install",
    "sign(?: (?:now|here|document))?$",
    "deploy",
    "merge",
    "i agree",
    "anumati",
  ],
};
const unspaced = {
  pay: /支付|付款|购买|購買|下单|下單|订购|訂購|結帳|结账|結賬|購入|注文|支払|予約する|결제|구매|주문|지불|ادفع|شراء|دفع|भुगतान|खरीद/u,
  delete:
    /删除|刪除|移除|清空|卸载|解除安裝|削除|消去|ゴミ箱|삭제|제거|비우기|حذف|हटाएं|हटाओ|मिटाएं|मिटाओ/u,
  send: /发送|發送|傳送|发布|發佈|發布|分享|提交|送信|投稿|共有|公開|보내기|전송|게시|공유|제출|إرسال|نشر|مشاركة|भेजें|भेजो|साझा/u,
  move: /移动|移動|重命名|重新命名|名前を変更|이동|이름 변경/u,
  agree:
    /授权|授權|允许|允許|批准|安装|安裝|許可|承認|インストール|허용|승인|설치|अनुमति/u,
};
const patterns = Object.entries(latin).map(([kind, words]) => [
  kind,
  RegExp(
    "(?<![\\p{L}\\p{N}])(?:" + words.join("|") + ")(?![\\p{L}\\p{N}])",
    "iu",
  ),
]);
// These look expensive but only open a page or sort a list.
const harmless = RegExp(
  "^(?:orders|order (?:by|history)|posts$|bookings$|payments?$|shared|move (?:up|down)|" +
    [
      // Help pages, and the link about privacy at the end of a page.
      "how (?:to|do|can) |why |learn (?:how|more|about) ",
      "(?:do not|don[’']t) (?:share|sell) ",
      "nach (?:oben|unten|links|rechts) (?:verschieben|bewegen)",
      "déplacer vers (?:le |la )?(?:haut|bas|droite|gauche)",
      "mover (?:hacia |para )?(?:la |a )?(?:arriba|abajo|cima|baixo|izquierda|derecha|esquerda|direita)",
      "sposta (?:su|giù|indietro|avanti|in (?:alto|basso)|a (?:destra|sinistra))",
      "verplaats (?:omhoog|omlaag|naar (?:boven|beneden|links|rechts))",
      "переместить (?:вверх|вниз|выше|ниже|влево|вправо)",
      "przenieś (?:w (?:górę|dół|lewo|prawo)|do góry|na dół)",
      "नीचे मूव|ऊपर मूव",
      "(?:뒤로|앞으로|위로|아래로|처음으로|홈으로) 이동",
    ].join("|") +
    ")",
  "i",
);
// “Allow all cookies” gives a website nothing that another click can't take back.
const cookies =
  /\ballow\b.*\bcookies\b|(?:允许|允許).*cookie|쿠키.*허용|(?:クッキー|cookie).*許可|(?:אפשר|אשר).*(?:cookie|עוגיות|קוקיז)/i;
const accepts = RegExp(
  "^(?:" +
    [
      "(?:i |we )?(?:accept|agree)",
      "(?:ich )?akzeptieren?|annehmen|zustimmen|ich stimme zu|(?:ich bin )?einverstanden",
      "accepter|j[’']accepte|je suis d[’']accord",
      "acepto|aceptar(?= y )|estoy de acuerdo",
      "aceitar|aceito|concordar|concordo",
      "accett(?:a|o|are)|sono d[’']accordo",
      "accepte(?:er|ren)|(?:ik ga )?akkoord",
      "принять|принимаю|(?:я )?соглас(?:ен|на)|согласиться",
      "przyjmij|(?:za)?akceptuj[ęe]?|zgadzam się",
      "הסכמה",
      "قبول|أقبل|أوافق|موافقة",
      "स्वीकार करें|(?:मैं )?सहमत(?: हूँ)?|सहमति दें",
      "我?(?:同意|接受)",
      "同意(?:する|します)?|承諾(?:する)?|受け入れる",
      "동의(?:함|합니다|하기)?|수락(?:하기)?",
    ].join("|") +
    ")(?:(?:,? (?:&|and|und|et|y|e|en|и|i|और) |,? ?(?:&|및|并|並|して) ?| [ו\u0648])\\S.*)?$",
  "iu",
);
const terms = RegExp(
  [
    "(?<!not |n[’']t )\\b(?:accept|agree)\\b.*\\b(?:terms|conditions|agreements?|licen[cs]e|eula|polic(?:y|ies))\\b",
    "(?:bedingungen|bestimmungen|\\bagb\\b|lizenz|vertrag|richtlinie).*(?:akzeptieren|annehmen|zustimmen)",
    "\\b(?:akzeptiere|stimme)\\b.*(?:bedingungen|bestimmungen|\\bagb\\b|lizenz|vertrag|richtlinie)",
    "(?:accepter|accepte|accord).*\\b(?:conditions|contrat|licence|termes|politique)",
    "(?:aceptar|acepto|acuerdo).*\\b(?:términos|condiciones|licencia|política)",
    "(?:aceitar|aceito|concordo).*\\b(?:termos|condições|licença|política)",
    "(?:accetta|accetto|accordo).*\\b(?:termini|condizioni|licenza|informativa)",
    "(?:accepteer|accepteren|akkoord).*\\b(?:voorwaarden|licentie|beleid)",
    "(?:принять|принимаю|согласен|согласна|согласиться).*(?:условия|соглашени|лицензи|политик)",
    "(?:zaakceptuj|akceptuję|zgadzam).*(?:regulamin|warunki|licencj|polityk)",
    "(?:תנאי|הסכם|רישיון|מדיניות).*(?:הסכמה|אישור|מאשר|מסכים)|(?:מסכימ|מאשר|הסכמה).*(?:תנאי|הסכם|רישיון|מדיניות)",
    "(?:قبول|أقبل|أوافق|موافقة).*(?:الشروط|الأحكام|الاتفاقية|الترخيص|السياسة)",
    "(?:शर्तें|नियम|लाइसेंस|नीति).*(?:स्वीकार|सहमत)|(?:स्वीकार|सहमत).*(?:शर्तें|नियम|लाइसेंस|नीति)",
    "(?:同意|接受).*(?:条款|條款|协议|協議|许可|許可|政策)|(?:条款|條款|协议|協議|许可|許可|政策).*(?:同意|接受)",
    "(?:利用規約|規約|条件|ライセンス|ポリシー).*(?:同意|承諾|受け入れ)|(?:同意|承諾).*(?:規約|条件|ライセンス)",
    "(?:약관|이용약관|조건|라이선스|방침).*(?:동의|수락)|(?:동의|수락).*(?:약관|조건|라이선스)",
  ].join("|"),
  "iu",
);
const aboutCookies =
  /cookie|クッキー|쿠키|куки|ciastecz|עוגיות|קוקיז|كوكيز|ملفات تعريف الارتباط|कुकी/i;
const refusesAll = RegExp(
  [
    "\\b(?:reject|refuse|decline|deny) all\\b|\\b(?:necessary|essential) only\\b",
    "\\bonly (?:necessary|essential)\\b|\\bdo not consent\\b",
    "\\bmanage (?:preferences|options|choices|consent)\\b",
    "\\balles? ablehnen\\b|\\bnur (?:notwendige|erforderliche|essenzielle)",
    "\\btout refuser\\b|\\bcontinuer sans accepter\\b",
    "\\brechazar tod[oa]s?\\b|\\b(?:rejeitar|recusar) tud[oa]\\b",
    "\\brifiuta tutt[oi]\\b|\\balles weigeren\\b",
    "отклонить все|odrzuć wszystk|(?:拒绝|拒絕)(?:所有|全部)",
    "(?:全部|所有)(?:拒绝|拒絕)|(?:すべて|全て)を?拒否|모두 (?:거부|거절)",
  ].join("|"),
  "iu",
);
const accepting = (name, around) =>
  !aboutCookies.test(name) &&
  (terms.test(name) ||
    (accepts.test(name) &&
      !around.some((other) =>
        [aboutCookies, refusesAll].some((words) => words.test(other)),
      )));
function named(written, around = []) {
  const name = written
    ?.normalize("NFC")
    .replace(
      /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!name || harmless.test(name)) return null;
  for (const [kind, pattern] of patterns)
    if (pattern.test(name) || unspaced[kind]?.test(name))
      return kind === "agree" && cookies.test(name) ? null : kind;
  return accepting(name, around) ? "agree" : null;
}

// Matched against a Mac bundle ID or a Windows program name.
const terminals = new RegExp(
  [
    /terminal|iterm|warp|ghostty|kitty|alacritty|wezterm|hyper|tabby|rio\b/,
    /termius|securecrt|waveterm|^wave\.exe$|cmuxterm|conemu|mobaxterm|xshell/,
    /^(?:cmd|powershell|powershell_ise|pwsh|conhost|wsl|bash|putty|mintty|openconsole|ttermpro)(?:\.exe)?$/,
    /vscode|^code(?: - insiders)?(?:\.exe)?$|cursor|todesktop|windsurf|vscodium/,
    /zed|\bkiro\b|antigravity|\btrae\b|jetbrains|idea64|pycharm|webstorm/,
    /^(?:rider|goland|clion|phpstorm|rubymine|rustrover|datagrip|dataspell|studio)(?:64)?\.exe$/,
    /^com\.google\.android\.studio/,
  ]
    .map((part) => part.source)
    .join("|"),
  "i",
);
const messengers =
  /mobilesms|whatsapp|telegram|signal|slack|discord|teams|messenger|wechat|xinwechat|line\b|kakao|viber|skype|zoom|lark|feishu|dingtalk/i;
const mail = /apple\.mail|outlook|thunderbird|spark|airmail|olk(?:\.exe)?$/i;
const files = /apple\.finder|^explorer(?:\.exe)?$/i;
// A calculator's Delete and Clear keys only take back digits.
const calculators = /apple\.calculator|^calculator(?:app)?(?:\.exe)?$/i;

const editing =
  /^(?:shift\+)?(?:tab|escape|left|right|up|down|home|end|pageup|pagedown|backspace|[a-z0-9,./=[\]-])$/i;
const commands =
  /^(?:primary|ctrl|alt|shift)(?:\+(?:primary|ctrl|alt|shift))?\+(?:tab|left|right|up|down|home|end|pageup|pagedown|[a-z0-9,./=[\]-])$/i;

// Return/Paste or dangerous Windows shell obfuscation/commands need review.
const invisibleMarks = /[\u00ad\u034f\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\p{Mn}]/gu;
const windowsObfuscatedShell =
  /%comspec%|\$env:comspec|\bcmd(?:\.exe)?\s+\/[ck]\b|\b(?:powershell|pwsh)(?:\.exe)?\b[^\r\n]*\s-(?:e|en|enc|enco|encod|encode|encoded|encodedcommand)\b|\b(?:invoke-expression|iex)\b(?:\s*[\(\$]|[^\S\r\n]+['"`\w-])|\[scriptblock\]::create\b|\b(?:start-process|saps)\b[^\r\n]*(?:-verb\s+runas|-enc|-windowstyle\s+hidden|\bcmd\b|\bpowershell\b|\bpwsh\b)|\bset-mppreference\b|\breg(?:\.exe)?\s+delete\b|\bvssadmin(?:\.exe)?\s+delete\b|\bdiskpart(?:\.exe)?\b|\bbcdedit(?:\.exe)?\b/i;

function shellDanger(text) {
  if (typeof text !== "string" || !text) return false;
  const cleaned = text.replace(invisibleMarks, "");
  const unescaped = cleaned.replace(/[\^`]/g, "");
  return (
    windowsObfuscatedShell.test(cleaned) ||
    windowsObfuscatedShell.test(unescaped)
  );
}

const cardPattern = /\b(?:\d[ -]?){13,19}\b/;
function luhnValid(digits) {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

// Detect 13–19 digit payment card numbers (validated by Luhn so ordinary IDs
// or timestamps don't false-trigger).
function cardNumber(text) {
  if (typeof text !== "string" || !text) return false;
  const match = cardPattern.exec(text);
  if (!match) return false;
  const digits = match[0].replace(/\D/g, "");
  return digits.length >= 13 && digits.length <= 19 && luhnValid(digits);
}

const lookupField = /\b(?:search|address|url|find|filter|go to|location|query)\b/i;
const messageField = /\b(?:message|chat|reply|compose|prompt|comment|post|tweet|ask|talk)\b/i;

const webChats =
  /whatsapp|telegram|messenger|slack|discord|microsoft teams|google chat|wechat|signal|instagram|linkedin|direct messages?/i;
const browsers =
  /^(?:chrome|msedge|firefox|brave|opera|vivaldi|arc|iexplore)(?:\.exe)?$|com\.google\.chrome|com\.microsoft\.edgemac|org\.mozilla\.firefox|com\.apple\.safari|com\.brave\.browser|company\.thebrowser\.browser/i;
const editors =
  /^(?:notepad|wordpad|winword|obsidian|sublime_text)(?:\.exe)?$|com\.apple\.textedit/i;

// Return and Space press whatever is focused, so they need to know where.
function submits(step, app, item) {
  if (!app) return "unknown";
  if (terminals.test(app.id)) return "run";
  if (messengers.test(app.id)) return "send";
  if (browsers.test(app.id) && webChats.test(app.title || "")) return "send";
  const boxName = String(item?.name || step?.target || "");
  if (boxName && !lookupField.test(boxName) && messageField.test(boxName))
    return "send";
  if (
    step.action === "type" &&
    (editors.test(app.id) || (lookupField.test(boxName) && !messageField.test(boxName)))
  )
    return null;
  return step.effect === "none" ? null : "unknown";
}
function key(step, app, platform, item) {
  const chord = step.text.toLowerCase();
  if (chord === "enter" || chord === "space") return submits(step, app, item);
  if (chord === "shift+enter") return null;
  if (/\+enter$/.test(chord)) return "send";
  if (/(?:^|\+)(?:delete|backspace)$/.test(chord)) {
    if (chord === "backspace") return null;
    if (
      chord === "delete" &&
      (platform === "darwin" || (app && !files.test(app.id)))
    )
      return null;
    return "delete";
  }
  if (mail.test(app?.id) && chord === "primary+shift+d") return "send";
  if (chord === "primary+alt+v") return "move";
  // A pasted line break runs the command in front of it.
  if (
    (!app || terminals.test(app.id)) &&
    /^(?:primary|ctrl)\+(?:shift\+)?v$/.test(chord)
  )
    return app ? "run" : "unknown";
  return editing.test(chord) || commands.test(chord) ? null : "unknown";
}

// A link as long as a headline is content, unless the action word is at its start/end.
function content({ role, name }) {
  if (role !== "link" || !name) return false;
  const words = name.split(/\s+/);
  const joined =
    /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u.test(name);
  if (joined && name.length > 20)
    return !named(name.slice(0, 8)) && !named(name.slice(-8));
  if (words.length > 8)
    return ![words.slice(0, 3), words.slice(-2)].some((end) =>
      named(end.join(" ")),
    );
  return /^wissen$/i.test(name);
}

// Returns why this step could cost something, or null if it couldn't.
function cost(step, { item, around = [], app, platform = process.platform } = {}) {
  const found = [];
  const { action } = step;
  if (action === "record") found.push("record");
  if (declared.includes(step.effect)) found.push(step.effect);
  if (action === "click" || action === "double_click" || action === "right_click") {
    const calculator = calculators.test(app?.id || "");
    let said = named(step.target, around);
    if (said === "delete" && calculator) said = null;
    if (said) found.push(said);
    let kind = named(item?.name, around);
    if (kind === "delete" && calculator) kind = null;
    if (kind && (step.effect !== "none" || !content(item))) found.push(kind);
    // Nothing on this computer or in the request says what this click does.
    else if (!item && action !== "right_click" && step.effect !== "none")
      found.push("unknown");
  }
  if (action === "press") found.push(key(step, app, platform, item));
  if (action === "type") {
    if (shellDanger(step.text)) found.push("run");
    if (/[\r\n]/.test(step.text)) found.push(submits(step, app, item));
  }
  return (
    order.find((kind) => found.includes(kind)) ||
    (found.includes("unknown") ? "unknown" : null)
  );
}

// A video playing on this computer could say “Allow”. Money, deletion and
// terminal commands need a hand, and so does a click nobody can name.
function needsHand(step, kind, item) {
  return (
    ["pay", "delete", "run", "unknown"].includes(kind) ||
    (step.action.includes("click") && !item)
  );
}
module.exports = { cost, effects, named, needsHand, shellDanger, cardNumber };
