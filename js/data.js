/* Pulse web: data layer. Firebase is reached only through Backend (js/backend.js); firebase/firestore.rules decides who may read what. */
const $ = id => document.getElementById(id);
const Z = 14, TILE = 256, X0 = 9348, Y0 = 4256, WORLD = Math.pow(2, Z) * TILE;
const HOUR = 3600e3, NOTE_TTL = 24 * HOUR, FREE_TTL = 60 * 60e3, MEET_RANGE = 150, MEET_POINTS = 10;
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const GRID = 0.001;                       // about 110 m: a spot is never stored more precisely than this
const RETRY_MS = 10e3, DENIED_MS = 60e3, REFRESH_MS = 5 * 60e3;
const NEED_SPOT = {fi: "Tapaaminen vaatii näkyvän sijainnin", tr: "Buluşmak için konumun görünür olmalı", en: "Meeting needs your visible location"};

/* World pixels <-> longitude/latitude: Web Mercator at zoom 14 (256 px tiles), origin X0, Y0. */
const lonToX = lon => (lon + 180) / 360 * WORLD - X0 * TILE;
const latToY = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * WORLD - Y0 * TILE; };
const xToLon = x => (x + X0 * TILE) / WORLD * 360 - 180;
const yToLat = y => Math.atan(Math.sinh(Math.PI - 2 * Math.PI * (y + Y0 * TILE) / WORLD)) * 180 / Math.PI;

/* The live map (MapLibre, OpenFreeMap tiles) uses these same world pixels. Spots may only be placed within AREA_M of the
   centre. Stored spots keep these coordinates, so nothing already saved moves. */
const CENTRE = {x: lonToX(25.4685), y: latToY(65.014)};
const AREA_M = 20000;

const now = () => Date.now();
const dayKey = t => {   // the calendar day on this device, so a "same day" limit follows local midnight
  const d = new Date(t);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const safeColor = c => PALETTE.includes(c) ? c : PALETTE[1];
const safeMood = m => Object.prototype.hasOwnProperty.call(MOODS, m) ? m : null;
const initials = s => (String(s || "").trim().slice(0, 2).toUpperCase()) || "?";
/* Profile pictures: a small square JPEG kept as text in the private document (people/<uid>), so only mutual friends can read it.
   It comes from another person's document, so its form and size are checked before use. */
const PHOTO_PX = 160, PHOTO_MAX = 40000;
const safePhoto = s => typeof s === "string" && s.length <= PHOTO_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null;
/* Each picture becomes one CSS class. The map redraws its pins on every move, and a class keeps the picture from flickering. */
const photoClasses = new Map();
let photoCss = null;
function photoClass(photo) {
  if (!photoClasses.has(photo)) {
    if (!photoCss) { photoCss = document.createElement("style"); document.head.appendChild(photoCss); }
    const name = "ph" + photoClasses.size;
    photoCss.sheet.insertRule(`.${name}{background:url("${photo}") center/cover no-repeat !important}`, photoCss.sheet.cssRules.length);
    photoClasses.set(photo, name);
  }
  return photoClasses.get(photo);
}
/* A person's round picture, or their initials on their colour when there is none. */
function avatar(cls, p, attrs) {
  const photo = safePhoto(p && p.photo);
  return `<span class="${cls}${photo ? " hasph " + photoClass(photo) : ""}" style="background:${safeColor(p && p.color)}"${attrs || ""}>${photo ? "" : esc(initials(p && p.name))}</span>`;
}
/* Reads a chosen picture file: cut to a square and made small. Drawing it anew also leaves out what the file says about where
   and when it was taken. */
async function readPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const w = img.naturalWidth, h = img.naturalHeight, side = Math.min(w, h);
    if (!side) throw new Error("empty picture");
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = PHOTO_PX;
    g.fillStyle = "#fff"; g.fillRect(0, 0, PHOTO_PX, PHOTO_PX);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, (w - side) / 2, (h - side) * .4, side, side, 0, 0, PHOTO_PX, PHOTO_PX);   // a face sits a little above the middle
    for (const q of [.85, .7, .5, .3]) { const s = safePhoto(c.toDataURL("image/jpeg", q)); if (s) return s; }
    throw new Error("picture too large");
  } finally { URL.revokeObjectURL(url); }
}
const setOp = (path, data) => ({op: "set", path, data});
const delOp = path => ({op: "del", path});

const state = {
  lang: "fi",
  myId: null,
  profiles: {},       // id -> {name, color, code, updatedAt}; any signed-in visitor may read these
  priv: {},           // id -> people/<id>; ours always, a friend's only while mutual (the rules decide)
  invIn: {},          // id -> friend request from them to us
  invOut: {},         // id -> friend request from us to them
  people: {},         // id -> profile + private data merged; rebuilt by rebuildPeople()
  pendingMe: null,    // own profile while a write is in flight (optimistic copy)
  loaded: false, fixedUp: false, onboardShown: false, creating: false,
  filter: "all", view: "map", route: null, sel: null, planArm: null,
  placing: null,      // null | "share" | "spot" | "onboard" | "plan"
  planDraft: null,    // the plan form's values while its place is picked on the map
  planSel: null,      // the plan whose details are open: {id, owner}
  planPin: null,      // the plan whose place the map shows: {id, owner, spot, title, place}
  draft: {name: "", color: PALETTE[1], spot: null},
  sheet: null, wipeArmed: false,
  inbox: {},          // messages to us: id -> {from, to, text, at, read}; see the messages section below
  sent: {},           // messages we sent: id -> {from, to, text, at, read}; read is set by the receiver
  groupList: [],      // names of our groups; a group stays while it has no friends (groups/<uid>.names)
  groups: {},         // our friend groups: friend id -> list of group names (groups/<uid>); an older entry is one name as a string
  shares: {},         // plans friends passed on to us (shares/, sent to us): share id -> the copy of the plan
  sharesOut: {},      // shares of our own plans, passed on by friends (shares/, we are the owner)
  planDocs: {},       // plan key -> {owner, going, title, day, from, to, place, spot?, at, aud} (plans/<key>)
  cantOut: {},        // "can't make it" answers we gave (declines/): plan key -> {by, owner, plan, planId, text, until, at}
  cantIn: {},         // the same answers to our own plans: document id -> answer
  decline: null,      // the open answer form: {id, owner, back}
  notes: {},          // owner id -> {note, mood, noteAt, aud} (notes/<uid>); a missing or denied note means none for us
  audDraft: {mode: "all", people: [], group: null},   // the audience picked in the note or plan form (ui.js)
  blocks: {},         // people we blocked: id -> {name, at} (blocks/<uid>, only we can read it)
  report: null,       // the open report form: {id, name, reason, block}
  others: {}          // profiles of people who are not our friends but are going to a plan we can see
};
const live = {gotProfile: false, gotPriv: false};
const watch = {};    // "p<id>": listener on a friend's private doc (or "wait"); "v<id>": listener on a profile
let slowTimer = null, writeChain = Promise.resolve();

/* Profile helpers. me() is the optimistic copy while a write runs. */
const me = () => state.pendingMe || state.people[state.myId] || null;
const isFree = p => !!p && typeof p.free === "number" && p.free > now();
const hasFresh = p => !!p && (!!p.note || !!p.mood) && typeof p.noteAt === "number" && now() - p.noteAt < NOTE_TTL;
const friendIds = m => (m && m.friends) ? Object.keys(m.friends) : [];
const linkedTo = (p, id) => !!(p && p.friends && id in p.friends);
const isBlocked = id => Object.prototype.hasOwnProperty.call(state.blocks, id);
const nameOf = id => isBlocked(id) ? T[state.lang].blockedName : knownName(id);
const knownName = id => (state.people[id] && state.people[id].name) || (state.others[id] && state.others[id].name) || T[state.lang].unknown;
const pointsOf = m => (m && Array.isArray(m.meets)) ? m.meets.length * MEET_POINTS : 0;
function isMutual(id) {
  const m = me(), o = state.people[id];
  return !!(m && o && linkedTo(m, id) && linkedTo(o, state.myId));
}
function onMap(id) {
  const o = state.people[id];
  return !!o && o.sharing === true && !!o.spot && isMutual(id);
}
function incomingIds() {
  const m = me();
  if (!m) return [];
  return Object.keys(state.invIn).filter(id => id !== state.myId && !linkedTo(m, id) && !isBlocked(id));
}
function distM(a, b) {
  const R = 6371000, k = Math.PI / 180;
  const la1 = yToLat(a.y) * k, la2 = yToLat(b.y) * k;
  const dLa = la2 - la1, dLo = (xToLon(b.x) - xToLon(a.x)) * k;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLo / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))) / 10) * 10;
}
const walkMin = m => Math.max(1, Math.round(m / 80));
const fmtDist = m => {
  if (m < 1000) return m + " m";
  const v = (m / 1000).toFixed(1);
  return (state.lang === "en" ? v : v.replace(".", ",")) + " km";
};

