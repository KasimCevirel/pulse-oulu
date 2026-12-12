/* Pulse web: map view, pins, gestures, route line and spot placing. */
const mapEl = $("map");
const V = {cx: lonToX(25.4685), cy: latToY(65.014), s: 1, vw: 390, vh: 760};
const toScreen = (x, y) => ({x: V.vw / 2 + (x - V.cx) * V.s, y: V.vh / 2 + (y - V.cy) * V.s});

/* Friends who are mutual, sharing and placed, after the chosen filter. */
function visibleIds() {
  const m = me();
  if (!m) return [];
  return friendIds(m).filter(onMap).filter(id => {
    const o = state.people[id];
    if (state.filter === "free") return isFree(o);
    if (state.filter === "near") return !!(m.spot && o.spot && distM(m.spot, o.spot) <= 1000);
    return true;
  });
}

function pinHTML(id) {
  const f = state.people[id], p = toScreen(f.spot.x, f.spot.y);
  const nm = String(f.name || T[state.lang].unknown);
  const cls = "pin" + (state.sel === id ? " sel" : "") + (isFree(f) ? " free" : "");
  const emo = hasFresh(f) && safeMood(f.mood) ? `<span class="emo">${MOODS[f.mood]}</span>` : "";
  return `<button class="${cls}" data-id="${esc(id)}" style="transform:translate(${p.x - 17}px,${p.y - 17}px)" aria-label="${esc(nm)}"><span class="face" style="background:${safeColor(f.color)}">${esc(initials(nm))}</span>${emo}<span class="pname">${esc(nm)}</span></button>`;
}

function mePinHTML(m) {
  const L = T[state.lang], p = toScreen(m.spot.x, m.spot.y);
  const cls = "pin me" + (isFree(m) ? " free" : "");
  const emo = hasFresh(m) && safeMood(m.mood) ? `<span class="emo">${MOODS[m.mood]}</span>` : "";
  return `<button class="${cls}" data-id="me" style="transform:translate(${p.x - 17}px,${p.y - 17}px)" aria-label="${esc(L.you)}"><span class="face" style="background:${safeColor(m.color)}">${esc(initials(m.name))}</span>${emo}<span class="pname">${esc(L.you)}</span></button>`;
}

function renderMap() {
  V.vw = mapEl.clientWidth; V.vh = mapEl.clientHeight;
  $("world").style.transform = `translate(${V.vw / 2 - V.cx * V.s}px, ${V.vh / 2 - V.cy * V.s}px) scale(${V.s})`;
  const m = me();
  let html = visibleIds().map(pinHTML).join("");
  if (m && m.sharing && m.spot) html += mePinHTML(m);
  $("pins").innerHTML = html;
  drawRoute(m);
}

function drawRoute(m) {
  const o = state.route ? state.people[state.route] : null;
  if (!m || !m.sharing || !m.spot || !o || !o.spot || !onMap(state.route)) { $("routeLayer").innerHTML = ""; return; }
  const a = toScreen(m.spot.x, m.spot.y), b = toScreen(o.spot.x, o.spot.y);
  const mx = (a.x + b.x) / 2 + (b.y - a.y) * .15, my = (a.y + b.y) / 2 - (b.x - a.x) * .15;
  $("routeLayer").innerHTML = `<path class="route" d="M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}"/>`;
}

/* Gestures: drag, pinch and wheel zoom. */
const ptrs = new Map();
let drag = null, pinchD = 0, gestureMoved = false, suppressUntil = 0;
function clampView() { V.cx = Math.min(MAP_W, Math.max(0, V.cx)); V.cy = Math.min(MAP_H, Math.max(0, V.cy)); }
function zoomAt(factor, sx, sy) {
  const ns = Math.min(2, Math.max(0.5, V.s * factor));
  const ix = V.cx + (sx - V.vw / 2) / V.s, iy = V.cy + (sy - V.vh / 2) / V.s;
  V.s = ns;
  V.cx = ix - (sx - V.vw / 2) / ns;
  V.cy = iy - (sy - V.vh / 2) / ns;
  clampView(); renderMap();
}
const localPt = e => { const r = mapEl.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; };

mapEl.addEventListener("pointerdown", e => {
  if (e.target.closest(".zoom,.attr,.pin")) return;
  if (ptrs.size === 0) gestureMoved = false;
  mapEl.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (ptrs.size === 1) drag = {x: e.clientX, y: e.clientY, cx: V.cx, cy: V.cy, moved: false};
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); }
});
mapEl.addEventListener("pointermove", e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY});
  if (ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchD > 0 && d > 0) { const r = mapEl.getBoundingClientRect(); zoomAt(d / pinchD, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); }
    pinchD = d; gestureMoved = true; return;
  }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
    if (drag.moved) {
      gestureMoved = true;
      V.cx = drag.cx - dx / V.s; V.cy = drag.cy - dy / V.s;
      clampView(); renderMap();
    }
  }
});
function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  pinchD = 0;
  if (ptrs.size === 1) { const p = [...ptrs.values()][0]; drag = {x: p.x, y: p.y, cx: V.cx, cy: V.cy, moved: true}; }
  else if (ptrs.size === 0) { drag = null; if (gestureMoved) suppressUntil = performance.now() + 350; }
}
mapEl.addEventListener("pointerup", endPointer);
mapEl.addEventListener("pointercancel", endPointer);
mapEl.addEventListener("wheel", e => {
  e.preventDefault();
  const p = localPt(e);
  zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
}, {passive: false});

/* While a spot is being placed, a tap (not a drag) on the map sets it. */
mapEl.addEventListener("click", e => {
  if (!state.placing || performance.now() < suppressUntil || e.target.closest(".pin,.zoom,.attr")) return;
  const p = localPt(e);
  const x = V.cx + (p.x - V.vw / 2) / V.s, y = V.cy + (p.y - V.vh / 2) / V.s;
  placeSpot(Math.min(MAP_W, Math.max(0, x)), Math.min(MAP_H, Math.max(0, y)));
});
