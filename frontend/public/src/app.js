// ============================================================
// File: frontend/src/app.js
// Entry point — bootstrap auth, realtime, routing
// ============================================================
import {
  signInWithGoogle, signOutUser,
  onAuthChange, listenTasks, listenLatestActivities, listenVersion,
  writeTaskStatusFast
} from './lib/firebase.js?v=prod-status-sync-28';
import {
  api, exchangeToken, clearToken,
  hasToken
} from './lib/api.js?v=settings-source-dropdown-1';
import { resolveUserProfile } from './lib/config.js?v=user-profile-static-color-1';
import {
  state, getFilteredTasks,
  getStats, getReportTasks as selectReportTasks,
  applyTaskUpdate, rollbackTaskUpdate,
  applyFirestoreChange, normalizeTasks
} from './lib/store.js?v=settings-source-dropdown-1';
import { renderDash } from './components/dashboard.js?v=prod-status-sync-31';
import {
  renderTable, buildSourceChips,
  initFilterOptions, patchStatusCell,
  updateTableStats
} from './components/table.js?v=prod-status-sync-42';
import { renderReport, initReportFilter } from './components/report.js?v=prod-status-sync-28';
import { renderSettings } from './components/settings.js?v=settings-source-dropdown-1';
import { clearOptimisticStatus, toast } from './components/ui.js?v=prod-status-sync-28';

const PAGE_STORAGE_KEY = 'pp_page';
const TABLE_MODE_STORAGE_KEY = 'pp_table_mode';
const CACHE_STORAGE_KEY = 'pp_cache';
const USER_STORAGE_KEY = 'pp_user';
const CACHE_SCHEMA_VERSION = 'pp-cache-v3';
const DASH_ACTIVITY_LIMIT = 20;
const SHEET_POLL_IDLE_MS = 15000;
const SHEET_POLL_ACTIVE_MS = 2000;
const SHEET_POLL_BURST_MS = 900;
const SHEET_POLL_HIDDEN_MS = 30000;
const VALID_PAGES = new Set(['dash', 'table', 'report', 'settings']);
const VALID_TABLE_MODES = new Set(['promote', 'annual']);
let _navRefreshPromise = null;
let _navRefreshQueued = false;
let _sheetVersionRefreshPromise = null;
let _sheetPollTimer = null;
let _sheetPollInFlight = false;
let _sheetPollBurstUntil = 0;
let _tableSearchTimer = null;
let _annualPlanData = null;
let _annualPlanPromise = null;
const activityOriginLocks = new Map();
const pendingStatusUpdates = new Map();
const remoteStatusUpdates = new Map();
let _statusMutationSeq = 0;

// ── BOOTSTRAP ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  removeDeprecatedWorkspaceSwitcher();
  restoreTheme();
  restoreSavedPage();
  restoreSavedTableMode();
  startLoginClock();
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
      const { sources, annualSources, tasks, at } = JSON.parse(cached);
      state.sources = sources || [];
      state.annualSources = annualSources || [];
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

