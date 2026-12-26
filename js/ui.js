/* Pulse web: header, dock, sheets, taps and start-up. */
const LANG_KEY = "pulse-web-lang";
const LANG_NAMES = {fi: "Suomi", tr: "Türkçe", en: "English"};
const THEME_KEY = "pulse-web-theme";
const INVITE_KEY = "pulse-pending-invite";

function renderChrome() {
  const L = T[state.lang], m = me();
  const mine = !!(m && m.sharing), free = isFree(m);
  document.documentElement.lang = state.lang;
  $("ptsBtn").innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" style="fill:var(--accent)"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg><b>${pointsOf(m)}</b> ${L.pts}`;
  const inc = incomingIds().length;
  $("friendsBtn").innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.4 3.3-5.5 6.5-5.5s5.7 2.1 6.5 5.5"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.2 4.3 2.1 4.9 5.1"/></svg>${inc ? `<span class="badge">${inc}</span>` : ""}`;
  const unread = unreadCount(), inboxBtn = $("inboxBtn");
  inboxBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>${unread ? `<span class="badge">${unread}</span>` : ""}`;
  inboxBtn.setAttribute("aria-label", L.inboxTitle);
  const post = $("postBtn");
  post.innerHTML = `<span class="plus">+</span><small>${esc(L.noteLbl)}</small>`;
  post.setAttribute("aria-label", L.newNote);
  $("attrLink").textContent = L.attr;
  $("views").innerHTML = [["map", L.viewMap], ["list", L.viewList], ["plans", L.viewPlans]]
    .map(([k, l]) => `<button type="button" aria-pressed="${state.view === k}" data-v="${k}">${l}</button>`).join("");
  $("circles").hidden = state.view === "plans";
  $("zoomBox").hidden = state.view !== "map";
  const emptyCard = $("emptyCard"), noFriendsYet = !!m && state.loaded && state.view === "map" && friendIds(m).length === 0;
  emptyCard.hidden = !noFriendsYet;
  if (noFriendsYet) emptyCard.innerHTML = `<b>${esc(L.emptyMapTitle)}</b><p>${esc(L.emptyMapText)}</p><button class="btn small primary" type="button" data-act="openFriends">${esc(L.friends)}</button>`;
  const shown = state.view === "list" ? listIds().length : visibleIds().length;
  $("circles").innerHTML = `<div class="chipscroll">${[["all", L.all], ["free", L.freeF], ["near", L.near]]
    .map(([k, l]) => `<button type="button" aria-pressed="${state.filter === k}" data-c="${k}">${l}</button>`).join("")}${groupNames().map(g => `<button type="button" aria-pressed="${state.filter === "g:" + g}" data-g="${esc(g)}">${esc(g)}</button>`).join("")}</div>`
    + `<span class="count">${!state.loaded ? L.loading : state.view === "list" ? L.listCount(shown) : L.count(shown)}</span>`;
  const sh = $("shareBtn");
  sh.className = "share" + (mine ? " on" : "");
  sh.innerHTML = `<span><span class="dot"></span>${mine ? L.shareOn : L.shareOff}</span><small>${mine ? L.shareSubOn : L.shareSubOff}</small>`;
  const fr = $("freeBtn"), joiners = free ? joinersFree().length : 0;
  fr.className = "free" + (free ? " on" : "");
  fr.innerHTML = `<span><span class="dot"></span>${L.free}</span><small>${free ? L.freeOn(Math.max(1, Math.ceil((m.free - now()) / 60000))) + (joiners ? " · " + L.freeJoiners(joiners) : "") : L.freeSub}</small>`;
  $("placeBar").hidden = !state.placing;
  $("placeText").textContent = state.placing === "plan" ? L.planSpotText : L.placeText;
  $("gpsBtn").hidden = state.placing === "plan";   // a plan's place is tapped, not taken from where the organiser is
  $("gpsBtn").textContent = L.gpsBtn;
  $("placeCancel").textContent = L.cancel;
  renderPlanBar();
}
/* While the map shows a plan's place, a bar names the plan and leads back to it. */
function renderPlanBar() {
  const L = T[state.lang], pin = state.planPin;
  let bar = $("planBar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "planBar"; bar.className = "placebar planbar";
    $("placeBar").after(bar);
  }
  bar.hidden = !pin || !!state.placing || state.view !== "map";
  bar.innerHTML = bar.hidden ? "" : `<span><b>${esc(pin.title)}</b>${pin.place ? `<small>${esc(pin.place)}</small>` : ""}</span><button class="chip" type="button" data-act="openPlan" data-id="${esc(pin.id)}" data-owner="${esc(pin.owner)}">${esc(L.planOpen)}</button><button class="chip x" type="button" data-act="planPinClose" aria-label="${esc(L.planClose)}">×</button>`;
}
function renderAll() { if (state.planPin && !findPlan(state.planPin)) state.planPin = null; noticeChanges(); renderChrome(); renderMap(); renderPanel(); refreshOpenSheet(); }
/* Toasts for what changed since the last render: someone joins our free time. The first render only sets the baseline, so
   nothing is announced when the app starts. */
let seenJoiners = null;
function noticeChanges() {
  const L = T[state.lang], m = me();
  if (!m) { seenJoiners = null; return; }
  const joiners = joinersFree();
  if (seenJoiners) for (const id of joiners) if (!seenJoiners.includes(id)) toast(L.freeJoinedYou(nameOf(id)), true);
  seenJoiners = joiners;
  noticeNewItems();
}

/* Notices for events and plans that friends post, and for friends who turn on Free Now. Anything made before this visit is not announced, and each one is
   announced once: as a toast while the app is open, and as a browser notification when the page is in the background and
   the browser allows it. What was announced is remembered in this browser, so a reload does not repeat it. */
const NOTIFY_SEEN_KEY = "pulse-notify-seen", NOTIFY_SINCE_KEY = "pulse-notify-since";
let notifySince = null, notifySeen = null, notifyOwner = null;
function loadNotifyState() {
  notifyOwner = state.myId;
  try {
    notifySince = Number(localStorage.getItem(NOTIFY_SINCE_KEY + ":" + notifyOwner)) || now();
    notifySeen = new Set(JSON.parse(localStorage.getItem(NOTIFY_SEEN_KEY + ":" + notifyOwner) || "[]"));
  } catch (e) { notifySince = now(); notifySeen = new Set(); }
}
function saveNotifyState() {
  try {
    // Another tab of the same account may have stored announcements too; keep both sets.
    const key = NOTIFY_SEEN_KEY + ":" + notifyOwner;
    const stored = JSON.parse(localStorage.getItem(key) || "[]");
    localStorage.setItem(key, JSON.stringify([...new Set([...stored, ...notifySeen])].slice(-300)));
    localStorage.setItem(NOTIFY_SINCE_KEY + ":" + notifyOwner, String(now()));
  } catch (e) { /* storage may be blocked */ }
}
function announce(key, text) {
  if (notifySeen.has(key)) return;
  notifySeen.add(key);
  toast(text, true);
  if (document.hidden && "Notification" in window && Notification.permission === "granted") {
    try { new Notification("Pulse", {body: text, tag: key}); } catch (e) {
      // Phone browsers only show notifications through a service worker; registerPush sets it up.
      if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistration()
        .then(reg => reg && reg.showNotification("Pulse", {body: text, tag: key, icon: "img/icon.png"})).catch(() => {});
    }
  }
}
/* A friend who turns Free Now off and on again within the hour is announced once. The notice function (cloud-functions)
   follows the same rule. */
function freeAnnounced(id, free) {
  const head = "f:" + id + ":";
  for (const key of notifySeen) if (key.startsWith(head) && free - Number(key.slice(head.length)) < FREE_TTL) return true;
  return false;
}
function noticeNewItems() {
  const L = T[state.lang], m = me();
  if (!m) return;
  if (!pushStarted) { pushStarted = true; registerPush(); }
  if (notifyOwner !== state.myId) loadNotifyState();
  const mutual = new Set(friendIds(m).filter(id => isMutual(id)));
  for (const id of mutual) {
    const p = state.people[id];
    if (!isFree(p) || !p.name || !(p.free - FREE_TTL > notifySince) || freeAnnounced(id, p.free)) continue;
    announce("f:" + id + ":" + p.free, L.freeFriend(nameOf(id)));
  }
  for (const id of mutual) {
    const n = (state.notes || {})[id];
    if (!hasFresh(n) || !(n.noteAt > notifySince)) continue;   // an expired note is not shown, so it is not announced
    announce("n:" + id + ":" + n.noteAt, L.notifyNewNote(nameOf(id)));
  }
  for (const x of planList()) {
    if (x.mine || x.shared || !mutual.has(x.owner) || !(x.p && x.p.at > notifySince)) continue;
    announce("p:" + x.owner + "_" + x.id, L.notifyNewPlan(nameOf(x.owner)));
  }
  for (const x of planList()) if (x.mine) for (const c of cantFor(x.id)) if (c.at > notifySince) announce("d:" + c.plan + "_" + c.by, L.cantNotice(nameOf(c.by), x.p.title));
  saveNotifyState();
}
/* Asks the browser for permission to show notifications; the browser only asks after a tap like this one. The row is
   redrawn in place, so a name typed in the profile stays as it is. */
function requestNotifyPermission() {
  if (!("Notification" in window)) return;
  Promise.resolve(Notification.requestPermission()).catch(() => "denied").then(() => {
    const box = document.querySelector(".notify-box");
    if (box) box.outerHTML = notifyRowHTML();
    registerPush();
  });
}
function notifyRowHTML() {
  const L = T[state.lang];
  if (!("Notification" in window)) return "";
  const p = Notification.permission;
  const status = p === "granted" ? `<p><b>${esc(L.notifyOnDone)}</b></p>` : p === "denied" ? `<p>${esc(L.notifyDenied)}</p>` : "";
  const button = p === "default" ? `<button class="btn wide" type="button" data-act="notifyOn">${esc(L.notifyOnLbl)}</button>` : "";
  return `<div class="notify-box"><div class="row"><div><b>${esc(L.notifyRowLbl)}</b><p>${esc(L.notifyOnHint)}</p>${status}</div></div>${button}</div>`;
}

