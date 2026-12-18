/* Firebase web settings. Paste the firebaseConfig object from the Firebase console here
   (Project settings > Your apps > Web app). These values are public by design: access is
   controlled by firebase/firestore.rules, not by hiding this file. */
window.PULSE_FIREBASE = {
  apiKey: "AIzaSyDd1hqrWeqok_46FHcCswE_1BFcY3NQH2g",
  authDomain: "projectpulse-d72db.firebaseapp.com",
  projectId: "projectpulse-d72db",
  storageBucket: "projectpulse-d72db.firebasestorage.app",
  messagingSenderId: "609376093729",
  appId: "1:609376093729:web:a86e59884e6697412d4560"
};

/* Web Push key (public part) for notices while the app is closed: Firebase console > Project settings > Cloud Messaging >
   Web Push certificates. Leave it empty and notices come only while the app is open. */
window.PULSE_VAPID_KEY = "BNVcUYdzofz-kqzavJUDSl3tv3egWKAhGkIfhTMOuyyPVnUV5vlSAERo4zVg4GJFBT8_K9961CnM3NR3nK_GlBY";
