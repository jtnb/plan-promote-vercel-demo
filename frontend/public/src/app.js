// ============================================================
// File: frontend/src/app.js
// Entry point — bootstrap auth, realtime, routing
// ============================================================
import {
  signInWithGoogle, signOutUser,
  onAuthChange, listenTasks
} from './lib/firebase.js?v=auth-refresh-persist-1';
import {
  api, exchangeToken, clearToken,
  hasToken
} from './lib/api.js';
import { resolveUserProfile } from './lib/config.js?v=user-profile-display-1';
import {
  state, getFilteredTasks,
  getStats, getReportTasks as selectReportTasks,
  applyTaskUpdate, rollbackTaskUpdate,
  applyFirestoreChange, normalizeTasks
} from './lib/store.js?v=status-dropdown-autoclose-1';
import { renderDash } from './components/dashboard.js?v=user-profile-display-1';
import {
  renderTable, buildSourceChips,
  initFilterOptions
} from './components/table.js?v=status-dropdown-autoclose-1';
import { renderReport, initReportFilter } from './components/report.js';
import { renderSettings } from './components/settings.js';
import { toast } from './components/ui.js?v=status-dropdown-autoclose-1';

const PAGE_STORAGE_KEY = 'pp_page';
const CACHE_STORAGE_KEY = 'pp_cache';
const USER_STORAGE_KEY = 'pp_user';
const VALID_PAGES = new Set(['dash', 'table', 'report', 'settings']);

// ── BOOTSTRAP ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  removeDeprecatedWorkspaceSwitcher();
  restoreTheme();
  restoreSavedPage();
  startLoginClock();
  bindNav();
  bindGlobalEvents();
  bindPageEvents();
  exposeDevBypassHelpers();
  enforceProductionAuth();

  if (isDevBypass()) {
    startDevBypass();
    return;
  }

  if (hasToken() && restoreCachedAppState()) {
    restoreCachedUserProfile();
    showApp();
    renderCurrentPage();
  }
  onAuthChange(handleAuthChange);
});

function removeDeprecatedWorkspaceSwitcher() {
  document.getElementById('workspace-btn')?.remove();
}

function startLoginClock() {
  const clock = document.getElementById('login-clock');
  if (!clock) return;
  const render = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    clock.textContent = `${hh}:${mm}`;
  };
  render();
  setInterval(render, 1000);
}

