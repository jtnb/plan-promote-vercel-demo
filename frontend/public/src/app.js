// ============================================================
// File: frontend/src/app.js
// Entry point — bootstrap auth, realtime, routing
// ============================================================
import {
  signInWithGoogle, signOutUser,
  onAuthChange, listenTasks, listenLatestActivities, listenVersion,
  listenAnnualPlanMetas, listenAnnualRows,
  writeTaskStatusFast
} from './lib/firebase.js?v=annual-firestore-1';
import {
  api, exchangeToken, clearToken,
  hasToken
} from './lib/api.js?v=prod-background-sync-1';
import { resolveUserProfile } from './lib/config.js?v=role-access-2';
import {
  getAnnualPlanErrorMessage,
  getLoginErrorMessage,
  getProductionErrorMessage,
} from './lib/errors.js?v=prod-toast-errors-2';
import {
  state, getFilteredTasks,
  getStats, getReportTasks as selectReportTasks,
  applyTaskUpdate, rollbackTaskUpdate,
  applyFirestoreChange, normalizeTasks
} from './lib/store.js?v=multi-value-badges-1';
import { addDaysToDate, getMonthDateRange, toLocalYmd } from './lib/date.js';
import { escapeAttr, escapeHtml } from './lib/html.js';
import { splitDropdownValues } from './lib/multi-value.js';
import { renderDash } from './components/dashboard.js?v=annual-song-current-month-1';
import {
  renderTable, buildSourceChips,
  initFilterOptions, patchStatusCell,
  updateTableStats
} from './components/table.js?v=multi-value-badges-1';
import { renderReport, initReportFilter } from './components/report.js?v=prod-report-export-30';
import { configureSettingsActions, renderSettings, setSettingsRefreshBusy } from './components/settings.js?v=annual-source-limit-1';
import { clearOptimisticStatus, toast } from './components/ui.js?v=prod-status-sync-28';
import { initLoginScreen, setLoginBusy } from './components/login.js?v=prod-hardening-1';

const PAGE_STORAGE_KEY = 'pp_page';
const TABLE_MODE_STORAGE_KEY = 'pp_table_mode';
const CACHE_STORAGE_KEY = 'pp_cache';
const ANNUAL_PLAN_CACHE_KEY = 'pp_annual_plan_cache';
const USER_STORAGE_KEY = 'pp_user';
const CACHE_SCHEMA_VERSION = 'pp-cache-v3';
const ANNUAL_PLAN_CACHE_SCHEMA_VERSION = 'pp-annual-cache-v2';
const DASH_ACTIVITY_LIMIT = 20;
const SHEET_POLL_IDLE_MS = 180000;
const SHEET_POLL_ACTIVE_MS = 60000;
const SHEET_POLL_ACTIVE_BACKOFF_MS = 120000;
const SHEET_POLL_BURST_MS = 15000;
const SHEET_POLL_HIDDEN_MS = 600000;
const SHEET_POLL_BACKOFF_AFTER = 2;
const FIRESTORE_HEALTHY_GRACE_MS = 3 * 60 * 1000;
const PROMOTE_DATA_FRESH_MS = 45000;
const REPORT_ACCESS_ROLES = new Set(['admin', 'ceo']);
const ANNUAL_REALTIME_DEBOUNCE_MS = 500;
const ANNUAL_VERSION_POLL_MS = 60000;
const ANNUAL_VERSION_POLL_SLOW_MS = 120000;
const ANNUAL_VERSION_POLL_IDLE_MS = 300000;
const ANNUAL_VERSION_SLOW_AFTER = 3;
const ANNUAL_VERSION_IDLE_AFTER = 8;
const ANNUAL_FIRESTORE_GRACE_MS = 2 * 60 * 1000;
const ANNUAL_PLAN_MIN_REFRESH_MS = 10000;
const ANNUAL_PLAN_CACHE_MAX_AGE_MS = 10 * 60 * 1000;
const CLEAR_FILTER_ICON = `<svg class="clear-filter-icon" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 5h16l-6.5 7.2v4.6l-3 1.8v-6.4L4 5z"/>
  <path d="M5 19 19 5"/>
</svg>`;
const VALID_PAGES = new Set(['dash', 'table', 'report', 'settings']);
const VALID_TABLE_MODES = new Set(['promote', 'annual']);
let _navRefreshPromise = null;
let _navRefreshQueued = false;
let _promoteSnapshotPromise = null;
let _lastPromoteRefreshAt = 0;
let _supportsPromoteBootstrap = true;
let _sheetVersionRefreshPromise = null;
let _sheetPollTimer = null;
let _sheetPollInFlight = false;
let _sheetPollBurstUntil = 0;
let _sheetPollNoChangeTicks = 0;
let _firestoreHealthyAt = 0;
let _tableSearchTimer = null;
let _annualPlanData = null;
let _annualPlanPromise = null;
let _annualPlanLoading = false;
let _annualPlanFirestoreMetas = [];
let _annualPlanFirestoreRows = [];
let _annualPlanRealtimeTimer = null;
let _annualPlanRealtimePromise = null;
let _annualPlanRealtimeQueued = false;
let _annualVersionPollTimer = null;
let _annualVersionPollInFlight = false;
let _lastAnnualVersionToken = '';
let _annualVersionNoChangeTicks = 0;
let _annualFirestoreSignalAt = 0;
let _annualPlanLastRefreshAt = 0;
let _annualSearchTimer = null;
let _annualSearchQuery = '';
let _annualMonthFilter = '';
let _annualYearFilter = String(new Date().getFullYear());
let _dashboardAnnualPlanData = null;
let _dashboardAnnualPlanPromise = null;
let _dashboardAnnualPlanRequestKey = '';
let _dashboardAnnualPlanError = '';
let _dashRenderTimer = null;
const DASH_RENDER_DEBOUNCE_MS = 120;
const activityOriginLocks = new Map();
const pendingStatusUpdates = new Map();
const remoteStatusUpdates = new Map();
let _statusMutationSeq = 0;
let _manualSyncInFlight = false;
let _sourceMutationSeq = 0;
let _sourceMutationInFlight = 0;

configureSettingsActions({
  connectSheet,
  disconnectSheet,
  editSource,
  pingSource,
});

function getStatusToastFieldLabel(colType) {
  return colType === 'publishStatus' ? 'สถานะลงระบบ' : 'สถานะชิ้นงาน';
}

function getPromoteSyncToastBody(sourceCount) {
  const count = Number(sourceCount) || 0;
  if (count <= 0) return 'ยังไม่มีแหล่งข้อมูลที่เชื่อมต่อสำหรับตารางโปรโมตเพลง';
  return `ดึงข้อมูลจาก ${count} แหล่งข้อมูลเรียบร้อย`;
}

// ── BOOTSTRAP ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  removeDeprecatedWorkspaceSwitcher();
  restoreTheme();
  restoreSavedPage();
  restoreSavedTableMode();
  initLoginScreen({ onSignIn: handleSignInClick });
  exposeTableNavHelpers();
  bindNav();
  syncTableModeUi();
  bindGlobalEvents();
  bindPageEvents();
  exposeDevBypassHelpers();
  enforceProductionAuth();

  if (isDevBypass()) {
    startDevBypass();
    return;
  }

  onAuthChange(handleAuthChange);
});

function removeDeprecatedWorkspaceSwitcher() {
  document.getElementById('workspace-btn')?.remove();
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
    picture: './assets/song-de-logo.svg',
  });
  state.authed = true;

  if (!restoreCachedAppState()) {
    applyDevMockData();
  }
  hydrateDevMockSourceUrls();
  hydrateDevMockAnnualSources();
  persistAppCache(state.sources, state.tasks, state.annualSources);

  buildSourceChips(state.sources);
  showApp();
  renderCurrentPage();
  updateSyncBadge();
  toast('ok', 'Dev bypass', 'กำลังแสดง UI โดยไม่ต้อง Login');
}

const DEV_MOCK_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit';
const DEV_MOCK_ANNUAL_SOURCE = {
  id: 'dev_annual_1',
  name: 'แผนประจำปี Dev',
  url: DEV_MOCK_SHEET_URL,
  sheet: 'แผนประจำปี',
  color: '#D4A050',
  sourceType: 'annual',
  ok: true,
  rows: 8,
};

function hydrateDevMockSourceUrls() {
  state.sources = (state.sources || []).map(source => {
    if (!String(source.id || '').startsWith('dev_')) return source;
    if (String(source.url || '').startsWith('https://docs.google.com/spreadsheets/')) return source;
    return { ...source, url: DEV_MOCK_SHEET_URL };
  });
}

function hydrateDevMockAnnualSources() {
  const hasDevAnnualSource = (state.annualSources || []).some(source =>
    String(source.id || '') === DEV_MOCK_ANNUAL_SOURCE.id
  );
  if (hasDevAnnualSource) return;
  state.annualSources = [
    DEV_MOCK_ANNUAL_SOURCE,
    ...(state.annualSources || []),
  ];
}

function applyDevMockData() {
  const today = new Date();
  const ymd = toLocalYmd(today);
  const tomorrow = toLocalYmd(addDaysToDate(today, 1));
  const nextDay = toLocalYmd(addDaysToDate(today, 2));

  state.sources = [
    { id: 'dev_1', name: 'ฮักพอเป็นพิธี', url: DEV_MOCK_SHEET_URL, sheet: 'main', color: '#E05555', ok: true, rows: 4 },
    { id: 'dev_2', name: 'รุ่นพี่ที่เคารพ', url: DEV_MOCK_SHEET_URL, sheet: 'Sheet1', color: '#7AC943', ok: true, rows: 3 },
    { id: 'dev_3', name: 'อยากสิฮักได้ด้', url: DEV_MOCK_SHEET_URL, sheet: 'Sheet1', color: '#7B2CFF', ok: true, rows: 3 },
  ];
  state.annualSources = [DEV_MOCK_ANNUAL_SOURCE];
  state.tasks = normalizeTasks([
    buildDevTask('dev_1', 'ฮักพอเป็นพิธี', '#E05555', 2, ymd, '10:00', 'ปล่อย Teaser ซิงเกิลใหม่', 'TikTok / Reels', 'เบลล์', nextDay, 'กำลังดำเนินการ', 'KV', 'ดิว'),
    buildDevTask('dev_1', 'ฮักพอเป็นพิธี', '#E05555', 3, tomorrow, '14:30', 'ส่ง Pitch เพลย์ลิสต์', 'Spotify / JOOX', 'เอิร์ธ', nextDay, 'ยังไม่เริ่ม', 'AD', 'บี'),
    buildDevTask('dev_1', 'ฮักพอเป็นพิธี', '#E05555', 4, nextDay, '19:00', 'โพสต์ Live Session Cut', 'YouTube Shorts', 'เบลล์', nextDay, 'เสร็จแล้ว', 'MV MASTER 4K', 'ดิว'),
    buildDevTask('dev_2', 'รุ่นพี่ที่เคารพ', '#7AC943', 2, ymd, '11:00', 'เตรียม Caption โปรโมต', 'Facebook', 'เอิร์ธ', tomorrow, 'เสร็จแล้ว', 'MV ANOTHER VER.', 'บี'),
    buildDevTask('dev_2', 'รุ่นพี่ที่เคารพ', '#7AC943', 3, tomorrow, '16:00', 'ยิงโพสต์ Reminder', 'Facebook / TikTok', 'เบลล์', nextDay, 'กำลังดำเนินการ', 'ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ', 'ดิว'),
    buildDevTask('dev_3', 'อยากสิฮักได้ด้', '#7B2CFF', 2, ymd, '18:00', 'ตรวจ Artwork ก่อนโพสต์', 'Instagram', 'เอิร์ธ', tomorrow, 'ยังไม่เริ่ม', 'ส่งลงระบบ/ลิขสิทธิ์', 'บี'),
  ]);
  state.lastSync = new Date();
}

function buildDevAnnualPlanData() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonthIndex = now.getMonth();
  const nextMonthIndex = (currentMonthIndex + 1) % 12;
  const nextMonthYear = currentMonthIndex === 11 ? currentYear + 1 : currentYear;
  const currentMonthNumber = String(currentMonthIndex + 1).padStart(2, '0');
  const nextMonthNumber = String(nextMonthIndex + 1).padStart(2, '0');
  const currentMonthTitle = `${ANNUAL_MONTH_NAMES[currentMonthIndex]} ${currentYear}`;
  const nextMonthTitle = `${ANNUAL_MONTH_NAMES[nextMonthIndex]} ${nextMonthYear}`;
  const headers = [
    'ศิลปิน',
    'เพลง',
    'Project',
    'กำหนดปล่อย',
    'กำหนดถ่ายทำที่ช้าสุดที่เป็นไปได้',
    'Status',
    'Production',
    'เงื่อนไข',
    'ครีเอทีฟ',
    'Artwork',
  ];
  const rows = [
    buildDevAnnualMonthRow(3, currentMonthTitle, headers.length),
    buildDevAnnualRow(4, ['Song De', 'ฮักพอเป็นพิธี', 'MV', `15/${currentMonthNumber}/${currentYear}`, `09/${currentMonthNumber}/${currentYear}`, 'กำลังผลิต', 'ถ่าย MV', 'ต้องมี teaser ก่อนปล่อยเพลง', 'ทำ storyboard', 'รอ key visual']),
    buildDevAnnualRow(5, ['Bell Warisara', 'อยากสิฮักได้ด้', 'PR', `21/${currentMonthNumber}/${currentYear}`, `12/${currentMonthNumber}/${currentYear}`, 'รออนุมัติ', 'Content short', 'ใช้ caption bilingual', 'เขียน caption 3 platform', 'approved']),
    buildDevAnnualRow(6, ['Earth Anawin', 'รุ่นพี่ที่เคารพ', 'LIVE', `29/${currentMonthNumber}/${currentYear}`, `18/${currentMonthNumber}/${currentYear}`, 'เสร็จแล้ว', 'Live session', 'ลง YouTube Shorts ก่อน', 'ตัด highlight', 'done']),
    buildDevAnnualMonthRow(7, nextMonthTitle, headers.length),
    buildDevAnnualRow(8, ['Song De', 'ซ้อมใหญ่หน้าฝน', 'Campaign', `07/${nextMonthNumber}/${nextMonthYear}`, `30/${currentMonthNumber}/${currentYear}`, 'กำลังดำเนินการ', 'Artwork + Motion', 'ใช้รูปศิลปินแนวนอน', 'เตรียม motion loop', 'in progress']),
    buildDevAnnualRow(9, ['Nan Naphat', 'จังหวะเมือง', 'Single', `19/${nextMonthNumber}/${nextMonthYear}`, `08/${nextMonthNumber}/${nextMonthYear}`, 'เลื่อน', 'Photo set', 'รอ confirm location', 'ปรับ moodboard', 'delay']),
  ];

  return {
    url: DEV_MOCK_ANNUAL_SOURCE.url,
    sheet: DEV_MOCK_ANNUAL_SOURCE.sheet,
    sourceName: DEV_MOCK_ANNUAL_SOURCE.name,
    sourceCount: 1,
    headers,
    rows,
    filter: {
      year: _annualYearFilter,
      month: _annualMonthFilter,
      q: _annualSearchQuery,
    },
    updatedAt: new Date().toISOString(),
  };
}

function buildDevAnnualMonthRow(rowNumber, title, columnCount) {
  return {
    rowNumber,
    cells: [title, ...Array.from({ length: Math.max(0, columnCount - 1) }, () => '')],
  };
}

function buildDevAnnualRow(rowNumber, cells) {
  return {
    rowNumber,
    cells,
  };
}

function buildDevTask(sourceId, sourceName, sourceColor, rowNumber, date, time, detail, channel, owner, deadline, status, type, publishOwner = 'ทีมโปรโมต') {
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
    publishOwner,
    publishStatus: status === 'เสร็จแล้ว' ? 'เรียบร้อย' : 'ยังไม่ได้ลง',
    deadline,
    status,
    note: '',
    updatedAt: new Date(Date.now() - rowNumber * 3600000).toISOString(),
  };
}

function ensureDefaultTableDateRange() {
  if (state.filters.dateFrom || state.filters.dateTo) return;
  const range = getMonthDateRange();
  state.filters.dateFrom = range.from;
  state.filters.dateTo = range.to;
}

function syncTableDateInputs() {
  const dfEl = document.getElementById('fp-df');
  const dtEl = document.getElementById('fp-dt');
  if (dfEl) dfEl.value = state.filters.dateFrom || '';
  if (dtEl) dtEl.value = state.filters.dateTo || '';
  syncPromoteDateDisplays();
}

function formatCompactDisplayDate(value) {
  const [year, month, day] = String(value || '').split('-');
  if (!year || !month || !day) return '';
  return `${day}/${month}/${year}`;
}

function syncPromoteDateDisplays() {
  ['fp-df', 'fp-dt'].forEach(id => {
    const input = document.getElementById(id);
    const display = input?.closest('.date-input-shell')?.querySelector('.date-display');
    if (display) display.textContent = formatCompactDisplayDate(input.value);
  });
}

