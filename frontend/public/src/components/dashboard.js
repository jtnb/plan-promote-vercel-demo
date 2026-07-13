// ============================================================
// File: frontend/src/components/dashboard.js
// ============================================================
import { setText, todayStr, addDays } from './ui.js?v=local-date-4';
import { escapeHtml, escapeHtmlWithBreaks, safeCssColor, safeHexColor } from '../lib/html.js';

export function renderDash(state, stats, annualSummary = {}) {
  const derived = buildDashDerivedData(state);
  const signatures = buildDashSignatures(derived, stats, annualSummary);
  const prev = state.dashboard?.renderSignatures || {};

  renderSetupMode(derived);
  if (prev.kpis !== signatures.kpis) renderKPIs(derived, stats);
  if (prev.hero !== signatures.hero) renderHeroMeta(derived);
  if (prev.annualSongs !== signatures.annualSongs) renderAnnualSongSummary(annualSummary);
  if (prev.sourceProgress !== signatures.sourceProgress) renderSourceProgress(derived);
  if (prev.deadlineAlerts !== signatures.deadlineAlerts) renderDeadlineAlerts(derived);
  if (prev.activityLog !== signatures.activityLog) renderActivityLog(derived);

  state.dashboard = state.dashboard || {};
  state.dashboard.renderSignatures = signatures;
}

function buildDashDerivedData(state) {
  const connectedSources = Array.isArray(state.sources) ? state.sources.filter(Boolean) : [];
  const connectedSourceIds = new Set(connectedSources.map(source => String(source.id)));
  const hasConnectedSources = connectedSources.length > 0;
  const rawTasks = Array.isArray(state.tasks) ? state.tasks : [];
  const isInitialLoading = Boolean(state.loading && !hasConnectedSources && !rawTasks.length);
  const tasks = hasConnectedSources
    ? rawTasks.filter(task => task && connectedSourceIds.has(String(task.sourceId)))
    : [];
  const sources = hasConnectedSources ? getDerivedSources(connectedSources, tasks) : [];
  const tasksBySource = tasks.reduce((map, task) => {
    const key = String(task?.sourceId || '').trim();
    if (!key) return map;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(task);
    return map;
  }, new Map());

  const today = todayStr();
  const deadline = addDays(today, 2);
  const urgentTasks = tasks
    .filter(t => t.status !== 'เสร็จแล้ว' && t.date && t.date <= deadline)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const recentActivities = Array.isArray(state.latestActivities)
    ? state.latestActivities
        .filter(Boolean)
        .filter(activity => hasConnectedSources && connectedSourceIds.has(String(activity.sourceId || '')))
        .slice()
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
        .slice(0, 20)
    : [];

  const taskSummary = tasks.reduce((acc, task) => {
    if (task.publishStatus === 'เรียบร้อย') acc.publishDone += 1;
    if (task.status !== 'เสร็จแล้ว' && task.date && task.date <= deadline) acc.urgent48h += 1;
    switch (task.publishStatus) {
      case 'เรียบร้อย': acc.weightedProgress += 100; break;
      case 'ลงระบบแล้ว': acc.weightedProgress += 60; break;
      case 'กำลังดำเนินการ': acc.weightedProgress += 25; break;
      default: break;
    }
    return acc;
  }, { publishDone: 0, urgent48h: 0, weightedProgress: 0 });

  const sourceProgress = sources.map(source => {
    const rows = tasksBySource.get(String(source.id)) || [];
    const counts = rows.reduce((acc, task) => {
      switch (task.publishStatus) {
        case 'เรียบร้อย': acc.done += 1; acc.weighted += 100; break;
        case 'ลงระบบแล้ว': acc.live += 1; acc.weighted += 60; break;
        case 'กำลังดำเนินการ': acc.prog += 1; acc.weighted += 25; break;
        default: acc.pend += 1; break;
      }
      return acc;
    }, { done: 0, live: 0, prog: 0, pend: 0, weighted: 0 });
    const total = rows.length;
    const pct = total ? Math.round(counts.weighted / total) : 0;
    return {
      ...source,
      total,
      pct,
      col: pct >= 70 ? 'var(--sb-done)' : pct >= 40 ? 'var(--sb-prog)' : 'var(--sb-pend)',
      ...counts,
    };
  });

  return {
    ...state,
    tasks,
    sources,
    tasksBySource,
    urgentTasks,
    recentActivities,
    taskSummary,
    sourceProgress,
    hasSources: hasConnectedSources,
    isInitialLoading,
    today,
    tomorrow: addDays(today, 1),
  };
}