function isDevBypass() {
  if (!isLocalRuntime()) {
    localStorage.removeItem('pp_dev_bypass');
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('dev') === '1' || window.location.hash === '#dev';
  if (requested) localStorage.setItem('pp_dev_bypass', '1');
  return window.__PP_DEV_BYPASS || requested || localStorage.getItem('pp_dev_bypass') === '1';
}

function isLocalRuntime() {
  return window.location.protocol === 'file:' ||
    ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
}

function enforceProductionAuth() {
  if (isLocalRuntime()) return;
  localStorage.removeItem('pp_dev_bypass');
  sessionStorage.removeItem('pp_login_intent');
  window.__PP_DEV_BYPASS = false;
}

function exposeDevBypassHelpers() {
  window.enablePlanPromoteDevBypass = () => {
    if (!isLocalRuntime()) {
      console.warn('Dev bypass ใช้ได้เฉพาะ file://, localhost หรือ 127.0.0.1');
      return false;
    }
    localStorage.setItem('pp_dev_bypass', '1');
    window.location.reload();
    return true;
  };

  window.disablePlanPromoteDevBypass = () => {
    localStorage.removeItem('pp_dev_bypass');
    clearToken();
    const cleanUrl = window.location.origin === 'null'
      ? window.location.pathname
      : `${window.location.origin}${window.location.pathname}`;
    window.location.href = cleanUrl;
    return true;
  };
}

function startDevBypass() {
  state.user = resolveUserProfile({
    email: 'dev@songde.local',
    name: 'ทีมซองเดอ',
    picture: './assets/song-de-logo.png',
  });
  state.authed = true;

  const cached = localStorage.getItem(CACHE_STORAGE_KEY);
  if (cached) {
    try {
      const { sources, tasks, at } = JSON.parse(cached);
      state.sources = sources || [];
      state.tasks = normalizeTasks(tasks);
      state.lastSync = at ? new Date(at) : new Date();
    } catch (_) {
      localStorage.removeItem(CACHE_STORAGE_KEY);
      applyDevMockData();
    }
  } else {
    applyDevMockData();
  }

  buildSourceChips(state.sources);
  showApp();
  renderCurrentPage();
  updateSyncBadge();
  toast('ok', 'Dev bypass', 'กำลังแสดง UI โดยไม่ต้อง Login');
}

function applyDevMockData() {
  const today = new Date();
  const ymd = dateToYmd(today);
  const tomorrow = dateToYmd(addDaysDate(today, 1));
  const nextDay = dateToYmd(addDaysDate(today, 2));

  state.sources = [
    { id: 'dev_1', name: 'ฮักพอเป็นพิธี', url: '#', sheet: 'main', color: '#E05555', ok: true, rows: 4 },
    { id: 'dev_2', name: 'รุ่นพี่ที่เคารพ', url: '#', sheet: 'Sheet1', color: '#7AC943', ok: true, rows: 3 },
    { id: 'dev_3', name: 'อยากสิฮักได้ด้', url: '#', sheet: 'Sheet1', color: '#7B2CFF', ok: true, rows: 3 },
  ];
  state.tasks = [
    buildDevTask('dev_1', 'ฮักพอเป็นพิธี', '#E05555', 2, ymd, '10:00', 'ปล่อย Teaser ซิงเกิลใหม่', 'TikTok / Reels', 'ทีมคอนเทนต์', nextDay, 'กำลังดำเนินการ', 'KV'),
    buildDevTask('dev_1', 'ฮักพอเป็นพิธี', '#E05555', 3, tomorrow, '14:30', 'ส่ง Pitch เพลย์ลิสต์', 'Spotify / JOOX', 'พี่แป้ง', nextDay, 'ยังไม่เริ่ม', 'AD'),
    buildDevTask('dev_1', 'ฮักพอเป็นพิธี', '#E05555', 4, nextDay, '19:00', 'โพสต์ Live Session Cut', 'YouTube Shorts', 'น้องมายด์', nextDay, 'เสร็จแล้ว', 'MV MASTER 4K'),
    buildDevTask('dev_2', 'รุ่นพี่ที่เคารพ', '#7AC943', 2, ymd, '11:00', 'เตรียม Caption โปรโมต', 'Facebook', 'ทีมคอนเทนต์', tomorrow, 'เสร็จแล้ว', 'MV ANOTHER VER.'),
    buildDevTask('dev_2', 'รุ่นพี่ที่เคารพ', '#7AC943', 3, tomorrow, '16:00', 'ยิงโพสต์ Reminder', 'Facebook / TikTok', 'พี่แป้ง', nextDay, 'กำลังดำเนินการ', 'ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ'),
    buildDevTask('dev_3', 'อยากสิฮักได้ด้', '#7B2CFF', 2, ymd, '18:00', 'ตรวจ Artwork ก่อนโพสต์', 'Instagram', 'น้องมายด์', tomorrow, 'ยังไม่เริ่ม', 'ส่งลงระบบ/ลิขสิทธิ์'),
  ];
  state.lastSync = new Date();
}

function buildDevTask(sourceId, sourceName, sourceColor, rowNumber, date, time, detail, channel, owner, deadline, status, type) {
  return {
    id: `${sourceId}_${rowNumber}`,
    sourceId,
    sourceName,
    sourceColor,
    rowNumber,
    date,
    day: '',
    order: rowNumber,
    time,
    type,
    title: sourceName,
    song: sourceName,
    artist: 'Song De',
    size: '',
    detail,
    channel,
    owner,
    publishOwner: 'ทีมโปรโมต',
    publishStatus: status === 'เสร็จแล้ว' ? 'เรียบร้อย' : 'ยังไม่ได้ลง',
    deadline,
    status,
    note: '',
    updatedAt: new Date(Date.now() - rowNumber * 3600000).toISOString(),
  };
}

function dateToYmd(date) {
  return date.toISOString().slice(0, 10);
}

function addDaysDate(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

// ── AUTH ──────────────────────────────────────────────────
async function handleAuthChange(firebaseUser) {
  if (firebaseUser) {
    try {
      state.user = resolveUserProfile({
        email: firebaseUser.email,
        name: firebaseUser.displayName,
        fullName: firebaseUser.displayName,
        picture: firebaseUser.photoURL,
      });
      persistUserProfile(state.user);
      let renderedCache = hasToken() && restoreCachedAppState();
      if (renderedCache) {
        state.authed = true;
        showApp();
        renderCurrentPage();
      }

      // แลก Firebase ID Token เป็น GAS session token
      const idToken = await firebaseUser.getIdToken();
      const info = await exchangeToken(idToken);

      state.user = resolveUserProfile({
        email: info.email,
        name: info.name,
        fullName: info.name || firebaseUser.displayName,
        picture: info.picture,
      });
      persistUserProfile(state.user);
      state.authed = true;
      sessionStorage.removeItem('pp_login_intent');

      if (!renderedCache) {
        renderedCache = restoreCachedAppState();
        if (renderedCache) {
          showApp();
          renderCurrentPage();
        }
      }
      await initialLoad({ skipCacheRender: renderedCache });
      if (!renderedCache) showApp();
      startRealtimeListener();

    } catch (err) {
      // email ไม่ได้รับอนุญาต
      const title = hasToken() ? 'ไม่มีสิทธิ์เข้าใช้งาน' : 'Login ไม่สำเร็จ';
      toast('err', title, err.message);
      await signOutUser();
    }
  } else {
    state.authed = false;
    state.user = null;
    clearSessionData();
    showLoginScreen();
  }
}

function showLoginScreen() {
  document.body.dataset.auth = 'login';
  document.getElementById('login-screen').style.display = 'block';
  document.getElementById('app').style.display = 'none';
}

function showApp() {
  document.body.dataset.auth = 'app';
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  syncActivePageUi();
  renderUserIdentity();
}

// ── INITIAL LOAD ──────────────────────────────────────────
async function initialLoad({ skipCacheRender = false } = {}) {
  setLoading(true);
  let renderedCache = false;
  const cached = localStorage.getItem(CACHE_STORAGE_KEY);
  if (!skipCacheRender && cached) {
    try {
      const { sources, tasks, at } = JSON.parse(cached);
      state.sources = sources || [];
      state.tasks = normalizeTasks(tasks);
      state.lastSync = at ? new Date(at) : null;
      buildSourceChips(state.sources);
      renderCurrentPage();
      updateSyncBadge();
      renderedCache = true;
    } catch (_) {
      localStorage.removeItem(CACHE_STORAGE_KEY);
    }
  }

  try {
    const { sources, tasks } = await loadFreshData();
    state.sources = sources;
    state.tasks = normalizeTasks(tasks);
    state.lastSync = new Date();

    // cache ใน localStorage เพื่อ stale-while-revalidate
    persistAppCache(state.sources, state.tasks);

    updateSyncBadge();
    buildSourceChips(state.sources);
    renderCurrentPage();
    return true;

  } catch (err) {
    // ถ้า fresh load ล้มเหลว ลอง load จาก cache
    if (renderedCache) {
      toast('err', 'โหลดข้อมูลสดไม่สำเร็จ', 'แสดงข้อมูลล่าสุดที่มี');
      return true;
    } else if (cached) {
      const { sources, tasks } = JSON.parse(cached);
      state.sources = sources;
      state.tasks = normalizeTasks(tasks);
      buildSourceChips(state.sources);
      renderCurrentPage();
      toast('err', 'โหลดข้อมูลไม่สำเร็จ', 'แสดงข้อมูลล่าสุดที่มี');
      return true;
    } else {
      toast('err', 'โหลดข้อมูลไม่ได้', err.message);
      return false;
    }
  } finally {
    setLoading(false);
  }
}

// ── REALTIME LISTENER ─────────────────────────────────────
let _unsubscribe = null;

function startRealtimeListener() {
  // ยกเลิก listener เก่าถ้ามี
  if (_unsubscribe) _unsubscribe();

  let firstSnapshot = true;
  _unsubscribe = listenTasks(changes => {
    if (firstSnapshot) {
      firstSnapshot = false;
      return;
    }

    let hasChange = false;

    changes.forEach(({ type, id, data }) => {
      // ถ้าเป็น update จาก webapp เอง (optimistic update ทำไปแล้ว) → ข้าม
      if (data.updatedVia === 'webapp') return;

      applyFirestoreChange(type, id, data);
      hasChange = true;
    });

    if (hasChange) {
      // re-render เฉพาะส่วนที่ต้องการ ไม่ reload ทั้งหน้า
      persistAppCache(state.sources, state.tasks);
      renderCurrentPage();
      updateSyncBadge();
      toast('ok', 'ข้อมูลอัปเดตแล้ว', 'มีการแก้ไขจาก Google Sheet');
    }
  });
}

// ── SYNC (manual) ─────────────────────────────────────────
export async function syncAll() {
  setLoading(true);
  try {
    const { sources, tasks } = await loadFreshData();
    state.sources = sources;
    state.tasks = normalizeTasks(tasks);
    state.lastSync = new Date();

    persistAppCache(state.sources, state.tasks);

    buildSourceChips(state.sources);
    renderCurrentPage();
    updateSyncBadge();
    toast('ok', 'Sync สำเร็จ', `ดึงข้อมูลจาก ${sources.length} sheets`);
  } catch (err) {
    toast('err', 'Sync ล้มเหลว', err.message);
  } finally {
    setLoading(false);
  }
}

async function loadFreshData() {
  try {
    return await api.bootstrap();
  } catch (err) {
    if (!String(err.message || '').includes('Unknown action: bootstrap')) {
      throw err;
    }
    const [sources, tasks] = await Promise.all([
      api.getSources(),
      api.getAllTasks(),
    ]);
    return { sources, tasks };
  }
}

// ── NAVIGATION ────────────────────────────────────────────
function bindNav() {
  document.querySelectorAll('[data-page]').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page, btn));
  });

  document.addEventListener('filter:src', event => {
    state.filters.src = event.detail || 'all';
    updateFilterCount();
    renderCurrentPage();
  });
}