window.ppSyncPromoteDateDisplays = syncPromoteDateDisplays;

function isDefaultTableDateRange() {
  const range = getMonthDateRange();
  return state.filters.dateFrom === range.from && state.filters.dateTo === range.to;
}

// ── AUTH ──────────────────────────────────────────────────
async function handleAuthChange(firebaseUser) {
  if (firebaseUser) {
    try {
      // Verify allowlist on the backend before rendering cached workspace data.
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

      const renderedCache = restoreCachedAppState();
      if (!renderedCache && !hasPromoteWorkspaceData()) setLoading(true);
      showApp();
      renderCurrentPage();
      await initialLoad({ skipCacheRender: renderedCache });
      startRealtimeListener();
      startSheetPolling();
      startAnnualVersionPolling();

    } catch (err) {
      const message = String(err?.message || '');
      const isAuthError = /Email not allowed|Unauthorized|Login API rejected token|Invalid Firebase token/i.test(message);
      const title = isAuthError ? 'ไม่มีสิทธิ์เข้าใช้งาน' : 'โหลดข้อมูลหลังเข้าสู่ระบบไม่สำเร็จ';
      toast('err', title, getProductionErrorMessage(err));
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
  setLoginBusy(false);
  document.body.dataset.auth = 'login';
  document.getElementById('login-screen').style.display = 'block';
  document.getElementById('app').style.display = 'none';
}

function showApp() {
  setLoginBusy(false);
  document.body.dataset.auth = 'app';
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app').style.display = 'block';
  syncActivePageUi();
  renderUserIdentity();
}

// ── INITIAL LOAD ──────────────────────────────────────────
async function initialLoad({ skipCacheRender = false } = {}) {
  if (state.page === 'dash') renderCurrentPage();
  let renderedCache = false;
  if (!skipCacheRender && restoreCachedAppState()) {
    renderCurrentPage();
    renderedCache = true;
  }
  const shouldBlockForFreshData = !renderedCache && !hasPromoteWorkspaceData();
  if (shouldBlockForFreshData) setLoading(true);

  try {
    await refreshPromoteData();
    return true;

  } catch (err) {
    // ถ้า fresh load ล้มเหลว ลอง load จาก cache
    if (renderedCache) {
      toast('err', 'โหลดข้อมูลล่าสุดไม่สำเร็จ', 'แสดงข้อมูลที่บันทึกไว้ล่าสุดแทน');
      return true;
    } else if (restoreCachedAppState()) {
      renderCurrentPage();
      toast('err', 'โหลดข้อมูลไม่สำเร็จ', 'แสดงข้อมูลที่บันทึกไว้ล่าสุดแทน');
      return true;
    } else {
      toast('err', 'โหลดข้อมูลไม่สำเร็จ', getProductionErrorMessage(err));
      return false;
    }
  } finally {
    if (shouldBlockForFreshData) setLoading(false);
  }
}

// ── REALTIME LISTENER ─────────────────────────────────────
let _unsubscribe = null;
let _unsubscribeActivities = null;
let _unsubscribeVersion = null;
let _unsubscribeAnnualMetas = null;
let _unsubscribeAnnualRows = null;

function startRealtimeListener() {
  // ยกเลิก listener เก่าถ้ามี
  if (_unsubscribe) _unsubscribe();
  if (_unsubscribeActivities) _unsubscribeActivities();
  if (_unsubscribeVersion) _unsubscribeVersion();
  if (_unsubscribeAnnualMetas) _unsubscribeAnnualMetas();
  if (_unsubscribeAnnualRows) _unsubscribeAnnualRows();

  let firstSnapshot = true;
  _unsubscribe = listenTasks(changes => {
    if (firstSnapshot) {
      firstSnapshot = false;
      return;
    }
    _firestoreHealthyAt = Date.now();

    let hasChange = false;
    let hasExternalChange = false;
    let patchedTableOnly = state.page === 'table';

    changes.forEach(({ type, id, data }) => {
      if (!firestoreTaskBelongsToConnectedSource(id, data)) return;
      const isWebappChange = data.updatedVia === 'webapp';
      const previousTask = state.tasks.find(task => task.id === id);
      applyFirestoreChange(type, id, data);
      const nextTask = state.tasks.find(task => task.id === id);
      rememberRemoteStatusFromFirestore(nextTask, data);
      if (!isWebappChange && type === 'modified') pushSheetActivitiesFromTaskChange(previousTask, nextTask);
      if (!patchRealtimeTableChange(type, data, previousTask, nextTask)) {
        patchedTableOnly = false;
      }
      hasChange = true;
      if (!isWebappChange) hasExternalChange = true;
    });

    if (hasChange) {
      // re-render เฉพาะส่วนที่ต้องการ ไม่ reload ทั้งหน้า
      state.lastSync = new Date();
      schedulePersistAppCache();
      if (patchedTableOnly) {
        updateTableStats(getFilteredTasks());
      } else if (state.page === 'dash') {
        requestDashRender();
      } else {
        renderCurrentPage();
      }
      updateSyncBadge();
      const onDashOrReport = state.page === 'dash' || state.page === 'report';
      if (hasExternalChange || (hasChange && onDashOrReport)) {
        toast('ok', 'ข้อมูลตารางอัปเดตแล้ว', 'มีการปรับสถานะจากแหล่งข้อมูลล่าสุด');
      }
    }
  });

  _unsubscribeActivities = listenLatestActivities(items => {
    applyActivitiesFromBackend(items || [], { render: true });
  }, 20);

  _unsubscribeAnnualMetas = listenAnnualPlanMetas(items => {
    _annualPlanFirestoreMetas = Array.isArray(items) ? items : [];
    applyAnnualPlanFromFirestore({ render: state.page === 'table' && state.tableMode === 'annual' });
  });

  _unsubscribeAnnualRows = listenAnnualRows(items => {
    _annualPlanFirestoreRows = Array.isArray(items) ? items : [];
    applyAnnualPlanFromFirestore({ render: state.page === 'table' && state.tableMode === 'annual' });
  });

  let firstVersionSnapshot = true;
  _unsubscribeVersion = listenVersion(version => {
    if (firstVersionSnapshot) {
      firstVersionSnapshot = false;
      if (isRecentSheetStatusVersion(version)) applySheetStatusVersion(version);
      if (isRecentAnnualPlanVersion(version)) {
        markAnnualFirestoreSignal(version);
        handleAnnualPlanVersion(version);
      }
      return;
    }
    _firestoreHealthyAt = Date.now();
    if (isAnnualPlanVersion(version)) {
      markAnnualFirestoreSignal(version);
      handleAnnualPlanVersion(version);
      return;
    }
    applySheetStatusVersion(version);
  });
}

function startSheetPolling() {
  stopSheetPolling();
  scheduleSheetPolling(250);
}

function stopSheetPolling() {
  if (_sheetPollTimer) {
    window.clearTimeout(_sheetPollTimer);
    _sheetPollTimer = null;
  }
  _sheetPollInFlight = false;
}

function startAnnualVersionPolling() {
  stopAnnualVersionPolling();
  _annualVersionNoChangeTicks = 0;
  scheduleAnnualVersionPolling(750);
}

function stopAnnualVersionPolling() {
  if (_annualVersionPollTimer) {
    window.clearTimeout(_annualVersionPollTimer);
    _annualVersionPollTimer = null;
  }
  _annualVersionPollInFlight = false;
}

function scheduleAnnualVersionPolling(delay = getAnnualVersionPollDelay()) {
  if (!shouldPollAnnualVersion()) {
    stopAnnualVersionPolling();
    return;
  }
  if (_annualVersionPollTimer) window.clearTimeout(_annualVersionPollTimer);
  _annualVersionPollTimer = window.setTimeout(runAnnualVersionPolling, delay);
}

function shouldPollAnnualVersion() {
  return state.page === 'table' &&
    state.tableMode === 'annual' &&
    !document.hidden &&
    state.authed &&
    hasToken() &&
    !isDevBypass();
}

function getAnnualVersionPollDelay() {
  if (_annualVersionNoChangeTicks > ANNUAL_VERSION_IDLE_AFTER) return ANNUAL_VERSION_POLL_IDLE_MS;
  if (_annualVersionNoChangeTicks > ANNUAL_VERSION_SLOW_AFTER) return ANNUAL_VERSION_POLL_SLOW_MS;
  return ANNUAL_VERSION_POLL_MS;
}

async function runAnnualVersionPolling() {
  if (!shouldPollAnnualVersion()) {
    stopAnnualVersionPolling();
    return;
  }
  if (_annualVersionPollInFlight) {
    scheduleAnnualVersionPolling();
    return;
  }
  if (isRecentAnnualFirestoreSignal()) {
    scheduleAnnualVersionPolling();
    return;
  }

  _annualVersionPollInFlight = true;
  try {
    const info = await api.getAnnualPlanVersion();
    const nextToken = String(info?.version || info?.updatedAt || '');
    if (_lastAnnualVersionToken && nextToken && nextToken !== _lastAnnualVersionToken) {
      _annualVersionNoChangeTicks = 0;
      handleAnnualPlanVersion({
        updatedVia: 'annualSheet',
        updatedAt: info?.updatedAt || new Date().toISOString(),
      });
    } else {
      _annualVersionNoChangeTicks++;
    }
    if (nextToken) _lastAnnualVersionToken = nextToken;
  } catch (err) {
    console.warn('Annual version polling failed:', err);
  } finally {
    _annualVersionPollInFlight = false;
    scheduleAnnualVersionPolling();
  }
}

function getSheetPollDelay() {
  if (document.hidden) return SHEET_POLL_HIDDEN_MS;
  if (Date.now() < _sheetPollBurstUntil) return SHEET_POLL_BURST_MS;
  if (state.page === 'table' && state.tableMode === 'promote') {
    return _sheetPollNoChangeTicks > SHEET_POLL_BACKOFF_AFTER
      ? SHEET_POLL_ACTIVE_BACKOFF_MS
      : SHEET_POLL_ACTIVE_MS;
  }
  return SHEET_POLL_IDLE_MS;
}

function boostSheetPolling(durationMs = 45000) {
  _sheetPollBurstUntil = Math.max(_sheetPollBurstUntil, Date.now() + durationMs);
}

function scheduleSheetPolling(delay = getSheetPollDelay()) {
  if (_sheetPollTimer) window.clearTimeout(_sheetPollTimer);
  _sheetPollTimer = window.setTimeout(runSheetPolling, delay);
}

function beginSourceMutation() {
  _sourceMutationSeq += 1;
  _sourceMutationInFlight += 1;
  _promoteSnapshotPromise = null;
  return _sourceMutationSeq;
}

function endSourceMutation() {
  _sourceMutationInFlight = Math.max(0, _sourceMutationInFlight - 1);
}

function getSourceRefreshGuard() {
  return {
    seq: _sourceMutationSeq,
    inFlight: _sourceMutationInFlight,
  };
}

function shouldIgnoreSourceRefresh(guard) {
  return !guard || guard.seq !== _sourceMutationSeq || guard.inFlight > 0;
}

async function runSheetPolling() {
  if (isDevBypass() || !state.authed || !hasToken()) return;
  if (document.hidden || _sheetPollInFlight) {
    scheduleSheetPolling();
    return;
  }

  const forceFreshSheetRead = shouldForceFreshSheetPolling();

  // Firestore listeners are the primary realtime path; GAS is only an adaptive fallback.
  if (!forceFreshSheetRead) {
    scheduleSheetPolling();
    return;
  }

  _sheetPollInFlight = true;
  const sourceRefreshGuard = getSourceRefreshGuard();
  try {
    const { sources, annualSources, tasks } = await loadPromoteData(forceFreshSheetRead);
    if (shouldIgnoreSourceRefresh(sourceRefreshGuard)) return;
    markPromoteRefreshComplete();
    const applied = applyFreshSheetData(sources, tasks, { annualSources, reason: 'poll' });
    if (applied) {
      _sheetPollNoChangeTicks = 0;
      boostSheetPolling();
    } else {
      _sheetPollNoChangeTicks++;
    }
  } catch (err) {
    _sheetPollNoChangeTicks++;
    console.warn('Sheet polling failed:', err);
  } finally {
    _sheetPollInFlight = false;
    scheduleSheetPolling();
  }
}

function shouldForceFreshSheetPolling() {
  if (state.page === 'table' && state.tableMode === 'annual') return false;
  if (isRecentFirestoreSignal()) return false;
  if (Date.now() < _sheetPollBurstUntil) return true;
  const fallbackDelay = state.page === 'table' && state.tableMode === 'promote'
    ? getSheetPollDelay()
    : SHEET_POLL_IDLE_MS;
  return !_lastPromoteRefreshAt || Date.now() - _lastPromoteRefreshAt >= fallbackDelay;
}

function isRecentFirestoreSignal(windowMs = FIRESTORE_HEALTHY_GRACE_MS) {
  return Boolean(_firestoreHealthyAt && Date.now() - _firestoreHealthyAt < windowMs);
}

function isRecentSheetStatusVersion(version, windowMs = 2 * 60 * 1000) {
  if (version?.updatedVia !== 'sheet') return false;
  const updatedAt = new Date(version.updatedAt || 0).getTime();
  return Boolean(updatedAt && Date.now() - updatedAt <= windowMs);
}

function isAnnualPlanVersion(version) {
  return version?.updatedVia === 'annualSheet' || version?.sourceType === 'annual';
}

function isRecentAnnualPlanVersion(version, windowMs = 2 * 60 * 1000) {
  if (!isAnnualPlanVersion(version)) return false;
  const updatedAt = new Date(version.updatedAt || 0).getTime();
  return Boolean(updatedAt && Date.now() - updatedAt <= windowMs);
}

function markAnnualFirestoreSignal(version) {
  _annualFirestoreSignalAt = Date.now();
  _annualVersionNoChangeTicks = 0;
  const token = String(version?.version || version?.updatedAt || '');
  if (token) _lastAnnualVersionToken = token;
}

function isRecentAnnualFirestoreSignal() {
  return Boolean(_annualFirestoreSignalAt && Date.now() - _annualFirestoreSignalAt < ANNUAL_FIRESTORE_GRACE_MS);
}

function handleAnnualPlanVersion(version) {
  if (!isAnnualPlanVersion(version) || isDevBypass() || !state.authed || !hasToken()) return;
  _dashboardAnnualPlanData = null;
  _dashboardAnnualPlanRequestKey = '';
  if (state.page === 'table' && state.tableMode === 'annual') {
    if (applyAnnualPlanFromFirestore({ render: true })) return;
    scheduleAnnualPlanRealtimeRefresh();
    return;
  }
  _annualPlanData = null;
  if (state.page === 'dash') requestDashRender();
}

function scheduleAnnualPlanRealtimeRefresh(delay = ANNUAL_REALTIME_DEBOUNCE_MS) {
  if (_annualPlanRealtimeTimer) window.clearTimeout(_annualPlanRealtimeTimer);
  _annualPlanRealtimeTimer = window.setTimeout(refreshAnnualPlanFromRealtime, delay);
}

function refreshAnnualPlanFromRealtime() {
  _annualPlanRealtimeTimer = null;
  if (isDevBypass() || !state.authed || !hasToken()) return;
  if (!(state.page === 'table' && state.tableMode === 'annual')) {
    _annualPlanData = null;
    return;
  }

  const elapsed = Date.now() - _annualPlanLastRefreshAt;
  if (_annualPlanLastRefreshAt && elapsed < ANNUAL_PLAN_MIN_REFRESH_MS) {
    scheduleAnnualPlanRealtimeRefresh(ANNUAL_PLAN_MIN_REFRESH_MS - elapsed);
    return;
  }

  if (_annualPlanRealtimePromise) {
    _annualPlanRealtimeQueued = true;
    return;
  }

  if (applyAnnualPlanFromFirestore({ render: true })) {
    _annualPlanLastRefreshAt = Date.now();
    return;
  }

  _annualPlanLastRefreshAt = Date.now();
  _annualPlanRealtimePromise = loadAnnualPlan({ force: true, preserveExisting: true })
    .then(() => {
      state.lastSync = new Date();
      updateSyncBadge();
    })
    .catch(err => {
      console.warn('Annual plan realtime refresh failed:', err);
    })
    .finally(() => {
      _annualPlanRealtimePromise = null;
      if (_annualPlanRealtimeQueued) {
        _annualPlanRealtimeQueued = false;
        scheduleAnnualPlanRealtimeRefresh(250);
      }
    });
}

function applySheetStatusVersion(version) {
  if (version?.updatedVia !== 'sheet') return;
  const field = version.field === 'publishStatus' ? 'publishStatus' : version.field === 'status' ? 'status' : '';
  if (!field || !version.sourceId || !version.rowNumber || !version.status) {
    refreshAfterSheetVersion();
    return;
  }

  const rowNumber = Number(version.rowNumber);
  const task = state.tasks.find(item =>
    String(item.sourceId) === String(version.sourceId) &&
    Number(item.rowNumber) === rowNumber
  );
  if (!task) {
    // Give listenTasks 2s to deliver the task from Firestore before falling back to GAS
    const sid = String(version.sourceId);
    const rn = rowNumber;
    setTimeout(() => {
      const found = state.tasks.find(t => String(t.sourceId) === sid && Number(t.rowNumber) === rn);
      if (!found) refreshAfterSheetVersion();
    }, 2000);
    return;
  }

  if (task[field] !== version.status) {
    applyTaskUpdate(version.sourceId, rowNumber, version.status, field);
  }
  const patched = state.page === 'table' &&
    !shouldRerenderTableForStatusChange(field) &&
    patchStatusCell(version.sourceId, rowNumber, version.status, field, updateStatus);

  persistAppCache(state.sources, state.tasks, state.annualSources);
  if (patched) {
    updateTableStats(getFilteredTasks());
  } else if (state.page === 'dash') {
    requestDashRender();
  } else {
    renderCurrentPage();
  }
  updateSyncBadge();
}

function refreshAfterSheetVersion() {
  if (_sheetVersionRefreshPromise || isDevBypass() || !state.authed || !hasToken()) return;

  const sourceRefreshGuard = getSourceRefreshGuard();
  _sheetVersionRefreshPromise = loadPromoteData(true)
    .then(({ sources, annualSources, tasks }) => {
      if (shouldIgnoreSourceRefresh(sourceRefreshGuard)) return;
      markPromoteRefreshComplete();
      applyFreshSheetData(sources, tasks, { annualSources, forceRender: true, reason: 'version' });
    })
    .catch(err => {
      console.warn('Sheet version refresh failed:', err);
    })
    .finally(() => {
      _sheetVersionRefreshPromise = null;
    });
}

function applyFreshSheetData(sources, rawTasks, { annualSources = state.annualSources, forceRender = false, reason = 'fresh' } = {}) {
  const previousTasks = state.tasks.slice();
  const protectedPreviousTasks = applyPendingStatusOverrides(previousTasks);
  const nextTasks = applyPendingStatusOverrides(normalizeTasks(rawTasks));
  const nextAnnualSources = mergeSourceLists(state.annualSources, annualSources);
  const diff = diffTaskLists(protectedPreviousTasks, nextTasks);
  const sourcesChanged = haveSourcesChanged(state.sources, sources);
  const annualSourcesChanged = haveSourcesChanged(state.annualSources, nextAnnualSources);

  if (!forceRender && !sourcesChanged && !annualSourcesChanged && !diff.hasChanges) return false;

  state.sources = sources;
  state.annualSources = nextAnnualSources;
  pushActivitiesFromTaskLists(protectedPreviousTasks, nextTasks);
  state.tasks = nextTasks;
  state.lastSync = new Date();
  persistAppCache(state.sources, state.tasks, state.annualSources);
  if (sourcesChanged) buildSourceChips(state.sources);

  if (annualSourcesChanged) _annualPlanData = null;
  if (forceRender || sourcesChanged || annualSourcesChanged || diff.needsFullRender || state.page !== 'table') {
    if (state.page === 'dash') requestDashRender();
    else renderCurrentPage();
  } else {
    patchSheetStatusDiffs(diff.statusChanges);
    updateTableStats(getFilteredTasks());
  }
  updateSyncBadge();
  return true;
}

function diffTaskLists(previousTasks = [], nextTasks = []) {
  const previousById = new Map(previousTasks.map(task => [task.id, task]));
  const nextIds = new Set(nextTasks.map(task => task.id));
  const statusChanges = [];
  let needsFullRender = previousTasks.length !== nextTasks.length;

  previousTasks.forEach(task => {
    if (!nextIds.has(task.id)) needsFullRender = true;
  });

  nextTasks.forEach(nextTask => {
    const previousTask = previousById.get(nextTask.id);
    if (!previousTask) {
      needsFullRender = true;
      return;
    }
    if (!hasOnlyStatusDiff(previousTask, nextTask)) needsFullRender = true;
    if (previousTask.status !== nextTask.status) {
      statusChanges.push({ task: nextTask, field: 'status', status: nextTask.status });
    }
    if (previousTask.publishStatus !== nextTask.publishStatus) {
      statusChanges.push({ task: nextTask, field: 'publishStatus', status: nextTask.publishStatus });
    }
  });

  return {
    hasChanges: needsFullRender || statusChanges.length > 0,
    needsFullRender,
    statusChanges,
  };
}

function patchSheetStatusDiffs(statusChanges = []) {
  if (statusChanges.some(change => shouldRerenderTableForStatusChange(change.field))) {
    renderCurrentPage();
    return;
  }
  statusChanges.forEach(change => {
    patchStatusCell(change.task.sourceId, change.task.rowNumber, change.status, change.field, updateStatus);
  });
}

function haveSourcesChanged(previousSources = [], nextSources = []) {
  if (previousSources.length !== nextSources.length) return true;
  return previousSources.some((source, index) => {
    const next = nextSources[index] || {};
    return ['id', 'name', 'sheet', 'color', 'ok', 'rows'].some(key =>
      String(source?.[key] ?? '') !== String(next?.[key] ?? '')
    );
  });
}

function patchRealtimeTableChange(type, data, previousTask, nextTask) {
  if (state.page !== 'table' || type !== 'modified' || !previousTask || !nextTask) return false;

  let patched = false;
  if (previousTask.status !== nextTask.status) {
    if (shouldRerenderTableForStatusChange('status')) return false;
    patched = patchStatusCell(nextTask.sourceId, nextTask.rowNumber, nextTask.status, 'status', updateStatus) || patched;
  }
  if (previousTask.publishStatus !== nextTask.publishStatus) {
    if (shouldRerenderTableForStatusChange('publishStatus')) return false;
    patched = patchStatusCell(nextTask.sourceId, nextTask.rowNumber, nextTask.publishStatus, 'publishStatus', updateStatus) || patched;
  }

  return patched && hasOnlyStatusDiff(previousTask, nextTask);
}

function hasOnlyStatusDiff(previousTask, nextTask) {
  const ignoredKeys = new Set(['status', 'publishStatus', 'updatedAt', 'updatedAtServer', 'updatedVia', 'day', '_searchText']);
  const keys = new Set([...Object.keys(previousTask || {}), ...Object.keys(nextTask || {})]);
  for (const key of keys) {
    if (ignoredKeys.has(key)) continue;
    if (String(previousTask?.[key] ?? '') !== String(nextTask?.[key] ?? '')) return false;
  }
  return true;
}

// ── SYNC (manual) ─────────────────────────────────────────
export async function syncAll() {
  if (_manualSyncInFlight) return;
  _manualSyncInFlight = true;
  setSyncButtonBusy(true);
  setLoading(true);
  try {
    if (state.page === 'table' && state.tableMode === 'annual') {
      await loadAnnualPlan({ force: true, preserveExisting: true });
      state.lastSync = new Date();
      updateSyncBadge();
      toast('ok', 'อัปเดตตารางแล้ว', 'ตารางแผนประจำปีเป็นข้อมูลล่าสุด');
      return;
    }

    await refreshPromoteData({ force: true });
    toast('ok', 'อัปเดตตารางโปรโมตเพลงแล้ว', getPromoteSyncToastBody(state.sources.length));
  } catch (err) {
    const isPromoteTable = state.page === 'table' && state.tableMode === 'promote';
    const isAnnualTable = state.page === 'table' && state.tableMode === 'annual';
    const message = isPromoteTable
      ? 'ไม่สามารถดึงข้อมูลตารางโปรโมตเพลงได้ กรุณาลองใหม่อีกครั้ง'
      : isAnnualTable
        ? 'ไม่สามารถดึงข้อมูลตารางแผนประจำปีได้ กรุณาลองใหม่อีกครั้ง'
        : 'ไม่สามารถดึงข้อมูลล่าสุดได้ กรุณาลองใหม่อีกครั้ง';
    const title = isPromoteTable || isAnnualTable
      ? 'อัปเดตตารางไม่สำเร็จ'
      : 'อัปเดตข้อมูลไม่สำเร็จ';
    toast('err', title, getProductionErrorMessage(err, message));
  } finally {
    setLoading(false);
    _manualSyncInFlight = false;
    setSyncButtonBusy(false);
  }
}

async function loadFreshData() {
  try {
    return await api.bootstrap();
  } catch (err) {
    if (!isUnknownActionError(err, 'bootstrap')) {
      throw err;
    }
    const [sources, annualSources, tasks] = await Promise.all([
      api.getSources(),
      api.getAnnualSources().catch(sourceErr => {
        if (String(sourceErr.message || '').includes('Unknown action: getAnnualSources')) return [];
        throw sourceErr;
      }),
      api.getAllTasks(),
    ]);
    return { sources, annualSources, tasks };
  }
}

async function loadPromoteData(fresh = false) {
  if (_supportsPromoteBootstrap) {
    try {
      return await api.getPromoteBootstrap(fresh);
    } catch (err) {
      if (!isUnknownActionError(err, 'getPromoteBootstrap')) throw err;
      _supportsPromoteBootstrap = false;
    }
  }

  const [sources, tasks, annualSources] = await Promise.all([
    api.getSources(),
    api.getAllTasks(),
    api.getAnnualSources().catch(sourceErr => {
      if (String(sourceErr.message || '').includes('Unknown action: getAnnualSources')) return undefined;
      throw sourceErr;
    }),
  ]);
  return { sources, annualSources, tasks };
}

function isUnknownActionError(err, action) {
  return String(err?.message || '').includes(`Unknown action: ${action}`);
}

function fetchDashboardActivities() {
  return api.getActivities(DASH_ACTIVITY_LIMIT);
}

async function refreshPromoteData({ render = true, force = false } = {}) {
  const sourceRefreshGuard = getSourceRefreshGuard();
  const snapshot = force
    ? await loadPromoteSnapshot(true)
    : await getPromoteSnapshot();
  if (shouldIgnoreSourceRefresh(sourceRefreshGuard)) return snapshot;
  applyPromoteSnapshot(snapshot, { render });
  return snapshot;
}

function getPromoteSnapshot() {
  if (!_promoteSnapshotPromise) {
    _promoteSnapshotPromise = loadPromoteSnapshot()
      .finally(() => {
        _promoteSnapshotPromise = null;
      });
  }
  return _promoteSnapshotPromise;
}

async function loadPromoteSnapshot(fresh = false) {
  const [{ sources, annualSources, tasks }, activityItems] = await Promise.all([
    loadPromoteData(fresh),
    fetchDashboardActivities().catch(err => {
      console.warn('Activity preload failed:', err);
      return [];
    }),
  ]);
  return { sources, annualSources, tasks, activityItems };
}

function applyPromoteSnapshot({ sources = [], annualSources = [], tasks = [], activityItems = [] } = {}, { render = true } = {}) {
  const previousTasks = applyPendingStatusOverrides(state.tasks.slice());
  const nextTasks = applyPendingStatusOverrides(normalizeTasks(tasks));
  state.sources = sources || [];
  state.annualSources = mergeSourceLists(state.annualSources, annualSources);
  pushActivitiesFromTaskLists(previousTasks, nextTasks);
  state.tasks = nextTasks;
  state.lastSync = new Date();
  markPromoteRefreshComplete();
  applyActivitiesFromBackend(activityItems, { render: false });
  persistAppCache(state.sources, state.tasks, state.annualSources);
  buildSourceChips(state.sources);
  if (render) renderCurrentPage();
  updateSyncBadge();
}

function mergeSourceLists(previousSources = [], incomingSources = []) {
  if (!Array.isArray(incomingSources)) return previousSources || [];
  if (!incomingSources.length) return [];
  const previousById = new Map((previousSources || []).map(source => [String(source.id), source]));
  return incomingSources.map(source => ({
    ...(previousById.get(String(source.id)) || {}),
    ...source,
  }));
}

function hasPromoteWorkspaceData() {
  return Boolean(state.sources.length || state.tasks.length);
}

function isPromoteDataFresh() {
  return _lastPromoteRefreshAt && Date.now() - _lastPromoteRefreshAt < PROMOTE_DATA_FRESH_MS;
}

function markPromoteRefreshComplete() {
  _lastPromoteRefreshAt = Date.now();
}

// ── NAVIGATION ────────────────────────────────────────────
function normalizeAccessRole(role) {
  return String(role || '').trim().toLowerCase();
}

function canAccessPage(page) {
  if (page !== 'report') return true;
  return REPORT_ACCESS_ROLES.has(normalizeAccessRole(state.user?.role));
}

function getFallbackPage() {
  return 'dash';
}

function enforceCurrentPageAccess() {
  if (canAccessPage(state.page)) return false;
  state.page = getFallbackPage();
  localStorage.setItem(PAGE_STORAGE_KEY, state.page);
  return true;
}

function syncPageAccessUi() {
  const canViewReport = canAccessPage('report');
  document.querySelectorAll('[data-page="report"]').forEach(el => {
    el.hidden = !canViewReport;
    el.style.display = canViewReport ? '' : 'none';
    el.setAttribute('aria-hidden', String(!canViewReport));
    if ('disabled' in el) el.disabled = !canViewReport;
  });
}

function bindNav() {
  document.querySelectorAll('[data-page]').forEach(btn => {
    if (btn.dataset.page === 'table' && btn.dataset.tableMode) {
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        selectTableMode(btn.dataset.tableMode, btn);
      });
      return;
    }
    btn.addEventListener('click', () => navigateTo(btn.dataset.page, btn));
  });

  document.querySelectorAll('[data-table-mode]:not([data-page])').forEach(btn => {
    btn.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      selectTableMode(btn.dataset.tableMode);
    });
  });

  document.addEventListener('click', closeTableNavMenu);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeTableNavMenu();
  });

  document.addEventListener('filter:src', event => {
    state.filters.src = event.detail || 'all';
    updateFilterCount();
    renderCurrentPage();
  });
}

