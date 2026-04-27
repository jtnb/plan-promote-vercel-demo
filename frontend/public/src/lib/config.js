const runtimeConfig = window.__PLAN_PROMOTE_CONFIG__ || {};
const directGasUrl = 'https://script.google.com/macros/s/AKfycby7ujgQm2-SmnizZ-xyN8e-4YbXV3GNQcIuWiTYZa52vH0_kXdBMuMs-2S7mc0a6iuXfA/exec';
const isLocal = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

export const config = {
  GAS_URL: runtimeConfig.GAS_URL ||
    (isLocal ? directGasUrl : '/api/gas'),
  FIREBASE: {
    apiKey: runtimeConfig.FIREBASE_API_KEY || 'AIzaSyA3i8POV_TVrD9UfRul8g5R5VJwHbZn0d0',
    authDomain: runtimeConfig.FIREBASE_AUTH_DOMAIN || 'vercel-demo-aeced.firebaseapp.com',
    projectId: runtimeConfig.FIREBASE_PROJECT_ID || 'vercel-demo-aeced',
    storageBucket: runtimeConfig.FIREBASE_STORAGE_BUCKET || 'vercel-demo-aeced.firebasestorage.app',
    messagingSenderId: runtimeConfig.FIREBASE_MESSAGING_SENDER_ID || '566791986641',
    appId: runtimeConfig.FIREBASE_APP_ID || '1:566791986641:web:9e458ab1a1f8f4dfb194f0',
  },
};

export function assertConfig() {
  if (!config.GAS_URL || config.GAS_URL.includes('XXXXX')) {
    throw new Error('ยังไม่ได้ตั้งค่า GAS_URL สำหรับ Google Apps Script');
  }
}