/* Start-up: sign in, then watch our own documents and friend requests. Friends are watched one by one. */
async function boot() {
  const L = T[state.lang];
  gate(L.loading);
  if (!Backend.configured()) return gate(L.noConfig);
  slowTimer = setTimeout(() => { if (!state.loaded) gate(L.slow); }, 10000);
  try { state.myId = await Backend.signIn(); }
  catch (e) { return gate(authMessage(e)); }
  startLive();
  setInterval(() => { if (state.loaded) renderAll(); }, 20000);
}
function authMessage(e) {
  const L = T[state.lang], code = e && e.code;
  if (code === "auth/operation-not-allowed" || code === "auth/admin-restricted-operation") return L.authOff;
  if (code === "auth/unauthorized-domain") return L.domain;
  return L.noAuth;
}
/* Our own four listeners. If one fails, for example because the rules refused it, it is started again after RETRY_MS,
   and the notice stays up until all four work. */
const selfDown = new Set();
function startLive() {
  const id = state.myId;
  watchSelf("profile", fail => Backend.watchDoc("profiles/" + id, s => { onProfile(id, s); selfOk("profile"); }, fail));
  watchSelf("priv", fail => Backend.watchDoc("people/" + id, s => { onPriv(id, s); selfOk("priv"); }, fail));
  watchSelf("invIn", fail => Backend.watchQuery("invites", "to", id, rows => { onInvites("in", rows); selfOk("invIn"); }, fail));
  watchSelf("invOut", fail => Backend.watchQuery("invites", "from", id, rows => { onInvites("out", rows); selfOk("invOut"); }, fail));
  listenInbox();
  listenSent();
  listenShares();
  listenSharesOut();
  listenDeclines();
  listenGroups();
  listenBlocks();
  ensureNoteWatchers();
  setInterval(retryDeniedAll, DENIED_MS);
  setInterval(refreshPriv, REFRESH_MS);
  setInterval(dropExpired, MSG_CLEAN_MS);
}
function watchSelf(key, start) {
  start(e => {
    selfDown.add(key);
    if (e && e.code === "permission-denied") gate(T[state.lang].rulesProblem);
    setTimeout(() => watchSelf(key, start), RETRY_MS);
  });
}
function selfOk(key) {
  if (!selfDown.delete(key)) return;      // this listener was not failing
  if (!selfDown.size && state.loaded) hideGate();
}

function onProfile(id, s) {
  if (s.exists) state.profiles[id] = s.data; else delete state.profiles[id];
  if (id === state.myId && !s.fromCache) live.gotProfile = true;
  rebuildPeople();
  if (id === state.myId) checkLoaded();
  renderAll();
}
function onPriv(id, s) {
  if (s.exists) state.priv[id] = s.data; else delete state.priv[id];
  if (id === state.myId) {
    if (!s.fromCache) live.gotPriv = true;
    ensureWatchers();
  }
  retryDenied(id);        // what this person shares may have changed, so a refused listener is tried again
  rebuildPeople();
  ensurePlanWatchers();   // a friend's document can name plans we now need to watch
  ensureNoteWatchers();
  if (id === state.myId) { pruneOwnNote(); checkLoaded(); }
  renderAll();
}
function onInvites(kind, rows) {
  const map = {};
  for (const r of rows) map[kind === "in" ? r.data.from : r.data.to] = r.data;
  if (kind === "in") state.invIn = map; else state.invOut = map;
  ensureWatchers();
  renderAll();
}
function checkLoaded() {
  if (!state.loaded && live.gotProfile && live.gotPriv) { state.loaded = true; clearTimeout(slowTimer); }
  if (state.loaded) afterLoad();
}
function afterLoad() {
  hideGate();
  const m = state.people[state.myId];
  if (!m) {
    if (!state.onboardShown) { state.onboardShown = true; openOnboard(); }
    return;
  }
  // A friend's invite link waits for the profile; then the friends sheet opens with its code already filled in.
  const pending = takeInvite();
  if (pending) { openFriends(); const box = $("codeIn"); if (box) box.value = pending; toast(T[state.lang].inviteReady, true); }
  // Once per visit: hidden means no spot; plans and going marks that have run out are removed. Notes: see pruneOwnNote.
  if (!state.fixedUp) {
    state.fixedUp = true;
    const fix = {};
    if (!m.sharing && m.spot) fix.spot = null;
    // Plans that have ended, and going marks that have run out, are removed.
    if (Object.keys(livePlans(m.plans)).length !== Object.keys(m.plans || {}).length) fix.plans = livePlans(m.plans);
    if (Object.keys(liveRsvp(m.rsvp)).length !== Object.keys(m.rsvp || {}).length) fix.rsvp = liveRsvp(m.rsvp);
    if (Object.keys(fix).length) changeMe(d => Object.assign(d, fix));
    migrateLegacy().catch(() => {});
  }
}

/* One listener per profile we need, and one per friend's private document. A denied one is retried later. */
function ensureWatchers() {
  const m = me();
  if (!m) return;
  const want = new Set([...friendIds(m), ...Object.keys(state.invIn).filter(id => !isBlocked(id)), ...Object.keys(state.invOut)]);
  want.delete(state.myId);
  for (const id of want) {
    if (!watch["v" + id]) watch["v" + id] = Backend.watchDoc("profiles/" + id, s => onProfile(id, s), () => {});
    if (linkedTo(m, id) && !watch["p" + id]) watchFriend(id);
  }
  for (const key of Object.keys(watch)) {
    const id = key.slice(1);
    if (want.has(id) && (key[0] === "v" || linkedTo(m, id))) continue;
    stopWatch(key);
    if (key[0] === "v") delete state.profiles[id]; else delete state.priv[id];
  }
  rebuildPeople();
  ensurePlanWatchers();
  ensureNoteWatchers();
}
function watchFriend(id) {
  const key = "p" + id;
  watch[key] = Backend.watchDoc("people/" + id, s => onPriv(id, s), () => {
    // No longer mutual (or a hiccup): forget what we had and look again soon.
    watch[key] = "wait";
    delete state.priv[id];
    rebuildPeople();
    renderAll();
    setTimeout(() => { if (watch[key] === "wait") { delete watch[key]; ensureWatchers(); renderAll(); } }, RETRY_MS);
  });
}
function stopWatch(key) {
  if (typeof watch[key] === "function") watch[key]();
  delete watch[key];
}
function refreshPriv() {
  for (const key of Object.keys(watch)) if (key[0] === "p" && typeof watch[key] === "function") stopWatch(key);
  for (const id of Object.keys(noteWatch)) if (noteWatch[id] === "denied") delete noteWatch[id];
  for (const key of Object.keys(planWatch)) if (planWatch[key] === "denied") delete planWatch[key];
  ensureWatchers();
  renderAll();
}
function rebuildPeople() {
  const next = {};
  for (const id of new Set([...Object.keys(state.profiles), ...Object.keys(state.priv)])) {
    next[id] = Object.assign({}, state.profiles[id] || {}, state.priv[id] || {}, noteOf(id));
  }
  if (state.profiles[state.myId]) {
    next[state.myId] = Object.assign({sharing: false, spot: null, free: 0, mood: null, note: null, noteAt: 0, friends: {}, meets: [], plans: {}, rsvp: {}}, next[state.myId]);
  } else {
    delete next[state.myId];
  }
  state.people = next;
}