export function navigateTo(page, btn) {
  if (!VALID_PAGES.has(page)) return;
  if (!canAccessPage(page)) {
    closeTableNavMenu();
    state.page = getFallbackPage();
    localStorage.setItem(PAGE_STORAGE_KEY, state.page);
    syncActivePageUi();
    renderCurrentPage();
    return;
  }
  state.page = page;
  localStorage.setItem(PAGE_STORAGE_KEY, page);
  syncActivePageUi(btn);
  renderCurrentPage();
  if (page === 'table' && state.tableMode === 'annual') {
    warmAnnualPlanData();
    scheduleAnnualVersionPolling(100);
  } else {
    stopAnnualVersionPolling();
  }
  refreshAfterTopbarNavigation();
}

function setTableMode(mode) {
  if (!VALID_TABLE_MODES.has(mode)) return;
  state.tableMode = mode;
  localStorage.setItem(TABLE_MODE_STORAGE_KEY, mode);
  syncTableModeUi();
  if (mode === 'annual' && state.page === 'table') {
    warmAnnualPlanData();
    scheduleAnnualVersionPolling(100);
  } else {
    stopAnnualVersionPolling();
  }
}

function getTableModeNavButton(mode = state.tableMode) {
  return document.querySelector(`[data-page="table"][data-table-mode="${mode}"]`);
}

function isTableModeNavButton(btn) {
  return !!btn?.matches?.('[data-page="table"][data-table-mode]');
}

function selectTableMode(mode, btn = null) {
  setTableMode(mode);
  closeTableNavMenu();
  navigateTo('table', btn || getTableModeNavButton(mode) || document.getElementById('tableNavBtn'));
}

function exposeTableNavHelpers() {
  window.__ppToggleTableNav = event => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    event?.stopImmediatePropagation?.();
    toggleTableNavMenu();
  };
  window.__ppSelectTableMode = (event, mode) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    event?.stopImmediatePropagation?.();
    const btn = isTableModeNavButton(event?.currentTarget) ? event.currentTarget : getTableModeNavButton(mode);
    selectTableMode(mode, btn);
  };
  window.__ppRefreshAnnual = event => {
    event?.preventDefault?.();
    refreshAnnualPlan();
  };
  window.addEventListener('scroll', closeTableNavMenu, { passive: true });
  document.querySelectorAll('#page-table .tscroll').forEach(el => {
    el.addEventListener('scroll', closeTableNavMenu, { passive: true });
  });
}

function syncTableModeUi() {
  const mode = VALID_TABLE_MODES.has(state.tableMode) ? state.tableMode : 'promote';
  document.querySelectorAll('[data-table-mode]').forEach(btn => {
    const active = btn.dataset.tableMode === mode;
    const isTopTableNav = btn.matches?.('[data-page="table"]');
    const selected = active && (!isTopTableNav || state.page === 'table');
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-checked', String(selected));
    btn.setAttribute('aria-selected', String(selected));
    if (isTopTableNav && selected) btn.setAttribute('aria-current', 'page');
    else if (isTopTableNav) btn.removeAttribute('aria-current');
  });
  const promoteView = document.getElementById('tablePromoteView');
  const annualView = document.getElementById('tableAnnualView');
  if (promoteView) promoteView.hidden = mode !== 'promote';
  if (annualView) annualView.hidden = mode !== 'annual';
}