function getDerivedSources(stateSources, taskList) {
  const sourceList = Array.isArray(stateSources) ? stateSources.filter(Boolean) : [];
  if (sourceList.length) return sourceList;

  const seen = new Map();
  taskList.forEach(task => {
    const sourceId = String(task?.sourceId || '').trim();
    if (!sourceId || seen.has(sourceId)) return;
    seen.set(sourceId, {
      id: sourceId,
      name: String(task?.sourceName || task?.title || 'ไม่ระบุชื่อเพลง').trim(),
      color: String(task?.sourceColor || '#d38a1f').trim() || '#d38a1f',
      rows: 0,
      ok: true,
    });
  });
  return [...seen.values()];
}

function buildDashSignatures(state, stats, annualSummary = {}) {
  const totals = state.taskSummary || { publishDone: 0, urgent48h: 0, weightedProgress: 0 };
  const total = state.tasks.length;
  const pct = total ? Math.round(totals.weightedProgress / total) : 0;
  const loadingKey = state.isInitialLoading ? 'loading' : 'ready';
  return {
    setup: state.isInitialLoading ? 'loading-promote-source' : state.hasSources ? 'has-promote-source' : 'no-promote-source',
    kpis: [loadingKey, total, totals.publishDone, pct, totals.urgent48h, state.sources.length].join('|'),
    hero: [state.user?.name || '', state.user?.role || '', state.lastSync?.toISOString?.() || ''].join('|'),
    annualSongs: [
      annualSummary.mode || 'loading',
      annualSummary.year || '',
      annualSummary.total || 0,
      annualSummary.message || '',
      (annualSummary.items || []).map(item => [item.song, item.artist, item.status].join(':')).join(';'),
    ].join('|'),
    sourceProgress: [loadingKey, (state.sourceProgress || []).map(s => [s.id, s.total, s.pct, s.done, s.live, s.prog, s.pend].join(':')).join(';')].join('|'),
    deadlineAlerts: [loadingKey, state.hasSources ? 1 : 0, state.today, state.tomorrow, (state.urgentTasks || []).map(t => [t.id, t.date, t.sourceId, t.type, t.detail, t.owner].join(':')).join(';')].join('|'),
    activityLog: [loadingKey, state.hasSources ? 1 : 0, (state.recentActivities || []).map(a => [a.id, a.updatedAt, a.fromStatus, a.toStatus, a.detail, a.actor, a.scopeLabel].join(':')).join(';')].join('|'),
  };
}