export function navigateTo(page, btn) {
  if (!VALID_PAGES.has(page)) return;
  state.page = page;
  localStorage.setItem(PAGE_STORAGE_KEY, page);
  syncActivePageUi(btn);
  renderCurrentPage();
}

function syncActivePageUi(activeBtn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('[data-page]').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + state.page)?.classList.add('active');
  if (activeBtn) {
    activeBtn.classList.add('active');
    return;
  }
  document.querySelector(`[data-page="${state.page}"]`)?.classList.add('active');
}

function renderCurrentPage() {
  switch (state.page) {
    case 'dash': renderDash(state, getStats()); break;
    case 'table': initFilterOptions(state.tasks); renderTable(getFilteredTasks(), state.sources, updateStatus); break;
    case 'report': initReportFilter(state); renderReport(getReportTasksFromDom(), state.sources); break;
    case 'settings': renderSettings(state.sources); break;
  }
}

// ── STATUS UPDATE ─────────────────────────────────────────
export async function updateStatus(sourceId, rowNumber, newStatus, colType = 'status') {
  const task = state.tasks.find(t => t.sourceId === sourceId && t.rowNumber === rowNumber);
  const oldStatus = task?.[colType];

  applyTaskUpdate(sourceId, rowNumber, newStatus, colType);
  renderCurrentPage();

  try {
    if (colType === 'publishStatus') {
      await api.updatePublishStatus(sourceId, rowNumber, newStatus);
    } else {
      await api.updateStatus(sourceId, rowNumber, newStatus);
    }
    persistAppCache();
    toast('ok', 'บันทึกแล้ว', `→ ${newStatus}`);
  } catch (err) {
    rollbackTaskUpdate(sourceId, rowNumber, oldStatus, colType);
    renderCurrentPage();
    toast('err', 'บันทึกไม่สำเร็จ', err.message);
  }
}

