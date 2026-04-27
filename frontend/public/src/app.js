// ============================================================
// File: frontend/src/app.js
// Entry point — bootstrap auth, realtime, routing
// ============================================================
import { signInWithGoogle, signOutUser,
         onAuthChange, listenTasks }       from './lib/firebase.js';
import { api, exchangeToken, clearToken,
         hasToken }                         from './lib/api.js';
import { state, getFilteredTasks,
         getReportTasks, getStats,
         applyTaskUpdate, rollbackTaskUpdate,
         applyFirestoreChange }             from './lib/store.js';
import { renderDash }                       from './components/dashboard.js';
import { renderTable, buildSourceChips,
         initFilterOptions }                from './components/table.js';
import { renderReport, initReportFilter }   from './components/report.js';
import { renderSettings }                   from './components/settings.js';
import { toast }                            from './components/ui.js';

// ── BOOTSTRAP ─────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  onAuthChange(handleAuthChange);
  bindNav();
  bindGlobalEvents();
});

// ── AUTH ──────────────────────────────────────────────────
async function handleAuthChange(firebaseUser) {
  if (firebaseUser) {
    try {
      // แลก Firebase ID Token เป็น GAS session token
      const idToken = await firebaseUser.getIdToken();
      const info    = await exchangeToken(idToken);

      state.user  = { email: info.email, name: info.name, picture: info.picture };
      state.authed = true;

      showApp();
      await initialLoad();
      startRealtimeListener();

    } catch (err) {
      // email ไม่ได้รับอนุญาต
      toast('err', 'ไม่มีสิทธิ์เข้าใช้งาน', err.message);
      await signOutUser();
    }
  } else {
    state.authed = false;
    state.user   = null;
    clearToken();
    showLoginScreen();
  }
}

function showLoginScreen() {
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('app').style.display          = 'none';
}

function showApp() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('app').style.display          = 'block';

  // แสดง user info
  const pic  = document.getElementById('user-pic');
  const name = document.getElementById('user-name');
  if (pic && state.user?.picture) pic.src = state.user.picture;
  if (name) name.textContent = state.user?.name || '';
}