// ── ANNUAL SONG SUMMARY ──────────────────────────────────
function renderAnnualSongSummary(summary = {}) {
  const section = document.querySelector('.annual-song-section');
  const list = document.getElementById('annualSongList');
  const count = document.getElementById('annualSongCount');
  const year = document.getElementById('annualSongYear');
  const footnote = document.getElementById('annualSongFootnote');
  if (!section || !list) return;

  const mode = summary.mode || 'loading';
  const items = Array.isArray(summary.items) ? summary.items : [];
  const total = Math.max(0, Number(summary.total) || 0);
  const visibleYear = String(summary.year || new Date().getFullYear());
  section.dataset.state = mode;
  section.classList.toggle('is-state', mode !== 'ready');
  if (year) year.textContent = visibleYear;

  if (mode === 'loading') {
    if (count) count.textContent = 'กำลังโหลด';
    if (footnote) footnote.textContent = 'กำลังอ่านข้อมูลจากตารางแผนประจำปี';
    replaceChildren(list, createAnnualSongSkeletons());
    return;
  }

  if (mode === 'no-source') {
    if (count) count.textContent = '0 เพลง';
    if (footnote) footnote.textContent = 'เชื่อมแหล่งข้อมูลได้จากหน้าตั้งค่า';
    replaceChildren(list, makeDashEmpty(
      'ยังไม่ได้เชื่อมตารางแผนประจำปี',
      'เพิ่มแหล่งข้อมูลแผนประจำปี แล้วรายการเพลงจะสรุปขึ้นบนแดชบอร์ดอัตโนมัติ',
      'annual-song-empty is-no-source',
      '',
      '',
      { icon: 'annual' }
    ));
    return;
  }

  if (mode === 'error') {
    if (count) count.textContent = '–';
    if (footnote) footnote.textContent = 'ลองเปิดตารางแผนประจำปีเพื่ออัปเดตข้อมูลอีกครั้ง';
    replaceChildren(list, makeDashEmpty(
      'โหลดรายการเพลงไม่สำเร็จ',
      summary.message || 'ยังอ่านข้อมูลจากตารางแผนประจำปีไม่ได้ในขณะนี้',
      'annual-song-empty',
      '',
      '',
      { icon: 'annual' }
    ));
    return;
  }

  if (!items.length) {
    if (count) count.textContent = '0 เพลง';
    if (footnote) footnote.textContent = `ยังไม่มีรายการในแผนปี ${visibleYear}`;
    replaceChildren(list, makeDashEmpty(
      `ยังไม่มีเพลงในแผนปี ${visibleYear}`,
      'เมื่อเพิ่มรายการลงในตารางแผนประจำปี เพลงจะปรากฏที่นี่อัตโนมัติ',
      'annual-song-empty',
      '',
      '',
      { icon: 'annual' }
    ));
    return;
  }

  if (count) count.textContent = `${total} เพลง`;
  if (footnote) {
    footnote.textContent = total > items.length
      ? `แสดง ${items.length} จาก ${total} เพลงในแผนปี ${visibleYear}`
      : `ครบ ${total} เพลงในแผนปี ${visibleYear}`;
  }
  replaceChildren(list, items.map(createAnnualSongRow));
}

function createAnnualSongRow(item, index) {
  const row = document.createElement('div');
  row.className = 'annual-song-row';
  row.setAttribute('role', 'listitem');

  const order = document.createElement('span');
  order.className = 'annual-song-order';
  order.textContent = String(index + 1).padStart(2, '0');

  const song = document.createElement('strong');
  song.className = 'annual-song-name';
  song.textContent = String(item?.song || '').trim() || 'ไม่ระบุชื่อเพลง';

  const artist = document.createElement('span');
  artist.className = 'annual-song-artist';
  artist.textContent = String(item?.artist || '').trim() || 'ไม่ระบุศิลปิน';

  const status = document.createElement('span');
  status.className = 'annual-song-status';
  status.dataset.tone = getAnnualSongTone(item?.status);
  const statusDot = document.createElement('i');
  statusDot.setAttribute('aria-hidden', 'true');
  const statusText = document.createElement('span');
  statusText.textContent = String(item?.status || '').trim() || 'ยังไม่ระบุสถานะ';
  status.append(statusDot, statusText);

  row.append(order, song, artist, status);
  return row;
}

function createAnnualSongSkeletons() {
  return Array.from({ length: 3 }, (_, index) => {
    const row = document.createElement('div');
    row.className = 'annual-song-row annual-song-skeleton';
    row.setAttribute('aria-hidden', 'true');
    row.style.setProperty('--skeleton-delay', `${index * 90}ms`);
    row.innerHTML = '<span></span><span></span><span></span><span></span>';
    return row;
  });
}

