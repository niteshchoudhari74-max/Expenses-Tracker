/* =========================================================
   firebase.js — Ledger
   Firebase Authentication + Firestore cloud sync.

   Fixes in this version:
   - One config constant (FIREBASE_CONFIG) used everywhere.
   - One Firebase app instance shared by Auth and Firestore.
   - Real email/password, Google, password reset, change password
     (with re-authentication) and email verification.
   - No fake success: if Firebase cannot start, `initError` says why
     and every auth call rejects with that reason.
   - Firestore reads use the SERVER (never a stale cache) so local
     data can never silently overwrite newer cloud data.
   - Writes only ever go to  ledgerUsers/{currentUser.uid}.

   NOTE: a Firebase web apiKey is NOT a secret. Your data is protected
   by Firestore security rules (see the README / answer), not by hiding
   this key. Do not put passwords or service-account keys in this file.
   ========================================================= */

const FIREBASE_ENABLED = true; // set to false to force local-only (guest) mode

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDz8VZM4VKrpSCBrb4lIzq6fS15hHj1nsI",
  authDomain: "expenses-tracker-6993a.firebaseapp.com",
  projectId: "expenses-tracker-6993a",
  storageBucket: "expenses-tracker-6993a.firebasestorage.app",
  messagingSenderId: "236231279592",
  appId: "1:236231279592:web:d227cb9a6351de7e4fda5d",
  measurementId: "G-VHF7XLS52X"
};