// ── SETTINGS ACTIONS ──────────────────────────────────────
export async function connectSheet(name, url, sheet, color) {
  const result = await api.connectSheet(name, url, sheet, color);
  state.sources.push(result);
  buildSourceChips(state.sources);
  // โหลด tasks ใหม่ทั้งหมด เพราะมี source ใหม่
  const tasks = await api.getAllTasks();
  state.tasks = normalizeTasks(tasks);
  persistAppCache(state.sources, state.tasks);
  renderCurrentPage();
  return result;
}

export async function disconnectSheet(id) {
  await api.disconnectSheet(id);
  state.sources = state.sources.filter(s => s.id !== id);
  state.tasks = state.tasks.filter(t => t.sourceId !== id);
  buildSourceChips(state.sources);
  persistAppCache(state.sources, state.tasks);
  renderCurrentPage();
}

export async function editSource(id, name, url, sheet, color) {
  const result = await api.editSource(id, name, url, sheet, color);
  const src = state.sources.find(s => s.id === id);
  if (src) Object.assign(src, { name, url, sheet, color });
  buildSourceChips(state.sources);
  persistAppCache(state.sources, state.tasks);
  renderCurrentPage();
  return result;
}

export async function pingSource(id) {
  const result = await api.pingSource(id);
  const src = state.sources.find(s => s.id === id);
  if (src) { src.ok = result.ok; src.rows = result.rows; }
  persistAppCache(state.sources, state.tasks);
  renderSettings(state.sources);
  return result;
}

// ── UI HELPERS ────────────────────────────────────────────
function setLoading(on) {
  state.loading = on;
  const bar = document.getElementById('bar');
  if (!bar) return;
  bar.style.transition = on ? 'none' : 'width .35s ease';
  bar.style.width = on ? '70%' : '100%';
  if (!on) setTimeout(() => (bar.style.width = '0%'), 350);
}

function updateSyncBadge() {
  const el = document.getElementById('sync-time');
  if (el) el.textContent = 'เมื่อกี้';
  const dashSync = document.getElementById('dashSync');
  if (dashSync) {
    const syncTime = new Date().toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
    dashSync.textContent = `วันนี้ ${syncTime}`;
  }
}