function getAnnualSongTone(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return 'neutral';
  if (/เสร็จ|เรียบร้อย|completed?|done|approved|ปล่อยแล้ว/.test(text)) return 'done';
  if (/เลื่อน|ล่าช้า|delay|late|ปัญหา|ไม่ผ่าน|ยกเลิก/.test(text)) return 'late';
  if (/กำลัง|progress|ผลิต|ถ่าย|ทำ|edit|working|in\s*prod/.test(text)) return 'progress';
  if (/รอ|ยัง|pending|wait|hold|queue/.test(text)) return 'pending';
  return 'neutral';
}

function renderSetupMode(state) {
  const page = document.getElementById('page-dash');
  const card = document.getElementById('dashSetupCard');
  const isOnboarding = !state.hasSources && !state.isInitialLoading;
  page?.classList.toggle('dash-onboarding', isOnboarding);
  page?.classList.toggle('dash-loading', state.isInitialLoading);
  if (card) card.hidden = !isOnboarding;
}

function renderHeroMeta(state) {
  const userNameText = String(state.user?.name || '').trim();
  const userRoleText = String(state.user?.role || '').trim();
  setText('dash-user-name', userNameText);
  setText('dash-user-role', userRoleText);
  const userName = document.getElementById('dash-user-name');
  const userRole = document.getElementById('dash-user-role');
  const greetingSep = document.querySelector('.dash-greeting-sep');
  if (userName) userName.hidden = !userNameText;
  if (userRole) userRole.hidden = !userRoleText;
  if (greetingSep) greetingSep.hidden = !(userNameText && userRoleText);
  const dashSync = document.getElementById('dashSync');
  if (dashSync && state.lastSync) {
    const syncTime = state.lastSync.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
    dashSync.textContent = `วันนี้ ${syncTime} น.`;
  }
}

// ── KPI CARDS ─────────────────────────────────────────────
function renderKPIs(state, stats) {
  if (state.isInitialLoading) {
    setText('k-total', '...');
    setText('k-done', '...');
    setText('k-pct', '...');
    setText('k-urg', '...');
    setText('k-src', '...');
    setText('k-done-t', 'กำลังดึงข้อมูล');
    setText('k-urg-t', 'กำลังตรวจคิวงาน');
    return;
  }

  const totals = state.taskSummary || { publishDone: 0, urgent48h: 0, weightedProgress: 0 };
  const total = state.tasks.length;
  const pct = total ? Math.round(totals.weightedProgress / total) : 0;

  setText('k-total', total);
  setText('k-done', totals.publishDone);
  setText('k-pct', pct + '%');
  setText('k-urg', totals.urgent48h);
  setText('k-src', state.sources.length);
  setText('k-done-t', `จาก ${total} งาน`);
  setText('k-urg-t', 'งานค้างและคิวเร่ง');
}

// ── SOURCE PROGRESS ───────────────────────────────────────
function renderSourceProgress(state) {
  const grid = document.getElementById('spGrid');
  if (!grid) return;

  if (state.isInitialLoading) {
    replaceChildren(grid, makeDashEmpty(
      'กำลังโหลดข้อมูลโปรโมตเพลง',
      'ยืนยันสิทธิ์เรียบร้อย กำลังดึงข้อมูลล่าสุดจาก Google Sheet',
      'sp-empty is-loading',
      '',
      '',
      { kicker: 'กำลังซิงค์', icon: 'progress' }
    ));
    return;
  }

  if (!state.hasSources) {
    replaceChildren(grid, makeDashEmpty(
      'ยังไม่มีข้อมูลความคืบหน้าของเพลง',
      'เพิ่มแหล่งข้อมูลตารางโปรโมตเพลงในหน้าตั้งค่า แล้วแดชบอร์ดจะแสดงสถานะแยกตามเพลงให้อัตโนมัติ',
      'sp-empty is-no-source',
      '',
      '',
      { kicker: 'รอแหล่งข้อมูล', icon: 'progress' }
    ));
    return;
  }

  const sourceProgress = state.sourceProgress || [];
  const prevNodes = new Map(Array.from(grid.children).map(node => [node.dataset.sourceId, node]));
  const nextNodes = [];

  sourceProgress.forEach(s => {
    const existing = prevNodes.get(String(s.id));
    if (existing) {
      updateSourceProgressCard(existing, s);
      nextNodes.push(existing);
      prevNodes.delete(String(s.id));
      return;
    }
    nextNodes.push(createSourceProgressCard(s));
  });

  replaceChildren(grid, nextNodes);
}