// ── INITIAL LOAD ──────────────────────────────────────────
async function initialLoad() {
  setLoading(true);
  try {
    const [sources, tasks] = await Promise.all([
      api.getSources(),
      api.getAllTasks(),
    ]);
    state.sources  = sources;
    state.tasks    = tasks;
    state.lastSync = new Date();

    // cache ใน localStorage เพื่อ stale-while-revalidate
    localStorage.setItem('pp_cache', JSON.stringify({
      sources, tasks, at: Date.now()
    }));

    updateSyncBadge();
    buildSourceChips(state.sources);
    renderCurrentPage();

  } catch (err) {
    // ถ้า fresh load ล้มเหลว ลอง load จาก cache
    const cached = localStorage.getItem('pp_cache');
    if (cached) {
      const { sources, tasks } = JSON.parse(cached);
      state.sources = sources;
      state.tasks   = tasks;
      buildSourceChips(state.sources);
      renderCurrentPage();
      toast('err', 'โหลดข้อมูลไม่สำเร็จ', 'แสดงข้อมูลล่าสุดที่มี');
    } else {
      toast('err', 'โหลดข้อมูลไม่ได้', err.message);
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

  _unsubscribe = listenTasks(changes => {
    let hasChange = false;

    changes.forEach(({ type, id, data }) => {
      // ถ้าเป็น update จาก webapp เอง (optimistic update ทำไปแล้ว) → ข้าม
      if (data.updatedVia === 'webapp') return;

      applyFirestoreChange(type, id, data);
      hasChange = true;
    });

    if (hasChange) {
      // re-render เฉพาะส่วนที่ต้องการ ไม่ reload ทั้งหน้า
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
    const [sources, tasks] = await Promise.all([
      api.getSources(),
      api.getAllTasks(),
    ]);
    state.sources  = sources;
    state.tasks    = tasks;
    state.lastSync = new Date();

    localStorage.setItem('pp_cache', JSON.stringify({
      sources, tasks, at: Date.now()
    }));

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

// ── NAVIGATION ────────────────────────────────────────────
function bindNav() {
  document.querySelectorAll('[data-page]').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page, btn));
  });
}

export function navigateTo(page, btn) {
  state.page = page;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('[data-page]').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + page)?.classList.add('active');
  if (btn) btn.classList.add('active');
  renderCurrentPage();
}

function renderCurrentPage() {
  switch (state.page) {
    case 'dash':     renderDash(state, getStats());                          break;
    case 'table':    initFilterOptions(state.tasks); renderTable(getFilteredTasks(), state.sources); break;
    case 'report':   initReportFilter(state); renderReport(getReportTasks(), state.sources); break;
    case 'settings': renderSettings(state.sources);                          break;
  }
}

// ── STATUS UPDATE ─────────────────────────────────────────
export async function updateStatus(sourceId, rowNumber, newStatus) {
  const task      = state.tasks.find(t => t.sourceId === sourceId && t.rowNumber === rowNumber);
  const oldStatus = task?.status;

  // Optimistic update
  applyTaskUpdate(sourceId, rowNumber, newStatus);
  renderCurrentPage();

  try {
    await api.updateStatus(sourceId, rowNumber, newStatus);
    toast('ok', 'บันทึกแล้ว', `→ ${newStatus}`);
  } catch (err) {
    // Rollback
    rollbackTaskUpdate(sourceId, rowNumber, oldStatus);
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
  state.tasks = tasks;
  renderCurrentPage();
  return result;
}

export async function disconnectSheet(id) {
  await api.disconnectSheet(id);
  state.sources  = state.sources.filter(s => s.id !== id);
  state.tasks    = state.tasks.filter(t => t.sourceId !== id);
  buildSourceChips(state.sources);
  renderCurrentPage();
}

export async function editSource(id, name, url, sheet, color) {
  const result = await api.editSource(id, name, url, sheet, color);
  const src = state.sources.find(s => s.id === id);
  if (src) Object.assign(src, { name, url, sheet, color });
  buildSourceChips(state.sources);
  renderCurrentPage();
  return result;
}

export async function pingSource(id) {
  const result = await api.pingSource(id);
  const src    = state.sources.find(s => s.id === id);
  if (src) { src.ok = result.ok; src.rows = result.rows; }
  renderSettings(state.sources);
  return result;
}

// ── UI HELPERS ────────────────────────────────────────────
function setLoading(on) {
  state.loading = on;
  const bar = document.getElementById('bar');
  if (!bar) return;
  bar.style.transition = on ? 'none' : 'width .35s ease';
  bar.style.width      = on ? '70%' : '100%';
  if (!on) setTimeout(() => (bar.style.width = '0%'), 350);
}

function updateSyncBadge() {
  const el = document.getElementById('sync-time');
  if (el) el.textContent = 'just now';
}

function bindGlobalEvents() {
  // Sync button
  document.getElementById('sync-btn')?.addEventListener('click', syncAll);

  // Sign in button
  document.getElementById('signin-btn')?.addEventListener('click', async () => {
    try { await signInWithGoogle(); }
    catch (err) { toast('err', 'Login ไม่สำเร็จ', err.message); }
  });

  // Sign out
  document.getElementById('signout-btn')?.addEventListener('click', async () => {
    await signOutUser();
  });

  // Close dropdowns on outside click
  document.addEventListener('click', () => {
    document.querySelectorAll('.sdd.open').forEach(d => d.classList.remove('open'));
  });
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
  // Filter toggle
  document.getElementById('ftoggle')?.addEventListener('click', () => {
    const p = document.getElementById('fpanel');
    const t = document.getElementById('ftoggle');
    const o = p?.classList.toggle('open');
    t?.classList.toggle('active', o);
    if (o) { import('./components/table.js').then(m => m.initFilterOptions(state.tasks)); }
  });

  // Filter clear
  document.getElementById('fp-clear-btn')?.addEventListener('click', () => {
    state.filters = { src:'all', status:'', type:'', channel:'', owner:'', dateFrom:'', dateTo:'', q:'' };
    ['fp-stat','fp-type','fp-ch','fp-own','fp-df','fp-dt'].forEach(id => {
      const el = document.getElementById(id); if (el) el.value = '';
    });
    const q = document.getElementById('q'); if (q) q.value = '';
    renderCurrentPage();
  });

  // Filter inputs
  const filterMap = { 'fp-stat':'status','fp-type':'type','fp-ch':'channel','fp-own':'owner','fp-df':'dateFrom','fp-dt':'dateTo' };
  Object.entries(filterMap).forEach(([elId, key]) => {
    document.getElementById(elId)?.addEventListener('change', e => { state.filters[key] = e.target.value; renderCurrentPage(); });
  });
  document.getElementById('q')?.addEventListener('input', e => { state.filters.q = e.target.value; renderCurrentPage(); });

  // Report filters
  ['rf','rt','rs'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      import('./components/report.js').then(m => {
        const tasks = getReportTasks(); m.renderReport(tasks, state.sources);
      });
    });
  });
  document.getElementById('reset-rf-btn')?.addEventListener('click', () => {
    const dates = state.tasks.map(t => t.date).sort();
    if (dates.length) { document.getElementById('rf').value = dates[0]; document.getElementById('rt').value = dates[dates.length-1]; }
    document.getElementById('rs').value = 'all';
    import('./components/report.js').then(m => m.renderReport(getReportTasks(), state.sources));
  });
  document.getElementById('export-csv-btn')?.addEventListener('click', () => {
    import('./components/report.js').then(m => m.exportCSV(getReportTasks()));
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
  ['delModal','editModal'].forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => { if (e.target.id === id) closeModal(id); });
  });
}

function getReportTasks() {
  const from = document.getElementById('rf')?.value || '';
  const to   = document.getElementById('rt')?.value || '';
  const src  = document.getElementById('rs')?.value || 'all';
  return state.tasks.filter(t => (!from||t.date>=from)&&(!to||t.date<=to)&&(src==='all'||t.sourceId===src));
}

function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }

// Run after DOM ready
document.addEventListener('DOMContentLoaded', bindPageEvents);
