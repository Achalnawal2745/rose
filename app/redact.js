// Scrub API keys, tokens, signed URLs, and proxy credentials before displaying or logging.
const MARK = "[REDACTED]";
const MAX_SCAN = 64 * 1024;
const SECRET_SUFFIXES = ["_API_KEY", "_KEY", "_TOKEN", "_SECRET"];
const MIN_SECRET_LEN = 8;
const AUTH_SCHEMES =
  "(?:Token|ApiKey|API-Key|OAuth|Digest|Negotiate|Hawk|Mutual|HOBA|MAC|HMAC|AWS4-HMAC-SHA256|SCRAM-SHA-[0-9]+)";

const PATTERNS = [
  [new RegExp("\\b(Bearer|Basic)\\s+[A-Za-z0-9._~+/=\\-]{6,}", "gi"), "$1 " + MARK],
  [
    new RegExp(
      `(authorization\\"?\\s*[:=]\\s*\\"?${AUTH_SCHEMES}\\s+)[^\\s"',;&}]{6,}`,
      "gi",
    ),
    "$1" + MARK,
  ],
  [
    new RegExp(
      `(authorization["']?\\s*[:=]\\s*["']?)(?!\\s*["']?\\s*(?:(?:Bearer|Basic)|${AUTH_SCHEMES})\\b)[^\\r\\n"']+`,
      "gi",
    ),
    "$1" + MARK,
  ],
  [
    /([?&;](?:key|api[_-]?key|apikey|access[_-]?token|token|secret|sig|signature|x-amz-signature|x-amz-security-token|x-amz-credential|x-goog-signature|x-goog-credential)=)[^&\s"'<>]+/gi,
    "$1" + MARK,
  ],
  [
    new RegExp(
      `((?:x-goog-api-key|x-api-key|api[_-]?key|access[_-]?token|authorization)\\"?\\s*[:=]\\s*\\"?)(?!Bearer\\b|Basic\\b|${AUTH_SCHEMES}\\b)[^\\s"',;&}]{6,}`,
      "gi",
    ),
    "$1" + MARK,
  ],
  [
    /(\b(?:signature|accountkey|sharedaccesskey|sharedaccesssignature)"?\s*=\s*"?)[^\s"',;&}]{6,}/gi,
    "$1" + MARK,
  ],
  [/\b(?:sk-|AIza|AQ\.|gh[pousr]_|xox[baprs]-)\S+/gi, MARK],
];

function scrubUrlCredentials(token) {
  const start = token.indexOf("://");
  if (start < 0) return token;
  const at = token.lastIndexOf("@");
  if (at < start + 3) return token;
  return token.slice(0, start) + "://" + MARK + token.slice(at);
}

function runtimeSecrets(extraSecrets = []) {
  const values = new Set(
    extraSecrets.filter((v) => typeof v === "string" && v.length >= MIN_SECRET_LEN),
  );
  for (const [name, value] of Object.entries(process.env)) {
    if (
      value &&
      value.length >= MIN_SECRET_LEN &&
      SECRET_SUFFIXES.some((s) => name.toUpperCase().endsWith(s))
    ) {
      values.add(value);
    }
  }
  return [...values].sort((a, b) => b.length - a.length);
}

function redact(input, extraSecrets = []) {
  if (input == null) return "";
  let text = String(input).slice(0, MAX_SCAN);
  for (const secret of runtimeSecrets(extraSecrets)) {
    if (text.includes(secret)) text = text.split(secret).join(MARK);
  }
  text = text.replace(/\S+/g, (tok) =>
    tok.includes("://") && tok.includes("@") ? scrubUrlCredentials(tok) : tok,
  );
  for (const [re, rep] of PATTERNS) {
    text = text.replace(re, rep);
  }
  return text;
}

module.exports = { MARK, redact };