// ── DEADLINE ALERTS ───────────────────────────────────────
function renderDeadlineAlerts(state) {
  const list = document.getElementById('dlList');
  if (!list) return;
  const urgent = state.urgentTasks || [];

  if (state.isInitialLoading) {
    setText('dlBadge', 'กำลังโหลด');
    replaceChildren(list, makeDashEmpty(
      'กำลังตรวจงานที่ต้องส่งเร็วๆ นี้',
      'ระบบกำลังจัดเรียงคิวงานและกำหนดส่งจากข้อมูลล่าสุด',
      'dl-empty is-loading',
      '',
      '',
      { kicker: 'กำลังโหลด', icon: 'deadline' }
    ));
    return;
  }

  setText('dlBadge', urgent.length + ' งาน');

  if (!state.hasSources) {
    replaceChildren(list, makeDashEmpty(
      'ยังไม่มีรายการงานด่วน',
      'เชื่อมแหล่งข้อมูลตารางโปรโมตเพลงก่อน เพื่อให้ระบบติดตามงานที่ต้องส่งภายใน 48 ชั่วโมง',
      'dl-empty is-no-source',
      '',
      '',
      { kicker: 'ยังไม่เริ่มติดตาม', icon: 'deadline' }
    ));
    return;
  }

  if (!urgent.length) {
    replaceChildren(list, makeDashEmpty('ไม่มีงานด่วนใน 48 ชั่วโมงข้างหน้า'));
    return;
  }

  const prevNodes = new Map(Array.from(list.children).map(node => [node.dataset.taskId, node]));
  const nextNodes = [];

  urgent.forEach(t => {
    const existing = prevNodes.get(String(t.id));
    if (existing) {
      updateDeadlineAlertRow(existing, t, state);
      nextNodes.push(existing);
      prevNodes.delete(String(t.id));
      return;
    }
    nextNodes.push(createDeadlineAlertRow(t, state));
  });

  replaceChildren(list, nextNodes);
}

// ── ACTIVITY LOG ──────────────────────────────────────────
function renderActivityLog(state) {
  const list = document.getElementById('actList');
  if (!list) return;
  const recentUpdates = state.recentActivities || [];

  if (state.isInitialLoading) {
    replaceChildren(list, makeDashEmpty(
      'กำลังโหลดอัปเดตล่าสุด',
      'ระบบกำลังดึงประวัติการเปลี่ยนสถานะจากทีม',
      'act-empty is-loading',
      'act-empty-title',
      'act-empty-copy',
      { kicker: 'กำลังซิงค์', icon: 'activity' }
    ));
    return;
  }

  if (!recentUpdates.length) {
    replaceChildren(list, makeDashEmpty('ยังไม่มีรายการอัปเดตล่าสุด', state.hasSources
      ? 'รายการนี้จะแสดงการเปลี่ยนสถานะงานและสถานะลงระบบล่าสุดจากทีม'
      : 'เมื่อเชื่อมแหล่งข้อมูลตารางโปรโมตเพลงแล้ว รายการนี้จะแสดงการเปลี่ยนสถานะงานและสถานะลงระบบล่าสุด',
      `act-empty${state.hasSources ? '' : ' is-no-source'}`,
      'act-empty-title',
      'act-empty-copy',
      state.hasSources ? { icon: 'activity' } : { kicker: 'รอการอัปเดต', icon: 'activity' }));
    return;
  }

  const prevNodes = new Map(Array.from(list.children).map(node => [node.dataset.activityId, node]));
  const nextNodes = [];

  recentUpdates.forEach(activity => {
    const existing = prevNodes.get(String(activity.id));
    if (existing) {
      updateActivityRow(existing, activity);
      nextNodes.push(existing);
      prevNodes.delete(String(activity.id));
      return;
    }
    nextNodes.push(createActivityRow(activity));
  });

  replaceChildren(list, nextNodes);
}

