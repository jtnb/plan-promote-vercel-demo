const runtimeConfig = window.__PLAN_PROMOTE_CONFIG__ || {};
const RAW_USER_PROFILES = runtimeConfig.USER_PROFILES || {
  'dev@songde.local': {
    name: 'ทีมซองเดอ',
    role: 'Dev Preview',
  },
  'jantanath.pang@gmail.com': {
    name: 'Pang',
    role: 'ADMIN',
  },
  'jantanathb@gmail.com': {
    name: 'Pang',
    role: 'DEV',
  },
  'praewa.workonly@gmail.com': {
    name: 'แพรวา',
    role: 'CEO',
  },
  'susupakit@gmail.com': {
    name: 'ซอฟท์',
    role: 'CEO',
  },
  'supakit.bori@gmail.com': {
    name: 'ซอฟท์',
    role: 'PHOTOGRAPHY',
  },
  'nanthapak.nil@gmail.com': {
    name: 'ดิว',
    role: 'PRODUCER',
  },
  'beethawat41@gmail.com': {
    name: 'บี',
    role: 'COORDINATOR',
  },
  'earthanawin.official@gmail.com': {
    name: 'เอิร์ธ',
    role: 'GRAPHIC DESIGNER (SENIOR)',
  },
  'tiyadabell@gmail.com': {
    name: 'เบลล์',
    role: 'GRAPHIC DESIGNER',
  },
  'songde.trainee@gmail.com': {
    name: 'ฝึกงานซองเดอ',
    role: 'TRAINEE',
  },
  'songdegraphic.trainee@gmail.com': {
    name: 'ฝึกงานกราฟฟิกซองเดอ',
    role: 'GRAPHIC TRAINEE',
  },
};

const USER_PROFILE_MAP = Object.entries(RAW_USER_PROFILES).reduce((map, [email, profile]) => {
  map[String(email || '').trim().toLowerCase()] = profile;
  return map;
}, {});

export const config = {
  GAS_URL: runtimeConfig.GAS_URL ||
    '/api/gas',
  USER_PROFILES: RAW_USER_PROFILES,
  FIREBASE: {
    apiKey: runtimeConfig.FIREBASE_API_KEY || 'AIzaSyA3i8POV_TVrD9UfRul8g5R5VJwHbZn0d0',
    authDomain: runtimeConfig.FIREBASE_AUTH_DOMAIN || 'vercel-demo-aeced.firebaseapp.com',
    projectId: runtimeConfig.FIREBASE_PROJECT_ID || 'vercel-demo-aeced',
    storageBucket: runtimeConfig.FIREBASE_STORAGE_BUCKET || 'vercel-demo-aeced.firebasestorage.app',
    messagingSenderId: runtimeConfig.FIREBASE_MESSAGING_SENDER_ID || '566791986641',
    appId: runtimeConfig.FIREBASE_APP_ID || '1:566791986641:web:9e458ab1a1f8f4dfb194f0',
  },
};

export function resolveUserProfile(user = {}) {
  const email = (user.email || '').toLowerCase();
  const profile = USER_PROFILE_MAP[email] || {};
  return {
    ...user,
    name: profile.name || user.name || user.email || '',
    role: profile.role || user.role || '',
  };
}

export function assertConfig() {
  if (!config.GAS_URL || config.GAS_URL.includes('XXXXX')) {
    throw new Error('ยังไม่ได้ตั้งค่า GAS_URL สำหรับ Google Apps Script');
  }
}