/* Writes. Each change saves our profile and our private document in one batch, one change at a time. */
function commitMe(next, extra) {
  const id = state.myId;
  const profile = {name: next.name, color: next.color, code: next.code, updatedAt: next.updatedAt};
  const priv = {
    sharing: next.sharing === true, spot: next.spot || null, free: next.free || 0,
    friends: next.friends || {}, meets: next.meets || [], plans: livePlans(next.plans), rsvp: liveRsvp(next.rsvp), joinFree: next.joinFree || {},
    createdAt: next.createdAt || now(), updatedAt: next.updatedAt
  };
  if (safePhoto(next.photo)) priv.photo = next.photo;
  const ops = [setOp("profiles/" + id, profile), setOp("people/" + id, priv)];
  if (!state.profiles[id]) ops.push(setOp("codes/" + next.code, {uid: id}));   // the first save claims the friend code
  return Backend.commit(ops.concat(extra || []))
    .then(() => { state.profiles[id] = profile; state.priv[id] = priv; ensureWatchers(); })
    .catch(onWriteError)
    .finally(() => { if (state.pendingMe === next) state.pendingMe = null; rebuildPeople(); renderAll(); });
}
function queueWrite(next, extra) {
  state.pendingMe = next;
  renderAll();
  writeChain = writeChain.then(() => commitMe(next, extra));
}
function changeMe(mutate, extra) {
  const base = me();
  if (!base) return;
  const next = mutate(JSON.parse(JSON.stringify(base))) || null;
  if (!next) return;
  next.updatedAt = now();
  queueWrite(next, extra);
}
function onWriteError(e) {
  const L = T[state.lang];
  toast(e && e.code === "resource-exhausted" ? L.slowDown : L.saveFail);
}
async function freeCode() {
  for (let i = 0; i < 12; i++) {
    let c = "";
    for (let j = 0; j < 6; j++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!(await Backend.getDoc("codes/" + c))) return c;
  }
  throw new Error("no free code");
}
async function createProfile(name, color, spot, photo) {
  if (state.creating || state.pendingMe || state.profiles[state.myId]) return;
  state.creating = true;
  try {
    const t = now(), code = await freeCode();
    queueWrite({
      name: String(name).trim().slice(0, 16), color: safeColor(color), code,
      sharing: !!spot, spot: spot || null, free: 0, mood: null, note: null, noteAt: 0,
      friends: {}, meets: [], plans: {}, rsvp: {}, photo: safePhoto(photo), createdAt: t, updatedAt: t
    });
    state.onboardShown = true;
    closeSheet();
  } catch (e) {
    toast(T[state.lang].saveFail);
  } finally {
    state.creating = false;
  }
}
function saveProfile(name, color) {
  const n = String(name || "").trim().slice(0, 16), L = T[state.lang];
  if (!n) return toast(L.nameNeeded);
  changeMe(d => { d.name = n; d.color = safeColor(color); return d; });
  toast(L.saved, true);
}
/* photo: the new picture, or null to remove it. */
function savePhoto(photo) {
  const L = T[state.lang];
  changeMe(d => { if (photo) d.photo = photo; else delete d.photo; return d; });
  toast(photo ? L.photoSaved : L.photoGone, true);
}
function toggleShare() {
  const m = me(), L = T[state.lang];
  if (!m) return openOnboard();
  if (m.sharing) {
    changeMe(d => { d.sharing = false; d.spot = null; d.free = 0; return d; }, [delOp("notes/" + state.myId)]);
    return toast(L.shareOffToast);
  }
  if (m.spot) {
    changeMe(d => { d.sharing = true; return d; });
    return toast(L.shareOnToast, true);
  }
  startPlacing("share");
}
function toggleFree() {
  const m = me(), L = T[state.lang];
  if (!m) return openOnboard();
  if (isFree(m)) { changeMe(d => { d.free = 0; return d; }); return toast(L.freeOffToast); }
  if (!m.sharing || !m.spot) return toast(L.freeNeedSpot);
  changeMe(d => { d.free = now() + FREE_TTL; return d; });
  toast(L.freeToast, true);
}
/* Notes: one document per person, notes/<uid>, with its audience "aud". The owner writes it. A friend reads it only while the
   rules allow (firebase/firestore.rules): we are mutual friends, the owner shares a location, and the audience includes us.
   A refused listener is not retried until something changes (see retryDenied) or the next refresh. */
const NO_NOTE = {note: null, mood: null, noteAt: 0};
const AUD_MODES = ["all", "me", "people", "group", "custom"];
const noteWatch = {};    // owner id -> unsubscribe; null while starting; "denied" while the rules refuse us
const noteOf = id => {
  const n = state.notes[id];
  return n ? {note: n.note || null, mood: n.mood || null, noteAt: n.noteAt || 0} : NO_NOTE;
};
/* An audience as it is stored: the mode, the friends it names (mutual friends only) and the group name. */
function cleanAud(a) {
  const mode = AUD_MODES.includes(a && a.mode) ? a.mode : "all";
  const people = Array.isArray(a && a.people) ? a.people.filter(id => isMutual(id)) : [];
  const groups = Array.isArray(a && a.groups) ? a.groups.map(g => String(g).trim().slice(0, 16)).filter(Boolean).slice(0, 20) : [];
  return {
    mode,
    people: mode === "people" || mode === "custom" ? people : [],
    group: mode === "group" ? ((a && a.group) || null) : null,
    groups: mode === "custom" ? groups : []
  };
}
function publishNote(text, mood, aud) {
  const L = T[state.lang], m = me();
  if (!m || !m.sharing) return toast(L.needShare);      // a hidden location shows no note
  const clean = String(text || "").trim().slice(0, 80) || null, mk = safeMood(mood);
  if (!clean && !mk) return;
  const data = {note: clean, mood: mk, noteAt: now(), aud: cleanAud(aud)};
  writeChain = writeChain.then(() => Backend.commit([setOp("notes/" + state.myId, data)])
    .then(() => toast(L.posted, true))
    .catch(onWriteError));
}
function clearNote() {
  writeChain = writeChain.then(() => Backend.commit([delOp("notes/" + state.myId)]).catch(onWriteError));
}
function ensureNoteWatchers() {
  const m = me(), want = new Set([state.myId]);
  if (m) for (const id of friendIds(m)) if (isMutual(id)) want.add(id);
  for (const id of want) if (noteWatch[id] === undefined) watchNote(id);
  for (const id of Object.keys(noteWatch)) {
    if (want.has(id)) continue;
    if (typeof noteWatch[id] === "function") noteWatch[id]();
    delete noteWatch[id];
    delete state.notes[id];
  }
}
function watchNote(id) {
  noteWatch[id] = null;   // starting
  const off = Backend.watchDoc("notes/" + id, s => {
    if (s.exists) state.notes[id] = s.data; else delete state.notes[id];
    if (id === state.myId) pruneOwnNote();
    rebuildPeople();
    renderAll();
  }, e => {
    delete state.notes[id];
    rebuildPeople();
    if (e && e.code === "permission-denied") { noteWatch[id] = "denied"; renderAll(); return; }   // not visible to us
    delete noteWatch[id];   // lost for another reason: try again later
    setTimeout(ensureNoteWatchers, RETRY_MS);
  });
  if (noteWatch[id] === null) noteWatch[id] = off;
}
/* Our own note stays only while we share and it is still fresh; otherwise it is removed. Waits until both are known. */
function pruneOwnNote() {
  const id = state.myId, n = state.notes[id], p = state.priv[id];
  if (!n || !p) return;
  if (p.sharing === true && hasFresh(n)) return;
  delete state.notes[id];
  writeChain = writeChain.then(() => Backend.commit([delOp("notes/" + id)]).catch(() => {}));
}
/* A refused note or plan is looked at again every minute: its audience may have been widened, or a group changed, and
   the owner's document does not change when a note is posted. A refused listener costs nothing to try again. */