function bindGlobalEvents() {
  document.querySelectorAll('.mail-link').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      window.open(link.href, '_blank', 'noopener');
    });
  });

  // Sync button
  document.getElementById('sync-btn')?.addEventListener('click', syncAll);

  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);

  // Sign in button
  document.getElementById('signin-btn')?.addEventListener('click', async () => {
    const btn = document.getElementById('signin-btn');
    if (btn?.dataset.loading === '1') return;
    try {
      if (btn) {
        btn.dataset.loading = '1';
        btn.disabled = true;
      }
      localStorage.removeItem('pp_dev_bypass');
      clearToken();
      sessionStorage.setItem('pp_login_intent', '1');
      await signInWithGoogle();
    }
    catch (err) {
      sessionStorage.removeItem('pp_login_intent');
      toast('err', 'Login ไม่สำเร็จ', err.message);
    } finally {
      if (btn) {
        btn.dataset.loading = '0';
        btn.disabled = false;
      }
    }
  });

  // Sign out
  document.getElementById('signout-btn')?.addEventListener('click', async () => {
    if (isDevBypass()) {
      window.disablePlanPromoteDevBypass?.();
      return;
    }
    clearSessionData();
    await signOutUser();
  });

  document.getElementById('reset-all-btn')?.addEventListener('click', async () => {
    if (!state.sources.length) return;
    const ok = window.confirm('ยกเลิกการเชื่อมต่อทุก Google Sheet source? ข้อมูลใน Sheet ต้นทางจะไม่ถูกลบ');
    if (!ok) return;
    setLoading(true);
    try {
      for (const source of [...state.sources]) {
        await api.disconnectSheet(source.id);
      }
      state.sources = [];
      state.tasks = [];
      localStorage.removeItem(CACHE_STORAGE_KEY);
      buildSourceChips(state.sources);
      renderCurrentPage();
      toast('ok', 'ยกเลิกทั้งหมดแล้ว', 'ข้อมูลใน Google Sheets ยังคงอยู่');
    } catch (err) {
      toast('err', 'ยกเลิกทั้งหมดไม่สำเร็จ', err.message);
    } finally {
      setLoading(false);
    }
  });

  // Close dropdowns on outside click
  document.addEventListener('click', () => {
    document.querySelectorAll('.sdd.open').forEach(d => d.classList.remove('open'));
  });
}

function restoreTheme() {
  const saved = localStorage.getItem('pp_theme') || 'light';
  document.body.dataset.theme = saved;
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = saved === 'dark' ? '☀' : '☾';
}

function clearSessionData() {
  clearToken();
  sessionStorage.removeItem('pp_login_intent');
  localStorage.removeItem(USER_STORAGE_KEY);
  state.authed = false;
  state.user = null;
  state.sources = [];
  state.tasks = [];
  if (_unsubscribe) {
    _unsubscribe();
    _unsubscribe = null;
  }
}

function toggleTheme() {
  const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  document.body.dataset.theme = next;
  localStorage.setItem('pp_theme', next);
  const icon = document.getElementById('themeIcon');
  if (icon) icon.textContent = next === 'dark' ? '☀' : '☾';
}

function restoreSavedPage() {
  const savedPage = localStorage.getItem(PAGE_STORAGE_KEY);
  if (VALID_PAGES.has(savedPage)) state.page = savedPage;
}

function restoreCachedAppState() {
  const cached = localStorage.getItem(CACHE_STORAGE_KEY);
  if (!cached) return false;
  try {
    const { sources, tasks, at } = JSON.parse(cached);
    const cachedSources = sources || [];
    const cachedTasks = normalizeTasks(tasks);
    if (!cachedSources.length && !cachedTasks.length) return false;
    state.sources = cachedSources;
    state.tasks = cachedTasks;
    state.lastSync = at ? new Date(at) : new Date();
    buildSourceChips(state.sources);
    updateSyncBadge();
    return true;
  } catch (_) {
    localStorage.removeItem(CACHE_STORAGE_KEY);
    return false;
  }
}

function restoreCachedUserProfile() {
  const cached = localStorage.getItem(USER_STORAGE_KEY);
  if (!cached) return false;
  try {
    const user = JSON.parse(cached);
    if (!user || (!user.name && !user.email && !user.picture)) return false;
    state.user = resolveUserProfile({
      ...state.user,
      ...user,
    });
    return true;
  } catch (_) {
    localStorage.removeItem(USER_STORAGE_KEY);
    return false;
  }
}

function persistUserProfile(user = state.user) {
  if (!user) {
    localStorage.removeItem(USER_STORAGE_KEY);
    return;
  }
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify({
    email: user.email || '',
    name: user.name || '',
    fullName: user.fullName || '',
    picture: user.picture || '',
    color: user.color || '',
    role: user.role || '',
  }));
}

