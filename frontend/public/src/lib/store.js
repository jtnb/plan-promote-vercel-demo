// ============================================================
// File: frontend/src/lib/store.js
// Central state — ทุก component อ่าน/เขียนที่นี่
// ============================================================

// ── STATE ─────────────────────────────────────────────────
export const state = {
  // Auth
  user:     null,   // { email, name, role, picture }
  authed:   false,

  // Data
  sources:  [],     // promote sources: [{ id, name, url, sheet, color, rows, ok }]
  annualSources: [], // annual plan sources: [{ id, name, url, sheet, color, rows, ok }]
  tasks:    [],     // [{ id, sourceId, rowNumber, date, status, ... }]

  // UI
  page:     'dash',
  tableMode:'promote',
  loading:  false,
  lastSync: null,
  latestActivities: [],
  pendingActivities: [],

  // Filters (table page)
  filters: {
    src:      'all',
    status:   '',
    type:     '',
    channel:  '',
    owner:    '',
    dateFrom: '',
    dateTo:   '',
    q:        '',
    columnSets: {},
  },

  // Report
  reportFilter: {
    from: '',
    to:   '',
    src:  'all',
  },
};

// ── COMPUTED ──────────────────────────────────────────────
export function getFilteredTasks() {
  const f = state.filters;
  const q = String(f.q || '').trim().toLowerCase();
  const hasColumnSets = f.columnSets && Object.values(f.columnSets).some(values => values?.length);
  return state.tasks.filter(t => {
    if (f.src     !== 'all' && t.sourceId !== f.src)   return false;
    if (f.status  && t.status   !== f.status)           return false;
    if (f.type    && t.type     !== f.type)             return false;
    if (f.channel && t.channel  !== f.channel)          return false;
    if (f.owner   && t.owner    !== f.owner)            return false;
    if (f.dateFrom && t.date    <  f.dateFrom)          return false;
    if (f.dateTo   && t.date    >  f.dateTo)            return false;
    if (q && !String(t._searchText || '').includes(q)) return false;
    if (hasColumnSets && !matchesColumnSetFilters(t, f.columnSets)) return false;
    return true;
  });
}

const COLUMN_FILTERS = {
  no: t => [t.order, t.rowNumber, t.id],
  date: t => [t.date],
  day: t => [t.day, computeWeekday(t.date)],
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

function matchesColumnSetFilters(task, columnSets) {
  return Object.entries(columnSets).every(([key, selected]) => {
    if (!Array.isArray(selected) || !selected.length) return true;
    const read = COLUMN_FILTERS[key];
    if (!read) return true;
    const values = read(task).map(value => String(value || '').trim());
    return selected.some(item => values.includes(String(item || '').trim()));
  });
}

export function getReportTasks() {
  const f = state.reportFilter;
  return state.tasks.filter(t =>
    (!f.from || t.date >= f.from) &&
    (!f.to   || t.date <= f.to)   &&
    (f.src === 'all' || t.sourceId === f.src)
  );
}

export function getStats() {
  return state.tasks.reduce((acc, task) => {
    acc.total += 1;
    if (task.status === 'เสร็จแล้ว') acc.done += 1;
    else if (task.status === 'กำลังทำ' || task.status === 'กำลังดำเนินการ') acc.prog += 1;
    else if (task.status === 'รอดำเนินการ' || task.status === 'ยังไม่เริ่ม') acc.pend += 1;
    else if (task.status === 'เกินกำหนด') acc.late += 1;
    return acc;
  }, { total: 0, done: 0, prog: 0, pend: 0, late: 0 });
}

export function normalizeTasks(tasks = []) {
  return tasks.filter(hasVisibleDetail).map(withComputedWeekday);
}

function hasVisibleDetail(task) {
  return String(task?.detail || '').trim() !== '';
}

function withComputedWeekday(task) {
  const day = computeWeekday(task.date);
  return {
    ...task,
    status: normalizeTaskStatus(task.status),
    publishStatus: normalizePublishStatus(task.publishStatus),
    day,
    _searchText: buildSearchText(task, day),
  };
}

function buildSearchText(task, day) {
  return [
    task.detail,
    task.title,
    task.song,
    task.artist,
    task.channel,
    task.owner,
    task.publishOwner,
    task.publishStatus,
    task.note,
    task.type,
    task.size,
    day,
  ].map(value => String(value || '').toLowerCase()).join(' ');
}

function normalizeTaskStatus(status) {
  const value = String(status || '').trim();
  if (!value || value === 'รอดำเนินการ') return 'ยังไม่เริ่ม';
  if (value === 'กำลังทำ' || value === 'เกินกำหนด') return 'กำลังดำเนินการ';
  if (value === 'ยังไม่เริ่ม' || value === 'กำลังดำเนินการ' || value === 'ลงระบบแล้ว' || value === 'เสร็จแล้ว') {
    return value;
  }
  return 'ยังไม่เริ่ม';
}

function normalizePublishStatus(status) {
  const value = String(status || '').trim();
  if (!value || value === 'ยังไม่เริ่ม') return 'ยังไม่ได้ลง';
  if (value === 'เสร็จแล้ว') return 'เรียบร้อย';
  if (value === 'ยังไม่ได้ลง' || value === 'กำลังดำเนินการ' || value === 'ลงระบบแล้ว' || value === 'เรียบร้อย') {
    return value;
  }
  return 'ยังไม่ได้ลง';
}

function computeWeekday(dateStr) {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  return ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'][date.getDay()] || '';
}

// ── TASK UPDATER (Optimistic) ─────────────────────────────
export function applyTaskUpdate(sourceId, rowNumber, status, field = 'status') {
  const task = state.tasks.find(
    t => String(t.sourceId) === String(sourceId) && Number(t.rowNumber) === Number(rowNumber)
  );
  if (task) task[field] = status;
}

export function rollbackTaskUpdate(sourceId, rowNumber, oldStatus, field = 'status') {
  const task = state.tasks.find(
    t => String(t.sourceId) === String(sourceId) && Number(t.rowNumber) === Number(rowNumber)
  );
  if (task) task[field] = oldStatus;
}

// ── FIRESTORE PATCH ───────────────────────────────────────
// เมื่อ Firestore ส่ง change มา → patch state โดยไม่ re-fetch ทั้งหมด
export function applyFirestoreChange(type, id, data) {
  if (type === 'removed') {
    state.tasks = state.tasks.filter(t => t.id !== id);
    return;
  }
  const idx = state.tasks.findIndex(t => t.id === id);
  const mergedData = idx >= 0 ? { ...state.tasks[idx], id, ...data } : { id, ...data };
  if (!hasVisibleDetail(mergedData)) {
    state.tasks = state.tasks.filter(t => t.id !== id);
    return;
  }
  const nextData = withComputedWeekday(mergedData);
  if (idx >= 0) {
    Object.assign(state.tasks[idx], nextData);
  } else if (type === 'added') {
    state.tasks.push(nextData);
    // sort ใหม่
    state.tasks.sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : (a.order||0) - (b.order||0)
    );
  }
}