function retryDeniedAll() {
  for (const id of Object.keys(noteWatch)) if (noteWatch[id] === "denied") delete noteWatch[id];
  for (const key of Object.keys(planWatch)) if (planWatch[key] === "denied") delete planWatch[key];
  ensureNoteWatchers();
  ensurePlanWatchers();
}
/* Someone's shares changed, so what we were refused for them may now be allowed: listen again. */
function retryDenied(id) {
  if (noteWatch[id] === "denied") delete noteWatch[id];
  for (const key of Object.keys(planWatch)) if (planWatch[key] === "denied" && key.startsWith(id + "_")) delete planWatch[key];
}

/* Plans: a day, a start and an optional end, shown to mutual friends only. A plan sits in its owner's private document,
   so only the owner and mutual friends can read it. Going is stored in the joiner's own document, as
   rsvp: plan id -> {owner, end}, so nobody writes into someone else's document. Ended plans and expired marks are dropped. */
const PLAN_LIMIT = 30, PLAN_HOURS = 3;   // a plan without an end time lasts PLAN_HOURS from its start
const planEnd = p => {
  if (!p) return 0;
  if (typeof p.end === "number") return p.end;   // an index entry keeps only the end time
  if (!p.day || !p.from) return 0;
  const t = new Date(p.day + "T" + (p.to || p.from)).getTime();
  return isNaN(t) ? 0 : (p.to ? t : t + PLAN_HOURS * HOUR);
};
const livePlans = plans => {
  const out = {};
  for (const id of Object.keys(plans || {})) if (planEnd(plans[id]) > now()) out[id] = plans[id];
  return out;
};
const liveRsvp = rsvp => {
  const out = {};
  for (const id of Object.keys(rsvp || {})) if (rsvp[id] && rsvp[id].end > now()) out[id] = rsvp[id];
  return out;
};
/* A plan: its details and audience go to plans/<key>; our private document keeps only its id and end time. */
function addPlan(p, aud, reshare) {
  const m = me();
  if (!m || Object.keys(livePlans(m.plans)).length >= PLAN_LIMIT) return null;
  const id = "p" + now().toString(36) + Math.random().toString(36).slice(2, 7);
  const details = Object.assign({}, p, {owner: state.myId, going: {}, at: now(), aud: cleanAud(aud), reshare: !!reshare, until: planEnd(p)});
  changeMe(d => { d.plans = Object.assign({}, d.plans, {[id]: {end: planEnd(p)}}); return d; }, [setOp("plans/" + planKeyOf(state.myId, id), details)]);
  return id;
}
/* Removing a plan also withdraws the copies we passed on, so they stop showing for the friends they reached. */
function removePlan(id) {
  const key = planKeyOf(state.myId, id);
  const gone = Object.keys(state.sharesOut || {}).filter(sid => state.sharesOut[sid].plan === key).map(sid => delOp("shares/" + sid));
  changeMe(d => { if (d.plans) delete d.plans[id]; return d; }, [delOp("plans/" + key), ...gone, ...cantFor(id).map(x => delOp("declines/" + key + "_" + x.by))]);
}
/* "Can't make it": an answer to someone's plan, with a reason if the person writes one. It is its own document,
   declines/<plan>_<uid>, which only its writer and the plan's host can read, so the reason is not shown to the other guests. */
const CANT_MAX = 200;
function listenDeclines() {
  // An answer to a plan that has ended is removed as soon as it is read, so opening the app is enough.
  const current = rows => rows.filter(r => r.data.until > now() || void Backend.commit([delOp("declines/" + r.id)]).catch(() => {}));
  const listen = (field, take) => Backend.watchQuery("declines", field, state.myId, rows => { take(current(rows)); renderAll(); },
    () => setTimeout(() => listen(field, take), RETRY_MS));
  listen("by", rows => { state.cantOut = {}; for (const r of rows) state.cantOut[r.data.plan] = r.data; });
  listen("owner", rows => {
    state.cantIn = {};
    for (const r of rows) state.cantIn[r.id] = r.data;
    ensureOthers(rows.map(r => r.data.by));
  });
}
const myCant = (id, owner) => state.cantOut[planKeyOf(owner, id)] || null;
/* The answers to one of our plans, oldest first, without people we blocked or who are coming after all. */
function cantFor(id) {
  const key = planKeyOf(state.myId, id), going = (state.planDocs[key] || {}).going || {};
  return Object.values(state.cantIn).filter(x => x.plan === key && !isBlocked(x.by) && !going[x.by]).sort((a, b) => a.at - b.at);
}
function declinePlan(id, owner, raw) {
  const L = T[state.lang], m = me(), x = findPlan({id, owner}), key = planKeyOf(owner, id), doc = state.planDocs[key];
  if (!m || !x || x.mine) return toast(L.saveFail);
  const op = setOp("declines/" + key + "_" + state.myId, {by: state.myId, owner, plan: key, planId: id,
    text: String(raw || "").trim().slice(0, CANT_MAX), until: x.end, at: now()});
  if (doc && doc.going && doc.going[state.myId]) {   // we had said we are coming: that is taken back in the same batch
    const going = Object.assign({}, doc.going);
    delete going[state.myId];
    changeMe(d => { if (d.rsvp) delete d.rsvp[id]; return d; }, [setOp("plans/" + key, Object.assign({}, doc, {going})), op]);
    writeChain = writeChain.then(() => { if (myCant(id, owner)) toast(L.cantSent, true); });
    return;
  }
  writeChain = writeChain.then(() => Backend.commit([op]).then(() => toast(L.cantSent, true)).catch(onWriteError));
}
function undoDecline(id, owner) {
  const L = T[state.lang];
  writeChain = writeChain.then(() => Backend.commit([delOp("declines/" + planKeyOf(owner, id) + "_" + state.myId)])
    .then(() => toast(L.cantUndone, true)).catch(onWriteError));
}
/* Plans friends passed on to us: copies in shares/ that are sent to us. A copy ends with its plan. */
function listenShares() {
  Backend.watchQuery("shares", "to", state.myId, rows => {
    state.shares = {};
    for (const r of rows) state.shares[r.id] = r.data;
    renderAll();
    ensurePlanWatchers();
  }, () => setTimeout(listenShares, RETRY_MS));
}
/* The copies of our own plans that friends passed on; we withdraw them when we remove the plan. */
function listenSharesOut() {
  Backend.watchQuery("shares", "owner", state.myId, rows => {
    state.sharesOut = {};
    for (const r of rows) state.sharesOut[r.id] = r.data;
  }, () => setTimeout(listenSharesOut, RETRY_MS));
}
/* The copies we received, as plan cards. Their owner and the friend who passed them on may not be our friends, so their
   names come from profiles (see ensureOthers). */