function renderUserIdentity() {
  const pic = document.getElementById('user-pic');
  const name = document.getElementById('user-name');
  const picture = String(state.user?.picture || '').trim();
  const identityLabel = getTopbarUserLabel(state.user);

  if (name) {
    name.textContent = identityLabel;
    name.style.color = state.user?.color || '';
  }

  if (!pic) return;

  if (!picture) {
    pic.removeAttribute('src');
    pic.dataset.ready = '0';
    return;
  }

  if (pic.getAttribute('src') === picture && pic.dataset.ready === '1') return;

  const nextImg = new Image();
  nextImg.onload = () => {
    pic.src = picture;
    pic.dataset.ready = '1';
  };
  nextImg.onerror = () => {
    pic.removeAttribute('src');
    pic.dataset.ready = '0';
  };
  nextImg.src = picture;
}

function getTopbarUserLabel(user) {
  const fullName = String(user?.fullName || '').trim();
  if (fullName) return fullName;
  const displayName = String(user?.name || '').trim();
  if (displayName) return displayName;
  const email = String(user?.email || '').trim().toLowerCase();
  if (email.includes('@')) return email.split('@')[0];
  return '';
}

function persistAppCache(sources = state.sources, tasks = state.tasks) {
  localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify({
    sources,
    tasks,
    at: Date.now(),
  }));
}

// Expose ให้ HTML inline handlers ใช้
window.pp = {
  navigateTo,
  syncAll,
  updateStatus,
  connectSheet,
  disconnectSheet,
  editSource,
  pingSource,
  signInWithGoogle,
  signOutUser,
};

// ── ADDITIONAL EVENT BINDINGS ──────────────────────────────
// These run after DOMContentLoaded in the main bindGlobalEvents()
// Added here to handle elements defined in index.html

function bindPageEvents() {
  bindAddSheetToggle();
  bindFilterToggle();
  bindHeaderFilters();

  // Filter toggle

  // Filter clear
  document.getElementById('fp-clear-btn')?.addEventListener('click', () => {
    state.filters = { src: 'all', status: '', type: '', channel: '', owner: '', dateFrom: '', dateTo: '', q: '', columnSets: {} };
    ['fp-stat', 'fp-type', 'fp-ch', 'fp-own', 'fp-df', 'fp-dt'].forEach(id => {
      const el = document.getElementById(id); if (el) el.value = '';
    });
    const q = document.getElementById('q'); if (q) q.value = '';
    document.querySelectorAll('#schips [data-src]').forEach(el => {
      el.classList.toggle('on', el.dataset.src === 'all');
    });
    closeHeaderFilterMenu();
    syncHeaderFilterButtons();
    updateFilterCount();
    renderCurrentPage();
  });

  // Filter inputs
  const filterMap = { 'fp-stat': 'status', 'fp-type': 'type', 'fp-ch': 'channel', 'fp-own': 'owner', 'fp-df': 'dateFrom', 'fp-dt': 'dateTo' };
  Object.entries(filterMap).forEach(([elId, key]) => {
    document.getElementById(elId)?.addEventListener('change', e => {
      state.filters[key] = e.target.value;
      updateFilterCount();
      renderCurrentPage();
    });
  });
  document.getElementById('q')?.addEventListener('input', e => {
    state.filters.q = e.target.value;
    updateFilterCount();
    renderCurrentPage();
  });

  // Report filters
  ['rf', 'rt', 'rs'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      import('./components/report.js').then(m => {
        const tasks = getReportTasksFromDom(); m.renderReport(tasks, state.sources);
      });
    });
  });
  document.getElementById('reset-rf-btn')?.addEventListener('click', () => {
    const dates = state.tasks.map(t => t.date).sort();
    if (dates.length) { document.getElementById('rf').value = dates[0]; document.getElementById('rt').value = dates[dates.length - 1]; }
    document.getElementById('rs').value = 'all';
    import('./components/report.js').then(m => m.renderReport(getReportTasksFromDom(), state.sources));
  });
  document.getElementById('export-csv-btn')?.addEventListener('click', () => {
    import('./components/report.js').then(m => m.exportCSV(getReportTasksFromDom()));
  });
  document.getElementById('export-pdf-btn')?.addEventListener('click', () => {
    toast('ok', 'Export PDF', 'ฟีเจอร์ PDF export จะพร้อมใช้งานในขั้นถัดไป');
  });

  // Person detail close
  document.getElementById('close-person-btn')?.addEventListener('click', () => {
    document.getElementById('pdet')?.classList.remove('open');
  });

  // Modal cancel/close buttons
  document.getElementById('cancel-del')?.addEventListener('click', () => closeModal('delModal'));
  document.getElementById('cancel-edit')?.addEventListener('click', () => closeModal('editModal'));

  // Settings bind
  import('./components/settings.js').then(m => { m.bindAddForm(); m.bindEditModal(); m.bindDisconnectModal(); });

  // Modal overlay click close
  ['delModal', 'editModal'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => { if (e.target.id === id) closeModal(id); });
  });
}