function createSourceProgressCard(s) {
  const card = document.createElement('div');
  card.className = 'sp-card';
  card.dataset.sourceId = String(s.id);
  const sourceColor = safeCssColor(s.color, '#d38a1f');
  card.innerHTML = `
    <div class="sp-head">
      <span class="sp-disc" style="--src-color:${sourceColor}"></span>
      <span class="sp-name"></span>
      <span class="sp-pct"></span>
    </div>
    <div class="sp-bar">
      <div class="sp-seg sp-seg-done"></div>
      <div class="sp-seg sp-seg-live"></div>
      <div class="sp-seg sp-seg-prog"></div>
      <div class="sp-seg sp-seg-pend"></div>
    </div>
    <div class="sp-stats">
      <span class="sp-stat"><span class="sp-stat-label">เรียบร้อย</span><b class="sp-done"></b></span>
      <span class="sp-stat"><span class="sp-stat-label">ลงระบบแล้ว</span><b class="sp-live"></b></span>
      <span class="sp-stat"><span class="sp-stat-label">กำลังดำเนินการ</span><b class="sp-prog"></b></span>
      <span class="sp-stat"><span class="sp-stat-label">ยังไม่ได้ลง</span><b class="sp-pend"></b></span>
    </div>`;
  updateSourceProgressCard(card, s);
  return card;
}

function updateSourceProgressCard(card, s) {
  const sourceColor = safeCssColor(s.color, '#d38a1f');
  card.style.setProperty('--src-color', sourceColor);
  const nameEl = card.querySelector('.sp-name');
  const pctEl = card.querySelector('.sp-pct');
  const doneEl = card.querySelector('.sp-done');
  const liveEl = card.querySelector('.sp-live');
  const progEl = card.querySelector('.sp-prog');
  const pendEl = card.querySelector('.sp-pend');
  const doneBar = card.querySelector('.sp-seg-done');
  const liveBar = card.querySelector('.sp-seg-live');
  const progBar = card.querySelector('.sp-seg-prog');
  const pendBar = card.querySelector('.sp-seg-pend');
  const discEl = card.querySelector('.sp-disc');
  if (discEl) discEl.style.setProperty('--src-color', sourceColor);
  if (nameEl) nameEl.textContent = s.name;
  if (pctEl) {
    pctEl.textContent = `${s.pct}%`;
    pctEl.style.color = s.col;
  }
  if (doneEl) doneEl.textContent = String(s.done);
  if (liveEl) liveEl.textContent = String(s.live);
  if (progEl) progEl.textContent = String(s.prog);
  if (pendEl) pendEl.textContent = String(s.pend);
  setSourceProgressSegment(doneBar, s.done, s.total, 'var(--sb-done)');
  setSourceProgressSegment(liveBar, s.live, s.total, 'var(--sb-live)');
  setSourceProgressSegment(progBar, s.prog, s.total, 'var(--sb-prog)');
  setSourceProgressSegment(pendBar, s.pend, s.total, 'var(--sb-pend)');
}

function setSourceProgressSegment(el, count, total, color) {
  if (!el) return;
  const pct = total ? Math.max(0, Number(count) || 0) / total * 100 : 0;
  el.style.width = `${pct}%`;
  el.style.flexBasis = `${pct}%`;
  el.style.background = color;
  el.hidden = pct <= 0;
}

function createDeadlineAlertRow(t, state) {
  const row = document.createElement('div');
  row.dataset.taskId = String(t.id);
  row.innerHTML = `
    <span class="dl-time"></span>
    <span class="dl-song-stack">
      <span class="dl-src"></span>
      <span class="dl-type"></span>
    </span>
    <span class="dl-detail"></span>
    <span class="dl-owner-tag"></span>`;
  updateDeadlineAlertRow(row, t, state);
  return row;
}

