// ============================================================
// File: frontend/src/lib/firebase.js
// ============================================================
import { initializeApp }              from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import { getAuth, GoogleAuthProvider,
         signInWithPopup, signOut,
         onAuthStateChanged }         from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection,
         onSnapshot, doc }            from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

// ── แก้ค่าเหล่านี้ตาม Firebase project ──
export const firebaseConfig = {
  apiKey:            'YOUR_FIREBASE_API_KEY',
  authDomain:        'YOUR_PROJECT.firebaseapp.com',
  projectId:         'YOUR_PROJECT_ID',
  storageBucket:     'YOUR_PROJECT.appspot.com',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId:             'YOUR_APP_ID',
};

const app      = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db   = getFirestore(app);

// ── Google OAuth ──────────────────────────────────────────
const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/userinfo.email');

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, provider);
  return result;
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
        type:  change.type,   // 'added' | 'modified' | 'removed'
        id:    change.doc.id,
        data:  change.doc.data(),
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