function toggleTableNavMenu() {
  const menu = document.getElementById('tableNavMenu');
  const btn = document.getElementById('tableNavBtn');
  if (!menu || !btn) return;
  const shouldOpen = menu.hidden;
  menu.hidden = !shouldOpen;
  btn.setAttribute('aria-expanded', String(shouldOpen));
}

function closeTableNavMenu() {
  const menu = document.getElementById('tableNavMenu');
  const btn = document.getElementById('tableNavBtn');
  if (!menu || !btn) return;
  menu.hidden = true;
  btn.setAttribute('aria-expanded', 'false');
}

function refreshAfterTopbarNavigation() {
  if (isDevBypass() || !state.authed || !hasToken()) return;
  if (_navRefreshPromise) {
    _navRefreshQueued = true;
    return;
  }

  if (state.page === 'table' && state.tableMode === 'annual') {
    setLoading(true);
    _navRefreshPromise = loadAnnualPlan({ force: true, preserveExisting: true })
      .then(() => {
        state.lastSync = new Date();
        updateSyncBadge();
      })
      .catch(err => {
        console.error('Annual plan refresh failed:', err);
      })
      .finally(() => {
        setLoading(false);
        _navRefreshPromise = null;
        if (_navRefreshQueued) {
          _navRefreshQueued = false;
          refreshAfterTopbarNavigation();
        }
      });
    return;
  }

  if (state.page === 'settings') {
    setLoading(true);
    const sourceRefreshGuard = getSourceRefreshGuard();
    _navRefreshPromise = loadFreshData()
      .then(({ sources, annualSources, tasks }) => {
        if (shouldIgnoreSourceRefresh(sourceRefreshGuard)) return;
        applyPromoteSnapshot({ sources, annualSources, tasks }, { render: true });
      })
      .catch(err => {
        console.error('Settings refresh failed:', err);
      })
      .finally(() => {
        setLoading(false);
        _navRefreshPromise = null;
        if (_navRefreshQueued) {
          _navRefreshQueued = false;
          refreshAfterTopbarNavigation();
        }
      });
    return;
  }

  if (isPromoteDataFresh()) return;

  const shouldShowLoader = !hasPromoteWorkspaceData();
  if (shouldShowLoader) setLoading(true);
  _navRefreshPromise = refreshPromoteData({ force: true })
    .catch(err => {
      console.error('Topbar refresh failed:', err);
    })
    .finally(() => {
      if (shouldShowLoader) setLoading(false);
      _navRefreshPromise = null;
      if (state.page === 'table') scheduleSheetPolling(getSheetPollDelay());
      if (_navRefreshQueued) {
        _navRefreshQueued = false;
        refreshAfterTopbarNavigation();
      }
    });
}

function syncActivePageUi(activeBtn) {
  enforceCurrentPageAccess();
  syncPageAccessUi();
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('[data-page]').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + state.page)?.classList.add('active');
  setSettingsRefreshBusy(state.loading && state.page === 'settings');
  if (activeBtn) {
    activeBtn.classList.add('active');
    syncTableModeUi();
    return;
  }
  const activeNav = state.page === 'table'
    ? getTableModeNavButton(state.tableMode)
    : document.querySelector(`[data-page="${state.page}"]`);
  activeNav?.classList.add('active');
  syncTableModeUi();
}

function requestDashRender() {
  if (state.page !== 'dash') return;
  if (_dashRenderTimer) return;
  _dashRenderTimer = window.setTimeout(() => {
    _dashRenderTimer = null;
    if (state.page === 'dash') {
      renderDash(state, getStats(), buildDashboardAnnualSummary());
      warmDashboardAnnualPlan();
    }
  }, DASH_RENDER_DEBOUNCE_MS);
}

function renderCurrentPage() {
  if (enforceCurrentPageAccess()) syncActivePageUi();
  switch (state.page) {
    case 'dash':
      renderDash(state, getStats(), buildDashboardAnnualSummary());
      warmDashboardAnnualPlan();
      break;
    case 'table':
      syncTableModeUi();
      if (state.tableMode === 'annual') {
        updateTableStats([]);
        if (!hasAnnualPlanSources()) {
          _annualPlanData = buildAnnualNoSourceData();
        } else {
          restoreCachedAnnualPlan();
        }
        renderAnnualPlan();
        warmAnnualPlanData();
        break;
      }
      ensureDefaultTableDateRange();
      initFilterOptions(state.tasks);
      syncTableDateInputs();
      updateFilterCount();
      renderTable(getFilteredTasks(), state.sources, updateStatus, {
        totalTasks: state.tasks.length,
        activeFilters: getPromoteActiveFilterLabels(),
      });
      break;
    case 'report':
      initReportFilter(state);
      renderReport(getReportTasksFromDom(), state.sources);
      break;
    case 'settings': renderSettings(state.sources, state.annualSources); break;
  }
}

function getActivityActorLabel() {
  return String(
    state.user?.fullName ||
    state.user?.name ||
    state.user?.email ||
    'ระบบ'
  ).trim() || 'ระบบ';
}

const ANNUAL_MONTH_NAMES = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const ANNUAL_YEAR_OPTIONS = Array.from({ length: 11 }, (_, index) => String(2026 + index));
const ANNUAL_MONTH_RE = new RegExp(`^(${ANNUAL_MONTH_NAMES.join('|')})`);

function getAnnualDefaultYearFilter() {
  const currentYear = String(new Date().getFullYear());
  return ANNUAL_YEAR_OPTIONS.includes(currentYear) ? currentYear : '';
}

function isAnnualMonthHeader(cells, headerCount) {
  if (!ANNUAL_MONTH_RE.test(String(cells?.[0] || '').trim())) return false;
  for (let i = 1; i < headerCount; i++) {
    if (String(cells?.[i] || '').trim()) return false;
  }
  return true;
}

function getAnnualMonthTaskCounts(rows, headerCount) {
  const counts = new Map();
  let activeMonthIndex = -1;

  rows.forEach((row, index) => {
    const cells = row.cells || [];
    if (isAnnualMonthHeader(cells, headerCount)) {
      activeMonthIndex = index;
      counts.set(index, 0);
      return;
    }
    if (activeMonthIndex === -1) return;
    if (!cells.some(cell => String(cell || '').trim())) return;
    counts.set(activeMonthIndex, (counts.get(activeMonthIndex) || 0) + 1);
  });

  return counts;
}

function getAnnualMonthTitle(cells) {
  return String(cells?.[0] || '').trim();
}

function getAnnualDisplayMonthTitle(title) {
  const parsed = parseAnnualMonthTitle(title);
  if (!parsed) return String(title || '').trim();
  return [parsed.monthName, parsed.displayYear].filter(Boolean).join(' ');
}

function getAnnualDisplayYear(yearToken) {
  const value = String(yearToken || '').trim();
  if (!value) return '';
  const year = Number(value);
  if (!Number.isFinite(year)) return '';
  if (value.length <= 2) return String(2000 + year);
  if (year >= 2400) return String(year - 543);
  return String(year);
}

function parseAnnualMonthTitle(title) {
  const text = String(title || '').trim();
  const match = text.match(new RegExp(`^(${ANNUAL_MONTH_NAMES.join('|')})(?:\\s+([0-9]{2,4}))?`));
  if (!match) return null;
  const monthName = match[1];
  const yearToken = match[2] || '';
  return {
    monthName,
    monthIndex: ANNUAL_MONTH_NAMES.indexOf(monthName),
    yearToken,
    displayYear: getAnnualDisplayYear(yearToken),
  };
}

function buildAnnualMonthYearOptions() {
  return {
    monthOptions: ANNUAL_MONTH_NAMES.map((monthName, index) => ({ monthName, index })),
    yearOptions: ANNUAL_YEAR_OPTIONS,
  };
}

function getDashboardAnnualPeriod(now = new Date()) {
  const monthIndex = now.getMonth();
  return {
    year: String(now.getFullYear()),
    monthIndex,
    monthName: ANNUAL_MONTH_NAMES[monthIndex] || '',
  };
}

function getDashboardAnnualRequestKey(period = getDashboardAnnualPeriod()) {
  return [getAnnualPlanSourceKey(), period.year, period.monthName].join('|');
}

function getDashboardAnnualColumnIndex(headers, kind) {
  const normalized = headers.map(header => String(header || '').trim().toLowerCase());
  const exactMatchers = {
    song: value => value === 'เพลง' || value === 'ชื่อเพลง',
    artist: value => value === 'ศิลปิน' || value === 'ชื่อศิลปิน',
    status: value => value === 'status' || value === 'สถานะ' || value === 'สถานะเพลง',
  };
  const exactIndex = normalized.findIndex(exactMatchers[kind] || (() => false));
  if (exactIndex >= 0) return exactIndex;
  return headers.findIndex(header => getAnnualColumnKind(header) === kind);
}