/* Closed-app notices. This browser gets a token from Firebase Messaging and keeps it in tokens/<uid>, under its own device id,
   so the notice function can reach it. Nothing is sent without the key in config.js and the browser's permission. */
const PUSH_MARK_KEY = "pulse-push-mark", DEVICE_KEY = "pulse-device-id", PUSH_KEEP = 5;
let pushStarted = false;
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = "d" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch (e) { return "d" + Math.random().toString(36).slice(2, 10); }
}
async function registerPush() {
  const key = window.PULSE_VAPID_KEY;
  if (!key || !state.myId || !me() || !("Notification" in window) || Notification.permission !== "granted") return;
  if (!("serviceWorker" in navigator) || !window.firebase || typeof firebase.messaging !== "function") return;
  try {
    if (typeof firebase.messaging.isSupported === "function" && !firebase.messaging.isSupported()) return;
    const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
    const token = await firebase.messaging().getToken({vapidKey: key, serviceWorkerRegistration: reg});
    if (token) await saveToken(token);
  } catch (e) { /* refused by the browser or the rules; the notices while the app is open still work */ }
}
async function saveToken(token) {
  const uid = state.myId;
  if (!uid) return;
  const dev = deviceId(), lang = state.lang;
  const mark = JSON.stringify([uid, dev, token, lang]);
  if (localStorage.getItem(PUSH_MARK_KEY) === mark) return;      // saved before, and nothing has changed
  const got = await Backend.getDoc("tokens/" + uid);
  const devices = Object.assign({}, got && got.devices);
  devices[dev] = {t: token, lang, at: now()};
  // At most PUSH_KEEP devices; the rules refuse more. The newest ones are kept.
  const kept = Object.entries(devices)
    .filter(e => e[1] && typeof e[1] === "object")
    .sort((a, b) => ((b[1].at) || 0) - ((a[1].at) || 0))
    .slice(0, PUSH_KEEP);
  await Backend.commit([setOp("tokens/" + uid, {devices: Object.fromEntries(kept)})]);
  localStorage.setItem(PUSH_MARK_KEY, mark);
}

/* Views: the map, a list of all friends, and plans. The list and the plans cover the map with a panel. */
function setView(v) {
  if (!me()) return openOnboard();
  if (state.placing === "plan" && v === "plans") return cancelPlacing();   // back to the form, with what was typed
  state.placing = null; state.planPin = null;
  state.view = v;
  state.planArm = null;
  renderAll();
  $("panel").scrollTop = 0;
}
function renderPanel() {
  const panel = $("panel"), show = !!me() && state.view !== "map";
  $("map").inert = show;   // the map under the panel is not reachable by touch, keyboard or screen reader
  if (!show) { panel.hidden = true; panel.innerHTML = ""; return; }
  panel.hidden = false;
  // The panel covers the whole screen; its content starts below the header, which floats over it.
  panel.style.paddingTop = document.querySelector("header.top").offsetHeight + 8 + "px";
  panel.innerHTML = state.view === "list" ? listHTML() : plansHTML();
}

/* Everyone we are friends with, after the filter. Pending friends are listed too. A location is shown only when it is
   visible to us, i.e. a mutual friend who shares it. */
