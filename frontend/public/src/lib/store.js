// ============================================================
// File: frontend/src/lib/store.js
// Central state — ทุก component อ่าน/เขียนที่นี่
// ============================================================

// ── STATE ─────────────────────────────────────────────────
export const state = {
  // Auth
  user:     null,   // { email, name, role, picture, color }
  authed:   false,

  // Data
  sources:  [],     // [{ id, name, url, sheet, color, rows, ok }]
  tasks:    [],     // [{ id, sourceId, rowNumber, date, status, ... }]

  // UI
  page:     'dash',
  loading:  false,
  lastSync: null,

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
  return state.tasks.filter(t => {
    if (f.src     !== 'all' && t.sourceId !== f.src)   return false;
    if (f.status  && t.status   !== f.status)           return false;
    if (f.type    && t.type     !== f.type)             return false;
    if (f.channel && t.channel  !== f.channel)          return false;
    if (f.owner   && t.owner    !== f.owner)            return false;
    if (f.dateFrom && t.date    <  f.dateFrom)          return false;
    if (f.dateTo   && t.date    >  f.dateTo)            return false;
    if (f.q) {
      const q = f.q.toLowerCase();
      if (![t.detail, t.title, t.song, t.artist, t.channel, t.owner, t.publishOwner, t.publishStatus, t.note, t.type, t.size, t.day]
        .some(v => String(v).toLowerCase().includes(q))) return false;
    }
    if (f.columnSets && !matchesColumnSetFilters(t, f.columnSets)) return false;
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
  const t = state.tasks;
  return {
    total: t.length,
    done:  t.filter(x => x.status === 'เสร็จแล้ว').length,
    prog:  t.filter(x => x.status === 'กำลังทำ' || x.status === 'กำลังดำเนินการ').length,
    pend:  t.filter(x => x.status === 'รอดำเนินการ' || x.status === 'ยังไม่เริ่ม').length,
    late:  t.filter(x => x.status === 'เกินกำหนด').length,
  };
}

export function normalizeTasks(tasks = []) {
  return tasks.filter(hasVisibleDetail).map(withComputedWeekday);
}

function hasVisibleDetail(task) {
  return String(task?.detail || '').trim() !== '';
}

function withComputedWeekday(task) {
  return {
    ...task,
    status: normalizeTaskStatus(task.status),
    publishStatus: normalizePublishStatus(task.publishStatus),
    day: computeWeekday(task.date),
  };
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
    t => t.sourceId === String(sourceId) && t.rowNumber === rowNumber
  );
  if (task) task[field] = status;
}

export function rollbackTaskUpdate(sourceId, rowNumber, oldStatus, field = 'status') {
  const task = state.tasks.find(
    t => t.sourceId === String(sourceId) && t.rowNumber === rowNumber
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
  if (!hasVisibleDetail(data)) {
    state.tasks = state.tasks.filter(t => t.id !== id);
    return;
  }
  const nextData = withComputedWeekday(data);
  const idx = state.tasks.findIndex(t => t.id === id);
  if (idx >= 0) {
    // modified — merge เฉพาะ field ที่มีใน data
    Object.assign(state.tasks[idx], nextData);
  } else if (type === 'added') {
    state.tasks.push({ id, ...nextData });
    // sort ใหม่
    state.tasks.sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : (a.order||0) - (b.order||0)
    );
  }
}
