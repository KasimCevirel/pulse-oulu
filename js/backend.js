/* Pulse web: the only file that talks to Firebase. Anonymous sign-in plus Firestore reads and writes.
   Everything else uses the Backend object below. */
const Backend = (() => {
  const cfg = window.PULSE_FIREBASE || {};
  let auth = null, store = null;

  function init() {
    if (store) return;
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    store = firebase.firestore();
  }
  // Firestore refuses undefined values; a JSON round trip drops them.
  const plain = d => JSON.parse(JSON.stringify(d));

  return {
    configured() {
      return !!cfg.projectId && !!cfg.apiKey && !String(cfg.apiKey).startsWith("PASTE");
    },

    // Resolves to this browser's user id. The first visit creates an anonymous account kept in this browser.
    async signIn() {
      init();
      const current = await new Promise(resolve => {
        let off = null;
        off = auth.onAuthStateChanged(u => { if (off) off(); resolve(u); });
      });
      const user = current || (await auth.signInAnonymously()).user;
      return user.uid;
    },

    // next receives {exists, data, fromCache}; fail receives the Firebase error (code "permission-denied" when the rules say no).
    watchDoc(path, next, fail) {
      init();
      return store.doc(path).onSnapshot(
        s => next({exists: s.exists, data: s.exists ? s.data() : null, fromCache: s.metadata.fromCache}),
        fail
      );
    },

    // next receives [{id, data}] for every document where field == value.
    watchQuery(path, field, value, next, fail) {
      init();
      return store.collection(path).where(field, "==", value).onSnapshot(
        q => next(q.docs.map(d => ({id: d.id, data: d.data()}))),
        fail
      );
    },

    async getDoc(path) {
      init();
      const s = await store.doc(path).get();
      return s.exists ? s.data() : null;
    },

    // ops: {op: "set", path, data} or {op: "del", path}. The batch either applies completely or not at all.
    commit(ops) {
      init();
      const batch = store.batch();
      for (const o of ops) {
        const ref = store.doc(o.path);
        if (o.op === "del") batch.delete(ref); else batch.set(ref, plain(o.data));
      }
      return batch.commit();
    }
  };
})();