function bindFilterToggle() {
  const panel = document.getElementById('fpanel');
  const toggle = document.getElementById('ftoggle');
  if (!panel || !toggle || toggle.dataset.boundFilterToggle === '1') return;

  toggle.dataset.boundFilterToggle = '1';
  toggle.addEventListener('click', event => {
    event.preventDefault();
    const isOpen = panel.classList.toggle('open');
    toggle.classList.toggle('active', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    if (isOpen) initFilterOptions(state.tasks);
  });
}

function bindAddSheetToggle() {
  const form = document.getElementById('addform');
  const btn = document.getElementById('addbtn');
  if (!form || !btn || btn.dataset.boundAddToggle === '1') return;

  btn.dataset.boundAddToggle = '1';
  btn.addEventListener('click', event => {
    event.preventDefault();
    form.classList.add('open');
    btn.style.display = 'none';
  });
}

function updateFilterCount() {
  const columnValues = Object.values(state.filters.columnSets || {}).filter(values => values?.length);
  const values = [
    state.filters.status,
    state.filters.type,
    state.filters.channel,
    state.filters.owner,
    state.filters.dateFrom,
    state.filters.dateTo,
    state.filters.q,
    state.filters.src !== 'all' ? state.filters.src : '',
    ...columnValues,
  ].filter(Boolean);
  const count = document.getElementById('fcount');
  const toggle = document.getElementById('ftoggle');
  if (count) {
    count.style.display = values.length ? 'inline-block' : 'none';
    count.textContent = values.length;
  }
  toggle?.classList.toggle('active', values.length > 0 || document.getElementById('fpanel')?.classList.contains('open'));
  syncHeaderFilterButtons();
}

function getReportTasksFromDom() {
  state.reportFilter.from = document.getElementById('rf')?.value || '';
  state.reportFilter.to = document.getElementById('rt')?.value || '';
  state.reportFilter.src = document.getElementById('rs')?.value || 'all';
  return selectReportTasks();
}

function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

const HEADER_FILTERS = {
  no: t => [t.order, t.rowNumber].filter(Boolean),
  date: t => [t.date],
  day: t => [t.day],
  time: t => [t.time],
  type: t => [t.type],
  title: t => [t.title],
  artist: t => [t.artist],
  detail: t => [t.detail],
  size: t => [t.size],
  owner: t => [t.owner],
  status: t => [t.status],
  channel: t => [t.channel],
  publishOwner: t => [t.publishOwner],
  publishStatus: t => [t.publishStatus],
  note: t => [t.note],
};

const HEADER_FILTER_LABELS = {
  no: 'ลำดับ',
  date: 'วัน/เดือน/ปี',
  day: 'วัน',
  time: 'เวลา',
  type: 'ประเภทงาน',
  title: 'งานจาก MV',
  artist: 'ศิลปิน',
  detail: 'รายละเอียดชิ้นงาน',
  size: 'ขนาดภาพ',
  owner: 'ผู้รับผิดชอบ',
  status: 'สถานะชิ้นงาน',
  channel: 'ช่องทางที่ปล่อยผลงาน',
  publishOwner: 'ผู้รับผิดชอบลงระบบ',
  publishStatus: 'สถานะลงระบบ',
  note: 'หมายเหตุ',
};

function bindHeaderFilters() {
  if (document.body.dataset.boundHeaderFilters === '1') return;
  document.body.dataset.boundHeaderFilters = '1';

  document.querySelectorAll('.tscroll').forEach(scroller => {
    scroller.addEventListener('scroll', () => {
      if (document.querySelector('.header-filter-menu')) closeHeaderFilterMenu();
    }, { passive: true });
  });

  window.addEventListener('wheel', event => {
    if (event.target.closest('.header-filter-menu')) return;
    if (document.querySelector('.header-filter-menu')) closeHeaderFilterMenu();
  }, { passive: true });

  window.addEventListener('touchmove', event => {
    if (event.target.closest('.header-filter-menu')) return;
    if (document.querySelector('.header-filter-menu')) closeHeaderFilterMenu();
  }, { passive: true });

  document.addEventListener('click', event => {
    const btn = event.target.closest('.th-filter-btn');
    const menu = event.target.closest('.header-filter-menu');
    if (btn) {
      event.preventDefault();
      openHeaderFilterMenu(btn);
      return;
    }
    if (!menu) closeHeaderFilterMenu();
  });
}

function openHeaderFilterMenu(btn) {
  const col = btn.dataset.col;
  if (!col) return;

  const existing = document.querySelector('.header-filter-menu');
  if (existing?.dataset.col === col) {
    closeHeaderFilterMenu();
    return;
  }
  closeHeaderFilterMenu();

  const options = getHeaderFilterOptions(col);
  const selected = new Set(state.filters.columnSets?.[col] || []);
  const label = HEADER_FILTER_LABELS[col] || btn.textContent.trim() || 'Filter';
  const menu = document.createElement('div');
  menu.className = 'header-filter-menu';
  menu.dataset.col = col;
  menu.innerHTML = `
    <div class="hfm-head">
      <div>
        <div class="hfm-kicker">กรองตาม</div>
        <div class="hfm-title">${escapeHtml(label)}</div>
      </div>
      <div class="hfm-count">${selected.size || 'ทั้งหมด'}</div>
    </div>
    <input class="hfm-search" type="search" placeholder="ค้นหาตัวเลือก..." style="font-size:12px;line-height:1.2;font-weight:400;">
    <div class="hfm-list">
      ${options.length ? options.map(value => `
        <label class="hfm-option" data-filter-value="${escapeAttr(normalizeFilterSearch(value))}">
          <input type="checkbox" value="${escapeAttr(value)}" ${selected.has(value) ? 'checked' : ''}>
          <span>${escapeHtml(value)}</span>
        </label>
      `).join('') : '<div class="hfm-empty">ไม่มีข้อมูล</div>'}
    </div>
    <div class="hfm-actions">
      <button class="hfm-clear" type="button">ล้าง</button>
      <button class="hfm-apply" type="button">นำไปใช้</button>
    </div>
  `;

  document.body.appendChild(menu);
  const rect = btn.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - menuRect.width - 12);
  menu.style.left = `${left}px`;
  menu.style.top = `${rect.bottom + 8}px`;

  menu.querySelector('.hfm-search')?.addEventListener('input', event => {
    filterHeaderFilterOptions(menu, event.target.value);
  });
  menu.querySelector('.hfm-search')?.addEventListener('search', event => {
    filterHeaderFilterOptions(menu, event.target.value);
  });
  menu.querySelector('.hfm-search')?.addEventListener('keyup', event => {
    filterHeaderFilterOptions(menu, event.target.value);
  });
  menu.querySelector('.hfm-search')?.addEventListener('change', event => {
    filterHeaderFilterOptions(menu, event.target.value);
  });

  menu.querySelector('.hfm-apply')?.addEventListener('click', () => {
    const values = [...menu.querySelectorAll('input:checked')].map(input => input.value);
    state.filters.columnSets = state.filters.columnSets || {};
    if (values.length) {
      state.filters.columnSets[col] = values;
    } else {
      delete state.filters.columnSets[col];
    }
    closeHeaderFilterMenu();
    updateFilterCount();
    renderCurrentPage();
  });

  menu.querySelector('.hfm-clear')?.addEventListener('click', () => {
    state.filters.columnSets = state.filters.columnSets || {};
    delete state.filters.columnSets[col];
    closeHeaderFilterMenu();
    updateFilterCount();
    renderCurrentPage();
  });
}

function closeHeaderFilterMenu() {
  document.querySelector('.header-filter-menu')?.remove();
}

function filterHeaderFilterOptions(menu, rawQuery) {
  const query = normalizeFilterSearch(rawQuery);
  menu.querySelectorAll('.hfm-option').forEach(option => {
    const value = option.dataset.filterValue || normalizeFilterSearch(option.textContent);
    option.hidden = query ? !value.includes(query) : false;
  });
}

function getHeaderFilterOptions(col) {
  const read = HEADER_FILTERS[col];
  if (!read) return [];
  const options = [...new Set(state.tasks.flatMap(task => read(task)
    .map(value => String(value || '').trim())
    .filter(Boolean)))]
    .sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));

  if (col === 'publishStatus') {
    return options.filter(value => value !== 'ยังไม่เริ่ม' && value !== 'เสร็จแล้ว');
  }

  return options;
}

function syncHeaderFilterButtons() {
  document.querySelectorAll('.th-filter-btn').forEach(btn => {
    const active = Boolean(state.filters.columnSets?.[btn.dataset.col]?.length);
    btn.classList.toggle('active', active);
  });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value);
}

function normalizeFilterSearch(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('th');
}