function updateDeadlineAlertRow(row, t, state) {
  const isLate = t.date < state.today;
  const isUrgentSoon = t.date === state.today || t.date === state.tomorrow;
  const overdueDate = `${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`;
  const sourceColor = safeHexColor(t.sourceColor, '#d38a1f');
  const shortDate = isLate
    ? `เกินกำหนด<span class="dl-time-sub">${overdueDate}</span>`
    : `${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`;
  row.className = `dl-row${isLate ? '' : ' warn'}`;
  const timeEl = row.querySelector('.dl-time');
  const srcEl = row.querySelector('.dl-src');
  const typeEl = row.querySelector('.dl-type');
  const detailEl = row.querySelector('.dl-detail');
  const ownerEl = row.querySelector('.dl-owner-tag');
  if (timeEl) timeEl.innerHTML = shortDate;
  if (srcEl) {
    srcEl.textContent = t.sourceName;
    srcEl.style.background = `${sourceColor}22`;
    srcEl.style.color = sourceColor;
  }
  if (typeEl) typeEl.textContent = t.type || 'ไม่ระบุประเภทงาน';
  if (detailEl) detailEl.innerHTML = `${escapeHtml(t.detail || 'ไม่ระบุ')}${isUrgentSoon ? ' <span class="dl-urgent-badge">ด่วน!</span>' : ''}`;
  if (ownerEl) ownerEl.textContent = t.owner || 'ยังไม่ระบุ';
}

function createActivityRow(activity) {
  const row = document.createElement('div');
  row.className = 'act-row';
  row.dataset.activityId = String(activity.id);
  row.innerHTML = `
    <div class="act-marker" aria-hidden="true"></div>
    <div class="act-body">
      <div class="act-topline">
        <span class="act-actor"></span>
        <span class="act-kind"></span>
      </div>
      <div class="act-detail-card"></div>
      <div class="act-change-row">
        <span class="act-status-label">เปลี่ยนจาก</span>
        <span class="act-status-flow">
          <span class="act-badge act-from"></span>
          <span class="act-arrow" aria-hidden="true">→</span>
          <span class="act-badge act-to"></span>
        </span>
      </div>
      <div class="act-time"></div>
    </div>`;
  updateActivityRow(row, activity);
  return row;
}

function updateActivityRow(row, activity) {
  const STATUS_COLOR = makeStatusColors();
  const fromCfg = STATUS_COLOR[activity.fromStatus] || STATUS_COLOR['ยังไม่เริ่ม'];
  const toCfg = STATUS_COLOR[activity.toStatus] || STATUS_COLOR['ยังไม่เริ่ม'];
  const timeAgo = formatActivityTime(activity.updatedAt);
  const detailText = String(activity.detail || '').trim();
  const actorText = String(activity.actor || 'ระบบ').trim();
  const kindText = activity.scopeLabel === 'ลงระบบ'
    ? 'อัปเดตสถานะลงระบบ'
    : 'อัปเดตสถานะชิ้นงาน';
  const fromEl = row.querySelector('.act-from');
  const toEl = row.querySelector('.act-to');
  const actorEl = row.querySelector('.act-actor');
  const kindEl = row.querySelector('.act-kind');
  const detailEl = row.querySelector('.act-detail-card');
  const timeEl = row.querySelector('.act-time');
  if (actorEl) {
    actorEl.textContent = actorText;
    actorEl.title = actorText;
  }
  if (kindEl) kindEl.textContent = kindText;
  if (detailEl) detailEl.innerHTML = escapeHtmlWithBreaks(detailText || 'ไม่ระบุรายละเอียดชิ้นงาน');
  if (fromEl) {
    fromEl.className = `act-badge act-from ${fromCfg.cls}`;
    fromEl.textContent = activity.fromStatus;
  }
  if (toEl) {
    toEl.className = `act-badge act-to ${toCfg.cls}`;
    toEl.textContent = activity.toStatus;
  }
  if (timeEl) timeEl.textContent = timeAgo;
}