function sharedPlans() {
  const t = now(), out = [];
  for (const sid of Object.keys(state.shares || {})) {
    const s = state.shares[sid];
    if (!s || !(s.until > t) || isBlocked(s.owner) || isBlocked(s.by)) continue;
    ensureOthers([s.owner, s.by]);
    const doc = state.planDocs[planKeyOf(s.owner, s.planId)];   // the copy has no map spot; the plan's own record does
    out.push({id: s.planId, owner: s.owner, mine: false, shared: true, sharedBy: s.by,
      p: {title: s.title, day: s.day, from: s.start, to: s.toTime, place: s.place, spot: (doc && doc.spot) || null, reshare: false},
      end: s.until, going: goingIds(s.planId, s.owner)});
  }
  return out;
}
/* Passes one of the owner's plans on to some of our friends (ids). Each copy holds the plan's details and ends with it. */
function sharePlan(x, ids) {
  const L = T[state.lang];
  if (!me() || x.mine || !x.p.reshare || !ids.length) return;
  const key = planKeyOf(x.owner, x.id);
  // One write per friend: a copy that is refused does not stop the others.
  const ops = ids.map(to => setOp("shares/" + key + "_" + to, {
    by: state.myId, to, owner: x.owner, plan: key, planId: x.id, title: x.p.title, day: x.p.day,
    start: x.p.from, toTime: x.p.to || null, place: x.p.place || null, until: x.end, createdAt: now()
  }));
  writeChain = writeChain.then(async () => {
    const done = await Promise.allSettled(ops.map(op => Backend.commit([op])));
    const failed = done.filter(r => r.status === "rejected");
    if (!failed.length) return toast(L.planShareDone, true);
    if (failed.length === ops.length) return onWriteError(failed[0].reason);
    toast(L.planSharePart);
  });
}
function toggleGoing(id, owner, end) {
  const m = me(), L = T[state.lang];
  if (!m) return;
  const key = planKeyOf(owner, id), doc = state.planDocs[key];
  if (!doc) return toast(L.saveFail);   // the plan's record has not arrived yet
  const mark = m.rsvp && m.rsvp[id];
  const on = !!mark && mark.owner === owner;
  // Our entry in the plan's record and our own mark are written in one batch, so they always agree.
  const going = Object.assign({}, doc.going || {});
  if (on) delete going[state.myId]; else going[state.myId] = {end};
  changeMe(d => {
    const rsvp = Object.assign({}, d.rsvp);
    if (on) delete rsvp[id]; else rsvp[id] = {owner, end};
    d.rsvp = rsvp;
    return d;
  }, [...(!on && myCant(id, owner) ? [delOp("declines/" + key + "_" + state.myId)] : []), setOp("plans/" + key, Object.assign({}, doc, {going}))]);   // the whole document is replaced, so it is sent whole
}
/* Plans we may see: our own and those of mutual friends. Ended plans are left out. */
function planList() {
  const m = me(), out = [];
  if (!m) return out;
  for (const owner of [state.myId, ...friendIds(m).filter(id => isMutual(id))]) {
    const src = owner === state.myId ? m : state.people[owner];
    const plans = livePlans(src && src.plans);
    for (const id of Object.keys(plans)) {
      const doc = state.planDocs[planKeyOf(owner, id)];
      if (!doc || typeof doc.title !== "string") continue;   // not visible to us, or not arrived yet
      out.push({id, owner, mine: owner === state.myId, p: doc, end: planEnd(plans[id]), going: goingIds(id, owner)});
    }
  }
  // Plans passed on to us are added; a plan we can also see through a friend is listed once.
  const seen = new Set(out.map(x => x.owner + "_" + x.id));
  for (const s of sharedPlans()) if (!seen.has(s.owner + "_" + s.id)) out.push(s);
  return out.sort((a, b) => (a.p.day + "T" + a.p.from).localeCompare(b.p.day + "T" + b.p.from));
}
const findPlan = ref => (ref && planList().find(x => x.id === ref.id && x.owner === ref.owner)) || null;
/* The plan's place on the map, or null. It comes from another person's document, so it is checked before use. */
function planSpot(p) {
  const s = p && p.spot;
  return s && Number.isFinite(s.x) && Number.isFinite(s.y) && inArea(s) ? {x: s.x, y: s.y} : null;
}
/* Who is going, from the plan's own record plans/<key>. Anyone who can see the plan can see who is going, so people who
   are not our friends can be listed too; their name comes from their profile (see ensureOthers). */
function goingIds(id, owner) {
  const doc = state.planDocs[planKeyOf(owner, id)], going = (doc && doc.going) || {};
  const ids = Object.keys(going).filter(uid => uid !== owner && going[uid] && going[uid].end > now());
  ensureOthers(ids);
  return ids;
}
const planKeyOf = (owner, id) => owner + "_" + id;
const planWatch = {};    // plan key -> unsubscribe; null while it starts; absent while not watched
const othersAsked = new Set();
/* Listeners on the plans we can see: our own and our mutual friends'. A plan that is no longer listed is let go. */
function ensurePlanWatchers() {
  const m = me();
  if (!m) return;
  const want = new Map();   // plan key -> owner
  for (const owner of [state.myId, ...friendIds(m).filter(id => isMutual(id))]) {
    const src = owner === state.myId ? m : state.people[owner];
    for (const pid of Object.keys((src && src.plans) || {})) want.set(planKeyOf(owner, pid), owner);
  }
  // Plans passed on to us: we need their record too (who is going), for as long as the copy lasts.
  for (const s of Object.values(state.shares || {})) if (s && s.until > now()) want.set(planKeyOf(s.owner, s.planId), s.owner);
  for (const [key, owner] of want) if (planWatch[key] === undefined) watchPlan(key, owner);
  for (const key of Object.keys(planWatch)) {
    if (want.has(key)) continue;
    if (typeof planWatch[key] === "function") planWatch[key]();
    delete planWatch[key];
    delete state.planDocs[key];
  }
}
function watchPlan(key) {
  planWatch[key] = null;   // starting
  const off = Backend.watchDoc("plans/" + key, s => {
    if (s.exists) state.planDocs[key] = s.data; else delete state.planDocs[key];
    renderAll();
  }, e => {
    delete state.planDocs[key];
    // Refused: the audience leaves us out. Not retried until a refresh or a change of shares (see retryDenied).
    if (e && e.code === "permission-denied") { planWatch[key] = "denied"; renderAll(); return; }
    // Lost for another reason, for example the network: try again later.
    delete planWatch[key];
    setTimeout(ensurePlanWatchers, RETRY_MS);
  });
  if (planWatch[key] === null) planWatch[key] = off;
}
/* Before audiences a note sat in our private document, and a plan sat there with its details. Both move to their own
   documents, for everyone ("all"); the private document keeps only the plan index. Runs once per visit. */
async function migrateLegacy() {
  const id = state.myId, raw = state.priv[id];
  if (!raw) return;
  const plans = raw.plans || {};
  const old = Object.keys(plans).filter(pid => typeof plans[pid].end !== "number" && typeof plans[pid].title === "string" && planEnd(plans[pid]) > now());
  const legacyNote = !!(raw.note || raw.mood);
  if (!legacyNote && !old.length) return;
  const extra = [];
  if (legacyNote && raw.sharing === true && hasFresh(raw)) {
    extra.push(setOp("notes/" + id, {note: raw.note || null, mood: safeMood(raw.mood), noteAt: raw.noteAt, aud: cleanAud(null)}));
  }
  for (const pid of old) {
    const e = plans[pid], key = planKeyOf(id, pid);
    const cur = await Backend.getDoc("plans/" + key).catch(() => null);   // keep anyone who already joined
    extra.push(setOp("plans/" + key, {owner: id, going: (cur && cur.going) || {}, title: e.title, day: e.day, from: e.from, to: e.to || null, place: e.place || null, at: e.at || now(), aud: cleanAud(null)}));
  }
  changeMe(d => {
    for (const pid of old) if (d.plans && d.plans[pid]) d.plans[pid] = {end: planEnd(plans[pid])};
    return d;
  }, extra);
}
/* Profiles of people who are not in our friend list but are going to a plan we can see. A signed-in visitor may read them. */
function ensureOthers(ids) {
  for (const uid of ids) {
    if (uid === state.myId || state.people[uid] || state.others[uid] || othersAsked.has(uid)) continue;
    othersAsked.add(uid);
    Backend.getDoc("profiles/" + uid).then(p => { if (p) { state.others[uid] = p; renderAll(); } }).catch(() => {});
  }
}
/* Friend groups: our own list in groups/<uid>, which only we can read. It maps a friend's id to a list of group names, so a
   friend can be in several groups. An older entry holds one name as a string; it still counts as one group. */
function listenGroups() {
  Backend.watchDoc("groups/" + state.myId, s => {
    state.groups = (s.exists && s.data && s.data.of) || {};
    state.groupList = (s.exists && s.data && Array.isArray(s.data.names)) ? s.data.names.map(String) : [];
    renderAll();
  }, () => setTimeout(listenGroups, RETRY_MS));
}
const groupsOf = id => {
  const v = state.groups && state.groups[id];
  return Array.isArray(v) ? v : (v ? [v] : []);
};
const inGroup = (id, name) => groupsOf(id).includes(name);
function groupNames() {
  const m = me();
  if (!m) return [];
  return [...new Set([...state.groupList, ...friendIds(m).flatMap(groupsOf)].filter(Boolean))].sort((a, b) => a.localeCompare(b, LOCALES[state.lang]));
}
/* Writes the whole groups/<uid> document. Every friend's list is kept, with older single names turned into lists; the friend we
   change gets the list that fn returns. Writes queue in writeChain, so fn always sees the list that was saved last. */