function buildDashboardAnnualSummary() {
  const { year, monthName } = getDashboardAnnualPeriod();
  const emptySummary = { year, monthName, total: 0, items: [] };
  if (!hasAnnualPlanSources()) return { mode: 'no-source', ...emptySummary };
  if (_dashboardAnnualPlanError && !_dashboardAnnualPlanData) {
    return { mode: 'error', ...emptySummary, message: _dashboardAnnualPlanError };
  }

  const data = _dashboardAnnualPlanData;
  if (!data) return { mode: 'loading', ...emptySummary };
  if (data.noSource || data.emptyReason === 'noAnnualSource') {
    return { mode: 'no-source', ...emptySummary };
  }

  const headers = Array.isArray(data.headers) ? data.headers : [];
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const songIndex = getDashboardAnnualColumnIndex(headers, 'song');
  const artistIndex = getDashboardAnnualColumnIndex(headers, 'artist');
  const statusIndex = getDashboardAnnualColumnIndex(headers, 'status');
  if (songIndex < 0 && artistIndex < 0 && statusIndex < 0) {
    return { mode: 'ready', ...emptySummary };
  }

  let activeMonthName = '';
  let activeYear = '';
  const items = [];
  const seen = new Set();
  rows.forEach(row => {
    const cells = Array.isArray(row?.cells) ? row.cells : [];
    if (isAnnualMonthHeader(cells, headers.length)) {
      const parsedMonth = parseAnnualMonthTitle(getAnnualMonthTitle(cells));
      activeMonthName = parsedMonth?.monthName || '';
      activeYear = parsedMonth?.displayYear || '';
      return;
    }
    if (activeMonthName !== monthName) return;
    if (activeYear && activeYear !== year) return;

    const song = songIndex >= 0 ? String(cells[songIndex] || '').trim() : '';
    const artist = artistIndex >= 0 ? String(cells[artistIndex] || '').trim() : '';
    const status = statusIndex >= 0 ? String(cells[statusIndex] || '').trim() : '';
    if (!song) return;
    const key = `${song.toLowerCase()}|${artist.toLowerCase()}|${status.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ song, artist, status });
  });

  return {
    mode: 'ready',
    year,
    monthName,
    total: items.length,
    items,
  };
}

function warmDashboardAnnualPlan() {
  if (state.page !== 'dash') return;
  const period = getDashboardAnnualPeriod();
  const requestKey = getDashboardAnnualRequestKey(period);
  if (!hasAnnualPlanSources()) {
    _dashboardAnnualPlanData = null;
    _dashboardAnnualPlanRequestKey = requestKey;
    _dashboardAnnualPlanError = '';
    return;
  }
  if (_dashboardAnnualPlanData && _dashboardAnnualPlanRequestKey === requestKey) return;
  if (_dashboardAnnualPlanPromise && _dashboardAnnualPlanRequestKey === requestKey) return;

  _dashboardAnnualPlanData = null;
  _dashboardAnnualPlanRequestKey = requestKey;
  _dashboardAnnualPlanError = '';

  if (isDevBypass()) {
    _dashboardAnnualPlanData = buildDevAnnualPlanData();
    requestDashRender();
    return;
  }

  const firestoreData = buildAnnualPlanFromFirestore();
  if (firestoreData) {
    _dashboardAnnualPlanData = firestoreData;
    _dashboardAnnualPlanError = '';
    requestDashRender();
    return;
  }

  const promise = api.getAnnualPlan(false, { year: period.year, month: period.monthName });
  _dashboardAnnualPlanPromise = promise;
  requestDashRender();
  promise
    .then(data => {
      if (_dashboardAnnualPlanRequestKey !== requestKey) return;
      _dashboardAnnualPlanData = data;
      _dashboardAnnualPlanError = '';
      requestDashRender();
    })
    .catch(err => {
      if (_dashboardAnnualPlanRequestKey !== requestKey) return;
      _dashboardAnnualPlanError = getAnnualPlanErrorMessage(err);
      requestDashRender();
    })
    .finally(() => {
      if (_dashboardAnnualPlanPromise === promise) _dashboardAnnualPlanPromise = null;
    });
}

function syncAnnualControls(rows, headerCount) {
  const search = document.getElementById('annualSearch');
  const monthSelect = document.getElementById('annualMonthFilter');
  const yearSelect = document.getElementById('annualYearFilter');
  if (search && search.value !== _annualSearchQuery) search.value = _annualSearchQuery;
  if (!monthSelect || !yearSelect) return;

  const { monthOptions, yearOptions } = buildAnnualMonthYearOptions();
  const currentMonth = monthOptions.some(option => option.monthName === _annualMonthFilter) ? _annualMonthFilter : '';
  const currentYear = yearOptions.includes(_annualYearFilter) ? _annualYearFilter : '';
  if (currentMonth !== _annualMonthFilter) _annualMonthFilter = '';
  if (currentYear !== _annualYearFilter) _annualYearFilter = '';

  const nextMonthHtml = [
    '<option value="">ทุกเดือน</option>',
    ...monthOptions.map(option => `<option value="${escapeHtml(option.monthName)}">${escapeHtml(option.monthName)}</option>`),
  ].join('');
  const nextYearHtml = [
    '<option value="">ทุกปี</option>',
    ...yearOptions.map(year => `<option value="${escapeHtml(year)}">${escapeHtml(year)}</option>`),
  ].join('');
  if (monthSelect.innerHTML !== nextMonthHtml) monthSelect.innerHTML = nextMonthHtml;
  if (yearSelect.innerHTML !== nextYearHtml) yearSelect.innerHTML = nextYearHtml;
  if (monthSelect.value !== currentMonth) monthSelect.value = currentMonth;
  if (yearSelect.value !== currentYear) yearSelect.value = currentYear;
}

function getAnnualFilteredSections(rows, headerCount) {
  const query = _annualSearchQuery.trim().toLowerCase();
  const selectedMonth = _annualMonthFilter.trim();
  const selectedYear = _annualYearFilter.trim();
  const sections = [];
  let currentSection = null;

  rows.forEach((row, rowIndex) => {
    const cells = row.cells || [];
    if (isAnnualMonthHeader(cells, headerCount)) {
      currentSection = {
        monthRow: row,
        monthRowIndex: rowIndex,
        monthTitle: getAnnualMonthTitle(cells),
        rows: [],
      };
      sections.push(currentSection);
      return;
    }

    if (!currentSection) {
      currentSection = { monthRow: null, monthRowIndex: -1, monthTitle: '', rows: [] };
      sections.push(currentSection);
    }
    currentSection.rows.push({ row, rowIndex });
  });

  return sections.map(section => {
    const parsedMonth = parseAnnualMonthTitle(section.monthTitle);
    const monthMatches = !selectedMonth || parsedMonth?.monthName === selectedMonth;
    const yearMatches = !selectedYear || parsedMonth?.displayYear === selectedYear;
    const filteredRows = section.rows.filter(({ row }) => {
      if (!monthMatches || !yearMatches) return false;
      if (!query) return true;
      return (row.cells || []).some(cell => String(cell || '').toLowerCase().includes(query));
    });
    return { ...section, filteredRows };
  }).filter(section => section.filteredRows.length || (section.monthRow && !query && (!selectedMonth || parseAnnualMonthTitle(section.monthTitle)?.monthName === selectedMonth) && (!selectedYear || parseAnnualMonthTitle(section.monthTitle)?.displayYear === selectedYear)));
}

function getAnnualColumnKind(header) {
  const value = String(header || '').trim().toLowerCase();
  if (!value) return 'text';
  if (value === 'กำหนดถ่ายทำที่ช้าสุดที่เป็นไปได้') return 'latest-shoot';
  if (value.includes('artwork')) return 'artwork';
  if (value.includes('เงื่อนไข')) return 'condition';
  if (value.includes('ครีเอทีฟ')) return 'creative';
  if (value.includes('production')) return 'production';
  if (value === 'status' || value.includes('สถานะ')) return 'status';
  if (value === 'เพลง') return 'song';
  if (value.includes('ศิลปิน')) return 'artist';
  if (value.includes('project')) return 'project';
  if (value.includes('กำหนด') || value.includes('เวลา')) return 'date';
  return 'text';
}

function shouldHideAnnualColumn(header) {
  return false;
}

function getAnnualHeaderLabel(header) {
  const text = String(header || '').trim();
  return text.toLowerCase() === 'project' ? 'Project' : text;
}

function getAnnualCellClass(kind, value) {
  const text = String(value || '').trim();
  const classes = ['annual-cell-content'];
  if (!text) classes.push('is-empty');
  if (kind === 'project') classes.push('is-project');
  if (kind === 'date' || kind === 'latest-shoot') classes.push('is-date');
  if (kind === 'status') classes.push('is-status');
  if (kind === 'production') classes.push('is-production');
  return classes.join(' ');
}

function getAnnualStatusTone(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return 'neutral';
  if (/เสร็จ|เรียบร้อย|completed?|done|approved|ปล่อยแล้ว/.test(text)) return 'done';
  if (/เลื่อน|ล่าช้า|delay|late|ปัญหา|ไม่ผ่าน|ยกเลิก/.test(text)) return 'late';
  if (/กำลัง|progress|ผลิต|ถ่าย|ทำ|edit|working|in\s*prod/.test(text)) return 'progress';
  if (/รอ|ยัง|pending|wait|hold|queue/.test(text)) return 'pending';
  return 'neutral';
}

function renderAnnualCell(value, kind) {
  const text = String(value || '').trim();
  if (!text) return '<span class="annual-cell-content is-empty">-</span>';
  const toneAttr = kind === 'status'
    ? ` data-status-tone="${escapeAttr(getAnnualStatusTone(text))}"`
    : '';
  return `<span class="${getAnnualCellClass(kind, text)}"${toneAttr}>${escapeHtml(text)}</span>`;
}

function renderAnnualLoadingState(message = 'กำลังโหลดข้อมูลแผนประจำปี...') {
  const skeletonRows = Array.from({ length: 9 }, (_, rowIndex) => (
    `<div class="annual-loading-skeleton-row" aria-hidden="true">
      ${Array.from({ length: 8 }, (_, cellIndex) => `<span style="--sk-opacity:${0.38 + (((rowIndex + cellIndex) % 5) * 0.07)}"></span>`).join('')}
    </div>`
  )).join('');
  return `
    <tr class="annual-state-row">
      <td colspan="11" class="annual-loading">
        <div class="annual-loading-card" role="status" aria-live="polite">
          <div class="annual-loading-copy">
            <span class="annual-loading-spinner" aria-hidden="true"></span>
            <div>
              <div class="annual-loading-title">${escapeHtml(message)}</div>
              <div class="annual-loading-sub">กำลังเชื่อมต่อแหล่งข้อมูลและจัดรูปแบบตารางให้พร้อมใช้งาน</div>
            </div>
          </div>
          <div class="annual-loading-skeleton">
            ${skeletonRows}
          </div>
        </div>
      </td>
    </tr>
  `;
}

function renderAnnualLoadingOverlay(message = 'กำลังโหลดข้อมูลแผนประจำปี...') {
  return `
    <div class="annual-loading-card annual-loading-overlay-card" role="status" aria-live="polite">
      <div class="annual-loading-copy">
        <span class="annual-loading-spinner" aria-hidden="true"></span>
        <div>
          <div class="annual-loading-title">${escapeHtml(message)}</div>
          <div class="annual-loading-sub">กำลังเชื่อมต่อแหล่งข้อมูลและจัดรูปแบบตารางให้พร้อมใช้งาน</div>
        </div>
      </div>
    </div>
  `;
}

function setAnnualLoadingOverlay(isLoading, message = 'กำลังโหลดข้อมูลแผนประจำปี...') {
  const scroll = document.querySelector('#tableAnnualView .annual-scroll');
  if (!scroll) return;
  let overlay = scroll.querySelector('.annual-loading-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = 'annual-loading-overlay';
    overlay.hidden = true;
    scroll.appendChild(overlay);
  }
  overlay.innerHTML = isLoading ? renderAnnualLoadingOverlay(message) : '';
  overlay.hidden = !isLoading;
}

function renderAnnualErrorState(message) {
  return `
    <tr class="annual-state-row">
      <td colspan="11" class="annual-loading annual-error">
        <div class="annual-loading-card annual-error-card" role="alert">
          <div class="annual-loading-copy">
            <span class="annual-error-icon" aria-hidden="true">!</span>
            <div>
              <div class="annual-loading-title">โหลดตารางแผนประจำปีไม่สำเร็จ</div>
              <div class="annual-loading-sub">${escapeHtml(message || getAnnualPlanErrorMessage())}</div>
            </div>
          </div>
        </div>
      </td>
    </tr>
  `;
}

function hasAnnualPlanSources() {
  return (state.annualSources || []).length > 0;
}

function buildAnnualNoSourceData() {
  return {
    headers: [],
    rows: [],
    sourceCount: 0,
    noSource: true,
    emptyReason: 'noAnnualSource',
    updatedAt: new Date().toISOString(),
  };
}

function parseAnnualJsonArray(value) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(String(value || '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function getAnnualSourceOrderMap() {
  return new Map((state.annualSources || []).map((source, index) => [String(source.id), index]));
}

function buildAnnualPlanFromFirestore() {
  if (!hasAnnualPlanSources()) return null;
  const sourceIds = new Set((state.annualSources || []).map(source => String(source.id)));
  if (!sourceIds.size) return null;

  const metas = (_annualPlanFirestoreMetas || [])
    .filter(meta => sourceIds.has(String(meta.sourceId || meta.id || '')));
  if (!metas.length) return null;

  const sourceOrder = getAnnualSourceOrderMap();
  const rows = (_annualPlanFirestoreRows || [])
    .filter(row => sourceIds.has(String(row.sourceId || '')))
    .map(row => ({
      ...row,
      rowNumber: Number(row.rowNumber || 0),
      cells: parseAnnualJsonArray(row.cellsJson).map(cell => String(cell || '')),
    }))
    .filter(row => row.rowNumber && row.cells.some(cell => String(cell || '').trim()))
    .sort((a, b) => {
      const sourceDiff = (sourceOrder.get(String(a.sourceId)) ?? 9999) - (sourceOrder.get(String(b.sourceId)) ?? 9999);
      return sourceDiff || Number(a.rowNumber || 0) - Number(b.rowNumber || 0);
    });

  const headers = metas.reduce((selected, meta) => {
    const parsed = parseAnnualJsonArray(meta.headersJson).map(header => String(header || '').trim());
    return parsed.length > selected.length ? parsed : selected;
  }, []);
  if (!headers.length) return null;

  const width = Math.max(headers.length, ...rows.map(row => row.cells.length), 0);
  const paddedRows = rows.map(row => ({
    rowNumber: row.rowNumber,
    cells: Array.from({ length: width }, (_, index) => row.cells[index] || ''),
    sourceId: row.sourceId,
    sourceName: row.sourceName || '',
    sourceColor: row.sourceColor || '',
  }));
  const firstMeta = metas.slice().sort((a, b) =>
    (sourceOrder.get(String(a.sourceId || a.id)) ?? 9999) - (sourceOrder.get(String(b.sourceId || b.id)) ?? 9999)
  )[0] || {};
  const updatedAt = metas.reduce((latest, meta) =>
    String(meta.updatedAt || '') > latest ? String(meta.updatedAt || '') : latest,
  '');

  return {
    url: firstMeta.url || '',
    sheet: firstMeta.sheet || '',
    sourceName: firstMeta.sourceName || '',
    sourceCount: metas.length,
    headers: headers.length === width ? headers : Array.from({ length: width }, (_, index) => headers[index] || `Column ${index + 1}`),
    rows: paddedRows,
    filter: getAnnualPlanRequestFilters(),
    updatedAt: updatedAt || new Date().toISOString(),
    fromFirestore: true,
  };
}

function applyAnnualPlanFromFirestore({ render = true } = {}) {
  const data = buildAnnualPlanFromFirestore();
  if (!data) return false;
  _annualPlanData = data;
  _annualPlanLoading = false;
  _dashboardAnnualPlanError = '';
  _dashboardAnnualPlanData = data;
  _dashboardAnnualPlanRequestKey = getDashboardAnnualRequestKey();
  persistAnnualPlanCache(data);
  if (render) renderAnnualPlan();
  if (state.page === 'dash') requestDashRender();
  state.lastSync = new Date(data.updatedAt || Date.now());
  updateSyncBadge();
  return true;
}

function getAnnualActiveFilterLabels() {
  return [
    _annualSearchQuery.trim() ? `ค้นหา: ${_annualSearchQuery.trim()}` : '',
    _annualMonthFilter.trim() ? `เดือน: ${_annualMonthFilter.trim()}` : '',
    _annualYearFilter.trim() ? `ปี: ${_annualYearFilter.trim()}` : '',
  ].filter(Boolean);
}

function renderAnnualEmptyState(colspan, options = {}) {
  const isNoSource = options.reason === 'noAnnualSource';
  const stateClass = isNoSource ? 'is-no-source' : 'is-filter-empty';
  const filterLabels = getAnnualActiveFilterLabels();
  const filterHtml = !isNoSource && filterLabels.length
    ? `<div class="annual-empty-filters" aria-label="ตัวกรองที่ใช้อยู่">
        ${filterLabels.map(label => `<span>${escapeHtml(label)}</span>`).join('')}
      </div>`
    : '';
  const kicker = isNoSource ? 'แหล่งข้อมูล' : 'ผลลัพธ์ว่าง';
  const title = isNoSource
    ? 'ยังไม่ได้เชื่อมตารางแผนประจำปี'
    : 'ไม่พบรายการในผลลัพธ์นี้';
  const subtitle = isNoSource
    ? 'เพิ่ม Google Sheet ในหน้าตั้งค่า แล้วอัปเดตตารางเพื่อดึงงานล่าสุด'
    : 'ล้างตัวกรองหรือปรับคำค้นหาเพื่อกลับไปดูรายการที่เกี่ยวข้อง';
  const buttonId = isNoSource ? 'annualEmptyGoSettings' : 'annualEmptyClearFilter';
  const buttonLabel = isNoSource ? 'เพิ่มแหล่งข้อมูล' : 'ล้างตัวกรอง';
  const buttonIcon = isNoSource ? '' : CLEAR_FILTER_ICON;
  return `
    <tr class="annual-state-row">
      <td colspan="${colspan}" class="annual-empty-cell">
        <div class="annual-empty-state ${stateClass}" role="status" aria-live="polite">
          <div class="annual-empty-stack">
            <div class="annual-empty-mark" aria-hidden="true">
              ${renderAnnualEmptyStateIcon(isNoSource)}
            </div>
            <div class="annual-empty-content">
              <div class="annual-empty-kicker">${escapeHtml(kicker)}</div>
              <div class="annual-empty-title">${escapeHtml(title)}</div>
              <div class="annual-empty-sub">${escapeHtml(subtitle)}</div>
              ${filterHtml}
              <button type="button" class="annual-empty-clear" id="${buttonId}">
                ${buttonIcon}<span>${escapeHtml(buttonLabel)}</span>
              </button>
            </div>
          </div>
        </div>
      </td>
    </tr>
  `;
}

function renderAnnualEmptyStateIcon(isNoSource) {
  if (isNoSource) {
    return `<svg viewBox="0 0 24 24">
      <path d="M6 4h9l3 3v13H6z"/>
      <path d="M14 4v4h4"/>
      <path d="M9 12h6"/>
      <path d="M9 16h4"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24">
    <path d="M5 6.5h8.5"/>
    <path d="M5 10.5h5.2"/>
    <path d="M5 14.5h3.4"/>
    <circle cx="14.3" cy="14.3" r="4.2"/>
    <path d="M12.6 14.3H16"/>
    <path d="m17.3 17.3 2.7 2.7"/>
  </svg>`;
}

function renderAnnualPlan(status = '') {
  const head = document.getElementById('annualPlanHead');
  const body = document.getElementById('annualPlanBody');
  const meta = document.getElementById('annualMeta');
  if (!head || !body) return;
  const scroll = body.closest('.annual-scroll');

  const data = _annualPlanData;
  const headers = Array.isArray(data?.headers) ? data.headers : [];
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  syncAnnualControls(rows, headers.length);

  if (!data) {
    scroll?.classList.add('is-annual-loading');
    head.innerHTML = '';
    if (meta) meta.textContent = '';
    body.innerHTML = renderAnnualLoadingState(status || 'กำลังโหลดข้อมูลแผนประจำปี...');
    setAnnualLoadingOverlay(false);
    return;
  }
  scroll?.classList.remove('is-annual-loading');

  if (data.noSource || data.emptyReason === 'noAnnualSource') {
    head.innerHTML = '';
    if (meta) meta.textContent = 'ยังไม่มีแหล่งข้อมูล';
    body.innerHTML = renderAnnualEmptyState(1, { reason: 'noAnnualSource' });
    setAnnualLoadingOverlay(false);
    return;
  }

  const visibleColumnIndices = headers.reduce((indices, header, index) => {
    if (!shouldHideAnnualColumn(header)) indices.push(index);
    return indices;
  }, []);
  const columnKinds = visibleColumnIndices.map(index => getAnnualColumnKind(headers[index]));
  head.innerHTML = `<tr><th class="th-plain th-no annual-col-no">ลำดับ</th>${visibleColumnIndices.map((index, visibleIndex) => `<th class="annual-col annual-col-${columnKinds[visibleIndex]}">${escapeHtml(getAnnualHeaderLabel(headers[index]))}</th>`).join('')}</tr>`;
  let rowNum = 0;
  const monthTaskCounts = getAnnualMonthTaskCounts(rows, headers.length);
  const filteredSections = getAnnualFilteredSections(rows, headers.length);
  const bodyHtml = [];

  filteredSections.forEach(section => {
    if (section.monthRow) {
      const cells = section.monthRow.cells || [];
      const visibleCount = section.filteredRows.length;
      const totalCount = monthTaskCounts.get(section.monthRowIndex) || 0;
      const countLabel = visibleCount === totalCount ? `${totalCount} งาน` : `${visibleCount}/${totalCount} งาน`;
      bodyHtml.push(`<tr class="row row-month"><td colspan="${visibleColumnIndices.length + 1}" class="month-label"><div class="annual-month-inner"><div class="annual-month-title">${escapeHtml(getAnnualDisplayMonthTitle(cells[0] || ''))}</div><div class="annual-month-meta"><span class="annual-month-count">${countLabel}</span></div></div></td></tr>`);
    }
    section.filteredRows.forEach(({ row }) => {
      const cells = row.cells || [];
      rowNum++;
      bodyHtml.push(`<tr class="row"><td class="tnum t-center annual-col-no">${rowNum}</td>${visibleColumnIndices.map((index, visibleIndex) => {
        const kind = columnKinds[visibleIndex];
        return `<td class="annual-col annual-col-${kind}">${renderAnnualCell(cells[index], kind)}</td>`;
      }).join('')}</tr>`);
    });
  });

  if (meta) {
    const totalTasks = rows.filter(row => !isAnnualMonthHeader(row.cells || [], headers.length) && (row.cells || []).some(cell => String(cell || '').trim())).length;
    meta.textContent = rowNum === totalTasks ? `${totalTasks} งานทั้งหมด` : `แสดง ${rowNum} จาก ${totalTasks} งาน`;
  }
  body.innerHTML = bodyHtml.join('') || renderAnnualEmptyState(visibleColumnIndices.length + 1);
  setAnnualLoadingOverlay(_annualPlanLoading, status || 'กำลังโหลดข้อมูลแผนประจำปี...');
}

function setAnnualRefreshState(isRefreshing) {
  const btn = document.querySelector('.annual-refresh-btn');
  if (!btn) return;
  btn.disabled = isRefreshing;
  btn.setAttribute('aria-busy', String(isRefreshing));
  btn.innerHTML = `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M20 6v5h-5"/>
      <path d="M4 18v-5h5"/>
      <path d="M18.4 9A7 7 0 0 0 6.2 6.8L4 9"/>
      <path d="M5.6 15a7 7 0 0 0 12.2 2.2L20 15"/>
    </svg>
    <span>${isRefreshing ? 'กำลังอัปเดต...' : 'อัปเดตตาราง'}</span>
  `;
}

async function refreshAnnualPlan() {
  setAnnualRefreshState(true);
  try {
    if (!hasAnnualPlanSources()) {
      _annualPlanData = buildAnnualNoSourceData();
      renderAnnualPlan();
      toast('ok', 'ยังไม่มีแหล่งข้อมูล', 'เชื่อมต่อ Google Sheet ประเภทตารางแผนประจำปีในหน้าตั้งค่าก่อน');
      return;
    }
    await loadAnnualPlan({ force: true, preserveExisting: true });
    state.lastSync = new Date();
    updateSyncBadge();
    toast('ok', 'อัปเดตตารางแล้ว', 'ตารางแผนประจำปีเป็นข้อมูลล่าสุด');
  } catch (err) {
    toast('err', 'อัปเดตตารางไม่สำเร็จ', getAnnualPlanErrorMessage(err));
  } finally {
    setAnnualRefreshState(false);
  }
}

function resetAnnualFilters() {
  _annualSearchQuery = '';
  _annualMonthFilter = '';
  _annualYearFilter = getAnnualDefaultYearFilter();
  const search = document.getElementById('annualSearch');
  const month = document.getElementById('annualMonthFilter');
  const year = document.getElementById('annualYearFilter');
  if (search) search.value = '';
  if (month) month.value = '';
  if (year) year.value = _annualYearFilter;
  _annualPlanData = null;
  _annualPlanPromise = null;
  loadAnnualPlan().catch(() => {});
}

function getAnnualPlanRequestFilters() {
  const year = _annualYearFilter.trim();
  return year ? { year } : {};
}

function getAnnualPlanFilterKey() {
  const year = _annualYearFilter.trim();
  return JSON.stringify(year ? { scope: 'by-year', year } : { scope: 'all-years' });
}

function getAnnualPlanSourceKey() {
  if (!hasAnnualPlanSources()) return 'no-annual-source';
  return (state.annualSources || [])
    .map(source => [source.id, source.url, source.sheet].map(value => String(value || '')).join(':'))
    .sort()
    .join('|');
}

function persistAnnualPlanCache(data = _annualPlanData) {
  if (!data?.headers || !data?.rows) return;
  try {
    localStorage.setItem(ANNUAL_PLAN_CACHE_KEY, JSON.stringify({
      version: ANNUAL_PLAN_CACHE_SCHEMA_VERSION,
      filterKey: getAnnualPlanFilterKey(),
      sourceKey: getAnnualPlanSourceKey(),
      data,
      at: Date.now(),
    }));
  } catch (_) {
    // Annual plan can be large; cache is a speed hint, not required.
  }
}

function restoreCachedAnnualPlan() {
  if (_annualPlanData) return true;
  if (!hasAnnualPlanSources()) return false;
  try {
    const cached = localStorage.getItem(ANNUAL_PLAN_CACHE_KEY);
    if (!cached) return false;
    const parsed = JSON.parse(cached);
    if (parsed?.version !== ANNUAL_PLAN_CACHE_SCHEMA_VERSION) return false;
    if (parsed.filterKey !== getAnnualPlanFilterKey()) return false;
    if (parsed.sourceKey !== getAnnualPlanSourceKey()) return false;
    if (!parsed.data?.headers || !parsed.data?.rows) return false;
    if (Date.now() - Number(parsed.at || 0) > ANNUAL_PLAN_CACHE_MAX_AGE_MS) return false;
    _annualPlanData = parsed.data;
    return true;
  } catch (_) {
    localStorage.removeItem(ANNUAL_PLAN_CACHE_KEY);
    return false;
  }
}

function warmAnnualPlanData() {
  if (!(state.page === 'table' && state.tableMode === 'annual')) return;
  if (!hasAnnualPlanSources()) {
    _annualPlanData = buildAnnualNoSourceData();
    renderAnnualPlan();
    return;
  }
  if (applyAnnualPlanFromFirestore({ render: true })) return;
  const hadData = !!_annualPlanData;
  const restoredCache = !hadData && restoreCachedAnnualPlan();
  if (_annualPlanData) {
    renderAnnualPlan();
  }
  if (!hadData || restoredCache) {
    loadAnnualPlan({
      force: true,
      preserveExisting: !!_annualPlanData,
      showOverlay: false,
    }).catch(() => {});
  }
}

function loadAnnualPlan({ force = false, preserveExisting = false, showOverlay = false } = {}) {
  if (isDevBypass()) {
    _annualPlanData = buildDevAnnualPlanData();
    if (state.page === 'table' && state.tableMode === 'annual') renderAnnualPlan();
    return Promise.resolve(_annualPlanData);
  }
  if (!hasAnnualPlanSources()) {
    _annualPlanData = buildAnnualNoSourceData();
    if (state.page === 'table' && state.tableMode === 'annual') renderAnnualPlan();
    return Promise.resolve(_annualPlanData);
  }
  if (!force && applyAnnualPlanFromFirestore({ render: state.page === 'table' && state.tableMode === 'annual' })) {
    return Promise.resolve(_annualPlanData);
  }
  if (!force && _annualPlanData) {
    renderAnnualPlan();
    return Promise.resolve(_annualPlanData);
  }
  if (_annualPlanPromise) {
    setAnnualLoadingOverlay(showOverlay && !!_annualPlanData, 'กำลังโหลดข้อมูลแผนประจำปี...');
    return _annualPlanPromise;
  }

  const hasExistingAnnualData = !!_annualPlanData;
  const requestFilterKey = getAnnualPlanFilterKey();
  _annualPlanLoading = showOverlay && preserveExisting && hasExistingAnnualData;
  if (!preserveExisting || !hasExistingAnnualData) {
    renderAnnualPlan('กำลังโหลดข้อมูลแผนประจำปี...');
  } else if (showOverlay) {
    setAnnualLoadingOverlay(true, 'กำลังโหลดข้อมูลแผนประจำปี...');
  } else {
    setAnnualLoadingOverlay(false);
  }
  _annualPlanPromise = api.getAnnualPlan(force, getAnnualPlanRequestFilters())
    .then(data => {
      if (getAnnualPlanFilterKey() !== requestFilterKey) return data;
      _annualPlanData = data;
      _dashboardAnnualPlanError = '';
      const dashboardPeriod = getDashboardAnnualPeriod();
      const responseYear = String(data?.filter?.year || '').trim();
      const responseMonth = String(data?.filter?.month || '').trim();
      if ((!responseYear || responseYear === dashboardPeriod.year) &&
          (!responseMonth || responseMonth === dashboardPeriod.monthName)) {
        _dashboardAnnualPlanData = data;
        _dashboardAnnualPlanRequestKey = getDashboardAnnualRequestKey(dashboardPeriod);
      }
      persistAnnualPlanCache(data);
      if (state.page === 'table' && state.tableMode === 'annual') renderAnnualPlan();
      if (state.page === 'dash') requestDashRender();
      return data;
    })
    .catch(err => {
      console.error('Annual plan load failed:', err);
      _dashboardAnnualPlanError = getAnnualPlanErrorMessage(err);
      const body = document.getElementById('annualPlanBody');
      if (body && (!preserveExisting || !hasExistingAnnualData)) {
        body.innerHTML = renderAnnualErrorState(getAnnualPlanErrorMessage(err));
      }
      throw err;
    })
    .finally(() => {
      _annualPlanLoading = false;
      setAnnualLoadingOverlay(false);
      _annualPlanPromise = null;
    });
  return _annualPlanPromise;
}


function sameActivity(a, b) {
  return String(a?.taskId || '') === String(b?.taskId || '') &&
    String(a?.scopeLabel || '') === String(b?.scopeLabel || '') &&
    String(a?.fromStatus || '') === String(b?.fromStatus || '') &&
    String(a?.toStatus || '') === String(b?.toStatus || '');
}

function closeActivityTime(a, b, windowMs = 2 * 60 * 1000) {
  const aTime = new Date(a?.updatedAt || 0).getTime();
  const bTime = new Date(b?.updatedAt || 0).getTime();
  if (!aTime || !bTime) return true;
  return Math.abs(aTime - bTime) <= windowMs;
}

function equivalentActivity(a, b) {
  if (sameActivity(a, b)) return true;
  return String(a?.taskId || '') === String(b?.taskId || '') &&
    String(a?.scopeLabel || '') === String(b?.scopeLabel || '') &&
    String(a?.toStatus || '') === String(b?.toStatus || '') &&
    closeActivityTime(a, b);
}

function activityLockKey(taskOrActivity, colTypeOrScope, toStatus) {
  const taskId = String(taskOrActivity?.taskId || taskOrActivity?.id || '');
  const scope = colTypeOrScope === 'publishStatus' || colTypeOrScope === 'ลงระบบ'
    ? 'ลงระบบ'
    : 'สถานะงาน';
  return `${taskId}|${scope}|${String(toStatus || '')}`;
}

function pruneActivityOriginLocks(windowMs = 5 * 60 * 1000) {
  const now = Date.now();
  for (const [key, info] of activityOriginLocks.entries()) {
    if (now - Number(info?.ts || 0) > windowMs) activityOriginLocks.delete(key);
  }
}

function rememberActivityOrigin(taskOrActivity, colTypeOrScope, toStatus, via, at = Date.now()) {
  pruneActivityOriginLocks();
  const key = activityLockKey(taskOrActivity, colTypeOrScope, toStatus);
  if (!key.startsWith('|') && !activityOriginLocks.has(key)) {
    activityOriginLocks.set(key, { via, ts: at });
  }
}

function forgetActivityOrigin(taskOrActivity, colTypeOrScope, toStatus) {
  activityOriginLocks.delete(activityLockKey(taskOrActivity, colTypeOrScope, toStatus));
}

function getActivityOriginLock(activity) {
  pruneActivityOriginLocks();
  return activityOriginLocks.get(activityLockKey(activity, activity?.scopeLabel, activity?.toStatus));
}

function shouldKeepActivityByOrigin(activity) {
  const lock = getActivityOriginLock(activity);
  if (!lock) return true;
  const via = String(activity?.updatedVia || '');
  return !via || via === lock.via;
}

function preferActivity(current, next) {
  if (!current) return next;
  const lock = getActivityOriginLock(current) || getActivityOriginLock(next);
  if (lock) {
    const currentMatches = String(current.updatedVia || '') === lock.via;
    const nextMatches = String(next.updatedVia || '') === lock.via;
    if (currentMatches !== nextMatches) return currentMatches ? current : next;
  }
  const currentVia = String(current.updatedVia || '');
  const nextVia = String(next.updatedVia || '');
  if (currentVia !== nextVia) {
    return String(next.updatedAt || '').localeCompare(String(current.updatedAt || '')) < 0
      ? next
      : current;
  }
  return String(next.updatedAt || '').localeCompare(String(current.updatedAt || '')) > 0
    ? next
    : current;
}

function dedupeActivities(items = []) {
  return (items || []).reduce((acc, item) => {
    const index = acc.findIndex(existing => equivalentActivity(existing, item));
    if (index >= 0) {
      acc[index] = preferActivity(acc[index], item);
    } else {
      acc.push(item);
    }
    return acc;
  }, []);
}

function mergeActivities(serverItems = [], pendingItems = [], limitCount = 20, baseItems = []) {
  const incoming = [
    ...(Array.isArray(serverItems) ? serverItems : []),
    ...(Array.isArray(pendingItems) ? pendingItems : []),
    ...(Array.isArray(baseItems) ? baseItems : []),
  ]
    .filter(activityBelongsToConnectedSource)
    .filter(shouldKeepActivityByOrigin);
  return dedupeActivities(incoming)
    .sort((a, b) => String(b?.updatedAt || '').localeCompare(String(a?.updatedAt || '')))
    .slice(0, limitCount);
}

async function hydrateActivitiesFromBackend({ render = true } = {}) {
  try {
    const items = await fetchDashboardActivities();
    applyActivitiesFromBackend(items, { render });
  } catch (err) {
    console.warn('Activity hydration failed:', err);
  }
}

function applyActivitiesFromBackend(items, { render = true } = {}) {
  const serverItems = filterActivitiesForConnectedSources(Array.isArray(items) ? items : []);
  const previousPendingLength = (state.pendingActivities || []).length;
  state.pendingActivities = filterActivitiesForConnectedSources(state.pendingActivities || [])
    .filter(pending => !serverItems.some(serverItem => equivalentActivity(serverItem, pending)));
  const pendingChanged = previousPendingLength !== state.pendingActivities.length;
  const nextActivities = mergeActivities(
    serverItems.slice(0, DASH_ACTIVITY_LIMIT),
    state.pendingActivities,
    DASH_ACTIVITY_LIMIT,
    state.latestActivities,
  );
  if (!pendingChanged && sameActivityList(state.latestActivities, nextActivities)) return;
  state.latestActivities = nextActivities;
  schedulePersistAppCache();
  if (render && state.page === 'dash') requestDashRender();
}

function connectedSourceIds() {
  return new Set((state.sources || []).map(source => String(source.id)));
}

function firestoreTaskBelongsToConnectedSource(id, data = {}) {
  const sourceId = String(data?.sourceId || String(id || '').split('_')[0] || '');
  if (!sourceId) return false;
  return connectedSourceIds().has(sourceId);
}

function activityBelongsToConnectedSource(activity) {
  const sourceIds = connectedSourceIds();
  if (!sourceIds.size) return false;
  return sourceIds.has(String(activity?.sourceId || ''));
}

function filterActivitiesForConnectedSources(items = []) {
  return (items || []).filter(activityBelongsToConnectedSource);
}

function pruneActivitiesForConnectedSources() {
  state.pendingActivities = filterActivitiesForConnectedSources(state.pendingActivities || []);
  state.latestActivities = filterActivitiesForConnectedSources(state.latestActivities || []);
}

function sameActivityList(a = [], b = []) {
  if (a.length !== b.length) return false;
  return a.every((item, index) =>
    String(item?.id || '') === String(b[index]?.id || '') &&
    String(item?.updatedAt || '') === String(b[index]?.updatedAt || '') &&
    String(item?.updatedVia || '') === String(b[index]?.updatedVia || '')
  );
}

function formatActivityDetail(task = {}) {
  const type = String(task.type || '').trim();
  const mv = String(task.title || task.song || '').trim();
  const date = formatActivityDate(task.date || task.deadline || '');
  return [type, mv, date ? `O/A: ${date}` : '']
    .filter(Boolean)
    .join('\n')
    .trim() || String(task.detail || task.title || '').trim();
}

function formatActivityDate(value) {
  const text = String(value || '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return text;
}

function pushLocalActivity(task, fromStatus, toStatus, colType = 'status', overrides = {}) {
  if (!task || fromStatus === toStatus) return null;

  const now = new Date().toISOString();
  const activity = {
    id: `local-${task.sourceId}-${task.rowNumber}-${colType}-${Date.now()}`,
    taskId: task.id,
    sourceId: task.sourceId,
    sourceName: task.sourceName,
    detail: formatActivityDetail(task),
    owner: task.owner || '',
    actor: getActivityActorLabel(),
    eventType: colType === 'publishStatus' ? 'publish_status' : 'work_status',
    scopeLabel: colType === 'publishStatus' ? 'ลงระบบ' : 'สถานะงาน',
    fromStatus,
    toStatus,
    updatedAt: now,
    updatedVia: 'webapp',
    ...overrides,
  };

  rememberActivityOrigin(activity, activity.scopeLabel, activity.toStatus, activity.updatedVia);
  if (!shouldKeepActivityByOrigin(activity)) return null;

  state.pendingActivities = [activity, ...(Array.isArray(state.pendingActivities) ? state.pendingActivities : [])]
    .filter((item, index, arr) => arr.findIndex(other => equivalentActivity(other, item)) === index)
    .slice(0, 20);
  state.latestActivities = mergeActivities(state.latestActivities, state.pendingActivities, 20);
  schedulePersistAppCache();
  return activity;
}

function removeLocalActivity(activity) {
  if (!activity?.id) return;
  const byId = item => item?.id !== activity.id;
  state.pendingActivities = (state.pendingActivities || []).filter(byId);
  state.latestActivities = (state.latestActivities || []).filter(byId);
}

function pushSheetActivitiesFromTaskChange(previousTask, nextTask) {
  if (!previousTask || !nextTask) return;
  if (previousTask.status !== nextTask.status) {
    if (shouldSuppressSheetEchoActivity(previousTask, 'status', nextTask.status)) return;
    const echoActivity = {
      taskId: previousTask.id,
      scopeLabel: 'สถานะงาน',
      toStatus: nextTask.status,
      updatedVia: 'sheet',
    };
    if (!shouldKeepActivityByOrigin(echoActivity)) return;
    pushLocalActivity(previousTask, previousTask.status, nextTask.status, 'status', {
      actor: nextTask.owner || previousTask.owner || 'ยังไม่ระบุ',
      updatedAt: nextTask.updatedAt || new Date().toISOString(),
      updatedVia: 'sheet',
    });
  }
  if (previousTask.publishStatus !== nextTask.publishStatus) {
    if (shouldSuppressSheetEchoActivity(previousTask, 'publishStatus', nextTask.publishStatus)) return;
    const echoActivity = {
      taskId: previousTask.id,
      scopeLabel: 'ลงระบบ',
      toStatus: nextTask.publishStatus,
      updatedVia: 'sheet',
    };
    if (!shouldKeepActivityByOrigin(echoActivity)) return;
    pushLocalActivity(previousTask, previousTask.publishStatus, nextTask.publishStatus, 'publishStatus', {
      actor: nextTask.publishOwner || previousTask.publishOwner || 'ยังไม่ระบุ',
      updatedAt: nextTask.updatedAt || new Date().toISOString(),
      updatedVia: 'sheet',
    });
  }
}

function pushActivitiesFromTaskLists(previousTasks = [], nextTasks = []) {
  if (!previousTasks.length || !nextTasks.length) return;
  const previousById = new Map(previousTasks.map(task => [task.id, task]));
  nextTasks.forEach(nextTask => {
    const previousTask = previousById.get(nextTask.id);
    pushSheetActivitiesFromTaskChange(previousTask, nextTask);
  });
}

function shouldSuppressSheetEchoActivity(task, colType, toStatus) {
  const key = pendingStatusKey(task.sourceId, task.rowNumber, colType);
  const pending = pendingStatusUpdates.get(key);
  if (pending?.status === toStatus) return true;

  const remote = remoteStatusUpdates.get(key);
  if (remote?.status === toStatus && remote.expiresAt > Date.now()) return true;

  const echoActivity = {
    taskId: task.id,
    scopeLabel: colType === 'publishStatus' ? 'ลงระบบ' : 'สถานะงาน',
    toStatus,
    updatedVia: 'sheet',
  };
  const lock = getActivityOriginLock(echoActivity);
  return Boolean(lock && lock.via === 'webapp');
}

function pendingStatusKey(sourceId, rowNumber, colType = 'status') {
  return `${String(sourceId)}|${Number(rowNumber)}|${String(colType || 'status')}`;
}

function rememberRemoteStatus(sourceId, rowNumber, colType, status, ttlMs = 45000) {
  if (!sourceId || !rowNumber || !status) return;
  remoteStatusUpdates.set(pendingStatusKey(sourceId, rowNumber, colType), {
    status,
    expiresAt: Date.now() + ttlMs,
  });
}

function rememberRemoteStatusFromFirestore(task, data = {}) {
  if (!task || data.updatedVia !== 'webapp') return;
  if (data.status) rememberRemoteStatus(task.sourceId, task.rowNumber, 'status', data.status);
  if (data.publishStatus) rememberRemoteStatus(task.sourceId, task.rowNumber, 'publishStatus', data.publishStatus);
}

function rememberPendingStatus(sourceId, rowNumber, colType, status, ttlMs = 45000) {
  const key = pendingStatusKey(sourceId, rowNumber, colType);
  const mutationId = ++_statusMutationSeq;
  pendingStatusUpdates.set(key, {
    mutationId,
    status,
    confirmed: false,
    expiresAt: Date.now() + ttlMs,
  });
  return mutationId;
}

function confirmPendingStatus(sourceId, rowNumber, colType, mutationId, graceMs = 15000) {
  const key = pendingStatusKey(sourceId, rowNumber, colType);
  const pending = pendingStatusUpdates.get(key);
  if (!pending) return;
  if (mutationId && pending.mutationId !== mutationId) return;
  pending.confirmed = true;
  pending.expiresAt = Date.now() + graceMs;
}

function clearPendingStatus(sourceId, rowNumber, colType, mutationId) {
  const key = pendingStatusKey(sourceId, rowNumber, colType);
  const pending = pendingStatusUpdates.get(key);
  if (mutationId && pending?.mutationId !== mutationId) return;
  pendingStatusUpdates.delete(key);
}

function isLatestPendingStatus(sourceId, rowNumber, colType, mutationId) {
  const pending = pendingStatusUpdates.get(pendingStatusKey(sourceId, rowNumber, colType));
  return Boolean(pending && pending.mutationId === mutationId);
}

function applyPendingStatusOverrides(tasks) {
  if (!pendingStatusUpdates.size && !remoteStatusUpdates.size) return tasks;
  const now = Date.now();
  return tasks.map(task => {
    let nextTask = task;
    ['status', 'publishStatus'].forEach(colType => {
      const key = pendingStatusKey(task.sourceId, task.rowNumber, colType);
      const remote = remoteStatusUpdates.get(key);
      if (remote) {
        if (remote.expiresAt <= now) {
          remoteStatusUpdates.delete(key);
        } else if (remote.status && task[colType] !== remote.status) {
          const pending = pendingStatusUpdates.get(key);
          if (pending && pending.expiresAt > now) {
            // Active pending write in flight — protect optimistic value from stale poll
            if (nextTask === task) nextTask = { ...task };
            nextTask[colType] = remote.status;
          } else {
            // Pending settled — clear guard, let sheet data win
            remoteStatusUpdates.delete(key);
          }
        }
      }

      const pending = pendingStatusUpdates.get(key);
      if (!pending) return;
      if (pending.expiresAt <= now) {
        pendingStatusUpdates.delete(key);
        return;
      }
      if (task[colType] === pending.status) return;
      if (nextTask === task) nextTask = { ...task };
      nextTask[colType] = pending.status;
    });
    return nextTask;
  });
}

// ── STATUS UPDATE ─────────────────────────────────────────
export function updateStatus(sourceId, rowNumber, newStatus, colType = 'status') {
  const task = state.tasks.find(t =>
    String(t.sourceId) === String(sourceId) && Number(t.rowNumber) === Number(rowNumber)
  );
  const oldStatus = task?.[colType];
  if (!task || oldStatus === newStatus) return;
  const shouldRenderTable = state.page === 'table' && shouldRerenderTableForStatusChange(colType);

  applyTaskUpdate(sourceId, rowNumber, newStatus, colType);
  const mutationId = rememberPendingStatus(sourceId, rowNumber, colType, newStatus);
  rememberActivityOrigin(task, colType, newStatus, 'webapp');
  const pendingActivity = pushLocalActivity(task, oldStatus, newStatus, colType);
  if (state.page === 'table' && !shouldRenderTable) {
    patchStatusCell(sourceId, rowNumber, newStatus, colType, updateStatus);
    updateTableStats(getFilteredTasks());
  } else {
    renderCurrentPage();
  }

  schedulePersistAppCache();

  writeTaskStatusFast({
    taskId: task.id || `${sourceId}_${rowNumber}`,
    field: colType,
    status: newStatus,
  })
    .then(() => confirmPendingStatus(sourceId, rowNumber, colType, mutationId, 20000))
    .catch(err => console.warn('Fast Firestore status write failed:', err));

  const sheetWrite = colType === 'publishStatus'
    ? api.updatePublishStatus(sourceId, rowNumber, newStatus, oldStatus)
    : api.updateStatus(sourceId, rowNumber, newStatus, oldStatus);

  sheetWrite
    .then(() => {
      confirmPendingStatus(sourceId, rowNumber, colType, mutationId);
      toast('ok', 'บันทึกสถานะแล้ว', `${getStatusToastFieldLabel(colType)}: ${newStatus}`);
    })
    .catch(err => {
      if (!isLatestPendingStatus(sourceId, rowNumber, colType, mutationId)) return;
      removeLocalActivity(pendingActivity);
      forgetActivityOrigin(task, colType, newStatus);
      clearPendingStatus(sourceId, rowNumber, colType, mutationId);
      clearOptimisticStatus(sourceId, rowNumber, colType);
      rollbackTaskUpdate(sourceId, rowNumber, oldStatus, colType);
      if (state.page === 'table' && !shouldRenderTable) {
        patchStatusCell(sourceId, rowNumber, oldStatus, colType, updateStatus);
        updateTableStats(getFilteredTasks());
      } else {
        renderCurrentPage();
      }
      toast('err', 'บันทึกสถานะไม่สำเร็จ', getProductionErrorMessage(err, 'ไม่สามารถบันทึกสถานะได้ กรุณาลองใหม่อีกครั้ง'));
    });
}

function shouldRerenderTableForStatusChange(colType) {
  if (colType === 'status') {
    return Boolean(state.filters.status || state.filters.columnSets?.status?.length);
  }
  return Boolean(state.filters.columnSets?.publishStatus?.length);
}

// ── SETTINGS ACTIONS ──────────────────────────────────────
function withoutReturnedTasks(source = {}) {
  const { tasks, ...sourceFields } = source || {};
  return sourceFields;
}

function removeSourceFromList(sources = [], sourceId) {
  return sources.filter(source => String(source.id) !== String(sourceId));
}

function upsertSource(sources = [], source) {
  const sourceId = String(source?.id || '');
  let found = false;
  const nextSources = sources.map(item => {
    if (String(item.id) !== sourceId) return item;
    found = true;
    return { ...item, ...source };
  });
  return found ? nextSources : [...nextSources, source];
}

function replaceTasksForSource(sourceId, sourceTasks = []) {
  return normalizeTasks([
    ...state.tasks.filter(task => String(task.sourceId) !== String(sourceId)),
    ...sourceTasks,
  ]);
}

function updateTaskSourceMeta(source) {
  state.tasks = state.tasks.map(task => {
    if (String(task.sourceId) !== String(source.id)) return task;
    return {
      ...task,
      sourceName: source.name || task.sourceName,
      sourceColor: source.color || task.sourceColor,
    };
  });
}

function syncSourceTasksInBackground(sourceId, options = {}) {
  if (!sourceId || isDevBypass()) return;
  api.syncSourceTasks(sourceId, options)
    .catch(err => {
      console.warn('Background source sync failed:', err);
    });
}

export async function connectSheet(name, url, sheet, color, sourceType = 'promote') {
  beginSourceMutation();
  try {
    const result = await api.connectSheet(name, url, sheet, color, sourceType);
    const nextSource = withoutReturnedTasks(result);
    if (sourceType === 'annual') {
      state.annualSources = upsertSource(state.annualSources, nextSource);
      _annualPlanData = null;
    } else {
      state.sources = upsertSource(state.sources, nextSource);
      state.tasks = Array.isArray(result?.tasks)
        ? replaceTasksForSource(result.id, result.tasks)
        : normalizeTasks(await api.getAllTasks());
    }
    buildSourceChips(state.sources);
    persistAppCache(state.sources, state.tasks, state.annualSources);
    renderCurrentPage();
    if (result?.syncPending) syncSourceTasksInBackground(result.id, { replace: true });
    return result;
  } finally {
    endSourceMutation();
  }
}

export async function disconnectSheet(id) {
  beginSourceMutation();
  try {
    await api.disconnectSheet(id);
    state.sources = state.sources.filter(s => String(s.id) !== String(id));
    state.annualSources = state.annualSources.filter(s => String(s.id) !== String(id));
    state.tasks = state.tasks.filter(t => String(t.sourceId) !== String(id));
    _annualPlanData = null;
    pruneActivitiesForConnectedSources();
    buildSourceChips(state.sources);
    persistAppCache(state.sources, state.tasks, state.annualSources);
    renderCurrentPage();
  } finally {
    endSourceMutation();
  }
}

export async function editSource(id, name, url, sheet, color, sourceType) {
  beginSourceMutation();
  try {
    const previousType = state.annualSources.some(s => String(s.id) === String(id)) ? 'annual' : 'promote';
    const nextType = sourceType === 'annual' ? 'annual' : 'promote';
    const result = await api.editSource(id, name, url, sheet, color, nextType);
    const previousSource = [...state.sources, ...state.annualSources].find(s => String(s.id) === String(id)) || {};
    const nextSource = {
      ...previousSource,
      ...withoutReturnedTasks(result),
      sourceType: nextType,
    };

    if (nextType === 'annual') {
      state.sources = removeSourceFromList(state.sources, id);
      state.annualSources = upsertSource(state.annualSources, nextSource);
    } else {
      state.annualSources = removeSourceFromList(state.annualSources, id);
      state.sources = upsertSource(state.sources, nextSource);
    }

    if (Array.isArray(result?.tasks)) {
      state.tasks = replaceTasksForSource(id, result.tasks);
    } else if (previousType === 'promote' && nextType === 'annual') {
      state.tasks = replaceTasksForSource(id, []);
    } else {
      updateTaskSourceMeta(nextSource);
    }
    if (previousType === 'annual' || nextType === 'annual') _annualPlanData = null;
    buildSourceChips(state.sources);
    persistAppCache(state.sources, state.tasks, state.annualSources);
    renderCurrentPage();
    if (result?.syncPending) {
      syncSourceTasksInBackground(id, {
        replace: true,
        deleteOnly: previousType === 'promote' && nextType === 'annual',
      });
    }
    return result;
  } finally {
    endSourceMutation();
  }
}

export async function pingSource(id) {
  const result = await api.pingSource(id);
  const src = [...state.sources, ...state.annualSources].find(s => s.id === id);
  if (src) { src.ok = result.ok; src.rows = result.rows; }
  persistAppCache(state.sources, state.tasks, state.annualSources);
  renderSettings(state.sources, state.annualSources);
  return result;
}

// ── UI HELPERS ────────────────────────────────────────────
function setLoading(on) {
  state.loading = on;
  setSettingsRefreshBusy(on && state.page === 'settings');
  const bar = document.getElementById('bar');
  if (bar) {
    bar.style.transition = on ? 'none' : 'width .35s ease';
    bar.style.width = on ? '70%' : '100%';
    if (!on) setTimeout(() => (bar.style.width = '0%'), 350);
  }
  if (!on && state.page === 'dash') renderCurrentPage();
}

function setSyncButtonBusy(isBusy) {
  const btn = document.getElementById('promote-sync-btn');
  if (!btn) return;
  btn.disabled = isBusy;
  btn.setAttribute('aria-busy', String(isBusy));
  const span = btn.querySelector('span');
  if (span) span.textContent = isBusy ? 'กำลังอัปเดต...' : 'อัปเดตตาราง';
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
  document.getElementById('promote-sync-btn')?.addEventListener('click', syncAll);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      scheduleSheetPolling(100);
      if (state.page === 'table' && state.tableMode === 'annual') {
        _annualVersionNoChangeTicks = 0;
        warmAnnualPlanData();
        scheduleAnnualVersionPolling(100);
      }
    } else {
      stopAnnualVersionPolling();
    }
  });

  window.addEventListener('focus', () => {
    scheduleSheetPolling(100);
    if (state.page === 'table' && state.tableMode === 'annual') {
      _annualVersionNoChangeTicks = 0;
      warmAnnualPlanData();
      scheduleAnnualVersionPolling(100);
    }
  });

  document.getElementById('theme-toggle')?.addEventListener('click', toggleTheme);
  document.getElementById('login-theme-toggle')?.addEventListener('click', toggleTheme);

  // Sign out
  document.getElementById('signout-btn')?.addEventListener('click', async () => {
    if (isDevBypass()) {
      window.disablePlanPromoteDevBypass?.();
      return;
    }
    clearSessionData();
    await signOutUser();
  });

  document.getElementById('reset-all-btn')?.addEventListener('click', openResetAllModal);

  // Close dropdowns on outside click
  document.addEventListener('click', () => {
    if (!document.querySelector('.sdd.open')) return;
    document.querySelectorAll('.sdd.open').forEach(d => d.classList.remove('open'));
  });
}

function openResetAllModal() {
  const allSources = getAllSourcesForReset();
  if (!allSources.length) {
    toast('ok', 'ยังไม่มีแหล่งข้อมูลให้รีเซ็ต', 'เพิ่ม Google Sheet ก่อนจึงจะใช้คำสั่งนี้ได้');
    return;
  }
  const count = document.getElementById('resetSourceCount');
  if (count) count.textContent = `${allSources.length} แหล่งข้อมูล`;
  document.getElementById('resetModal')?.classList.add('open');
}

function getAllSourcesForReset() {
  return [...state.sources, ...state.annualSources].filter(Boolean);
}

async function resetAllConnections() {
  const allSources = getAllSourcesForReset();
  if (!allSources.length) {
    closeModal('resetModal');
    return;
  }

  const confirmBtn = document.getElementById('confirm-reset');
  const cancelBtn = document.getElementById('cancel-reset');
  let resetSlowTimer = null;
  beginSourceMutation();
  if (confirmBtn) {
    if (!confirmBtn.dataset.idleLabel) confirmBtn.dataset.idleLabel = confirmBtn.textContent.trim();
    confirmBtn.disabled = true;
    confirmBtn.setAttribute('aria-busy', 'true');
    confirmBtn.textContent = 'กำลังรีเซ็ต...';
    resetSlowTimer = window.setTimeout(() => {
      confirmBtn.textContent = 'ยังรีเซ็ตอยู่...';
    }, 8000);
  }
  if (cancelBtn) cancelBtn.disabled = true;

  setLoading(true);
  try {
    for (let index = 0; index < allSources.length; index += 1) {
      if (confirmBtn) confirmBtn.textContent = `กำลังรีเซ็ต ${index + 1}/${allSources.length}...`;
      await api.disconnectSheet(allSources[index].id);
    }
    state.sources = [];
    state.annualSources = [];
    state.tasks = [];
    _annualPlanData = null;
    state.latestActivities = [];
    state.pendingActivities = [];
    localStorage.removeItem(CACHE_STORAGE_KEY);
    localStorage.removeItem(ANNUAL_PLAN_CACHE_KEY);
    buildSourceChips(state.sources);
    closeModal('resetModal');
    renderCurrentPage();
    toast('ok', 'รีเซ็ตแหล่งข้อมูลแล้ว', 'ข้อมูลในไฟล์ต้นทางยังคงอยู่');
  } catch (err) {
    toast('err', 'รีเซ็ตแหล่งข้อมูลไม่สำเร็จ', getProductionErrorMessage(err, 'รีเซ็ตแหล่งข้อมูลไม่ได้ กรุณาลองใหม่อีกครั้ง'));
  } finally {
    if (resetSlowTimer) window.clearTimeout(resetSlowTimer);
    endSourceMutation();
    setLoading(false);
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.setAttribute('aria-busy', 'false');
      confirmBtn.textContent = confirmBtn.dataset.idleLabel || 'รีเซ็ตแหล่งข้อมูล';
    }
    if (cancelBtn) cancelBtn.disabled = false;
  }
}

async function handleSignInClick() {
  try {
    setLoginBusy(true);
    localStorage.removeItem('pp_dev_bypass');
    clearToken();
    sessionStorage.setItem('pp_login_intent', '1');
    await signInWithGoogle();
  }
  catch (err) {
    sessionStorage.removeItem('pp_login_intent');
    setLoginBusy(false);
    toast('err', 'เข้าสู่ระบบไม่สำเร็จ', getLoginErrorMessage(err));
  }
}

function restoreTheme() {
  const saved = localStorage.getItem('pp_theme') || 'light';
  applyTheme(saved);
}

function clearSessionData() {
  stopSheetPolling();
  stopAnnualVersionPolling();
  clearToken();
  sessionStorage.removeItem('pp_login_intent');
  localStorage.removeItem(USER_STORAGE_KEY);
  persistActivityOnlyCache();
  state.authed = false;
  state.user = null;
  state.sources = [];
  state.annualSources = [];
  state.tasks = [];
  _annualPlanData = null;
  _annualPlanFirestoreMetas = [];
  _annualPlanFirestoreRows = [];
  _annualPlanPromise = null;
  _dashboardAnnualPlanData = null;
  _dashboardAnnualPlanPromise = null;
  _dashboardAnnualPlanRequestKey = '';
  _dashboardAnnualPlanError = '';
  localStorage.removeItem(ANNUAL_PLAN_CACHE_KEY);
  if (state.dashboard) state.dashboard.renderSignatures = null;
  if (_annualPlanRealtimeTimer) {
    window.clearTimeout(_annualPlanRealtimeTimer);
    _annualPlanRealtimeTimer = null;
  }
  if (_dashRenderTimer) {
    window.clearTimeout(_dashRenderTimer);
    _dashRenderTimer = null;
  }
  if (_unsubscribe) {
    _unsubscribe();
    _unsubscribe = null;
  }
  if (_unsubscribeActivities) {
    _unsubscribeActivities();
    _unsubscribeActivities = null;
  }
  if (_unsubscribeVersion) {
    _unsubscribeVersion();
    _unsubscribeVersion = null;
  }
  if (_unsubscribeAnnualMetas) {
    _unsubscribeAnnualMetas();
    _unsubscribeAnnualMetas = null;
  }
  if (_unsubscribeAnnualRows) {
    _unsubscribeAnnualRows();
    _unsubscribeAnnualRows = null;
  }
}

let _themeSwitchTimer = null;

function applyTheme(theme, options = {}) {
  const next = theme === 'dark' ? 'dark' : 'light';
  if (options.switching) {
    document.body.classList.add('theme-switching');
    window.clearTimeout(_themeSwitchTimer);
  }
  document.documentElement.dataset.theme = next;
  document.body.dataset.theme = next;
  updateThemeIcons(next);
  if (options.switching) {
    _themeSwitchTimer = window.setTimeout(() => {
      document.body.classList.remove('theme-switching');
      _themeSwitchTimer = null;
    }, 140);
  }
}

function toggleTheme() {
  const next = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next, { switching: true });
  localStorage.setItem('pp_theme', next);
}

function updateThemeIcons(theme) {
  const icon = theme === 'dark' ? '☀' : '☾';
  document.getElementById('themeIcon')?.replaceChildren(document.createTextNode(icon));
  document.getElementById('loginThemeIcon')?.replaceChildren(document.createTextNode(icon));
}

function restoreSavedPage() {
  const savedPage = localStorage.getItem(PAGE_STORAGE_KEY);
  if (VALID_PAGES.has(savedPage)) state.page = savedPage;
}

function restoreSavedTableMode() {
  const savedMode = localStorage.getItem(TABLE_MODE_STORAGE_KEY);
  if (VALID_TABLE_MODES.has(savedMode)) state.tableMode = savedMode;
}

function restoreCachedAppState() {
  const cached = localStorage.getItem(CACHE_STORAGE_KEY);
  if (!cached) return false;
  try {
    const { sources, annualSources, tasks, latestActivities, pendingActivities, at } = JSON.parse(cached);
    const cachedSources = sources || [];
    const cachedAnnualSources = annualSources || [];
    const cachedTasks = normalizeTasks(tasks);
    state.latestActivities = Array.isArray(latestActivities) ? latestActivities.slice(0, 20) : [];
    state.pendingActivities = Array.isArray(pendingActivities) ? pendingActivities.slice(0, 20) : [];
    if (!cachedSources.length && !cachedAnnualSources.length && !cachedTasks.length) return false;
    state.sources = cachedSources;
    state.annualSources = cachedAnnualSources;
    state.tasks = cachedTasks;
    pruneActivitiesForConnectedSources();
    state.lastSync = at ? new Date(at) : new Date();
    buildSourceChips(state.sources);
    updateSyncBadge();
    persistAppCache(state.sources, state.tasks, state.annualSources);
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
      ...(state.user || {}),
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
    role: user.role || '',
  }));
}

function persistActivityOnlyCache() {
  let cachedActivities = {};
  try {
    cachedActivities = JSON.parse(localStorage.getItem(CACHE_STORAGE_KEY) || '{}') || {};
  } catch (_) {
    cachedActivities = {};
  }

  const latestActivities = Array.isArray(state.latestActivities) && state.latestActivities.length
    ? state.latestActivities
    : cachedActivities.latestActivities;
  const pendingActivities = Array.isArray(state.pendingActivities) && state.pendingActivities.length
    ? state.pendingActivities
    : cachedActivities.pendingActivities;

  localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify({
    version: CACHE_SCHEMA_VERSION,
    latestActivities: Array.isArray(latestActivities) ? latestActivities.slice(0, 20) : [],
    pendingActivities: Array.isArray(pendingActivities) ? pendingActivities.slice(0, 20) : [],
    at: Date.now(),
  }));
}

function renderUserIdentity() {
  const pic = document.getElementById('user-pic');
  const name = document.getElementById('user-name');
  const picture = String(state.user?.picture || '').trim();
  const identityLabel = getTopbarUserLabel(state.user);

  if (name) {
    name.textContent = identityLabel;
    name.style.color = '';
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

function persistAppCache(sources = state.sources, tasks = state.tasks, annualSources = state.annualSources) {
  localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify({
    version: CACHE_SCHEMA_VERSION,
    sources,
    annualSources,
    tasks,
    latestActivities: (state.latestActivities || []).slice(0, 20),
    pendingActivities: (state.pendingActivities || []).slice(0, 20),
    at: Date.now(),
  }));
}

let _persistCacheTimer = null;
function schedulePersistAppCache() {
  if (_persistCacheTimer) return;
  _persistCacheTimer = setTimeout(() => {
    _persistCacheTimer = null;
    persistAppCache();
  }, 400);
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

function resetPromoteTableFilters() {
  const range = getMonthDateRange();
  state.filters = { src: 'all', status: '', type: '', channel: '', owner: '', dateFrom: range.from, dateTo: range.to, q: '', columnSets: {} };
  ['fp-stat', 'fp-type', 'fp-ch', 'fp-own'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  syncTableDateInputs();
  const q = document.getElementById('q'); if (q) q.value = '';
  document.querySelectorAll('#schips [data-src]').forEach(el => {
    const isActive = el.dataset.src === 'all';
    el.classList.toggle('on', isActive);
    el.setAttribute('aria-pressed', String(isActive));
  });
  closeHeaderFilterMenu();
  syncHeaderFilterButtons();
  updateFilterCount();
  renderCurrentPage();
}

// ── ADDITIONAL EVENT BINDINGS ──────────────────────────────
// These run after DOMContentLoaded in the main bindGlobalEvents()
// Added here to handle elements defined in index.html

function bindPageEvents() {
  bindFilterToggle();
  bindHeaderFilters();

  // Filter toggle

  // Filter clear
  document.getElementById('fp-clear-btn')?.addEventListener('click', () => {
    resetPromoteTableFilters();
  });

  document.addEventListener('click', event => {
    if (event.target.closest('#promoteEmptyGoSettings')) {
      navigateTo('settings');
      return;
    }
    if (event.target.closest('#promoteEmptyClearFilter')) {
      resetPromoteTableFilters();
      return;
    }
    if (event.target.closest('#promoteEmptyRefresh')) {
      syncAll();
    }
  });

  // Filter inputs
  const filterMap = { 'fp-stat': 'status', 'fp-type': 'type', 'fp-ch': 'channel', 'fp-own': 'owner', 'fp-df': 'dateFrom', 'fp-dt': 'dateTo' };
  Object.entries(filterMap).forEach(([elId, key]) => {
    document.getElementById(elId)?.addEventListener('change', e => {
      state.filters[key] = e.target.value;
      if (elId === 'fp-df' || elId === 'fp-dt') syncPromoteDateDisplays();
      updateFilterCount();
      renderCurrentPage();
    });
  });
  ['fp-df', 'fp-dt'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', syncPromoteDateDisplays);
  });
  syncPromoteDateDisplays();
  document.getElementById('q')?.addEventListener('input', e => {
    state.filters.q = e.target.value;
    updateFilterCount();
    window.clearTimeout(_tableSearchTimer);
    _tableSearchTimer = window.setTimeout(renderCurrentPage, 120);
  });

  document.getElementById('annualSearch')?.addEventListener('input', e => {
    _annualSearchQuery = e.target.value || '';
    window.clearTimeout(_annualSearchTimer);
    _annualSearchTimer = window.setTimeout(() => {
      if (_annualPlanData) renderAnnualPlan();
      else loadAnnualPlan().catch(() => {});
    }, 80);
  });
  document.getElementById('annualSearch')?.addEventListener('search', e => {
    _annualSearchQuery = e.target.value || '';
    if (_annualPlanData) renderAnnualPlan();
    else loadAnnualPlan().catch(() => {});
  });
  document.getElementById('annualMonthFilter')?.addEventListener('change', e => {
    _annualMonthFilter = e.target.value || '';
    if (_annualPlanData) renderAnnualPlan();
    else loadAnnualPlan().catch(() => {});
  });
  document.getElementById('annualYearFilter')?.addEventListener('change', e => {
    _annualYearFilter = e.target.value || '';
    _annualPlanData = null;
    _annualPlanPromise = null;
    loadAnnualPlan().catch(() => {});
  });
  document.getElementById('annualClearFilter')?.addEventListener('click', () => {
    resetAnnualFilters();
  });
  document.querySelector('.annual-refresh-btn')?.addEventListener('click', event => {
    event.preventDefault();
    refreshAnnualPlan();
  });
  document.addEventListener('click', e => {
    if (e.target.closest('#annualEmptyClearFilter')) resetAnnualFilters();
    if (e.target.closest('#annualEmptyGoSettings')) navigateTo('settings');
  });

  // Report filters
  ['rf', 'rt', 'rs'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      import('./components/report.js?v=prod-report-export-30').then(m => {
        const tasks = getReportTasksFromDom(); m.renderReport(tasks, state.sources);
      });
    });
  });
  document.getElementById('reset-rf-btn')?.addEventListener('click', () => {
    const range = getMonthDateRange();
    const rfEl = document.getElementById('rf');
    const rtEl = document.getElementById('rt');
    if (rfEl) rfEl.value = range.from;
    if (rtEl) rtEl.value = range.to;
    const rsEl = document.getElementById('rs');
    if (rsEl) {
      rsEl.value = 'all';
      rsEl.title = 'ทั้งหมด';
      rsEl.setAttribute('aria-label', 'เพลง: ทั้งหมด');
    }
    import('./components/report.js?v=prod-report-export-30').then(m => m.renderReport(getReportTasksFromDom(), state.sources));
  });
  document.getElementById('export-csv-btn')?.addEventListener('click', () => {
    import('./components/report.js?v=prod-report-export-30').then(m => m.exportCSV(getReportTasksFromDom()));
  });
  document.getElementById('export-pdf-btn')?.addEventListener('click', () => {
    import('./components/report.js?v=prod-report-export-30').then(m => m.exportPDF(getReportTasksFromDom()));
  });
  document.getElementById('dash-setup-btn')?.addEventListener('click', () => {
    navigateTo('settings');
  });
  document.getElementById('annualSongViewAll')?.addEventListener('click', () => {
    selectTableMode('annual');
  });

  // Person detail close
  document.getElementById('close-person-btn')?.addEventListener('click', () => {
    const detailPanel = document.getElementById('pdet');
    detailPanel?.classList.remove('open');
    if (detailPanel) delete detailPanel.dataset.owner;
    document.querySelectorAll('#bchart .brow.is-active').forEach(row => {
      row.classList.remove('is-active');
      row.setAttribute('aria-pressed', 'false');
    });
  });

  // Modal cancel/close buttons
  document.getElementById('cancel-del')?.addEventListener('click', () => closeModal('delModal'));
  document.getElementById('cancel-edit')?.addEventListener('click', () => closeModal('editModal'));
  document.getElementById('cancel-reset')?.addEventListener('click', () => closeModal('resetModal'));
  document.getElementById('confirm-reset')?.addEventListener('click', resetAllConnections);

  // Settings bind
  import('./components/settings.js?v=annual-source-limit-1').then(m => { m.bindAddForm(); m.bindEditModal(); m.bindDisconnectModal(); });

  // Modal overlay click close
  ['delModal', 'editModal', 'resetModal'].forEach(id => {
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

function updateFilterCount() {
  const columnValues = Object.values(state.filters.columnSets || {}).filter(values => values?.length);
  const defaultDateRange = isDefaultTableDateRange();
  const values = [
    state.filters.status,
    state.filters.type,
    state.filters.channel,
    state.filters.owner,
    defaultDateRange ? '' : state.filters.dateFrom,
    defaultDateRange ? '' : state.filters.dateTo,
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

function getPromoteActiveFilterLabels() {
  const labels = [];
  const source = state.filters.src !== 'all'
    ? state.sources.find(item => String(item.id) === String(state.filters.src))
    : null;
  if (source) labels.push(`เพลง: ${source.name}`);
  if (state.filters.q) labels.push(`ค้นหา: ${state.filters.q}`);
  if (state.filters.status) labels.push(`สถานะชิ้นงาน: ${state.filters.status}`);
  if (state.filters.type) labels.push(`ประเภทงาน: ${state.filters.type}`);
  if (state.filters.channel) labels.push(`ช่องทาง: ${state.filters.channel}`);
  if (state.filters.owner) labels.push(`ผู้รับผิดชอบ: ${state.filters.owner}`);
  if (!isDefaultTableDateRange() && (state.filters.dateFrom || state.filters.dateTo)) {
    const from = state.filters.dateFrom || 'เริ่มต้น';
    const to = state.filters.dateTo || 'ไม่จำกัด';
    labels.push(`วันที่: ${from} - ${to}`);
  }

  Object.entries(state.filters.columnSets || {}).forEach(([key, values]) => {
    if (!Array.isArray(values) || !values.length) return;
    const label = HEADER_FILTER_LABELS[key] || key;
    labels.push(`${label}: ${values.slice(0, 2).join(', ')}${values.length > 2 ? ` +${values.length - 2}` : ''}`);
  });

  return labels;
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
  type: t => splitDropdownValues(t.type),
  title: t => [t.title],
  artist: t => splitDropdownValues(t.artist),
  detail: t => [t.detail],
  size: t => [t.size],
  owner: t => splitDropdownValues(t.owner),
  status: t => [t.status],
  channel: t => splitDropdownValues(t.channel),
  publishOwner: t => splitDropdownValues(t.publishOwner),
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

let _headerFilterMenuOpen = false;

function bindHeaderFilters() {
  if (document.body.dataset.boundHeaderFilters === '1') return;
  document.body.dataset.boundHeaderFilters = '1';

  document.querySelectorAll('.tscroll').forEach(scroller => {
    scroller.addEventListener('scroll', () => {
      if (_headerFilterMenuOpen) closeHeaderFilterMenu();
    }, { passive: true });
  });

  window.addEventListener('wheel', event => {
    if (!_headerFilterMenuOpen) return;
    if (event.target.closest('.header-filter-menu')) return;
    closeHeaderFilterMenu();
  }, { passive: true });

  window.addEventListener('touchmove', event => {
    if (!_headerFilterMenuOpen) return;
    if (event.target.closest('.header-filter-menu')) return;
    closeHeaderFilterMenu();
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
  _headerFilterMenuOpen = true;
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
  _headerFilterMenuOpen = false;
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

function normalizeFilterSearch(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('th');
}
