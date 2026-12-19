// Each phrase maps to one action. Keep unrecognized clauses intact for the model.
const BROWSER_APPS = new Set([
  "chrome",
  "google chrome",
  "msedge",
  "edge",
  "microsoft edge",
  "firefox",
  "brave",
  "opera",
  "vivaldi",
  "arc",
  "safari",
  "chromium",
  "waterfox",
  "librewolf",
  "com.google.chrome",
  "com.apple.safari",
  "com.microsoft.edgemac",
  "org.mozilla.firefox",
  "company.thebrowser.browser",
]);

function isBrowserApp(frontApp) {
  if (!frontApp) return false;
  const raw = typeof frontApp === "string" ? frontApp : frontApp.id || frontApp.name || "";
  const norm = raw.trim().toLowerCase().replace(/\.(exe|app)$/, "");
  return BROWSER_APPS.has(norm);
}

const keys = {
  "new tab": "primary+t",
  "open a new tab": "primary+t",
  "open new tab": "primary+t",
  "next tab": "ctrl+tab",
  "previous tab": "ctrl+shift+tab",
  "last tab": "primary+9",
  "reopen closed tab": "primary+shift+t",
  "reopen the last tab": "primary+shift+t",
  "address bar": "primary+l",
  "select the address bar": "primary+l",
  "focus the address bar": "primary+l",
  "find on page": "primary+f",
  "find on this page": "primary+f",
  "zoom in": "primary+=",
  "zoom out": "primary+-",
  "reset zoom": "primary+0",
  "actual size": "primary+0",
  "page down": "pagedown",
  "page up": "pageup",
  "select all": "primary+a",
  "copy selection": "primary+c",
  "copy the selection": "primary+c",
  "copy selected text": "primary+c",
  "bold the selection": "primary+b",
  "bold selected text": "primary+b",
  "italicize the selection": "primary+i",
  "italicize selected text": "primary+i",
  "underline the selection": "primary+u",
  "underline selected text": "primary+u",
  undo: "primary+z",
  "undo that": "primary+z",
  "undo it": "primary+z",
  "undo this": "primary+z",
};
const navigation = {
  "go back": ["primary+[", "alt+left"],
  "go forward": ["primary+]", "alt+right"],
  "switch apps": ["primary+tab", "alt+tab"],
  "scroll to the top": ["primary+up", "ctrl+home"],
  "to the top": ["primary+up", "ctrl+home"],
  "go to top": ["primary+up", "ctrl+home"],
  top: ["primary+up", "ctrl+home"],
  "scroll to the bottom": ["primary+down", "ctrl+end"],
  "to the bottom": ["primary+down", "ctrl+end"],
  "go to bottom": ["primary+down", "ctrl+end"],
  bottom: ["primary+down", "ctrl+end"],
  "start of line": ["primary+left", "home"],
  "end of line": ["primary+right", "end"],
  "select to the start of the line": ["primary+shift+left", "shift+home"],
  "select to the end of the line": ["primary+shift+right", "shift+end"],
  "select previous word": ["alt+shift+left", "ctrl+shift+left"],
  "select next word": ["alt+shift+right", "ctrl+shift+right"],
};

const PAGE_WORDS = { a: 1, one: 1, two: 2, three: 3 };
const NOTCH_PX = 120;
const PAGE_PX = 850;
const press = (text) => ({ action: "press", text });

function shortcut(text, platform, frontApp = null) {
  if (Object.hasOwn(navigation, text))
    return press(navigation[text][platform === "darwin" ? 0 : 1]);
  if (Object.hasOwn(keys, text)) return press(keys[text]);

  if (isBrowserApp(frontApp)) {
    if (
      /^(?:find|show (?:the )?find bar|open (?:the )?find bar|search (?:on )?(?:this|the) page)$/.test(
        text,
      )
    )
      return press("primary+f");
    if (/^(?:back|go back a page)$/.test(text))
      return press(platform === "darwin" ? "primary+[" : "alt+left");
    if (/^(?:reload|refresh)(?: (?:the|this) page| page)?$/.test(text))
      return press("primary+r");
    if (/^close (?:(?:this|the) )?(?:(?:current|active|open) )?tab$/.test(text))
      return press("primary+w");
    if (
      /^(?:(?:pause|play|resume)(?: (?:the|this|it))? video|(?:pause|play) it)$/.test(
        text,
      )
    )
      return press("k");
    if (
      /^(?:un)?mute(?: (?:the|this|it|sound|audio))?(?: video)?$/.test(text)
    )
      return press("m");
    if (/^full ?screen(?: video)?$/.test(text)) return press("f");
  }

  const relative =
    /^(?:go|switch) to (?:the )?((?:next|previous|last) tab)$/.exec(text);
  if (relative) return press(keys[relative[1]]);
  const tab = /^(?:go to |switch to )?tab ([1-9])$/.exec(text);
  if (tab) return press("primary+" + tab[1]);
  const arrow = /^press (?:the )?(left|right|up|down) arrow(?: key)?$/.exec(
    text,
  );
  if (arrow) return press(arrow[1]);

  const pageScroll =
    /^(?:scroll|go|move) (up|down)(?: by)? (?:(half)(?: a| of a)?|(a|one|two|three|[1-3])(?: (?:full|whole|entire))?) (?:page|screen)s?$/.exec(
      text,
    );
  if (pageScroll) {
    const [, direction, half, countWord] = pageScroll;
    const dy = half
      ? Math.round(PAGE_PX / 2)
      : (PAGE_WORDS[countWord] ?? Number(countWord)) * PAGE_PX;
    return { action: "scroll", dy: direction === "up" ? -dy : dy };
  }

  const notchScroll =
    /^scroll (up|down)(?: by)? (\d{1,2}) (?:times|notches|steps|lines)$/.exec(
      text,
    );
  if (notchScroll) {
    const [, direction, count] = notchScroll;
    const n = Math.min(25, Math.max(1, Number(count)));
    const dy = n * NOTCH_PX;
    return { action: "scroll", dy: direction === "up" ? -dy : dy };
  }

  if (/^(?:another|one more|next)(?: full)? (?:page|screen)$/.test(text))
    return { action: "scroll", dy: PAGE_PX };

  const scroll =
    /^scroll (up|down)(?: (a (?:little(?: bit)?|bit)(?: more)?|a lot|more|again|\d+))?$/.exec(
      text,
    );
  if (scroll) {
    const [, direction, amount] = scroll;
    const dy =
      amount === "a lot"
        ? 1200
        : amount?.startsWith("a ")
          ? 200
          : !amount || amount === "more" || amount === "again"
            ? 600
            : Number(amount);
    return { action: "scroll", dy: direction === "up" ? -dy : dy };
  }
  if (/^(?:right|double)[ -]click$/.test(text))
    return {
      action: text.startsWith("right") ? "right_click" : "double_click",
    };
  if (/^(?:take a |copy a )?screenshot$/.test(text))
    return { action: "copy_region", x: 0, y: 0, w: 1000, h: 1000 };
}
module.exports = { shortcut, isBrowserApp };