function editGroups(id, fn) {
  const L = T[state.lang];
  if (!me()) return;
  writeChain = writeChain.then(() => {
    const of = {};
    for (const k of Object.keys(state.groups || {})) if (groupsOf(k).length) of[k] = groupsOf(k);
    const next = [...new Set(fn(groupsOf(id)).map(s => String(s || "").trim().slice(0, 16)).filter(Boolean))];
    if (next.length) of[id] = next; else delete of[id];
    const names = [...new Set([...state.groupList, ...next])].slice(-50);
    return Backend.commit([setOp("groups/" + state.myId, {of, names})])
      .then(() => { state.groups = of; state.groupList = names; renderAll(); toast(L.groupSaved, true); })
      .catch(onWriteError);
  });
}
const toggleGroup = (id, name) => editGroups(id, list => list.includes(name) ? list.filter(g => g !== name) : [...list, name]);
const addGroup = (id, name) => editGroups(id, list => [...list, name]);
const clearGroups = id => editGroups(id, () => []);
/* Deletes a group for everyone: it leaves every friend's list and the list of names. */
function deleteGroup(name) {
  const L = T[state.lang];
  if (!me()) return;
  writeChain = writeChain.then(() => {
    const of = {};
    for (const k of Object.keys(state.groups || {})) { const list = groupsOf(k).filter(g => g !== name); if (list.length) of[k] = list; }
    const names = state.groupList.filter(g => g !== name);
    return Backend.commit([setOp("groups/" + state.myId, {of, names})])
      .then(() => { state.groups = of; state.groupList = names; if (state.filter === "g:" + name) state.filter = "all"; renderAll(); toast(L.groupDeleted, true); })
      .catch(onWriteError);
  });
}

/* Katıl on a free friend: the joiner writes into their own document, joinFree: friend id -> that friend's free time.
   A join counts only while that same free time lasts, so an old join stops counting once the friend is free again. */
const joinedFree = id => {
  const m = me(), f = state.people[id];
  return !!(m && f && isFree(f) && m.joinFree && m.joinFree[id] === f.free);
};
/* The mutual friends who have joined our free time right now. */
function joinersFree() {
  const m = me();
  if (!m || !isFree(m)) return [];
  return friendIds(m).filter(id => {
    const o = state.people[id];
    return isMutual(id) && !!o && !!o.joinFree && o.joinFree[state.myId] === m.free;
  });
}
function toggleJoinFree(id) {
  const L = T[state.lang], f = state.people[id];
  if (!me() || !f || !isMutual(id) || !isFree(f)) return;
  const on = joinedFree(id);
  changeMe(d => {
    const j = {};
    for (const k of Object.keys(d.joinFree || {})) {
      const o = state.people[k];
      if (k !== id && isFree(o) && o.free === d.joinFree[k]) j[k] = d.joinFree[k];   // keep only joins still in their free time
    }
    if (!on) j[id] = f.free;
    d.joinFree = j;
    return d;
  });
  toast(on ? L.freeJoinOff : L.freeJoinOn(nameOf(id)), true);
}

/* Messages. After "Tulen" on a free friend we may send that friend a short message. It waits in messages/<id> until the
   receiver reads it or MSG_TTL has passed. Only the receiver can read or clear it (firebase/firestore.rules). */
const MSG_TTL = 24 * HOUR, MSG_MAX = 200;
let msgSeen = null;      // ids already announced; the first snapshot only sets the baseline
function listenInbox() {
  Backend.watchQuery("messages", "to", state.myId, onInbox, () => setTimeout(listenInbox, RETRY_MS));
}
function onInbox(rows) {
  const cutoff = now(), next = {};
  for (const r of rows) {
    if (r.data.at + MSG_TTL < cutoff) { Backend.commit([delOp("messages/" + r.id)]).catch(() => {}); continue; }   // too old: remove it
    next[r.id] = r.data;
  }
  if (msgSeen) for (const id of Object.keys(next)) if (!msgSeen.has(id) && !isBlocked(next[id].from)) toast(T[state.lang].msgFrom(nameOf(next[id].from)), true);
  msgSeen = new Set(Object.keys(next));
  state.inbox = next;
  renderAll();
}
/* Messages we sent. The receiver sets read on them, so the sender can show "seen" under each one. The rules let the sender
   list them (firebase/firestore.rules). */
function listenSent() {
  Backend.watchQuery("messages", "from", state.myId, onSent, () => setTimeout(listenSent, RETRY_MS));
}
function onSent(rows) {
  const next = {};
  for (const r of rows) next[r.id] = r.data;
  state.sent = next;
  dropExpired();
  renderAll();
}
/* Our sent messages that have not expired, oldest first, each with its document id. */
const liveSent = () => Object.keys(state.sent)
  .filter(k => state.sent[k].at + MSG_TTL > now())
  .map(k => ({id: k, ...state.sent[k]}))
  .sort((a, b) => a.at - b.at);
/* Expired messages are removed. The receiver's app removes what it received (onInbox). The sender's app removes what it sent,
   which the rules allow only once MSG_TTL has passed. A delete that fails stays in state, so the next pass tries it again. */
const MSG_CLEAN_MS = 10 * 60e3;
const msgDeleting = new Set();   // message ids with a delete in flight
function dropMessage(id) {
  if (msgDeleting.has(id)) return;
  msgDeleting.add(id);
  Backend.commit([delOp("messages/" + id)]).catch(() => {}).finally(() => msgDeleting.delete(id));
}
function dropExpired() {
  const cutoff = now();
  for (const k of Object.keys(state.sent)) if (state.sent[k].at + MSG_TTL < cutoff) dropMessage(k);
  for (const k of Object.keys(state.inbox)) if (state.inbox[k].at + MSG_TTL < cutoff) dropMessage(k);
  // A copy that reached us ends with its plan; we remove it, so the list does not keep old ones.
  const ended = Object.keys(state.shares || {}).filter(sid => !(state.shares[sid].until > cutoff));
  for (const x of [...Object.values(state.cantOut), ...Object.values(state.cantIn)]) if (!(x.until > cutoff)) Backend.commit([delOp("declines/" + x.plan + "_" + x.by)]).catch(() => {});
  if (ended.length) writeChain = writeChain.then(() => Backend.commit(ended.map(sid => delOp("shares/" + sid))).catch(() => {}));
}
/* Our received messages that have not expired, oldest first, each with its document id. An expired one is left out at once,
   even before the listener removes it, so the 24-hour limit holds while the app stays open. */
const liveInbox = () => Object.keys(state.inbox)
  .filter(k => state.inbox[k].at + MSG_TTL > now() && !isBlocked(state.inbox[k].from))
  .map(k => ({id: k, ...state.inbox[k]}))
  .sort((a, b) => a.at - b.at);
const unreadFrom = id => liveInbox().filter(x => x.from === id && !x.read);
const unreadCount = () => liveInbox().filter(x => !x.read).length;
function sendMessage(id, raw) {
  const L = T[state.lang], text = String(raw || "").trim().slice(0, MSG_MAX);
  if (!text) return toast(L.msgEmpty);
  if (!me() || !isMutual(id) || !joinedFree(id)) return toast(L.msgNeedJoin);
  const mid = "m" + now().toString(36) + Math.random().toString(36).slice(2, 7);
  const data = {from: state.myId, to: id, text, at: now(), read: false};
  // Queued behind the last write, so the join that allows the message is already stored when the rules check it.
  writeChain = writeChain.then(() => Backend.commit([setOp("messages/" + mid, data)])
    .then(() => { if (state.sheet === "msg") closeSheet(); toast(L.msgSent, true); })
    .catch(onWriteError));
}
/* Fields of a stored message. An update sends them all back unchanged, except for the field it changes. */
function msgData(x, extra) {
  const d = {from: x.from, to: x.to, text: x.text, at: x.at, read: x.read === true};
  if (x.re) d.re = x.re;
  return Object.assign(d, extra || {});
}
/* Marks one message as read. It stays in the inbox until it expires. */
function readMessage(id) {
  const x = state.inbox[id];
  if (!x) return;
  writeChain = writeChain.then(() => Backend.commit([setOp("messages/" + id, msgData(x, {read: true}))]).catch(onWriteError));
}
/* Marks every unread message from one friend as read. */
function readMessages(id) {
  const ops = unreadFrom(id).map(x => setOp("messages/" + x.id, msgData(x, {read: true})));
  if (!ops.length) return;
  writeChain = writeChain.then(() => Backend.commit(ops).catch(onWriteError));
}
/* A reply to a message we received: it goes back to that friend and is a message in their inbox. Only mutual friends can
   exchange replies, and the rules accept one only while the message it answers is still in the inbox. */
