/* Pulse notices while the app is closed or in the background. The browser runs this file on its own. It reads the same
   Firebase settings as the app (js/config.js). The notice function sends data only, so this file shows the notice itself. */
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

// js/config.js writes to window. In this worker the global object is self, so window is set only for that file.
self.window = self;
importScripts("js/config.js");
delete self.window;

firebase.initializeApp(self.PULSE_FIREBASE);

// With a Pulse window open and visible, that page shows the notice itself, so this file stays quiet.
firebase.messaging().onBackgroundMessage(async payload => {
  const d = payload.data || {};
  const open = await self.clients.matchAll({type: "window", includeUncontrolled: true});
  if (open.some(c => c.visibilityState === "visible")) return;
  return self.registration.showNotification(d.title || "Pulse", {
    body: d.body || "",
    tag: d.tag || "pulse",       // the same tag as the app's own notice, so one item shows only once
    icon: "img/icon.png"
  });
});

// A tap opens the app, or brings its open window to the front.
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const home = self.registration.scope;
  event.waitUntil(self.clients.matchAll({type: "window", includeUncontrolled: true}).then(list => {
    for (const c of list) if (c.url.startsWith(home) && "focus" in c) return c.focus();
    return self.clients.openWindow(home);
  }));
});
