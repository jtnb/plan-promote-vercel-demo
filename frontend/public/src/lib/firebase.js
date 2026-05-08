// ============================================================
// File: frontend/src/lib/firebase.js
// ============================================================
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getAuth, GoogleAuthProvider,
  signInWithPopup, signOut,
  setPersistence, browserLocalPersistence,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import {
  getFirestore, collection,
  onSnapshot, doc, query, orderBy, limit,
  setDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

import { config } from './config.js';
export const firebaseConfig = config.FIREBASE;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// ── Google OAuth ──────────────────────────────────────────
const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/userinfo.email');

let signInPromise = null;

export async function signInWithGoogle() {
  if (window.location.protocol === 'file:') {
    throw new Error('Google Login ใช้กับ file:// ไม่ได้ กรุณาเปิดผ่าน http://127.0.0.1:5174/index.html หรือ Vercel');
  }
  if (signInPromise) return signInPromise;

  signInPromise = (async () => {
    await setPersistence(auth, browserLocalPersistence);
    return signInWithPopup(auth, provider);
  })();

  try {
    return await signInPromise;
  } finally {
    signInPromise = null;
  }
}

export async function signOutUser() {
  await signOut(auth);
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

// ── Firestore Realtime Listeners ──────────────────────────

// Listen การเปลี่ยนแปลงของ tasks ทั้งหมด
export function listenTasks(callback) {
  return onSnapshot(
    collection(db, 'tasks'),
    snapshot => {
      const changes = snapshot.docChanges().map(change => ({
        type: change.type,   // 'added' | 'modified' | 'removed'
        id: change.doc.id,
        data: change.doc.data(),
      }));
      callback(changes);
    },
    error => console.error('Firestore listener error:', error)
  );
}

// Listen เฉพาะ version เพื่อรู้ว่ามีการเปลี่ยนแปลง
export function listenVersion(callback) {
  return onSnapshot(
    doc(db, 'meta', 'version'),
    snap => { if (snap.exists()) callback(snap.data()); }
  );
}

export function listenLatestActivities(callback, maxItems = 20) {
  return onSnapshot(
    query(collection(db, 'activities'), orderBy('updatedAt', 'desc'), limit(maxItems)),
    snapshot => {
      callback(snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })));
    },
    error => console.error('Firestore activities listener error:', error)
  );
}

export function listenAnnualPlanMetas(callback) {
  return onSnapshot(
    collection(db, 'annualPlans'),
    snapshot => {
      callback(snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })));
    },
    error => console.error('Firestore annual plan meta listener error:', error)
  );
}

export function listenAnnualRows(callback) {
  return onSnapshot(
    collection(db, 'annualRows'),
    snapshot => {
      callback(snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() })));
    },
    error => console.error('Firestore annual rows listener error:', error)
  );
}

export function writeTaskStatusFast({ taskId, field, status, updatedVia = 'webapp' }) {
  if (!taskId || !field) return Promise.resolve();
  return setDoc(doc(db, 'tasks', String(taskId)), {
    [field]: status,
    updatedAt: new Date().toISOString(),
    updatedAtServer: serverTimestamp(),
    updatedVia,
  }, { merge: true });
}