function sendReply(to, re, raw) {
  const L = T[state.lang], text = String(raw || "").trim().slice(0, MSG_MAX);
  if (!text) return toast(L.msgEmpty);
  if (!me() || !isMutual(to)) return toast(L.msgNeedMutual);
  const mid = "m" + now().toString(36) + Math.random().toString(36).slice(2, 7);
  const data = {from: state.myId, to, text, at: now(), read: false, re};
  writeChain = writeChain.then(() => Backend.commit([setOp("messages/" + mid, data)])
    .then(() => { if (state.sheet === "reply") closeSheet(); toast(L.msgSent, true); })
    .catch(onWriteError));
}

/* Feedback: what people miss or would like. It is stored with no name and no id; only the owner reads it, in the Firebase console. */
const FEEDBACK_MAX = 500;
function sendFeedback(raw) {
  const L = T[state.lang], text = String(raw || "").trim().slice(0, FEEDBACK_MAX);
  if (!text) return toast(L.feedbackEmpty);
  const fid = "f" + now().toString(36) + Math.random().toString(36).slice(2, 7);
  writeChain = writeChain.then(() => Backend.commit([setOp("feedback/" + fid, {text, at: new Date().toISOString(), lang: state.lang})])
    .then(() => { if (state.sheet === "feedback") closeSheet(); toast(L.feedbackSent, true); })
    .catch(onWriteError));
}

/* Friends. A request is a document from the person who adds to the person who is added.
   Once each side lists the other, the rules let them read each other's private data. */
function befriend(id) {
  const asked = state.invIn[id];      // they added us first, so accepting completes the pair
  // A request that is already waiting is not written again: the rules allow creating an invite, not rewriting it.
  const extra = asked
    ? [delOp("invites/" + id + "_" + state.myId)]
    : state.invOut[id] ? [] : [setOp("invites/" + state.myId + "_" + id, {from: state.myId, to: id, createdAt: now()})];
  changeMe(d => { d.friends = Object.assign({}, d.friends, {[id]: now()}); return d; }, extra);
}
function removeFriend(id) {
  const extra = [];
  if (state.invOut[id]) extra.push(delOp("invites/" + state.myId + "_" + id));
  if (state.invIn[id]) extra.push(delOp("invites/" + id + "_" + state.myId));
  changeMe(d => { if (d.friends) delete d.friends[id]; return d; }, extra);
  if (groupsOf(id).length) clearGroups(id);   // a removed friend leaves their group too
}
/* Blocking. Our list is in blocks/<uid>, which only we can read, so nobody is told. The friendship ends, and that closes our
   location, notes, plans and picture to them (firebase/firestore.rules). Requests they send later are not shown, and the rules
   refuse a copy of our plans that a common friend would pass on to them. */
function listenBlocks() {
  Backend.watchDoc("blocks/" + state.myId, s => {
    state.blocks = (s.exists && s.data && s.data.of) || {};
    ensureWatchers();
    renderAll();
  }, () => setTimeout(listenBlocks, RETRY_MS));
}
function blockPerson(id) {
  const L = T[state.lang], name = knownName(id).slice(0, 16);
  if (!me() || id === state.myId || isBlocked(id)) return;
  writeChain = writeChain.then(async () => {
    const of = Object.assign({}, state.blocks, {[id]: {name, at: now()}});
    await Backend.commit([setOp("blocks/" + state.myId, {of})]);
    // Our marks in their plans go first: the rules allow that only while we are still friends.
    const theirs = {}, rsvp = (me() || {}).rsvp || {};
    for (const pid of Object.keys(rsvp)) if (rsvp[pid].owner === id) theirs[pid] = rsvp[pid];
    await leaveJoinedPlans(state.myId, theirs);
    state.blocks = of;
    if (state.route === id) state.route = null;
    changeMe(d => {
      if (d.friends) delete d.friends[id];
      if (d.joinFree) delete d.joinFree[id];
      for (const pid of Object.keys(theirs)) delete d.rsvp[pid];
      return d;
    }, [delOp("invites/" + id + "_" + state.myId), delOp("invites/" + state.myId + "_" + id)]);
    writeChain = writeChain.then(() => clearBetween(id));
    toast(L.blocked, true);
  }).catch(onWriteError);
}
/* What is left between us and a person we blocked: messages, copies of plans, their marks in our plans, their groups. Each is
   its own write, so one that is already gone does not stop the rest. */
async function clearBetween(id) {
  const mine = state.myId, ops = [];
  const passedOn = await Backend.getQuery("shares", "by", mine).catch(() => []);
  for (const r of passedOn) if (r.data.to === id) ops.push(delOp("shares/" + r.id));
  for (const sid of Object.keys(state.shares)) if (state.shares[sid].by === id || state.shares[sid].owner === id) ops.push(delOp("shares/" + sid));
  for (const sid of Object.keys(state.sharesOut)) if (state.sharesOut[sid].to === id) ops.push(delOp("shares/" + sid));
  for (const k of Object.keys(state.inbox)) if (state.inbox[k].from === id) ops.push(delOp("messages/" + k));
  for (const k of Object.keys(state.sent)) if (state.sent[k].to === id) ops.push(delOp("messages/" + k));
  for (const x of [...Object.values(state.cantOut), ...Object.values(state.cantIn)]) if (x.owner === id || x.by === id) ops.push(delOp("declines/" + x.plan + "_" + x.by));
  for (const key of Object.keys(state.planDocs)) {
    const doc = state.planDocs[key];
    if (doc.owner !== mine || !doc.going || !doc.going[id]) continue;
    const going = Object.assign({}, doc.going);
    delete going[id];
    ops.push(setOp("plans/" + key, Object.assign({}, doc, {going})));
  }
  if (groupsOf(id).length) {
    const of = {};
    for (const k of Object.keys(state.groups)) if (k !== id && groupsOf(k).length) of[k] = groupsOf(k);
    ops.push(setOp("groups/" + mine, {of, names: state.groupList}));
  }
  await Promise.all(ops.map(op => Backend.commit([op]).catch(() => {})));
}
function unblockPerson(id) {
  const L = T[state.lang];
  writeChain = writeChain.then(async () => {
    const of = Object.assign({}, state.blocks);
    delete of[id];
    await Backend.commit([Object.keys(of).length ? setOp("blocks/" + state.myId, {of}) : delOp("blocks/" + state.myId)]);
    state.blocks = of;
    ensureWatchers();
    renderAll();
    toast(L.unblocked, true);
    if (state.sheet === "me" && $("blockList")) $("blockList").outerHTML = blockListHTML();
  }).catch(onWriteError);
}
/* Reports go to reports/, which no app can read; the person who runs Pulse reads them in the Firebase console. What the reporter
   can see of the person now is copied in, because a message or a note is gone after a day. */