function makeDashEmpty(title, copy, className = '', titleClass = '', copyClass = '', options = {}) {
  const wrap = document.createElement('div');
  wrap.className = ['dash-empty', className].filter(Boolean).join(' ');
  if (options.icon) {
    const iconEl = document.createElement('div');
    iconEl.className = 'dash-empty-icon';
    iconEl.setAttribute('aria-hidden', 'true');
    iconEl.innerHTML = renderDashEmptyIcon(options.icon);
    wrap.appendChild(iconEl);
  }
  if (options.kicker) {
    const kickerEl = document.createElement('div');
    kickerEl.className = 'dash-empty-kicker';
    kickerEl.textContent = options.kicker;
    wrap.appendChild(kickerEl);
  }
  const titleEl = document.createElement('div');
  titleEl.className = ['empty-title', titleClass].filter(Boolean).join(' ');
  titleEl.textContent = title;
  wrap.appendChild(titleEl);
  if (copy) {
    const copyEl = document.createElement('div');
    copyEl.className = ['empty-copy', copyClass].filter(Boolean).join(' ');
    copyEl.textContent = copy;
    wrap.appendChild(copyEl);
  }
  return wrap;
}

function renderDashEmptyIcon(kind) {
  if (kind === 'annual') {
    return `<svg viewBox="0 0 24 24">
      <rect x="5" y="4.5" width="14" height="15" rx="2"/>
      <path d="M8 3v3M16 3v3M5 9h14"/>
      <path d="M9 13.5h6M9 16.5h4"/>
    </svg>`;
  }
  if (kind === 'deadline') {
    return `<svg viewBox="0 0 24 24">
      <path d="M12 6v6l3 2"/>
      <circle cx="12" cy="12" r="7"/>
      <path d="M5 5 3.5 6.5"/>
      <path d="m19 5 1.5 1.5"/>
    </svg>`;
  }
  if (kind === 'activity') {
    return `<svg viewBox="0 0 24 24">
      <path d="M6 7h7"/>
      <path d="M6 12h12"/>
      <path d="M6 17h8"/>
      <circle cx="17.5" cy="7" r="1.5"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24">
    <path d="M5 18V9"/>
    <path d="M12 18V6"/>
    <path d="M19 18v-5"/>
    <path d="M4 18h16"/>
  </svg>`;
}

function replaceChildren(parent, children) {
  parent.replaceChildren(...(Array.isArray(children) ? children : [children]));
}

function makeStatusColors() {
  return {
    'เสร็จแล้ว': { cls: 'sdone' },
    'เรียบร้อย': { cls: 'sdone' },
    'ลงระบบแล้ว': { cls: 'sdone2' },
    'กำลังดำเนินการ': { cls: 'sprog' },
    'กำลังทำ': { cls: 'sprog' },
    'ยังไม่เริ่ม': { cls: 'spend' },
    'รอดำเนินการ': { cls: 'spend' },
    'ยังไม่ได้ลง': { cls: 'spend' },
    'เกินกำหนด': { cls: 'slate' },
  };
}

function formatActivityTime(isoStr) {
  if (!isoStr) return '–';
  const now = new Date();
  const target = new Date(isoStr);
  const diff = now.getTime() - target.getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'เมื่อกี้';
  if (min < 60) return `${min} นาทีที่แล้ว`;

  const isSameDay =
    now.getFullYear() === target.getFullYear() &&
    now.getMonth() === target.getMonth() &&
    now.getDate() === target.getDate();
  if (isSameDay) {
    return `วันนี้ ${formatHourMinute(target)}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === target.getFullYear() &&
    yesterday.getMonth() === target.getMonth() &&
    yesterday.getDate() === target.getDate();
  if (isYesterday) return 'เมื่อวาน';

  return `${String(target.getDate()).padStart(2, '0')}/${String(target.getMonth() + 1).padStart(2, '0')}/${target.getFullYear()}`;
}

function formatHourMinute(date) {
  return date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
