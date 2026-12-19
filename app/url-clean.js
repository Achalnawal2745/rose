// Local tracking-parameter cleaner for copied URLs. No network calls.
const GLOBAL_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "twclid",
  "ttclid",
  "li_fat_id",
  "mkt_tok",
  "_hsenc",
  "_hsmi",
  "__twitter_impression",
  "fb_action_ids",
  "fb_action_types",
  "fb_source",
  "mibextid",
]);

const SITE_PARAMS = [
  ["youtube.com", new Set(["si", "pp", "feature", "kw"])],
  ["youtu.be", new Set(["si", "pp", "feature", "kw"])],
  ["twitter.com", new Set(["s", "t", "cn", "src", "refsrc", "ref_src", "ref_url"])],
  ["x.com", new Set(["s", "t", "cn", "src", "refsrc", "ref_src", "ref_url"])],
  ["instagram.com", new Set(["igsh"])],
  ["spotify.com", new Set(["si"])],
  [
    "reddit.com",
    new Set([
      "correlation_id",
      "ref_campaign",
      "ref_source",
      "rdt",
      "share_id",
      "_branch_match_id",
      "$deep_link",
      "$3p",
      "$original_url",
    ]),
  ],
];

function cleanUrl(raw) {
  const input = String(raw || "").trim();
  if (!input || /\s/.test(input)) return { changed: false, url: input, removed: 0 };
  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    return { changed: false, url: input, removed: 0 };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { changed: false, url: input, removed: 0 };
  }
  const host = parsed.hostname.toLowerCase();
  const siteRules = SITE_PARAMS.filter(
    ([domain]) => host === domain || host.endsWith("." + domain),
  );
  let removed = 0;
  for (const key of [...parsed.searchParams.keys()]) {
    const low = key.toLowerCase();
    const isGlobal = low.startsWith("utm_") || GLOBAL_PARAMS.has(low);
    const isSite = siteRules.some(([, params]) => params.has(low));
    if (isGlobal || isSite) {
      parsed.searchParams.delete(key);
      removed++;
    }
  }
  const cleaned = parsed.toString();
  return {
    changed: removed > 0 && cleaned !== input,
    url: removed > 0 ? cleaned : input,
    removed,
  };
}

module.exports = { cleanUrl };
