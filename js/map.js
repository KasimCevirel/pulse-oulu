/* Pulse web: map view, pins, gestures, route line and spot placing. */
const mapEl = $("map");
const V = {cx: CENTRE.x, cy: CENTRE.y, s: 1, vw: 390, vh: 760};
/* V is the view: its centre (world px) and scale. The live map (MapLibre, OpenFreeMap tiles) follows V in renderMap(), and the
   pins and route line, which are drawn on top, stay in place. MapLibre zoom = 13 + log2(V.s), so at V.s = 1 one screen px is
   about 4 m, as before. */
const S_MIN = Math.pow(2, 8 - 13), S_MAX = Math.pow(2, 17 - 13);   // zoom 8 (the whole 20 km area) to zoom 17
const VIEW_R = 5000;                                                // the view centre stays within about 20 km of the centre
const MAP_STYLES = {light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark"};
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
let liveMap = null, styleKey = "";
const isDark = () => { const t = document.documentElement.dataset.theme; return t === "dark" || (t !== "light" && darkQuery.matches); };
const cameraOf = () => ({center: [xToLon(V.cx), yToLat(V.cy)], zoom: 13 + Math.log2(V.s)});
const toScreen = (x, y) => ({x: V.vw / 2 + (x - V.cx) * V.s, y: V.vh / 2 + (y - V.cy) * V.s});

/* Friends who are mutual, sharing and placed, after the chosen filter. */
function visibleIds() {
  const m = me();
  if (!m) return [];
  return friendIds(m).filter(onMap).filter(id => {
    const o = state.people[id];
    if (state.filter === "free") return isFree(o);
    if (state.filter === "near") return !!(m.spot && o.spot && distM(m.spot, o.spot) <= 1000);
    if (state.filter.startsWith("g:")) return inGroup(id, state.filter.slice(2));
    return true;
  });
}

function pinHTML(id) {
  const f = state.people[id], p = toScreen(f.spot.x, f.spot.y);
  const nm = String(f.name || T[state.lang].unknown);
  const cls = "pin" + (state.sel === id ? " sel" : "") + (isFree(f) ? " free" : "");
  const emo = hasFresh(f) && safeMood(f.mood) ? `<span class="emo">${MOODS[f.mood]}</span>` : "";
  return `<button class="${cls}" data-id="${esc(id)}" style="transform:translate(${p.x - 17}px,${p.y - 17}px)" aria-label="${esc(nm)}">${avatar("face", {name: nm, color: f.color, photo: f.photo})}${emo}<span class="pname">${esc(nm)}</span></button>`;
}

function mePinHTML(m) {
  const L = T[state.lang], p = toScreen(m.spot.x, m.spot.y);
  const cls = "pin me" + (isFree(m) ? " free" : "");
  const emo = hasFresh(m) && safeMood(m.mood) ? `<span class="emo">${MOODS[m.mood]}</span>` : "";
  return `<button class="${cls}" data-id="me" style="transform:translate(${p.x - 17}px,${p.y - 17}px)" aria-label="${esc(L.you)}">${avatar("face", m)}${emo}<span class="pname">${esc(L.you)}</span></button>`;
}

/* A business (js/places.js): its logo in a rounded square, so it is not mistaken for a person. */
for (const b of PLACES) b.spot = {x: lonToX(b.lon), y: latToY(b.lat)};
function bizPinHTML(b) {
  const p = toScreen(b.spot.x, b.spot.y);
  return `<button class="pin bizpin" type="button" data-id="${esc(b.id)}" style="transform:translate(${p.x - 19}px,${p.y - 19}px)" aria-label="${esc(b.name)}"><img src="${esc(b.logo)}" alt="" draggable="false"><span class="pname">${esc(b.name)}</span></button>`;
}

/* The place of a plan: a drop whose tip is on the spot. */
const DROP = `<svg width="34" height="42" viewBox="0 0 34 42" aria-hidden="true"><path d="M17 41S32 26.5 32 16A15 15 0 1 0 2 16c0 10.5 15 25 15 25z" style="fill:var(--accent);stroke:var(--surface)" stroke-width="2.5"/><circle cx="17" cy="16" r="5.5" style="fill:var(--accent-fg)"/></svg>`;
function planPinHTML(plan) {
  const p = toScreen(plan.spot.x, plan.spot.y), nm = plan.title || T[state.lang].planMarked;
  return `<button class="pin planpin" type="button" data-id="plan" style="transform:translate(${p.x - 17}px,${p.y - 41}px)" aria-label="${esc(nm)}">${DROP}<span class="pname">${esc(nm)}</span></button>`;
}
/* Moves the view to a spot, close enough to read the streets. */
function centreOn(spot) { V.cx = spot.x; V.cy = spot.y; V.s = Math.max(V.s, 4); clampView(); }

/* The small map in a plan's details. One map is kept and moved into the open sheet, because the sheet is redrawn often. */
let mini = null, miniEl = null, miniKey = "";
function placeMini(slot, spot) {
  if (!slot || !window.maplibregl) return;
  const key = isDark() ? "dark" : "light", camera = {center: [xToLon(spot.x), yToLat(spot.y)], zoom: 14.5};
  if (!miniEl) { miniEl = document.createElement("div"); miniEl.className = "minimap-gl"; }
  slot.appendChild(miniEl);
  if (!mini) {
    try { mini = new maplibregl.Map({container: miniEl, style: MAP_STYLES[key], ...camera, interactive: false, attributionControl: false, fadeDuration: 0}); miniKey = key; }
    catch (e) { mini = null; }
    return;
  }
  if (miniKey !== key) { miniKey = key; mini.setStyle(MAP_STYLES[key]); }
  mini.resize();
  mini.jumpTo(camera);
}

function renderMap() {
  V.vw = mapEl.clientWidth; V.vh = mapEl.clientHeight;
  if (liveMap) liveMap.jumpTo(cameraOf());
  const m = me();
  // Businesses come first, so people are drawn over them. They are hidden while someone marks their own spot.
  let html = me() && (!state.placing || state.placing === "plan") ? PLACES.map(bizPinHTML).join("") : "";
  html += visibleIds().map(pinHTML).join("");
  if (m && m.sharing && m.spot) html += mePinHTML(m);
  const plan = state.placing === "plan" ? state.planDraft : state.placing ? null : state.planPin;
  if (plan && plan.spot) html += planPinHTML(plan);
  $("pins").innerHTML = html;
  $("pins").classList.toggle("still", state.placing === "plan");   // pins let taps through while a plan's place is picked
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
function clampView() { V.cx = Math.min(CENTRE.x + VIEW_R, Math.max(CENTRE.x - VIEW_R, V.cx)); V.cy = Math.min(CENTRE.y + VIEW_R, Math.max(CENTRE.y - VIEW_R, V.cy)); }
function zoomAt(factor, sx, sy) {
  const ns = Math.min(S_MAX, Math.max(S_MIN, V.s * factor));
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
  placeSpot(x, y);
});

/* Starts the live map. Without the library or WebGL the pins, lists and placing still work, just without a base map. */
function startMap() {
  if (!window.maplibregl) return;
  styleKey = isDark() ? "dark" : "light";
  try {
    liveMap = new maplibregl.Map({container: "mlmap", style: MAP_STYLES[styleKey], ...cameraOf(), minZoom: 8, maxZoom: 17,
      interactive: false, attributionControl: false, renderWorldCopies: false, fadeDuration: 0});
  } catch (e) { liveMap = null; return; }
  if (darkQuery.addEventListener) darkQuery.addEventListener("change", applyMapStyle);
  else darkQuery.addListener(applyMapStyle);
  new MutationObserver(applyMapStyle).observe(document.documentElement, {attributes: true, attributeFilter: ["data-theme"]});
}
/* Switches between the light and the dark base map when the theme changes. */
function applyMapStyle() {
  const key = isDark() ? "dark" : "light";
  if (!liveMap || key === styleKey) return;
  styleKey = key;
  liveMap.setStyle(MAP_STYLES[key]);
}
startMap();