const REPORT_REASONS = ["harass", "sexual", "picture", "spam", "fake", "other"], REPORT_MAX = 300;
function sendReport(r, raw) {
  const L = T[state.lang], id = r.id, f = state.people[id] || {}, seen = [];
  if (hasFresh(f) && f.note) seen.push("note: " + f.note);
  for (const x of liveInbox().filter(x => x.from === id).slice(-3)) seen.push("message: " + x.text);
  for (const x of Object.values(state.cantIn).filter(x => x.by === id && x.text).slice(-3)) seen.push("cannot come: " + x.text);
  for (const x of planList().filter(x => x.owner === id).slice(0, 5)) seen.push("plan: " + x.p.title + (x.p.place ? " / " + x.p.place : ""));
  const data = {by: state.myId, about: id, name: r.name, reason: r.reason, text: String(raw || "").trim().slice(0, REPORT_MAX),
    seen: seen.join("\n").slice(0, 1000), at: new Date().toISOString(), lang: state.lang};
  if (safePhoto(f.photo)) data.photo = f.photo;
  const rid = "r" + now().toString(36) + Math.random().toString(36).slice(2, 7);
  writeChain = writeChain.then(() => Backend.commit([setOp("reports/" + rid, data)])
    .then(() => { if (state.sheet === "report") closeSheet(); toast(L.reportSent, true); })
    .catch(onWriteError));
  if (r.block) blockPerson(id);   // queued behind the report
}
async function addByCode(raw) {
  const L = T[state.lang], m = me();
  const code = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!m || !code) return;
  if (code === m.code) return toast(L.selfCode);
  let found = null;
  try { found = await Backend.getDoc("codes/" + code); } catch (e) { return toast(L.saveFail); }
  if (!found || found.uid === state.myId) return toast(L.notFound);
  const id = found.uid;
  if (isBlocked(id)) return toast(L.blockedAdd);
  if (isMutual(id)) return toast(L.already);   // a one-sided request can be sent again, e.g. after they removed us
  if (!state.profiles[id]) {
    try {
      const p = await Backend.getDoc("profiles/" + id);
      if (p) { state.profiles[id] = p; rebuildPeople(); }
    } catch (e) { /* the name shows up when the profile listener starts */ }
  }
  const mutualNow = !!state.invIn[id];
  befriend(id);
  toast(mutualNow ? L.nowMutual(nameOf(id)) : L.sent(nameOf(id)), true);
}
function logMeet(id) {
  const L = T[state.lang], m = me(), o = state.people[id];
  if (!m || !o) return;
  if (!isMutual(id)) return toast(L.meetNeedMutual);
  if (!m.sharing || !m.spot || !o.spot) return toast(NEED_SPOT[state.lang]);
  if (distM(m.spot, o.spot) > MEET_RANGE) return toast(L.meetFar);
  const today = dayKey(now());
  if ((m.meets || []).some(x => x.with === id && dayKey(x.at) === today)) return toast(L.meetToday);
  changeMe(d => { d.meets = (d.meets || []).slice(-199).concat([{with: id, at: now()}]); return d; });
  toast(L.meetDone(nameOf(id), MEET_POINTS), true);
}

/* Location. A spot is a grid point of about 110 m, whether it came from GPS or from a tap. */
function startPlacing(mode) {
  state.placing = mode;
  state.view = "map";   // placing needs the map
  closeSheet();
  renderAll();
}
function cancelPlacing() {
  const was = state.placing;
  state.placing = null;
  if (was === "plan") state.view = "plans";
  renderAll();
  if (was === "onboard") openOnboard();
  if (was === "plan") openPlanForm(state.planDraft);
}
function snapSpot(x, y) {
  const lon = Math.round(xToLon(x) / GRID) * GRID, lat = Math.round(yToLat(y) / GRID) * GRID;
  return {x: lonToX(lon), y: latToY(lat)};
}
function inArea(p) { return distM(CENTRE, p) <= AREA_M; }
function spotFromLatLon(lat, lon) {
  const spot = snapSpot(lonToX(lon), latToY(lat));
  return inArea(spot) ? spot : null;
}
function placeSpot(x, y) {
  const mode = state.placing;
  if (!mode) return;
  // A person's own spot is rounded to the grid; a plan's place is where the organiser taps, so friends find it.
  const spot = mode === "plan" ? {x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100} : snapSpot(x, y);
  if (!inArea(spot)) return toast(T[state.lang].farArea);
  applySpot(mode, spot);
}
function applySpot(mode, spot) {
  const L = T[state.lang];
  state.placing = null;
  if (mode === "onboard") { state.draft.spot = spot; renderAll(); return openOnboard(); }
  if (mode === "plan") { state.planDraft.spot = spot; state.view = "plans"; renderAll(); return openPlanForm(state.planDraft); }
  changeMe(d => { d.spot = spot; d.sharing = true; return d; });
  toast(L.shareOnToast, true);
  renderAll();
}
function useGps(mode) {
  const L = T[state.lang];
  if (!mode) return;
  if (!navigator.geolocation) return toast(L.gpsNo);
  toast(L.gpsWait);
  navigator.geolocation.getCurrentPosition(
    p => {
      const spot = spotFromLatLon(p.coords.latitude, p.coords.longitude);
      if (!spot) return toast(L.gpsOutside);
      applySpot(mode, spot);
    },
    e => toast(e && e.code === 1 ? L.gpsDenied : L.gpsFail),
    {enableHighAccuracy: true, timeout: 15000, maximumAge: 60000}
  );
}

/* Our marks in other people's plan records ("going"). The rules let a joiner change only their own entry, and only as a
   mutual friend, and they read our people document, so this runs before that document is deleted. A refused write is skipped. */
function leaveJoinedPlans(id, rsvp) {
  return Promise.all(Object.keys(rsvp || {}).map(pid => {
    const mark = rsvp[pid];
    if (!mark || !mark.owner) return null;
    const key = planKeyOf(mark.owner, pid), doc = state.planDocs[key];
    if (!doc || !doc.going || !doc.going[id]) return null;
    const going = Object.assign({}, doc.going);
    delete going[id];
    return Backend.commit([setOp("plans/" + key, Object.assign({}, doc, {going}))]).catch(() => {});
  }));
}
/* What the batch in wipeMe cannot reach, then the anonymous account. The rules let us delete, at any time, a shared copy
   that we sent, received or own, and any message we sent or received. Each delete is its own write, so one refusal (a copy
   that is already gone, say) does not stop the rest. The account goes last: once it is deleted, the rules refuse everything.
   If Firebase deletes the account, the page reloads as a new visitor. */
async function clearLeftovers(id) {
  const rows = async (path, field) => { try { return await Backend.getQuery(path, field, id); } catch (e) { return []; } };
  const paths = new Set();
  for (const field of ["to", "by", "owner"]) for (const r of await rows("shares", field)) paths.add("shares/" + r.id);
  for (const field of ["by", "owner"]) for (const r of await rows("declines", field)) paths.add("declines/" + r.id);
  for (const field of ["to", "from"]) for (const r of await rows("messages", field)) paths.add("messages/" + r.id);
  await Promise.all([
    Backend.commit([delOp("groups/" + id)]).catch(() => {}),
    Backend.commit([delOp("blocks/" + id)]).catch(() => {}),
    ...[...paths].map(path => Backend.commit([delOp(path)]).catch(() => {}))
  ]);
  if (await Backend.deleteAccount()) location.reload();
}
function wipeMe() {
  const L = T[state.lang], id = state.myId, prof = state.profiles[id];
  if (!prof) return;
  const extra = [delOp("profiles/" + id), delOp("people/" + id), delOp("codes/" + prof.code), delOp("notes/" + id), delOp("tokens/" + id)];
  for (const pid of Object.keys((me() || {}).plans || {})) extra.push(delOp("plans/" + planKeyOf(id, pid)));
  for (const k of Object.keys(state.invOut)) extra.push(delOp("invites/" + id + "_" + k));
  for (const k of Object.keys(state.invIn)) extra.push(delOp("invites/" + k + "_" + id));
  writeChain = writeChain.then(() => leaveJoinedPlans(id, (me() || {}).rsvp)).then(() => Backend.commit(extra)
    .then(() => {
      delete state.profiles[id]; delete state.priv[id]; delete state.notes[id];
      localStorage.removeItem(PUSH_MARK_KEY); pushStarted = false;   // the token row is gone, so the next render saves it again
      state.pendingMe = null; state.fixedUp = false; state.wipeArmed = false; state.inbox = {}; state.sent = {}; state.blocks = {}; state.cantOut = {}; state.cantIn = {};
      state.view = "map"; state.planArm = null;
      state.draft = {name: "", color: PALETTE[1], spot: null};
      state.onboardShown = true;
      rebuildPeople();
      closeSheet(); toast(L.wiped, true); openOnboard();
    })
    .then(() => clearLeftovers(id))
    .catch(onWriteError)
    .finally(renderAll));
}