const LedgerFirebase = (function () {
  let app = null;
  let auth = null;
  let db = null;
  let isEnabled = false;
  let initError = null;

  const PLACEHOLDER = /^(YOUR_|REPLACE|PASTE|XXXX|<)/i;

  function configLooksValid(cfg) {
    return !!cfg && ["apiKey", "authDomain", "projectId", "appId"].every(
      (k) => typeof cfg[k] === "string" && cfg[k].trim() !== "" && !PLACEHOLDER.test(cfg[k].trim())
    );
  }

  function init() {
    if (!FIREBASE_ENABLED) {
      initError = "Firebase is switched off (FIREBASE_ENABLED is false in firebase.js).";
      return;
    }
    if (typeof firebase === "undefined") {
      initError = "The Firebase scripts did not load. Check your internet connection or ad-blocker.";
      return;
    }
    if (!configLooksValid(FIREBASE_CONFIG)) {
      initError = "FIREBASE_CONFIG in firebase.js is missing or still has placeholder values.";
      return;
    }
    try {
      // Reuse the default app if it already exists -> Auth and Firestore always share one app.
      app = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
      auth = app.auth();
      db = app.firestore();
      isEnabled = true;
      initError = null;
    } catch (err) {
      isEnabled = false;
      initError = "Firebase failed to start: " + (err && err.message ? err.message : String(err));
      console.error(initError, err);
    }
  }

  function requireEnabled() {
    if (!isEnabled) {
      const e = new Error(initError || "Firebase is unavailable.");
      e.code = "app/unavailable";
      throw e;
    }
  }

  function requireUser() {
    requireEnabled();
    const u = auth.currentUser;
    if (!u) {
      const e = new Error("You are not signed in.");
      e.code = "app/not-signed-in";
      throw e;
    }
    return u;
  }

  /* ---------- Auth ---------- */

  async function signInWithGoogle() {
    requireEnabled();
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    return auth.signInWithPopup(provider);
  }

  async function signInWithEmail(email, password) {
    requireEnabled();
    return auth.signInWithEmailAndPassword(email, password);
  }

  // Creates the account and sends Firebase's real verification email.
  async function signUpWithEmail(email, password) {
    requireEnabled();
    const cred = await auth.createUserWithEmailAndPassword(email, password);
    let verificationSent = false;
    try {
      await cred.user.sendEmailVerification();
      verificationSent = true;
    } catch (e) {
      console.warn("Could not send verification email:", e);
    }
    return { user: cred.user, verificationSent };
  }

  async function sendPasswordReset(email) {
    requireEnabled();
    return auth.sendPasswordResetEmail(email);
  }

  async function sendVerificationEmail() {
    const u = requireUser();
    return u.sendEmailVerification();
  }

  // Re-reads the user from Firebase so emailVerified is up to date.
  async function reloadUser() {
    const u = requireUser();
    await u.reload();
    return { emailVerified: auth.currentUser.emailVerified };
  }

  function hasPasswordProvider() {
    const u = isEnabled ? auth.currentUser : null;
    return !!u && u.providerData.some((p) => p.providerId === "password");
  }

  // Firebase requires a recent login to change a password -> re-authenticate first.
  async function changePassword(currentPassword, newPassword) {
    const u = requireUser();
    if (!u.email) {
      const e = new Error("This account has no email/password sign-in.");
      e.code = "app/no-password-provider";
      throw e;
    }
    const cred = firebase.auth.EmailAuthProvider.credential(u.email, currentPassword);
    await u.reauthenticateWithCredential(cred);
    await u.updatePassword(newPassword);
  }

  async function updateDisplayName(name) {
    const u = requireUser();
    return u.updateProfile({ displayName: name });
  }

  function signOut() {
    if (!isEnabled) return Promise.resolve();
    return auth.signOut();
  }

  // callback(user|null); fires once at start with the restored session, then on every change.
  function onAuthChange(callback) {
    if (!isEnabled) return () => {};
    return auth.onAuthStateChanged(callback);
  }

  function setPersistence(remember) {
    requireEnabled();
    const mode = remember
      ? firebase.auth.Auth.Persistence.LOCAL
      : firebase.auth.Auth.Persistence.SESSION;
    return auth.setPersistence(mode);
  }

  /* ---------- Firestore sync ---------- */

  // The ONLY document this app touches: ledgerUsers/{uid}
  function userDoc(uid) {
    return db.collection("ledgerUsers").doc(uid);
  }

  function assertOwner(uid) {
    requireEnabled();
    if (!auth.currentUser || auth.currentUser.uid !== uid) {
      const e = new Error("Refusing to access another user's data.");
      e.code = "app/uid-mismatch";
      throw e;
    }
  }

  // Returns { ok:true, data:<object|null> } or { ok:false, error }.
  // Forces a server read so an offline cache can never be mistaken for the cloud copy.
  async function pullState(uid) {
    try {
      assertOwner(uid);
      const snap = await userDoc(uid).get({ source: "server" });
      return { ok: true, data: snap.exists ? snap.data() : null };
    } catch (err) {
      console.warn("Cloud sync pull failed:", err);
      return { ok: false, error: err };
    }
  }

  // Optimistic-concurrency write. The document is only overwritten if the copy in the cloud is still
  // the one this device last synced with (state.meta.updatedAt === expectedCloudStamp). If another
  // device wrote in the meantime, nothing is written and the caller receives the cloud copy to merge.
  // Returns { ok:true } | { ok:false, conflict:true, data } | { ok:false, error }.
  // (A transaction also fails fast when offline instead of hanging in a queue.)
  async function pushState(uid, state, expectedCloudStamp) {
    try {
      assertOwner(uid);
      const ref = userDoc(uid);
      const out = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cloudStamp = snap.exists ? Number((snap.data().meta || {}).updatedAt) || 0 : 0;
        if (cloudStamp !== (Number(expectedCloudStamp) || 0)) {
          return { conflict: true, data: snap.exists ? snap.data() : null };
        }
        tx.set(ref, { ...state, serverUpdatedAt: firebase.firestore.FieldValue.serverTimestamp() });
        return { conflict: false };
      });
      return out.conflict ? { ok: false, conflict: true, data: out.data } : { ok: true };
    } catch (err) {
      console.warn("Cloud sync push failed:", err);
      return { ok: false, error: err };
    }
  }

  return {
    init,
    get isEnabled() { return isEnabled; },
    get initError() { return initError; },
    get currentUser() { return isEnabled ? auth.currentUser : null; },
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    sendVerificationEmail,
    reloadUser,
    hasPasswordProvider,
    changePassword,
    updateDisplayName,
    signOut,
    onAuthChange,
    setPersistence,
    pullState,
    pushState
  };
})();

LedgerFirebase.init();