function listIds() {
  const m = me();
  if (!m) return [];
  return friendIds(m).filter(id => {
    const o = state.people[id];
    if (state.filter === "free") return onMap(id) && isFree(o);
    if (state.filter === "near") return onMap(id) && !!m.spot && distM(m.spot, o.spot) <= 1000;
    if (state.filter.startsWith("g:")) return inGroup(id, state.filter.slice(2));
    return true;
  });
}
/* Visible locations first, nearest first; then mutual friends whose location is hidden; then pending friends. */
function byFriendOrder(a, b) {
  const m = me();
  const rank = id => (onMap(id) ? 0 : isMutual(id) ? 1 : 2);
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  const d = id => (m && m.spot && onMap(id)) ? distM(m.spot, state.people[id].spot) : 0;
  if (d(a) !== d(b)) return d(a) - d(b);
  return nameOf(a).localeCompare(nameOf(b), LOCALES[state.lang]);
}
function listHTML() {
  const L = T[state.lang], m = me();
  const av = f => avatar("av", f);
  const incRow = id => {
    const f = state.people[id] || {};
    return `<div class="lrow">${av(f)}<span class="info"><b>${esc(f.name || L.unknown)}</b></span><button class="btn primary small" type="button" data-act="accept" data-id="${esc(id)}">${L.addBack}</button></div>`;
  };
  const friendRow = id => {
    const f = state.people[id] || {}, shown = onMap(id);
    let status = L.pending, tags = "";
    if (isMutual(id)) {
      status = L.sharingOff;
      if (shown) {
        const d = m && m.spot ? distM(m.spot, f.spot) : null;
        status = d === null ? L.sharingOn : `${fmtDist(d)} · ${walkMin(d)} min ${L.walk}`;
        if (isFree(f)) tags += `<span class="tag free">${L.free}</span>`;
        if (hasFresh(f) && safeMood(f.mood)) tags += `<span class="tag">${MOODS[f.mood]}</span>`;
      }
    }
    if (unreadFrom(id).length) tags = `<span class="tag">${L.msgTag}</span>` + tags;
    return `<button type="button" class="lrow" data-open="${esc(id)}">${av(f)}<span class="info"><b>${esc(f.name || L.unknown)}</b><p>${esc(status)}</p></span><span class="tags">${tags}</span></button>`;
  };
  const incoming = state.filter === "all" ? incomingIds() : [];
  const ids = listIds().sort(byFriendOrder);
  return `<div class="panel-head"><h2>${L.friends}</h2></div>`
    + (incoming.length ? `<div class="panel-sec">${L.incoming}</div>${incoming.map(incRow).join("")}` : "")
    + (ids.length ? groupedRows(ids, friendRow) : `<p class="hint">${friendIds(m).length ? L.listNone : L.noFriends}</p>`);
}
/* Friends under a heading per group, once any friend has a group; friends without a group come last. */
function groupedRows(ids, row) {
  const L = T[state.lang], names = groupNames();
  if (!names.length) return ids.map(row).join("");
  const section = (title, list) => list.length ? `<div class="panel-sec">${esc(title)}</div>${list.map(row).join("")}` : "";
  return names.map(g => section(g, ids.filter(id => inGroup(id, g)))).join("")
    + section(L.noGroup, ids.filter(id => !groupsOf(id).length));
}
function plansHTML() {
  const L = T[state.lang], list = planList(), today = dayAt(0), tomorrow = dayAt(1);
  // Plans are grouped by day: today, tomorrow, then later days.
  const groups = [[L.planToday, []], [L.planTomorrow, []], [L.planLater, []]];
  for (const x of list) groups[x.p.day === today ? 0 : x.p.day === tomorrow ? 1 : 2][1].push(x);
  const sections = groups.filter(([, items]) => items.length)
    .map(([title, items]) => `<div class="panel-sec">${esc(title)}</div>${items.map(planCard).join("")}`).join("");
  return `<div class="panel-head"><h2>${L.viewPlans}</h2></div>`
    + `<p class="panel-intro">${esc(L.planIntro)}</p>`
    + `<button class="btn primary wide plan-new" type="button" data-act="newPlan">${esc(L.planNew)}</button>`
    + (list.length ? sections : `<p class="hint">${esc(L.planNone)}</p>`);
}
function fmtWhen(p) {
  const L = T[state.lang];
  let day;
  if (p.day === dayAt(0)) day = L.planToday;
  else if (p.day === dayAt(1)) day = L.planTomorrow;
  else { const d = new Date(p.day + "T12:00").toLocaleDateString(LOCALES[state.lang], {weekday: "long", day: "numeric", month: "long"}); day = d.charAt(0).toUpperCase() + d.slice(1); }
  return `${day} ${p.from}${p.to ? "–" + p.to : ""}`;
}
const PIN_ICON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>`;
/* The buttons of a plan, on its card and in its details: removing for the owner, sharing where the owner allows it. */
function planButtons(x) {
  const L = T[state.lang], armed = state.planArm === x.id;
  if (x.mine) return `<button class="btn small${armed ? " danger" : ""}" type="button" data-act="delPlan" data-id="${esc(x.id)}">${armed ? L.planAsk : L.remove}</button>`;
  return !x.shared && x.p.reshare === true
    ? `<button class="btn small" type="button" data-act="sharePlan" data-id="${esc(x.id)}" data-owner="${esc(x.owner)}">${esc(L.planShare)}</button>`
    : "";
}
/* The answer to someone else's plan: coming, or can't make it. */
function rsvpButtons(x) {
  if (x.mine) return "";
  const L = T[state.lang], mark = (me().rsvp || {})[x.id], going = !!mark && mark.owner === x.owner, cant = !going && !!myCant(x.id, x.owner);
  const ref = `data-id="${esc(x.id)}" data-owner="${esc(x.owner)}"`;
  return `<div class="rsvp"><button class="btn small${going ? " primary" : ""}" type="button" aria-pressed="${going}" data-act="going" ${ref} data-end="${x.end}">${esc(going ? L.planGoingOn : L.planGoing)}</button><button class="btn small${cant ? " no" : ""}" type="button" aria-pressed="${cant}" data-act="decline" ${ref}>${esc(cant ? L.cantOn : L.cantBtn)}</button></div>`;
}
/* The form for "can't make it": the reason is optional, and only the plan's host sees it. */
function openDecline(id, owner) {
  const L = T[state.lang], x = findPlan({id, owner}), cur = myCant(id, owner);
  if (!x || x.mine) return;
  state.decline = {id, owner, back: state.sheet === "planview"};
  openSheet("decline", `<h2>${esc(L.cantBtn)}</h2><div class="sub">${esc(x.p.title)} · ${esc(fmtWhen(x.p))}</div>
    <label class="lbl" for="cantText">${esc(L.cantLbl)}</label>
    <textarea id="cantText" rows="3" maxlength="${CANT_MAX}" placeholder="${esc(L.cantPh)}">${esc(cur ? cur.text : "")}</textarea>
    <div class="hint">${esc(L.cantHint(nameOf(owner)))}</div>
    <button class="btn primary wide" type="button" data-act="sendDecline">${esc(cur ? L.cantUpdate : L.cantSend)}</button>
    ${cur ? `<button class="btn wide" type="button" data-act="undoDecline">${esc(L.cantUndo)}</button>` : ""}`);
  $("sheet").scrollTop = 0;
}
/* After an answer: back to the plan's details when the form was opened from there. */
function leaveDecline(d) { closeSheet(); if (d.back) openPlan(d.id, d.owner); }
function planCard(x) {
  const L = T[state.lang], m = me();
  const names = x.going.map(id => id === state.myId ? L.you : nameOf(id));
  const owner = x.mine ? L.you : nameOf(x.owner), cant = x.mine ? cantFor(x.id) : [];
  const ref = `data-id="${esc(x.id)}" data-owner="${esc(x.owner)}"`;
  // A tap on the card opens the details; a tap on a place marked on the map shows it there. The place on its own line with a pin, the owner with the audience as a tag, and the people going as small initial circles.
  const where = planSpot(x.p) ? `<button class="where link" type="button" data-act="planMap" ${ref}>${PIN_ICON}<span>${esc(x.p.place || L.planMarked)}</span></button>`
    : x.p.place ? `<p class="where">${PIN_ICON}${esc(x.p.place)}</p>` : "";
  const audience = x.mine ? `<span class="tag">${esc(L.audShow(audLabel(x.p.aud)))}</span>` : "";
  const shown = x.going.slice(0, 4).map(id => { const p = id === state.myId ? m : isBlocked(id) ? {} : (state.people[id] || {}); return avatar("av-mini", p, ` title="${esc(id === state.myId ? L.you : nameOf(id))}"`); }).join("");
  const more = x.going.length > 4 ? `<span class="av-mini more">+${x.going.length - 4}</span>` : "";
  // A copy someone passed on says who passed it.
  const byText = L.planOwner(owner) + (x.shared ? " · " + L.planSharedBy(nameOf(x.sharedBy)) : "");
  return `<article class="plan" data-act="openPlan" ${ref}><div class="when">${esc(fmtWhen(x.p))}</div><h3><button type="button" data-act="openPlan" ${ref}>${esc(x.p.title)}</button></h3>`
    + where
    + `<p class="by">${esc(byText)}${audience}</p>`
    + (shown || planButtons(x) ? `<div class="foot"><div class="goers">${shown}${more}</div>${planButtons(x)}</div>` : "")
    + `<p class="gotext">${esc(names.length ? L.planGoers(names.join(", ")) : L.planNoGoers)}</p>`
    + (cant.length ? `<p class="gotext">${esc(L.cantNames(cant.map(c => nameOf(c.by)).join(", ")))}</p>` : "")
    + `${rsvpButtons(x)}</article>`;
}

/* A plan's details: when, where with a small map, who hosts it and everyone who is going. */
function startsText(p, end) {
  const L = T[state.lang], left = new Date(p.day + "T" + p.from).getTime() - now();
  if (isNaN(left) || end <= now()) return "";
  if (left <= 0) return L.planNow;
  const min = Math.ceil(left / 60e3);
  return min < 60 ? L.planStarts(min, "m") : min < 48 * 60 ? L.planStarts(Math.round(min / 60), "h") : L.planStarts(Math.round(min / 1440), "d");
}
let planShown = "";   // what the open details show, so a refresh that changes nothing leaves them alone
function openPlan(id, owner) {
  const L = T[state.lang], m = me(), x = findPlan({id, owner});
  if (!x) return state.sheet === "planview" ? closeSheet() : undefined;
  const ref = `data-id="${esc(id)}" data-owner="${esc(owner)}"`, spot = planSpot(x.p);
  const near = x.p.day === dayAt(0) ? L.planToday : x.p.day === dayAt(1) ? L.planTomorrow : "";
  const date = new Date(x.p.day + "T12:00").toLocaleDateString(LOCALES[state.lang], {weekday: "long", day: "numeric", month: "long"});
  const day = near ? `${near}, ${date}` : date.charAt(0).toUpperCase() + date.slice(1);
  const away = spot && m.sharing && m.spot ? distM(m.spot, spot) : null;
  const person = (uid, note) => {
    const p = uid === state.myId ? m : isBlocked(uid) ? {} : (state.people[uid] || state.others[uid] || {}), nm = uid === state.myId ? L.you : nameOf(uid);
    return `<div class="who">${avatar("av-mini", p)}<span><b>${esc(nm)}</b>${note ? `<small>${esc(note)}</small>` : ""}</span>${uid === state.myId ? "" : moreBtn(uid)}</div>`;
  };
  const cant = x.mine ? cantFor(id) : [];
  const map = spot ? `<div class="minimap"><div id="miniSlot"></div><span class="drop">${DROP}</span><small class="mattr">${esc(L.attr)}</small><button type="button" data-act="planMap" ${ref} aria-label="${esc(L.planOnMap)}"></button></div>
      <button class="btn outline wide" type="button" data-act="planMap" ${ref}>${esc(L.planOnMap)}</button>` : "";
  const html = `<h2 class="ptitle">${esc(x.p.title)}</h2><div class="sub">${esc(startsText(x.p, x.end))}</div>
    ${rsvpButtons(x)}${!x.mine && planButtons(x) ? `<div class="planacts">${planButtons(x)}</div>` : ""}
    <label class="lbl">${esc(L.planWhenLbl)}</label><p class="pline"><b>${esc(day)}</b><small>${esc(x.p.from + (x.p.to ? "–" + x.p.to : ""))}${x.p.to ? "" : " · " + esc(L.planNoEnd)}</small></p>
    <label class="lbl">${esc(L.planWhereLbl)}</label><p class="pline"><b>${esc(x.p.place || (spot ? L.planMarked : L.planNoPlace))}</b>${away === null ? "" : `<small>${esc(L.planAway(`${fmtDist(away)} · ${walkMin(away)} min ${L.walk}`))}</small>`}${x.p.place && !spot ? `<small>${esc(L.planNoSpot)}</small>` : ""}</p>${map}
    <label class="lbl">${esc(L.planHostLbl)}</label>${person(owner, x.shared ? L.planSharedBy(nameOf(x.sharedBy)) : "")}
    <label class="lbl">${esc(L.planGoersLbl(x.going.length))}</label>${x.going.length ? x.going.map(uid => person(uid)).join("") : `<p class="hint">${esc(L.planNoGoers)}</p>`}
    ${cant.length ? `<label class="lbl">${esc(L.cantList(cant.length))}</label>${cant.map(c => person(c.by, c.text)).join("")}` : ""}
    ${x.mine ? `<label class="lbl">${esc(L.planVisLbl)}</label><p class="pline"><b>${esc(audLabel(x.p.aud))}</b>${x.p.reshare ? `<small>${esc(L.planReshareOn)}</small>` : ""}</p><div class="planacts">${planButtons(x)}</div>` : ""}`;
  if (state.sheet === "planview" && planShown === html) return;
  const fresh = state.sheet !== "planview";
  planShown = html;
  state.planSel = {id, owner};
  openSheet("planview", html);
  if (fresh) $("sheet").scrollTop = 0;
  if (spot) placeMini($("miniSlot"), spot);
}
/* Shows a plan's place on the big map. The bar at the top (renderPlanBar) and the pin lead back to the plan. */
function showPlanOnMap(id, owner) {
  const x = findPlan({id, owner}), spot = x && planSpot(x.p);
  if (!spot) return;
  state.placing = null; state.planArm = null;
  state.planPin = {id, owner, spot, title: x.p.title, place: x.p.place || ""};
  state.view = "map";
  centreOn(spot);
  closeSheet();
  renderAll();
}

/* A business: what it is, whether it is open now (Oulu time), its address, hours and contacts. */
function bizStatus(b) {
  const L = T[state.lang], f = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {timeZone: "Europe/Helsinki", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23"}).formatToParts(new Date())) f[p.type] = p.value;
  const today = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(f.weekday), t = f.hour + ":" + f.minute;
  const h = b.hours[today];
  if (h && t >= h[0] && t < h[1]) return {open: true, text: L.bizOpen(h[1])};
  for (let i = 0; i <= 7; i++) {
    const d = b.hours[(today + i) % 7];
    if (d && (i > 0 || t < d[0])) return {open: false, text: L.bizOpens(i ? weekdayName((today + i) % 7, "long") + (state.lang === "fi" ? "na" : "") : L.bizToday, d[0])};
  }
  return {open: false, text: L.bizClosed};
}
const weekdayName = (i, len) => new Date(2024, 0, 1 + i, 12).toLocaleDateString(LOCALES[state.lang], {weekday: len});   // 1 January 2024 was a Monday
/* The week, with days in a row that share the same hours on one line. */
function bizWeek(b) {
  const L = T[state.lang], rows = [];
  b.hours.forEach((h, i) => {
    const v = h ? h[0] + "–" + h[1] : L.bizClosed, last = rows[rows.length - 1];
    if (last && last.v === v) last.to = i; else rows.push({from: i, to: i, v});
  });
  return rows.map(r => `<div class="hrow"><span>${esc(weekdayName(r.from, "short") + (r.to > r.from ? "–" + weekdayName(r.to, "short") : ""))}</span><b>${esc(r.v)}</b></div>`).join("");
}
function openBiz(id) {
  const L = T[state.lang], m = me(), b = PLACES.find(p => p.id === id);
  if (!b || !m) return;
  const st = bizStatus(b), away = m.sharing && m.spot ? distM(m.spot, b.spot) : null;
  openSheet("biz", `<div class="bizhead"><img src="${esc(b.logo)}" alt=""><div><h2>${esc(b.name)}</h2><div class="sub">${esc(b.kind[state.lang])}</div></div></div>
    <p class="bizstate${st.open ? " open" : ""}">${esc(st.text)}</p>
    <label class="lbl">${esc(L.bizAddr)}</label><p class="pline"><b>${esc(b.address)}</b>${away === null ? "" : `<small>${esc(L.planAway(`${fmtDist(away)} · ${walkMin(away)} min ${L.walk}`))}</small>`}</p>
    <label class="lbl">${esc(L.bizHours)}</label>${bizWeek(b)}<div class="hint">${esc(L.bizNote)}</div>
    <div class="planacts"><a class="btn" href="tel:${esc(b.phone.replace(/ /g, ""))}">${esc(L.bizCall)}</a><a class="btn primary" href="${esc(b.web)}" target="_blank" rel="noopener">${esc(L.bizWeb)}</a></div>`);
  $("sheet").scrollTop = 0;
}

/* Who may see a note or a plan: everyone, only me, the friends picked, or one of our groups. The draft is state.audDraft;
   the chips live in #audBox and are redrawn in place when one is tapped. */
/* An audience as the form holds it. One saved before several groups came in is read as a custom one: its friends and its group. */
function audDraftFrom(a) {
  const mode = a && a.mode;
  return {
    mode: mode === "me" ? "me" : (mode === "people" || mode === "group" || mode === "custom") ? "custom" : "all",
    people: Array.isArray(a && a.people) ? a.people.slice() : [],
    group: (a && a.group) || null,
    groups: Array.isArray(a && a.groups) ? a.groups.slice() : (a && a.group ? [a.group] : [])
  };
}
function audienceHTML() {
  const L = T[state.lang], d = state.audDraft, m = me();
  const mutual = friendIds(m).filter(id => isMutual(id)).sort((a, b) => nameOf(a).localeCompare(nameOf(b), LOCALES[state.lang]));
  const groups = groupNames();
  const modes = [["all", L.audAll], ["custom", L.audCustom], ["me", L.audMe]]
    .map(([k, l]) => `<button type="button" data-aud="${k}" aria-pressed="${d.mode === k}">${esc(l)}</button>`).join("");
  let more = "";
  if (d.mode === "custom") {
    // Friends and groups can both be picked; the note or plan is seen by everyone picked.
    more = `<label class="lbl">${esc(L.audPeopleLbl)}</label>`
      + (mutual.length
        ? `<div class="gchips">${mutual.map(id => `<button type="button" data-audp="${esc(id)}" aria-pressed="${d.people.includes(id)}">${esc(nameOf(id))}</button>`).join("")}</div>`
        : `<div class="hint">${L.audNoPeople}</div>`)
      + `<label class="lbl">${esc(L.audGroupsLbl)}</label>`
      + (groups.length
        ? `<div class="gchips">${groups.map(g => `<button type="button" data-audg="${esc(g)}" aria-pressed="${d.groups.includes(g)}">${esc(g)}</button>`).join("")}</div>`
        : `<div class="hint">${L.audNoGroup}</div>`);
  } else if (d.mode === "me") {
    more = `<div class="hint">${L.audMeHint}</div>`;
  }
  return `<div class="gchips">${modes}</div>${more}`;
}
function refreshAudience() { const box = $("audBox"); if (box) box.innerHTML = audienceHTML(); }
/* The draft if it is complete, otherwise null with a message. */
function audCheck() {
  const L = T[state.lang], d = state.audDraft;
  if (d.mode === "custom") {
    d.people = d.people.filter(id => isMutual(id));
    d.groups = d.groups.filter(g => groupNames().includes(g));
    if (!d.people.length && !d.groups.length) { toast(L.audNeedAny); return null; }
  }
  return d;
}
/* An audience in words, for the owner's own plan card. */
function audLabel(a) {
  const L = T[state.lang];
  if (!a || a.mode === "all") return L.audAll;
  if (a.mode === "me") return L.audMe;
  if (a.mode === "group") return a.group || L.audAll;
  const who = (a.people || []).filter(id => isMutual(id)).map(id => nameOf(id));
  const groups = a.mode === "custom" ? (a.groups || []) : [];
  const parts = [...who, ...groups];
  return parts.length ? parts.join(", ") : L.audMe;
}
function setAudMode(mode) { state.audDraft.mode = mode; refreshAudience(); }
function toggleAudPerson(id) {
  const d = state.audDraft, i = d.people.indexOf(id);
  if (i < 0) d.people.push(id); else d.people.splice(i, 1);
  refreshAudience();
}
function toggleAudGroup(name) {
  const d = state.audDraft, i = d.groups.indexOf(name);
  if (i < 0) d.groups.push(name); else d.groups.splice(i, 1);
  refreshAudience();
}
/* The share sheet: the friends of ours to pass a plan on to. Only people we are friends with are offered. */
function openSharePlan(id, owner) {
  const L = T[state.lang], m = me();
  const x = planList().find(p => p.id === id && p.owner === owner);
  if (!x || !m) return;
  state.shareSel = [];
  const friends = friendIds(m).filter(f => isMutual(f) && f !== owner).sort((a, b) => nameOf(a).localeCompare(nameOf(b), LOCALES[state.lang]));
  const chips = friends.length
    ? `<div class="gchips">${friends.map(f => `<button type="button" data-shr="${esc(f)}" aria-pressed="false">${esc(nameOf(f))}</button>`).join("")}</div>`
    : `<div class="hint">${esc(L.planShareNoFriends)}</div>`;
  openSheet("share", `<h2>${esc(L.planShare)}</h2><div class="sub">${esc(x.p.title)}</div>
    <label class="lbl">${esc(L.planShareWho)}</label>${chips}
    <div class="planfoot"><button class="btn primary wide" type="button" data-act="sharePlanNow" data-id="${esc(id)}" data-owner="${esc(owner)}">${esc(L.planShareGo)}</button></div>`);
}

/* Plan form. Days are calendar days on this device; a plan must end after it starts, on the same day. */
function dayAt(n) { const d = new Date(); d.setDate(d.getDate() + n); return dayKey(d.getTime()); }
/* back: the values typed so far, when the form opens again after its place was picked on the map. */
function openPlanForm(back) {
  const L = T[state.lang], today = dayAt(0);
  const d = back || {title: "", day: today, from: String(Math.min(23, new Date().getHours() + 1)).padStart(2, "0") + ":00", to: "", place: "", spot: null, aud: null, reshare: false};
  state.planDraft = d;
  state.audDraft = d.aud || audDraftFrom(null);   // a new plan starts as "everyone"
  state.planReshare = d.reshare;                  // friends may not pass it on unless the owner says so
  openSheet("plan", `<h2>${L.planNew}</h2>
    <label class="lbl" for="plTitle">${L.planTitleLbl}</label>
    <input type="text" id="plTitle" maxlength="40" autocomplete="off" placeholder="${esc(L.planTitlePh)}" value="${esc(d.title)}">
    <label class="lbl" for="plDay">${L.planDay}</label>
    <div class="moods"><button type="button" data-td="0">${L.planToday}</button><button type="button" data-td="1">${L.planTomorrow}</button></div>
    <input type="date" id="plDay" value="${esc(d.day)}" min="${today}">
    <label class="lbl" for="plFrom">${L.planFrom}</label>
    <div class="moods">${L.planPresets.map(([l, t]) => `<button type="button" data-tm="${t}">${esc(l)} ${t}</button>`).join("")}</div>
    <input type="time" id="plFrom" value="${esc(d.from)}">
    <label class="lbl" for="plTo">${L.planTo}</label>
    <input type="time" id="plTo" value="${esc(d.to)}">
    <label class="lbl" for="plPlace">${L.planPlaceLbl}</label>
    <input type="text" id="plPlace" maxlength="40" autocomplete="off" placeholder="${esc(L.planPlacePh)}" value="${esc(d.place)}">
    <div id="plSpot">${d.spot
      ? `<b class="spotstate set">✓ ${esc(L.planSpotSet)}</b><div class="spotbtns"><button class="btn" type="button" data-act="planSpot">${esc(L.planSpotChange)}</button><button class="btn" type="button" data-act="planSpotClear">${esc(L.planSpotClear)}</button></div>`
      : `<button class="btn outline wide" type="button" data-act="planSpot">${esc(L.planSpotBtn)}</button><div class="hint">${esc(L.planSpotHint)}</div>`}</div>
    <label class="lbl">${L.audLbl}</label><div id="audBox">${audienceHTML()}</div>
    <div class="row plan-reshare"><div><b>${esc(L.planReshare)}</b><p>${esc(L.planReshareHint)}</p></div><button class="sw" type="button" role="switch" aria-checked="${d.reshare}" aria-label="${esc(L.planReshare)}" data-act="toggleReshare"></button></div>
    <div class="planfoot"><div class="hint">${L.planHint}</div><button class="btn primary wide" type="button" data-act="savePlan">${L.planSave}</button></div>`);
  syncPlanChips();
  if (back) $("plSpot").scrollIntoView({block: "center"});
}
function capturePlanDraft() {
  Object.assign(state.planDraft, {title: $("plTitle").value, day: $("plDay").value, from: $("plFrom").value, to: $("plTo").value,
    place: $("plPlace").value, aud: state.audDraft, reshare: state.planReshare});
}
/* The day and start chips show which values the form holds. */
function syncPlanChips() {
  if (state.sheet !== "plan") return;
  const day = $("plDay").value, from = $("plFrom").value;
  document.querySelectorAll("#sheet [data-td]").forEach(b => b.setAttribute("aria-pressed", String(day === dayAt(Number(b.dataset.td)))));
  document.querySelectorAll("#sheet [data-tm]").forEach(b => b.setAttribute("aria-pressed", String(from === b.dataset.tm)));
}
document.addEventListener("input", e => { if (e.target.id === "plDay" || e.target.id === "plFrom") syncPlanChips(); });
function savePlan() {
  const L = T[state.lang];
  const title = $("plTitle").value.trim().slice(0, 40);
  const day = $("plDay").value, from = $("plFrom").value, to = $("plTo").value || null;
  const place = $("plPlace").value.trim().slice(0, 40) || null;
  if (!title) return toast(L.planNeedTitle);
  if (!day || !from) return toast(L.planNeedTime);
  if (to && to <= from) return toast(L.planBadEnd);
  const aud = audCheck();
  if (!aud) return;
  const p = {title, day, from, to, place};
  if (state.planDraft.spot) p.spot = state.planDraft.spot;   // left out when the place is not marked on the map
  if (planEnd(p) <= now()) return toast(L.planPast);
  if (!addPlan(p, aud, state.planReshare)) return toast(L.planLimit(PLAN_LIMIT));
  closeSheet();
  toast(L.planSaved, true);
  renderAll();
}
/* An open Friends or friend sheet shows live data, so redraw it when that data changes. The code box is left
   alone while someone types in it, and a friend who is no longer there closes the sheet. */
function refreshOpenSheet() {
  if (state.sheet === "inbox") return openInbox();
  if (state.sheet === "planview" && state.planSel) return openPlan(state.planSel.id, state.planSel.owner);
  if (state.sheet === "friends") {
    const code = $("codeIn");
    if (code && !code.value && document.activeElement !== code) openFriends();
  } else if (state.sheet === "friend" && state.sel) {
    if (document.activeElement && document.activeElement.id === "groupIn") return;   // do not redraw while a group name is typed
    if (state.people[state.sel]) openFriend(state.sel); else closeSheet();
  }
}

function toast(msg, ok) {
  const el = document.createElement("div");
  el.className = "toast" + (ok ? " ok" : "");
  el.textContent = msg;
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 3200);
}
function gate(msg) { $("gateText").textContent = msg; $("gate").hidden = false; }
function hideGate() { $("gate").hidden = true; }

function openSheet(kind, html) {
  state.sheet = kind;
  $("sheet").innerHTML = `<div class="grab"></div>` + html;
  $("sheet").classList.add("open");
  $("scrim").classList.add("open");
}
function closeSheet() {
  if (state.sheet === "planview" && state.planArm) { state.planArm = null; renderPanel(); }   // an unconfirmed removal is dropped
  state.sheet = null; state.sel = null; state.wipeArmed = false; disarm();
  $("sheet").classList.remove("open");
  $("scrim").classList.remove("open");
  renderMap();
}
const pickedColor = () => { const b = document.querySelector("#sheet .pick[aria-pressed='true']"); return b ? b.dataset.color : PALETTE[1]; };
const colorPicks = cur => `<div class="picks">${PALETTE.map(c => `<button type="button" class="pick" data-color="${c}" aria-pressed="${c === cur}" style="background:${c}" aria-label="${c}"></button>`).join("")}</div>`;
function captureDraft() {
  const n = $("obName");
  if (n) state.draft.name = n.value;
  state.draft.color = pickedColor();
}

/* Reporting and blocking. The "more" button stands next to anyone who can reach us: in requests, messages and plans. */
const moreBtn = id => `<button class="more-btn" type="button" data-act="safety" data-id="${esc(id)}" aria-label="${esc(T[state.lang].safetyMore)}">⋯</button>`;
function openSafety(id) {
  const L = T[state.lang], blocked = isBlocked(id), p = blocked ? {} : (state.people[id] || state.others[id] || {});
  openSheet("safety", `<div class="head">${avatar("av", p)}<div><h2>${esc(nameOf(id))}</h2></div></div>
    <button class="btn wide" type="button" data-act="report" data-id="${esc(id)}">${esc(L.report)}</button>
    ${blocked ? `<button class="btn wide" type="button" data-act="unblock" data-id="${esc(id)}">${esc(L.unblock)}</button>` : `<button class="btn wide danger" type="button" data-act="block" data-ask="${esc(L.blockAsk)}" data-id="${esc(id)}">${esc(L.block)}</button><div class="hint">${esc(L.blockHint)}</div>`}`);
}
function openReport(id) {
  const L = T[state.lang], blocked = isBlocked(id);
  state.report = {id, name: (blocked ? String(state.blocks[id].name || "") : knownName(id)).slice(0, 16), reason: null, block: !blocked};
  openSheet("report", `<h2 class="ptitle">${esc(L.reportTitle(state.report.name))}</h2>
    <label class="lbl">${esc(L.reportWhy)}</label>
    <div class="gchips" id="repReasons">${REPORT_REASONS.map(k => `<button type="button" data-act="repReason" data-reason="${k}" aria-pressed="false">${esc(L.repReasons[k])}</button>`).join("")}</div>
    <label class="lbl" for="repText">${esc(L.reportText)}</label>
    <textarea id="repText" rows="3" maxlength="${REPORT_MAX}" placeholder="${esc(L.reportPh)}"></textarea>
    ${blocked ? "" : `<div class="row"><div><b>${esc(L.reportBlock)}</b></div><button class="sw" type="button" role="switch" aria-checked="true" aria-label="${esc(L.reportBlock)}" data-act="repBlock"></button></div>`}
    <div class="hint">${esc(L.reportHint)}</div><div class="hint"><b>${esc(L.reportDanger)}</b></div>
    <button class="btn primary wide" type="button" data-act="sendReport">${esc(L.reportSend)}</button>`);
  $("sheet").scrollTop = 0;
}
function blockListHTML() {
  const L = T[state.lang], ids = Object.keys(state.blocks);
  return `<div id="blockList">${ids.length ? `<label class="lbl">${esc(L.blockedLbl)}</label>` + ids.map(id => `<div class="row"><div><b>${esc(state.blocks[id].name || L.unknown)}</b></div><button class="btn small" type="button" data-act="unblock" data-id="${esc(id)}">${esc(L.unblock)}</button></div>`).join("") : ""}</div>`;
}

/* The profile picture with its buttons, in the profile and on the page where a new person creates one. */
const photoOwner = () => state.sheet === "onboard" || !me() ? state.draft : me();
function photoRow(p) {
  const L = T[state.lang], has = !!safePhoto(p.photo);
  return `<div class="photorow" id="photoRow">${avatar("av", p)}<div><div class="photobtns"><button class="btn small" type="button" data-act="photoPick">${esc(has ? L.photoChange : L.photoPick)}</button>${has ? `<button class="btn small" type="button" data-act="photoDrop">${esc(L.photoDrop)}</button>` : ""}</div><div class="hint">${esc(L.photoHint)}</div></div></div>`;
}
/* Only this row is redrawn, so a name being typed stays. */
function redrawPhoto() { if ($("photoRow")) $("photoRow").outerHTML = photoRow(photoOwner()); }
function setPhoto(photo) {
  if (me()) savePhoto(photo); else state.draft.photo = photo;   // before the profile exists it waits in the draft
  redrawPhoto();
}
const photoInput = document.createElement("input");
photoInput.type = "file"; photoInput.accept = "image/*"; photoInput.hidden = true; photoInput.id = "photoIn";
document.body.appendChild(photoInput);
photoInput.addEventListener("change", async () => {
  const file = photoInput.files[0];
  photoInput.value = "";   // so the same file can be chosen again
  if (!file) return;
  let photo;
  try { photo = await readPhoto(file); } catch (e) { return toast(T[state.lang].photoBad); }
  setPhoto(photo);
});

/* The language choice, shown in the profile and first thing on the page where a new person creates one. */
const langPicks = style => `<div class="seg" role="group" aria-label="${esc(T[state.lang].langLbl)}"${style ? ` style="${style}"` : ""}>${LANGS.map(l => `<button type="button" lang="${l}" aria-pressed="${state.lang === l}" data-act="setLang" data-lang="${l}">${LANG_NAMES[l]}</button>`).join("")}</div>`;

function openOnboard() {
  const L = T[state.lang], d = state.draft;
  openSheet("onboard", `${langPicks("margin-bottom:14px")}<h2>${L.obTitle}</h2><div class="sub">${L.obSub}</div>
    <label class="lbl">${L.photoLbl}</label>${photoRow(d)}
    <label class="lbl" for="obName">${L.nameLbl}</label>
    <input type="text" id="obName" maxlength="16" autocomplete="off" placeholder="${esc(L.namePh)}" value="${esc(d.name)}">
    <label class="lbl">${L.spotLbl}</label>
    <b class="spotstate${d.spot ? " set" : ""}">${d.spot ? "✓ " + L.spotSet : L.spotNone}</b>
    <div class="spotbtns"><button class="btn" type="button" data-act="gps">${L.gpsBtn}</button><button class="btn" type="button" data-act="pickSpot">${L.spotPick}</button></div>
    ${d.spot ? "" : `<div class="hint">${L.spotHint}</div>`}
    <label class="lbl">${L.colorLbl}</label>${colorPicks(d.color)}
    <button class="btn primary wide" type="button" data-act="create">${L.createBtn}</button>
    <div class="demo-tag">${L.privacy}</div>`);
}

function openFriend(id) {
  const L = T[state.lang], f = state.people[id], m = me();
  if (!f) return;
  state.sel = id;
  renderMap();
  const d = (m && m.spot && f.spot) ? distM(m.spot, f.spot) : null;
  const sub = [isMutual(id) ? L.mutual : L.pending, d === null ? "" : `${fmtDist(d)} · ${walkMin(d)} min ${L.walk}`].filter(Boolean).join(" · ");
  const left = Math.max(1, Math.ceil((f.noteAt + NOTE_TTL - now()) / HOUR));
  const shows = f.sharing === true && hasFresh(f);   // a hidden location shows no note
  const note = shows
    ? `<div class="post-card"><div class="note">${safeMood(f.mood) ? `<span class="tag">${MOODS[f.mood]} ${L.moods[f.mood]}</span> ` : ""}${isFree(f) ? `<span class="tag free">${L.free}</span>` : ""}${f.note ? `<span style="display:block;margin-top:8px">${esc(f.note)}</span>` : ""}</div><div class="meta"><span>${L.ago(Math.max(1, Math.round((now() - f.noteAt) / 60000)))}</span><span>${L.noteLeft(left)}</span></div></div>`
    : "";
  const mutual = isMutual(id), joined = joinedFree(id);
  // Each kind of option gets a section under its own divider: meeting up first, groups after, removing as a plain link at the end.
  const section = (label, body) => `<section class="fsec">${label ? `<label class="lbl">${label}</label>` : ""}${body}</section>`;
  const joinBtn = mutual && isFree(f)
    ? `<button class="btn primary wide" type="button" data-act="joinFree" data-id="${esc(id)}" aria-pressed="${joined}">${joined ? L.freeJoined : L.freeJoin}</button>`
    : "";
  const msgBtn = mutual && joined
    ? `<button class="btn outline wide" type="button" data-act="writeMsg" data-id="${esc(id)}">${L.msgWrite}</button>`
    : "";
  const meetSec = joinBtn || msgBtn ? section("", `${joinBtn}${msgBtn}`) : "";
  const actionsSec = mutual
    ? section(L.actionsLbl, `<div class="actions2"><button class="btn outline${state.route === id ? " on" : ""}" type="button" data-act="route" data-id="${esc(id)}">${state.route === id ? L.stopRoute : L.go}</button><button class="btn" type="button" data-act="meet" data-id="${esc(id)}">${L.meet}</button></div>`)
    : "";
  // Unread messages from this friend wait here; "Okundu" marks them read, "Yanıtla" answers the newest one.
  const inbox = unreadFrom(id), last = inbox[inbox.length - 1];
  const msgCard = last
    ? `<div class="post-card"><div class="note"><span class="tag">${L.msgNew}</span>${inbox.map(x => `<span style="display:block;margin-top:8px;overflow-wrap:anywhere">${esc(x.text)}</span>`).join("")}</div><div class="meta"><span>${L.ago(Math.max(1, Math.round((now() - last.at) / 60000)))}</span><span style="display:flex;gap:6px">${isMutual(id) ? `<button class="btn small" type="button" data-act="replyOpen" data-id="${esc(last.id)}">${L.replyBtn}</button>` : ""}<button class="btn small" type="button" data-act="readMsg" data-id="${esc(id)}">${L.msgRead}</button></span></div></div>`
    : "";
  // Friend group: the group names as chips, "no group", and a field for a new name. Only for people we have added.
  const gList = groupsOf(id);
  const groupSec = linkedTo(m, id)
    ? section(L.groupLbl, `<div class="gchips">${groupNames().map(g => `<button type="button" data-act="toggleGroup" data-id="${esc(id)}" data-name="${esc(g)}" aria-pressed="${gList.includes(g)}">${esc(g)}</button>`).join("")}<button type="button" data-act="clearGroups" data-id="${esc(id)}" aria-pressed="${!gList.length}">${L.noGroup}</button></div><div class="hint">${esc(L.groupHint)}</div><form class="send" id="groupForm" data-id="${esc(id)}"><input type="text" id="groupIn" maxlength="16" autocomplete="off" placeholder="${esc(L.groupPh)}"><button class="btn small" type="submit">${L.groupAdd}</button></form>`)
    : "";
  const removeRow = `<div class="kickrow"><button class="kick" type="button" data-act="remove" data-ask="${esc(L.removeAsk)}" data-id="${esc(id)}">${L.remove}</button><button class="kick" type="button" data-act="block" data-ask="${esc(L.blockAsk)}" data-id="${esc(id)}">${esc(L.block)}</button><button class="kick" type="button" data-act="report" data-id="${esc(id)}">${esc(L.report)}</button></div>`;
  openSheet("friend",`<div class="head${isFree(f) ? " free" : ""}">${avatar("av", f)}<div><h2>${esc(f.name || L.unknown)}</h2><div class="sub">${esc(sub)}</div></div></div>${msgCard}${note}${meetSec}${actionsSec}${groupSec}${removeRow}`);
}

/* The message sheet, open only after "Tulen" on this friend. sendMessage in data.js writes the message. */
function openMessage(id) {
  const L = T[state.lang];
  if (!isMutual(id) || !joinedFree(id)) return toast(L.msgNeedJoin);
  openSheet("msg", `<h2>${esc(L.msgTo(nameOf(id)))}</h2>
    <label class="lbl" for="msgText">${L.msgLbl}</label>
    <textarea id="msgText" rows="3" maxlength="${MSG_MAX}" placeholder="${esc(L.msgPh)}"></textarea>
    <div class="hint">${L.msgHint}</div>
    <button class="btn primary wide" type="button" data-act="sendMsg" data-id="${esc(id)}">${L.msgSend}</button>`);
  $("msgText").focus();
}

/* The inbox: the messages we received that have not expired, newest first. Each can be marked read, and answered when the
   sender is a mutual friend. */
function openInbox() {
  const L = T[state.lang], list = liveInbox().slice().reverse();
  const row = x => {
    const ago = L.ago(Math.max(1, Math.round((now() - x.at) / 60000)));
    const reply = isMutual(x.from) ? `<button class="btn small" type="button" data-act="replyOpen" data-id="${esc(x.id)}">${L.replyBtn}</button>` : "";
    const read = x.read ? `<span class="tag">${L.msgWasRead}</span>` : `<button class="btn small" type="button" data-act="readOne" data-id="${esc(x.id)}">${L.msgRead}</button>`;
    return `<div class="row"><div><b>${esc(nameOf(x.from))}${x.re ? ` · ${esc(L.replyTag)}` : ""}</b><p>${esc(x.text)}</p><p>${esc(ago)}${x.read ? "" : ` · ${esc(L.msgNew)}`}</p></div><div style="display:flex;gap:6px;flex:none;align-items:center">${reply}${read}${moreBtn(x.from)}</div></div>`;
  };
  // Messages we sent: under each, whether the friend has read it yet. The section is left out when we have sent nothing.
  const sent = liveSent().slice().reverse();
  const sentRow = x => {
    const ago = L.ago(Math.max(1, Math.round((now() - x.at) / 60000)));
    const seen = x.read ? `<span class="tag">${esc(L.sentSeen)}</span>` : esc(L.sentNotSeen);
    return `<div class="row"><div><b>${esc(L.sentTo(nameOf(x.to)))}${x.re ? ` · ${esc(L.replyTag)}` : ""}</b><p>${esc(x.text)}</p><p>${esc(ago)} · ${seen}</p></div></div>`;
  };
  const received = list.length ? list.map(row).join("") : (sent.length ? "" : `<p class="hint">${esc(L.inboxNone)}</p>`);
  const sentHtml = sent.length ? `<label class="lbl">${esc(L.sentTitle)}</label>` + sent.map(sentRow).join("") : "";
  openSheet("inbox", `<h2>${esc(L.inboxTitle)}</h2>` + received + sentHtml);
}
/* Reply to one received message; the quoted text is that message. */
function openReply(mid) {
  const L = T[state.lang], x = state.inbox[mid];
  if (!x || x.at + MSG_TTL <= now()) return;
  if (!isMutual(x.from)) return toast(L.msgNeedMutual);
  openSheet("reply", `<h2>${esc(L.replyTo(nameOf(x.from)))}</h2>
    <div class="post-card"><div class="note">${esc(x.text)}</div></div>
    <label class="lbl" for="replyText">${L.msgLbl}</label>
    <textarea id="replyText" rows="3" maxlength="${MSG_MAX}" placeholder="${esc(L.msgPh)}"></textarea>
    <div class="hint">${L.msgHint}</div>
    <button class="btn primary wide" type="button" data-act="sendReply" data-id="${esc(mid)}">${L.msgSend}</button>`);
  $("replyText").focus();
}

/* The feedback sheet: a text box for what is missing or would be good. sendFeedback in data.js stores it. */
function openFeedback() {
  const L = T[state.lang];
  openSheet("feedback", `<h2>${esc(L.feedbackTitle)}</h2>
    <div class="hint" style="margin:0 0 10px">${esc(L.feedbackHint)}</div>
    <textarea id="fbText" rows="5" maxlength="${FEEDBACK_MAX}" placeholder="${esc(L.feedbackPh)}"></textarea>
    <button class="btn primary wide" type="button" data-act="sendFeedback">${L.msgSend}</button>`);
  $("fbText").focus();
}

/* Two taps for anything hard to undo, such as removing a friend or a group: the first tap turns the button into its question
   (data-ask), and a second tap within five seconds is the answer. Only that button changes, so typed text in the sheet stays. */
let armedBtn = null, armTimer = null;
function disarm() {
  clearTimeout(armTimer);
  if (armedBtn && armedBtn.isConnected) armedBtn.textContent = armedBtn.dataset.label;
  armedBtn = null;
}
function armTap(btn) {
  if (armedBtn === btn) return false;
  disarm();
  btn.dataset.label = btn.textContent;
  btn.textContent = btn.dataset.ask;
  armedBtn = btn;
  armTimer = setTimeout(disarm, 5000);
  return true;
}
function openFriends() {
  const L = T[state.lang], m = me();
  // Sharing status is only known for mutual friends; for everyone else it is not readable.
  const row = (id, status, right) => {
    const f = state.people[id] || {};
    const share = typeof f.sharing === "boolean" ? ` · ${f.sharing ? L.sharingOn : L.sharingOff}` : "";
    return `<div class="row"><div><b>${esc(f.name || L.unknown)}</b><p>${esc(status + share)}</p></div>${right}</div>`;
  };
  const inc = incomingIds(), ids = friendIds(m);
  openSheet("friends", `<h2>${L.friends}</h2>
    <label class="lbl">${L.yourCode}</label><div class="codebox">${esc(m ? m.code : "–")}</div>
    <div class="hint">${L.codeHint}</div>
    <div class="sharerow"><button class="btn small" type="button" data-act="shareInvite">${L.shareLink}</button></div>
    <label class="lbl" for="codeIn">${L.addLbl}</label>
    <form class="send" id="addForm"><input type="text" id="codeIn" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="ABC123"><button class="btn primary" type="submit">${L.addBtn}</button></form>
    ${inc.length ? `<label class="lbl">${L.incoming}</label>${inc.map(id => row(id, L.incoming, `<button class="btn primary small" type="button" data-act="accept" data-id="${esc(id)}">${L.addBack}</button>${moreBtn(id)}`)).join("")}` : ""}
    <label class="lbl">${L.friendList}</label>
    ${ids.length ? ids.map(id => row(id, isMutual(id) ? L.mutual : L.pending, `<button class="btn small danger" type="button" data-act="remove" data-ask="${esc(L.removeAsk)}" data-id="${esc(id)}">${L.remove}</button>`)).join("") : `<p class="hint">${L.noFriends}</p>`}`);
}

function openNote() {
  const L = T[state.lang], m = me() || {}, cur = safeMood(m.mood) || "kahve";
  const can = !!m.sharing;
  // A live note opens with its own audience; otherwise a new note starts as "everyone".
  state.audDraft = audDraftFrom(hasFresh(m) && state.notes[state.myId] ? state.notes[state.myId].aud : null);
  openSheet("note",`<h2>${L.newNote}</h2>
    ${can ? "" : `<div class="hint">${L.needShare}</div>`}
    <label class="lbl">${L.mood}</label>
    <div class="moods" id="moodPick">${Object.keys(MOODS).map(k => `<button type="button" data-m="${k}" aria-pressed="${k === cur}">${MOODS[k]} ${L.moods[k]}</button>`).join("")}</div>
    <label class="lbl" for="noteText">${L.noteLbl}</label>
    <textarea id="noteText" rows="3" maxlength="80" placeholder="${esc(L.notePh)}"${can ? "" : " disabled"}>${esc(m.note || "")}</textarea>
    <div class="hint">${L.noteHint}</div>
    ${can ? `<label class="lbl">${L.audLbl}</label><div id="audBox">${audienceHTML()}</div>` : ""}
    ${can ? `<button class="btn primary wide" type="button" data-act="publish">${L.publish}</button>` : ""}
    ${m.note || m.mood ? `<button class="btn wide" type="button" data-act="clearNote">${L.clearNote}</button>` : ""}`);
}

function openMe() {
  const L = T[state.lang], m = me();
  if (!m) return openOnboard();
  const on = !!m.sharing;
  openSheet("me", `<h2>${L.profile}</h2>
    <label class="lbl">${L.photoLbl}</label>${photoRow(m)}
    <label class="lbl" for="meName">${L.nameLbl}</label>
    <input type="text" id="meName" maxlength="16" autocomplete="off" value="${esc(m.name || "")}">
    <label class="lbl">${L.colorLbl}</label>${colorPicks(safeColor(m.color))}
    <button class="btn primary wide" type="button" data-act="saveProfile">${L.save}</button>
    <div class="row"><div><b>${on ? L.shareOn : L.shareOff}</b><p>${on ? L.shareSubOn : L.shareSubOff}</p></div><button class="sw" type="button" role="switch" aria-checked="${on}" aria-label="${esc(L.shareOn)}" data-act="toggleShare"></button></div>
    <button class="btn wide" type="button" data-act="changeSpot">${L.changeSpot}</button>
    <label class="lbl">${L.yourCode}</label><div class="codebox">${esc(m.code || "")}</div>
    <label class="lbl">${L.langLbl}</label>${langPicks()}
    <label class="lbl">${L.themeLbl}</label><div class="seg">${[["system", L.themeSystem], ["light", L.themeLight], ["dark", L.themeDark]].map(([k, l]) => `<button type="button" aria-pressed="${themePref() === k}" data-act="setTheme" data-theme="${k}">${l}</button>`).join("")}</div>
    ${notifyRowHTML()}
    <label class="lbl">${L.groupsTitle}</label>${groupRows(m)}
    ${blockListHTML()}
    <div class="demo-tag">${L.privacy}</div>
    <button class="btn wide" type="button" data-act="feedbackOpen">${L.feedbackBtn}</button>
    <button class="btn wide danger" type="button" data-act="wipe">${state.wipeArmed ? L.wipeAsk : L.wipe}</button>`);
}

function openPoints() {
  const L = T[state.lang], m = me();
  const log = m && Array.isArray(m.meets) ? m.meets.slice(-20).reverse() : [];
  openSheet("points", `<h2>${L.pointsTitle}</h2><div class="sub">${L.pointsSub}</div>
    <div class="bigrow"><div class="big">${pointsOf(m)}</div><span class="unit">${L.pts}</span></div>
    <ul class="rules">${L.rules.map(([a, b]) => `<li><span>${esc(a)}</span><b${b === "0" ? ' class="none"' : ""}>${esc(b)}</b></li>`).join("")}</ul>
    <div class="hint" style="margin-top:10px">${L.rulesNote}</div>
    <label class="lbl">${L.history}</label>
    <div class="log">${log.length ? log.map(x => `<div class="row"><div><b>${esc(nameOf(x.with))}</b><p>${new Date(x.at).toLocaleDateString(LOCALES[state.lang])}</p></div><b class="gain">+${MEET_POINTS}</b></div>`).join("") : `<p class="hint">${L.noMeets}</p>`}</div>`);
}

function setLang(l) {
  state.lang = l;
  try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* storage may be blocked */ }
  const sheet = state.sheet, typedName = $("meName") ? $("meName").value : null;
  if (sheet === "onboard") { captureDraft(); renderAll(); return openOnboard(); }   // the name, colour and place chosen so far stay
  if (sheet && sheet !== "me") closeSheet();
  renderAll();
  if (sheet === "me") { openMe(); if (typedName !== null) $("meName").value = typedName; }
}
/* The profile's group list: each group with its member count and a delete button that takes two taps. */
function groupRows(m) {
  const L = T[state.lang];
  const names = groupNames();
  if (!names.length) return `<p class="hint">${esc(L.noGroups)}</p>`;
  return names.map(g => {
    const n = friendIds(m).filter(id => inGroup(id, g)).length;
    return `<div class="row"><div><b>${esc(g)}</b><p>${esc(L.listCount(n))}</p></div><button class="btn small danger" type="button" data-act="delGroup" data-name="${esc(g)}" data-ask="${esc(L.removeAsk)}">${esc(L.remove)}</button></div>`;
  }).join("");
}
/* The colour theme: the device's setting (system), or light or dark for this browser only. */
function themePref() {
  try { const t = localStorage.getItem(THEME_KEY); return t === "light" || t === "dark" ? t : "system"; } catch (e) { return "system"; }
}
function applyTheme(v) {
  if (v === "light" || v === "dark") document.documentElement.dataset.theme = v;
  else delete document.documentElement.dataset.theme;
}
function setTheme(t) {
  const v = t === "light" || t === "dark" ? t : "system";
  try { localStorage.setItem(THEME_KEY, v); } catch (e) { /* storage may be blocked */ }
  applyTheme(v);
  document.querySelectorAll('[data-act="setTheme"]').forEach(b => b.setAttribute("aria-pressed", String(b.dataset.theme === v)));
}
/* An invite code from a link, taken once. */
function takeInvite() {
  try {
    const c = localStorage.getItem(INVITE_KEY);
    localStorage.removeItem(INVITE_KEY);
    return /^[A-Z0-9]{6}$/.test(c || "") ? c : null;
  } catch (e) { return null; }
}
function inviteLink() {
  const u = new URL(location.href);
  u.search = ""; u.hash = "";
  u.searchParams.set("add", me().code);
  return u.toString();
}
/* Shares the invite link with the phone's share sheet, or copies it where there is none. */
async function shareInvite() {
  const L = T[state.lang], url = inviteLink();
  if (navigator.share) {
    try { await navigator.share({title: "Pulse", text: L.inviteText, url}); return; }
    catch (e) { if (e && e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(url); toast(L.linkCopied, true); }
  catch (e) { toast(url, true); }
}

/* Taps and buttons: one delegated handler. */
document.addEventListener("click", e => {
  if (performance.now() < suppressUntil) return;
  const el = e.target.closest("[data-act],[data-c],[data-g],[data-m],[data-color],[data-v],[data-open],[data-tm],[data-td],[data-aud],[data-audp],[data-audg],[data-shr],.pin,#shareBtn,#freeBtn,#postBtn,#meBtn,#ptsBtn,#friendsBtn,#inboxBtn,#gpsBtn,#placeCancel,#scrim,#zin,#zout");
  if (!el) return;
  if (el.id === "scrim") return closeSheet();
  if (el.id === "zin") return zoomAt(1.25, V.vw / 2, V.vh / 2);
  if (el.id === "zout") return zoomAt(1 / 1.25, V.vw / 2, V.vh / 2);
  if (el.id === "meBtn") return openMe();
  if (el.id === "ptsBtn") return openPoints();
  if (el.id === "friendsBtn") return me() ? openFriends() : openOnboard();
  if (el.id === "inboxBtn") return me() ? openInbox() : openOnboard();
  if (el.id === "postBtn") return me() ? openNote() : openOnboard();
  if (el.id === "shareBtn") return toggleShare();
  if (el.id === "freeBtn") return toggleFree();
  if (el.id === "gpsBtn") return useGps(state.placing);
  if (el.id === "placeCancel") return cancelPlacing();
  if (el.dataset.c) { state.filter = el.dataset.c; return renderAll(); }
  if (el.dataset.g) { state.filter = "g:" + el.dataset.g; return renderAll(); }
  if (el.dataset.v) return setView(el.dataset.v);
  if (el.dataset.open) return openFriend(el.dataset.open);
  if (el.dataset.tm) { $("plFrom").value = el.dataset.tm; return syncPlanChips(); }
  if (el.dataset.td) { $("plDay").value = dayAt(Number(el.dataset.td)); return syncPlanChips(); }
  if (el.dataset.m) { document.querySelectorAll("#moodPick button").forEach(b => b.setAttribute("aria-pressed", String(b === el))); return; }
  if (el.dataset.aud) return setAudMode(el.dataset.aud);
  if (el.dataset.audp) return toggleAudPerson(el.dataset.audp);
  if (el.dataset.audg) return toggleAudGroup(el.dataset.audg);
  if (el.dataset.shr) {
    const i = state.shareSel.indexOf(el.dataset.shr);
    if (i < 0) state.shareSel.push(el.dataset.shr); else state.shareSel.splice(i, 1);
    el.setAttribute("aria-pressed", String(i < 0));
    return;
  }
  if (el.dataset.color) { document.querySelectorAll("#sheet .pick").forEach(b => b.setAttribute("aria-pressed", String(b === el))); return; }
  if (el.classList.contains("bizpin")) return openBiz(el.dataset.id);
  if (el.classList.contains("planpin")) return state.planPin && openPlan(state.planPin.id, state.planPin.owner);
  if (el.classList.contains("pin")) return el.dataset.id === "me" ? openMe() : openFriend(el.dataset.id);
  const id = el.dataset.id;
  switch (el.dataset.act) {
    case "gps": captureDraft(); return useGps("onboard");
    case "pickSpot": captureDraft(); return startPlacing("onboard");
    case "create": {
      captureDraft();
      const name = state.draft.name.trim();
      if (!name) return toast(T[state.lang].nameNeeded);
      createProfile(name, state.draft.color, state.draft.spot, state.draft.photo);
      state.draft = {name: "", color: PALETTE[1], spot: null};
      return;
    }
    case "photoPick": if (state.sheet === "onboard") captureDraft(); return photoInput.click();
    case "photoDrop": if (state.sheet === "onboard") captureDraft(); return setPhoto(null);
    case "route": state.route = state.route === id ? null : id; renderMap(); return openFriend(id);
    case "meet": return logMeet(id);
    case "joinFree": return toggleJoinFree(id);
    case "writeMsg": return openMessage(id);
    case "sendMsg": { const box = $("msgText"); return sendMessage(id, box ? box.value : ""); }
    case "readMsg": return readMessages(id);
    case "readOne": return readMessage(id);
    case "feedbackOpen": return openFeedback();
    case "sendFeedback": { const box = $("fbText"); return sendFeedback(box ? box.value : ""); }
    case "replyOpen": return openReply(id);
    case "sendReply": { const box = $("replyText"), x = state.inbox[id]; return x && sendReply(x.from, id, box ? box.value : ""); }
    case "toggleGroup": return toggleGroup(id, el.dataset.name);
    case "clearGroups": return clearGroups(id);
    case "remove": if (armTap(el)) return; disarm(); removeFriend(id); return state.sheet === "friend" ? closeSheet() : openFriends();
    case "safety": return openSafety(id);
    case "block": if (armTap(el)) return; disarm(); blockPerson(id); return closeSheet();
    case "unblock": unblockPerson(id); return state.sheet === "safety" ? closeSheet() : undefined;
    case "report": return openReport(id);
    case "repReason":
      state.report.reason = el.dataset.reason;
      return document.querySelectorAll("#repReasons button").forEach(b => b.setAttribute("aria-pressed", String(b === el)));
    case "repBlock":
      state.report.block = !state.report.block;
      return el.setAttribute("aria-checked", String(state.report.block));
    case "sendReport": {
      if (!state.report.reason) return toast(T[state.lang].reportNeed);
      const r = state.report;
      el.disabled = true;   // one tap, one report
      setTimeout(() => { el.disabled = false; }, 3000);
      return sendReport(r, $("repText").value);
    }
    case "delGroup": if (armTap(el)) return; disarm(); return deleteGroup(el.dataset.name);
    case "setLang": return setLang(el.dataset.lang);
    case "setTheme": return setTheme(el.dataset.theme);
    case "shareInvite": return shareInvite();
    case "openFriends": return openFriends();
    case "accept": befriend(id); toast(T[state.lang].nowMutual(nameOf(id)), true); return state.sheet === "friends" ? openFriends() : undefined;
    case "publish": {
      const L = T[state.lang], m = me(), pick = document.querySelector("#moodPick [aria-pressed='true']");
      if (!m || !m.sharing) return toast(L.needShare);
      const aud = audCheck();
      if (!aud) return;
      publishNote($("noteText").value, pick ? pick.dataset.m : null, aud);
      return closeSheet();
    }
    case "clearNote": clearNote(); return closeSheet();
    case "saveProfile": return saveProfile($("meName").value, pickedColor());
    case "toggleShare": toggleShare(); return (state.sheet === "me" && !state.placing) ? openMe() : undefined;
    case "changeSpot": return startPlacing("spot");
    case "newPlan": return openPlanForm();
    case "openPlan": return openPlan(id, el.dataset.owner);
    case "planMap": return showPlanOnMap(id, el.dataset.owner);
    case "planPinClose": state.planPin = null; return renderAll();
    case "planSpot":
      capturePlanDraft();
      if (state.planDraft.spot) centreOn(state.planDraft.spot);
      return startPlacing("plan");
    case "planSpotClear": capturePlanDraft(); state.planDraft.spot = null; return openPlanForm(state.planDraft);
    case "toggleReshare": {
      state.planReshare = !state.planReshare;
      el.setAttribute("aria-checked", String(state.planReshare));
      return;
    }
    case "notifyOn": return requestNotifyPermission();
    case "sharePlan": return openSharePlan(id, el.dataset.owner);
    case "sharePlanNow": {
      const x = planList().find(p => p.id === id && p.owner === el.dataset.owner);
      if (!x) return;
      if (!state.shareSel.length) return toast(T[state.lang].planShareNone);
      sharePlan(x, state.shareSel);
      return closeSheet();
    }
    case "savePlan": return savePlan();
    case "delPlan":
      if (state.planArm !== id) {
        state.planArm = id;
        setTimeout(() => { if (state.planArm === id) { state.planArm = null; renderAll(); } }, 4000);
        return renderAll();
      }
      state.planArm = null;
      return removePlan(id);
    case "going": return toggleGoing(id, el.dataset.owner, Number(el.dataset.end));
    case "decline": return openDecline(id, el.dataset.owner);
    case "sendDecline": { const d = state.decline; declinePlan(d.id, d.owner, $("cantText").value); return leaveDecline(d); }
    case "undoDecline": { const d = state.decline; undoDecline(d.id, d.owner); return leaveDecline(d); }
    case "wipe":
      if (!state.wipeArmed) { state.wipeArmed = true; return openMe(); }
      return wipeMe();
    default: return;
  }
});

document.addEventListener("submit", e => {
  if (e.target.id === "groupForm") {
    e.preventDefault();
    const box = $("groupIn"), name = box ? box.value.trim().slice(0, 16) : "";
    if (box) box.blur();   // so the sheet may redraw with the new group
    if (name) addGroup(e.target.dataset.id, name);
    return;
  }
  if (e.target.id !== "addForm") return;
  e.preventDefault();
  addByCode($("codeIn").value).then(openFriends);
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && state.sheet) closeSheet(); });
window.addEventListener("resize", renderMap);

/* Start: language from this browser's storage, then sign-in and the live data. */
try { const saved = localStorage.getItem(LANG_KEY); if (LANGS.includes(saved)) state.lang = saved; } catch (e) { /* blocked */ }
try { applyTheme(localStorage.getItem(THEME_KEY)); } catch (e) { /* blocked */ }
/* A link from a friend (?add=CODE) keeps its code until the profile exists; then the friends sheet fills it in. */
try {
  const u = new URL(location.href), c = (u.searchParams.get("add") || "").toUpperCase();
  if (u.searchParams.has("add")) { u.searchParams.delete("add"); history.replaceState(null, "", u.pathname + u.search + u.hash); }
  if (/^[A-Z0-9]{6}$/.test(c)) localStorage.setItem(INVITE_KEY, c);
} catch (e) { /* blocked */ }
renderAll();
boot();