function localDateToYmd(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentMonthDateRange(reference = new Date()) {
  const start = new Date(reference.getFullYear(), reference.getMonth(), 1);
  const end = new Date(reference.getFullYear(), reference.getMonth() + 1, 0);
  return {
    from: localDateToYmd(start),
    to: localDateToYmd(end),
  };
}

function ensureDefaultTableDateRange() {
  if (state.filters.dateFrom || state.filters.dateTo) return;
  const range = getCurrentMonthDateRange();
  state.filters.dateFrom = range.from;
  state.filters.dateTo = range.to;
}

function syncTableDateInputs() {
  const dfEl = document.getElementById('fp-df');
  const dtEl = document.getElementById('fp-dt');
  if (dfEl) dfEl.value = state.filters.dateFrom || '';
  if (dtEl) dtEl.value = state.filters.dateTo || '';
}

function isDefaultTableDateRange() {
  const range = getCurrentMonthDateRange();
  return state.filters.dateFrom === range.from && state.filters.dateTo === range.to;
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
      startSheetPolling();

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
  if (state.page === 'dash') renderCurrentPage();
  let renderedCache = false;
  const cached = localStorage.getItem(CACHE_STORAGE_KEY);
  if (!skipCacheRender && cached) {
    try {
      const { sources, annualSources, tasks, at } = JSON.parse(cached);
      state.sources = sources || [];
      state.annualSources = annualSources || [];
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
    const [{ sources, annualSources, tasks }, activityItems] = await Promise.all([
      loadFreshData(),
      fetchDashboardActivities().catch(err => {
        console.warn('Activity preload failed:', err);
        return [];
      }),
    ]);
    const previousTasks = applyPendingStatusOverrides(state.tasks.slice());
    const nextTasks = applyPendingStatusOverrides(normalizeTasks(tasks));
    state.sources = sources;
    state.annualSources = annualSources || [];
    pushActivitiesFromTaskLists(previousTasks, nextTasks);
    state.tasks = nextTasks;
    state.lastSync = new Date();
    applyActivitiesFromBackend(activityItems, { render: false });

    // cache ใน localStorage เพื่อ stale-while-revalidate
    persistAppCache(state.sources, state.tasks, state.annualSources);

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
      const { sources, annualSources, tasks } = JSON.parse(cached);
      state.sources = sources;
      state.annualSources = annualSources || [];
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
let _unsubscribeActivities = null;
let _unsubscribeVersion = null;

function startRealtimeListener() {
  // ยกเลิก listener เก่าถ้ามี
  if (_unsubscribe) _unsubscribe();
  if (_unsubscribeActivities) _unsubscribeActivities();
  if (_unsubscribeVersion) _unsubscribeVersion();

  let firstSnapshot = true;
  _unsubscribe = listenTasks(changes => {
    if (firstSnapshot) {
      firstSnapshot = false;
      return;
    }

    let hasChange = false;
    let hasExternalChange = false;
    let patchedTableOnly = state.page === 'table';

    changes.forEach(({ type, id, data }) => {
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
      persistAppCache(state.sources, state.tasks, state.annualSources);
      if (patchedTableOnly) {
        updateTableStats(getFilteredTasks());
      } else {
        renderCurrentPage();
      }
      updateSyncBadge();
      if (hasExternalChange) toast('ok', 'ข้อมูลอัปเดตแล้ว', 'มีการแก้ไขสถานะล่าสุด');
    }
  });

  _unsubscribeActivities = listenLatestActivities(items => {
    applyActivitiesFromBackend(items || [], { render: true });
  }, 20);

  let firstVersionSnapshot = true;
  _unsubscribeVersion = listenVersion(version => {
    if (firstVersionSnapshot) {
      firstVersionSnapshot = false;
      if (isRecentSheetStatusVersion(version)) applySheetStatusVersion(version);
      return;
    }
    applySheetStatusVersion(version);
  });
}

function startSheetPolling() {
  stopSheetPolling();
  boostSheetPolling(15000);
  scheduleSheetPolling(250);
}

function stopSheetPolling() {
  if (_sheetPollTimer) {
    window.clearTimeout(_sheetPollTimer);
    _sheetPollTimer = null;
  }
  _sheetPollInFlight = false;
}

function getSheetPollDelay() {
  if (document.hidden) return SHEET_POLL_HIDDEN_MS;
  if (Date.now() < _sheetPollBurstUntil) return SHEET_POLL_BURST_MS;
  return state.page === 'table' ? SHEET_POLL_ACTIVE_MS : SHEET_POLL_IDLE_MS;
}

function boostSheetPolling(durationMs = 15000) {
  _sheetPollBurstUntil = Math.max(_sheetPollBurstUntil, Date.now() + durationMs);
}

function scheduleSheetPolling(delay = getSheetPollDelay()) {
  if (_sheetPollTimer) window.clearTimeout(_sheetPollTimer);
  _sheetPollTimer = window.setTimeout(runSheetPolling, delay);
}

async function runSheetPolling() {
  if (isDevBypass() || !state.authed || !hasToken()) return;
  if (document.hidden || _sheetPollInFlight) {
    scheduleSheetPolling();
    return;
  }

  _sheetPollInFlight = true;
  try {
    const { sources, annualSources, tasks } = await loadFreshData();
    const applied = applyFreshSheetData(sources, tasks, { annualSources, reason: 'poll' });
    if (applied) boostSheetPolling(10000);
  } catch (err) {
    console.warn('Sheet polling failed:', err);
  } finally {
    _sheetPollInFlight = false;
    scheduleSheetPolling();
  }
}

function isRecentSheetStatusVersion(version, windowMs = 2 * 60 * 1000) {
  if (version?.updatedVia !== 'sheet') return false;
  const updatedAt = new Date(version.updatedAt || 0).getTime();
  return Boolean(updatedAt && Date.now() - updatedAt <= windowMs);
}

function applySheetStatusVersion(version) {
  if (version?.updatedVia !== 'sheet') return;
  const field = version.field === 'publishStatus' ? 'publishStatus' : version.field === 'status' ? 'status' : '';
  if (!field || !version.sourceId || !version.rowNumber || !version.status) return;

  const rowNumber = Number(version.rowNumber);
  const task = state.tasks.find(item =>
    String(item.sourceId) === String(version.sourceId) &&
    Number(item.rowNumber) === rowNumber
  );
  if (!task) {
    refreshAfterSheetVersion();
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
  } else {
    renderCurrentPage();
  }
  updateSyncBadge();
}

function refreshAfterSheetVersion() {
  if (_sheetVersionRefreshPromise || isDevBypass() || !state.authed || !hasToken()) return;

  _sheetVersionRefreshPromise = loadFreshData()
    .then(({ sources, annualSources, tasks }) => {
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
  const diff = diffTaskLists(protectedPreviousTasks, nextTasks);
  const sourcesChanged = haveSourcesChanged(state.sources, sources);
  const annualSourcesChanged = haveSourcesChanged(state.annualSources, annualSources);

  if (!forceRender && !sourcesChanged && !annualSourcesChanged && !diff.hasChanges) return false;

  state.sources = sources;
  state.annualSources = annualSources || [];
  pushActivitiesFromTaskLists(protectedPreviousTasks, nextTasks);
  state.tasks = nextTasks;
  state.lastSync = new Date();
  persistAppCache(state.sources, state.tasks, state.annualSources);
  if (sourcesChanged) buildSourceChips(state.sources);

  if (annualSourcesChanged) _annualPlanData = null;
  if (forceRender || sourcesChanged || annualSourcesChanged || diff.needsFullRender || state.page !== 'table') {
    renderCurrentPage();
  } else {
    patchSheetStatusDiffs(diff.statusChanges);
    updateTableStats(getFilteredTasks());
  }
  updateSyncBadge();
  if (reason === 'poll' && diff.statusChanges.length) {
    console.info(`Sheet polling applied ${diff.statusChanges.length} status updates`);
  }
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
  setLoading(true);
  try {
    if (state.page === 'table' && state.tableMode === 'annual') {
      await loadAnnualPlan({ force: true });
      state.lastSync = new Date();
      updateSyncBadge();
      toast('ok', 'Sync สำเร็จ', 'ดึงข้อมูลตารางแผนประจำปีแล้ว');
      return;
    }

    const [{ sources, annualSources, tasks }, activityItems] = await Promise.all([
      loadFreshData(),
      fetchDashboardActivities().catch(err => {
        console.warn('Activity preload failed:', err);
        return [];
      }),
    ]);
    const previousTasks = applyPendingStatusOverrides(state.tasks.slice());
    const nextTasks = applyPendingStatusOverrides(normalizeTasks(tasks));
    state.sources = sources;
    state.annualSources = annualSources || [];
    pushActivitiesFromTaskLists(previousTasks, nextTasks);
    state.tasks = nextTasks;
    state.lastSync = new Date();
    applyActivitiesFromBackend(activityItems, { render: false });

    persistAppCache(state.sources, state.tasks, state.annualSources);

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

function fetchDashboardActivities() {
  return api.getActivities(DASH_ACTIVITY_LIMIT);
}

// ── NAVIGATION ────────────────────────────────────────────
function bindNav() {
  document.querySelectorAll('[data-page]').forEach(btn => {
    if (btn.dataset.tableNavToggle === '1') {
      btn.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        toggleTableNavMenu();
      });
      return;
    }
    btn.addEventListener('click', () => navigateTo(btn.dataset.page, btn));
  });

  document.querySelectorAll('[data-table-mode]').forEach(btn => {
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
  state.page = page;
  localStorage.setItem(PAGE_STORAGE_KEY, page);
  syncActivePageUi(btn);
  renderCurrentPage();
  if (page === 'table') {
    boostSheetPolling(15000);
  }
  refreshAfterTopbarNavigation();
}

function setTableMode(mode) {
  if (!VALID_TABLE_MODES.has(mode)) return;
  state.tableMode = mode;
  localStorage.setItem(TABLE_MODE_STORAGE_KEY, mode);
  syncTableModeUi();
}

function selectTableMode(mode) {
  setTableMode(mode);
  closeTableNavMenu();
  navigateTo('table', document.getElementById('tableNavBtn'));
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
    selectTableMode(mode);
  };
  window.addEventListener('scroll', closeTableNavMenu, { passive: true });
  document.querySelector('#page-table .tscroll')?.addEventListener('scroll', closeTableNavMenu, { passive: true });
}

function syncTableModeUi() {
  const mode = VALID_TABLE_MODES.has(state.tableMode) ? state.tableMode : 'promote';
  document.querySelectorAll('[data-table-mode]').forEach(btn => {
    const active = btn.dataset.tableMode === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', String(active));
    btn.setAttribute('aria-selected', String(active));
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

  setLoading(true);
  if (state.page === 'table' && state.tableMode === 'annual') {
    _navRefreshPromise = loadAnnualPlan({ force: true })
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

  _navRefreshPromise = Promise.all([
    loadFreshData(),
    fetchDashboardActivities().catch(err => {
      console.warn('Activity preload failed:', err);
      return [];
    }),
  ])
    .then(([{ sources, annualSources, tasks }, activityItems]) => {
      const previousTasks = applyPendingStatusOverrides(state.tasks.slice());
      const nextTasks = applyPendingStatusOverrides(normalizeTasks(tasks));
      state.sources = sources;
      state.annualSources = annualSources || [];
      pushActivitiesFromTaskLists(previousTasks, nextTasks);
      state.tasks = nextTasks;
      state.lastSync = new Date();
      applyActivitiesFromBackend(activityItems, { render: false });
      persistAppCache(state.sources, state.tasks, state.annualSources);
      buildSourceChips(state.sources);
      renderCurrentPage();
      updateSyncBadge();
    })
    .catch(err => {
      console.error('Topbar refresh failed:', err);
    })
    .finally(() => {
      setLoading(false);
      _navRefreshPromise = null;
      if (state.page === 'table') scheduleSheetPolling(getSheetPollDelay());
      if (_navRefreshQueued) {
        _navRefreshQueued = false;
        refreshAfterTopbarNavigation();
      }
    });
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
    case 'table':
      syncTableModeUi();
      if (state.tableMode === 'annual') {
        updateTableStats([]);
        renderAnnualPlan();
        loadAnnualPlan().catch(() => {});
        break;
      }
      ensureDefaultTableDateRange();
      initFilterOptions(state.tasks);
      syncTableDateInputs();
      updateFilterCount();
      renderTable(getFilteredTasks(), state.sources, updateStatus);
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

function renderAnnualPlan(status = '') {
  const head = document.getElementById('annualPlanHead');
  const body = document.getElementById('annualPlanBody');
  const meta = document.getElementById('annualPlanMeta');
  const empty = document.getElementById('annualPlanEmpty');
  if (!head || !body || !meta || !empty) return;

  const data = _annualPlanData;
  const headers = Array.isArray(data?.headers) ? data.headers : [];
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  if (status) meta.textContent = status;

  if (!data) {
    head.innerHTML = '';
    body.innerHTML = '<tr><td class="annual-loading">กำลังโหลดข้อมูลแผนประจำปี...</td></tr>';
    empty.hidden = true;
    return;
  }

  const updatedAt = data.updatedAt ? formatAnnualUpdatedAt(data.updatedAt) : '';
  const sourceLabel = data.sourceCount > 1
    ? `${data.sourceCount} sources`
    : (data.sourceName || data.sheet || 'Sheet');
  meta.textContent = `${rows.length} รายการ · ${sourceLabel}${data.sheet ? ` · ${data.sheet}` : ''}${updatedAt ? ` · อัปเดต ${updatedAt}` : ''}`;
  head.innerHTML = `<tr>${headers.map(header => `<th>${escapeHtml(header)}</th>`).join('')}</tr>`;
  body.innerHTML = rows.map(row => `
    <tr>
      ${headers.map((_, index) => `<td>${escapeHtml(row.cells?.[index] || '')}</td>`).join('')}
    </tr>
  `).join('');
  empty.hidden = rows.length > 0;
}

function loadAnnualPlan({ force = false } = {}) {
  if (!force && _annualPlanData) {
    renderAnnualPlan();
    return Promise.resolve(_annualPlanData);
  }
  if (_annualPlanPromise) return _annualPlanPromise;

  renderAnnualPlan('กำลังโหลดข้อมูลแผนประจำปี...');
  _annualPlanPromise = api.getAnnualPlan()
    .then(data => {
      _annualPlanData = data;
      if (state.page === 'table' && state.tableMode === 'annual') renderAnnualPlan();
      return data;
    })
    .catch(err => {
      console.error('Annual plan load failed:', err);
      const meta = document.getElementById('annualPlanMeta');
      const body = document.getElementById('annualPlanBody');
      const empty = document.getElementById('annualPlanEmpty');
      if (meta) meta.textContent = 'โหลดข้อมูลตารางแผนประจำปีไม่สำเร็จ';
      if (body) body.innerHTML = `<tr><td class="annual-loading annual-error">${escapeHtml(err.message)}</td></tr>`;
      if (empty) empty.hidden = true;
      throw err;
    })
    .finally(() => {
      _annualPlanPromise = null;
    });
  return _annualPlanPromise;
}

function formatAnnualUpdatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('th-TH', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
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
  const incoming = [...(serverItems || []), ...(pendingItems || []), ...(baseItems || [])]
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
  persistAppCache();
  if (render && state.page === 'dash') renderCurrentPage();
}

function connectedSourceIds() {
  return new Set((state.sources || []).map(source => String(source.id)));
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
  return [type, mv, date ? `OA: ${date}` : '']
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

  state.pendingActivities = [activity, ...(state.pendingActivities || [])]
    .filter((item, index, arr) => arr.findIndex(other => equivalentActivity(other, item)) === index)
    .slice(0, 20);
  state.latestActivities = mergeActivities(state.latestActivities, state.pendingActivities, 20);
  persistAppCache();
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
      const remote = remoteStatusUpdates.get(pendingStatusKey(task.sourceId, task.rowNumber, colType));
      if (remote?.expiresAt <= now) {
        remoteStatusUpdates.delete(pendingStatusKey(task.sourceId, task.rowNumber, colType));
      } else if (remote?.status && task[colType] !== remote.status) {
        if (nextTask === task) nextTask = { ...task };
        nextTask[colType] = remote.status;
      }

      const key = pendingStatusKey(task.sourceId, task.rowNumber, colType);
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

  persistAppCache();

  writeTaskStatusFast({
    taskId: task.id || `${sourceId}_${rowNumber}`,
    field: colType,
    status: newStatus,
  })
    .then(() => confirmPendingStatus(sourceId, rowNumber, colType, mutationId, 20000))
    .catch(err => console.warn('Fast Firestore status write failed:', err));

  const sheetWrite = colType === 'publishStatus'
    ? api.updatePublishStatus(sourceId, rowNumber, newStatus)
    : api.updateStatus(sourceId, rowNumber, newStatus);

  sheetWrite
    .then(() => {
      confirmPendingStatus(sourceId, rowNumber, colType, mutationId);
      toast('ok', 'บันทึกแล้ว', `→ ${newStatus}`);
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
      toast('err', 'บันทึกไม่สำเร็จ', err.message);
    });
}

function shouldRerenderTableForStatusChange(colType) {
  if (colType === 'status') {
    return Boolean(state.filters.status || state.filters.columnSets?.status?.length);
  }
  return Boolean(state.filters.columnSets?.publishStatus?.length);
}

// ── SETTINGS ACTIONS ──────────────────────────────────────
export async function connectSheet(name, url, sheet, color, sourceType = 'promote') {
  const result = await api.connectSheet(name, url, sheet, color, sourceType);
  const { sources, annualSources, tasks } = await loadFreshData().catch(async () => ({
    sources: sourceType === 'annual' ? state.sources : [...state.sources, result],
    annualSources: sourceType === 'annual' ? [...state.annualSources, result] : state.annualSources,
    tasks: await api.getAllTasks(),
  }));
  state.sources = sources;
  state.annualSources = annualSources || [];
  state.tasks = normalizeTasks(tasks);
  if (sourceType === 'annual') _annualPlanData = null;
  buildSourceChips(state.sources);
  persistAppCache(state.sources, state.tasks, state.annualSources);
  renderCurrentPage();
  return result;
}

export async function disconnectSheet(id) {
  await api.disconnectSheet(id);
  state.sources = state.sources.filter(s => String(s.id) !== String(id));
  state.annualSources = state.annualSources.filter(s => String(s.id) !== String(id));
  state.tasks = state.tasks.filter(t => String(t.sourceId) !== String(id));
  _annualPlanData = null;
  pruneActivitiesForConnectedSources();
  buildSourceChips(state.sources);
  persistAppCache(state.sources, state.tasks, state.annualSources);
  renderCurrentPage();
}

export async function editSource(id, name, url, sheet, color, sourceType) {
  const previousType = state.annualSources.some(s => String(s.id) === String(id)) ? 'annual' : 'promote';
  const nextType = sourceType === 'annual' ? 'annual' : 'promote';
  const result = await api.editSource(id, name, url, sheet, color, nextType);
  const src = [...state.sources, ...state.annualSources].find(s => s.id === id);
  if (src) Object.assign(src, { name, url, sheet, color, sourceType: nextType });
  if (previousType !== nextType) {
    const fresh = await loadFreshData();
    state.sources = fresh.sources || [];
    state.annualSources = fresh.annualSources || [];
    state.tasks = normalizeTasks(fresh.tasks || []);
  }
  if (previousType === nextType && src) {
    if (nextType === 'annual') {
      state.annualSources = state.annualSources.map(s => String(s.id) === String(id) ? src : s);
    } else {
      state.sources = state.sources.map(s => String(s.id) === String(id) ? src : s);
    }
  }
  if (previousType === 'annual' || nextType === 'annual') _annualPlanData = null;
  buildSourceChips(state.sources);
  persistAppCache(state.sources, state.tasks, state.annualSources);
  renderCurrentPage();
  return result;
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
  document.getElementById('annualRefreshBtn')?.addEventListener('click', () => {
    _annualPlanData = null;
    loadAnnualPlan({ force: true }).catch(err => toast('err', 'โหลดแผนไม่สำเร็จ', err.message));
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      boostSheetPolling(15000);
      scheduleSheetPolling(100);
    }
  });

  window.addEventListener('focus', () => {
    boostSheetPolling(15000);
    scheduleSheetPolling(100);
  });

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
    const allSources = [...state.sources, ...state.annualSources];
    if (!allSources.length) return;
    const ok = window.confirm('ยกเลิกการเชื่อมต่อทุก Google Sheet source? ข้อมูลใน Sheet ต้นทางจะไม่ถูกลบ');
    if (!ok) return;
    setLoading(true);
    try {
      for (const source of allSources) {
        await api.disconnectSheet(source.id);
      }
      state.sources = [];
      state.annualSources = [];
      state.tasks = [];
      _annualPlanData = null;
      state.latestActivities = [];
      state.pendingActivities = [];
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
  stopSheetPolling();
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
  if (_unsubscribeActivities) {
    _unsubscribeActivities();
    _unsubscribeActivities = null;
  }
  if (_unsubscribeVersion) {
    _unsubscribeVersion();
    _unsubscribeVersion = null;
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
    if (!cachedSources.length && !cachedAnnualSources.length && !cachedTasks.length) return false;
    state.sources = cachedSources;
    state.annualSources = cachedAnnualSources;
    state.tasks = cachedTasks;
    state.latestActivities = Array.isArray(latestActivities) ? latestActivities.slice(0, 20) : [];
    state.pendingActivities = Array.isArray(pendingActivities) ? pendingActivities.slice(0, 20) : [];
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
  bindFilterToggle();
  bindHeaderFilters();

  // Filter toggle

  // Filter clear
  document.getElementById('fp-clear-btn')?.addEventListener('click', () => {
    const range = getCurrentMonthDateRange();
    state.filters = { src: 'all', status: '', type: '', channel: '', owner: '', dateFrom: range.from, dateTo: range.to, q: '', columnSets: {} };
    ['fp-stat', 'fp-type', 'fp-ch', 'fp-own'].forEach(id => {
      const el = document.getElementById(id); if (el) el.value = '';
    });
    syncTableDateInputs();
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
    window.clearTimeout(_tableSearchTimer);
    _tableSearchTimer = window.setTimeout(renderCurrentPage, 120);
  });

  // Report filters
  ['rf', 'rt', 'rs'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      import('./components/report.js?v=prod-status-sync-28').then(m => {
        const tasks = getReportTasksFromDom(); m.renderReport(tasks, state.sources);
      });
    });
  });
  document.getElementById('reset-rf-btn')?.addEventListener('click', () => {
    const dates = state.tasks.map(t => t.date).sort();
    if (dates.length) { document.getElementById('rf').value = dates[0]; document.getElementById('rt').value = dates[dates.length - 1]; }
    document.getElementById('rs').value = 'all';
    import('./components/report.js?v=prod-status-sync-28').then(m => m.renderReport(getReportTasksFromDom(), state.sources));
  });
  document.getElementById('export-csv-btn')?.addEventListener('click', () => {
    import('./components/report.js?v=prod-status-sync-28').then(m => m.exportCSV(getReportTasksFromDom()));
  });
  document.getElementById('export-pdf-btn')?.addEventListener('click', () => {
    toast('ok', 'Export PDF', 'ฟีเจอร์ PDF export จะพร้อมใช้งานในขั้นถัดไป');
  });

  document.getElementById('dash-setup-btn')?.addEventListener('click', () => {
    navigateTo('settings');
  });

  // Person detail close
  document.getElementById('close-person-btn')?.addEventListener('click', () => {
    document.getElementById('pdet')?.classList.remove('open');
  });

  // Modal cancel/close buttons
  document.getElementById('cancel-del')?.addEventListener('click', () => closeModal('delModal'));
  document.getElementById('cancel-edit')?.addEventListener('click', () => closeModal('editModal'));

  // Settings bind
  import('./components/settings.js?v=settings-source-dropdown-1').then(m => { m.bindAddForm(); m.bindEditModal(); m.bindDisconnectModal(); });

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
