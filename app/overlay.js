// Corner shapes follow the system, as in Rose's other windows.
if (!/Mac/.test(navigator.platform))
  document.documentElement.classList.add("win");
const place = (el, left, top, width, height) =>
  Object.assign(el.style, {
    left: left + "px",
    top: top + "px",
    width: width + "px",
    height: height + "px",
  });
const byId = new Map();
function add(action, s = {}) {
  if (s.id && byId.has(s.id)) {
    byId.get(s.id).remove();
    byId.delete(s.id);
  }
  const el = document.createElement("div");
  el.className = "mark " + action;
  if (s.color) el.style.setProperty("--mark-color", s.color);
  if (s.id) {
    el.dataset.markId = s.id;
    byId.set(s.id, el);
  }
  document.body.append(el);
  return el;
}
function px(v) {
  return (v * innerWidth) / 1000;
}
function py(v) {
  return (v * innerHeight) / 1000;
}
// A box stands a little outside its target, but never off the screen.
function drawBox(el, x, y, w, h, color) {
  const edge = 4;
  const left = Math.max(edge, x - 10);
  const top = Math.max(edge, y - 10);
  const right = Math.min(innerWidth - edge, x + w + 10);
  const bottom = Math.min(innerHeight - edge, y + h + 10);
  place(el, left, top, Math.max(0, right - left), Math.max(0, bottom - top));
  if (color) el.style.borderColor = color;
}
function drawCircle(el, cx, cy, rx, ry, color) {
  const left = Math.max(4, cx - rx);
  const top = Math.max(4, cy - ry);
  place(el, left, top, Math.max(4, rx * 2), Math.max(4, ry * 2));
  if (color) el.style.borderColor = color;
}
function drawLine(el, x, y, w, h, s) {
  place(el, x, y, w, h);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
  line.setAttribute("x2", "100%");
  line.setAttribute("y2", "100%");
  if (s.color) line.style.stroke = s.color;
  if (s.width) line.style.strokeWidth = String(s.width);
  svg.append(line);
  el.append(svg);
}
function drawArrow(el, s) {
  const x1 = px(s.x);
  const y1 = py(s.y);
  const x2 = s.x2 != null ? px(s.x2) : x1 + px(s.w || 0);
  const y2 = s.y2 != null ? py(s.y2) : y1 + py(s.h || 0);
  place(el, 0, 0, innerWidth, innerHeight);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(innerWidth));
  svg.setAttribute("height", String(innerHeight));
  const stroke = s.color || "var(--color-accent)";
  const sw = String(s.width || 4);
  const markerId = "arrow-" + Math.random().toString(36).slice(2, 8);
  const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
  const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
  marker.setAttribute("id", markerId);
  marker.setAttribute("viewBox", "0 0 10 10");
  marker.setAttribute("refX", "8");
  marker.setAttribute("refY", "5");
  marker.setAttribute("markerWidth", "6");
  marker.setAttribute("markerHeight", "6");
  marker.setAttribute("orient", "auto-start-reverse");
  const head = document.createElementNS("http://www.w3.org/2000/svg", "path");
  head.setAttribute("d", "M 0 1 L 10 5 L 0 9 z");
  head.setAttribute("fill", stroke);
  marker.append(head);
  defs.append(marker);
  svg.append(defs);

  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  let d = `M ${x1} ${y1} L ${x2} ${y2}`;
  if (!s.straight) {
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy) || 1;
    const lift = Math.min(48, dist * 0.18);
    const cx = mx - (dy / dist) * lift;
    const cy = my + (dx / dist) * lift;
    d = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
  }
  path.setAttribute("d", d);
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", stroke);
  path.setAttribute("stroke-width", sw);
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("marker-end", `url(#${markerId})`);
  svg.append(path);
  el.append(svg);
  if (s.text) {
    const tag = document.createElement("span");
    tag.dir = "auto";
    tag.textContent = s.text;
    tag.style.left = Math.max(8, Math.min((x1 + x2) / 2, innerWidth - 180)) + "px";
    tag.style.top = Math.max(8, Math.min((y1 + y2) / 2 - 18, innerHeight - 40)) + "px";
    el.append(tag);
  }
}
function drawStroke(el, s) {
  place(el, 0, 0, innerWidth, innerHeight);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(innerWidth));
  svg.setAttribute("height", String(innerHeight));
  const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  poly.setAttribute(
    "points",
    (s.points || []).map(([x, y]) => `${px(x)},${py(y)}`).join(" "),
  );
  poly.setAttribute("fill", "none");
  poly.setAttribute("stroke", s.color || (s.action === "marker" ? "rgba(255, 224, 102, 0.55)" : "var(--color-accent)"));
  poly.setAttribute("stroke-width", String(s.width || (s.action === "marker" ? 16 : 4)));
  poly.setAttribute("stroke-linecap", "round");
  poly.setAttribute("stroke-linejoin", "round");
  if (s.action === "marker" && s.color) poly.setAttribute("stroke-opacity", "0.45");
  svg.append(poly);
  el.append(svg);
}
function appendInlineCode(parent, line) {
  const parts = line.split(/(`[^`]+`)/g);
  for (const part of parts) {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      const code = document.createElement("code");
      code.textContent = part.slice(1, -1);
      parent.append(code);
    } else if (part) {
      parent.append(document.createTextNode(part));
    }
  }
}
function drawCard(el, x, y, text, markdown) {
  el.style.left = Math.max(8, Math.min(x, innerWidth - 260)) + "px";
  el.style.top = Math.max(8, Math.min(y, innerHeight - 120)) + "px";
  const lines = String(text || "").split(/\r?\n/);
  let list = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      list = null;
      continue;
    }
    if (markdown && /^#{1,3}\s+/.test(line)) {
      list = null;
      const level = Math.min(3, line.match(/^#+/)[0].length);
      const h = document.createElement("h" + level);
      h.textContent = line.replace(/^#{1,3}\s+/, "");
      el.append(h);
      continue;
    }
    if (markdown && /^[-*]\s+/.test(line)) {
      if (!list) {
        list = document.createElement("ul");
        el.append(list);
      }
      const li = document.createElement("li");
      appendInlineCode(li, line.replace(/^[-*]\s+/, ""));
      list.append(li);
      continue;
    }
    list = null;
    const p = document.createElement("p");
    appendInlineCode(p, line);
    el.append(p);
  }
}
// Rose's own pointer, the peak of its logo. The tip is the exact place. It
// glides there from where it last was, and dips as it presses.
let peak;
function movePointer({ x, y, slow }) {
  const at = `translate(${px(x)}px, ${py(y)}px)`;
  if (!peak?.isConnected) {
    peak = document.createElement("div");
    peak.innerHTML =
      '<svg viewBox="12 20 102 80"><path d="M18 87 65 29q4-5 7 1l37 57-38-24z"/></svg>';
    peak.className = "pointer";
    document.body.append(peak);
    // The first time, it comes up from a little below.
    peak.style.transform = at + " translate(40px, 60px)";
    void peak.offsetWidth;
  }
  peak.className = slow ? "pointer slow" : "pointer";
  peak.style.transform = at;
}
function tapPointer() {
  if (!peak) return;
  peak.classList.remove("tap");
  void peak.offsetWidth;
  peak.classList.add("tap");
}
sky.on("clear", () => {
  byId.clear();
  document.body.replaceChildren();
});
sky.on("mark", (s) => {
  if (s.action === "pointer") return movePointer(s);
  if (s.action === "tap") return tapPointer();
  if (s.action === "erase") {
    if (s.id && byId.has(s.id)) {
      byId.get(s.id).remove();
      byId.delete(s.id);
    } else if (!s.id) {
      byId.clear();
      document.body.replaceChildren();
    }
    return;
  }
  if (s.action === "pulse") {
    const ring = add("pulse");
    place(ring, s.x - 22, s.y - 22, 44, 44);
    ring.animate(
      [{ transform: "scale(.4)", opacity: 1 }, { transform: "scale(1.2)", opacity: 0 }],
      { duration: 230, easing: "ease-out", fill: "forwards" },
    ).onfinish = () => ring.remove();
    return;
  }
  if (s.action === "numbers") {
    byId.clear();
    document.body.replaceChildren();
    for (const [i, { x, y }] of s.points.entries()) {
      const badge = add("number");
      badge.style.left = x + "px";
      badge.style.top = y + "px";
      badge.textContent = String(i + 1);
    }
    return;
  }
  if (s.action === "step") {
    const el = add("step-badge", s);
    el.style.left = px(s.x) + "px";
    el.style.top = py(s.y) + "px";
    const num = document.createElement("div");
    num.className = "badge-num";
    num.textContent = String(s.step ?? 1);
    el.append(num);
    if (s.text) {
      const lbl = document.createElement("span");
      lbl.className = "badge-text";
      lbl.dir = "auto";
      lbl.textContent = s.text;
      el.append(lbl);
    }
    return;
  }
  if (s.action === "pen" || s.action === "marker") {
    return drawStroke(add(s.action, s), s);
  }
  if (s.action === "arrow") {
    return drawArrow(add("arrow", s), s);
  }
  if (s.action === "card" || s.action === "answer") {
    return drawCard(add(s.action, s), px(s.x), py(s.y), s.text, s.action === "answer");
  }
  const el = add(s.action, s);
  const x = px(s.x);
  const y = py(s.y);
  if (s.action === "label") {
    place(el, x, y, 0, 0);
    return placeLabel(el, s);
  }
  if (s.action === "circle") {
    const r = px(s.r || 24);
    drawCircle(el, x, y, r, r, s.color);
    if (s.text) placeCaption(el, s.text);
    return;
  }
  const w = px(s.w || 0);
  const h = py(s.h || 0);
  if (s.action === "ellipse") drawCircle(el, x + w / 2, y + h / 2, w / 2, h / 2, s.color);
  else if (s.action === "line") drawLine(el, x, y, w, h, s);
  else drawBox(el, x, y, w, h, s.color);
  if (s.text) placeCaption(el, s.text);
});
