// ============================================================
// File: frontend/src/components/ui.js
// Shared UI utilities
// ============================================================

// ── TOAST ─────────────────────────────────────────────────
export function toast(type, title, body) {
  const wrap = document.getElementById('toasts');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<div class="tt">${title}</div><div class="tb">${body}</div>`;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s, transform .25s';
    el.style.opacity    = '0';
    el.style.transform  = 'translateX(8px)';
    setTimeout(() => el.remove(), 250);
  }, 3000);
}

// ── STATUS ────────────────────────────────────────────────
export const STATUS_LIST = ['ยังไม่เริ่ม','กำลังดำเนินการ','ลงระบบแล้ว','เสร็จแล้ว'];
export const PUBLISH_STATUS_LIST = ['ยังไม่ได้ลง','กำลังดำเนินการ','ลงระบบแล้ว','เรียบร้อย'];

export const STATUS_CFG = {
  'เสร็จแล้ว':      { cls: 'sdone', dot: 'var(--s-done)' },
  'เรียบร้อย':      { cls: 'sdone', dot: 'var(--s-done)' },
  'ลงระบบแล้ว':     { cls: 'sdone2', dot: 'var(--s-done2)' },
  'กำลังดำเนินการ': { cls: 'sprog', dot: 'var(--s-prog)' },
  'กำลังทำ':        { cls: 'sprog', dot: 'var(--s-prog)' },
  'ยังไม่เริ่ม':    { cls: 'spend', dot: 'var(--s-pend)' },
  'ยังไม่ได้ลง':    { cls: 'spend', dot: 'var(--s-pend)' },
  'รอดำเนินการ':    { cls: 'spend', dot: 'var(--s-pend)' },
  'เกินกำหนด':      { cls: 'slate', dot: 'var(--s-late)' },
};

const OPTIMISTIC_STATUS_TTL_MS = 45000;

function optimisticStatusKey(sourceId, rowNumber, colType = 'status') {
  return `${String(sourceId)}|${Number(rowNumber)}|${String(colType || 'status')}`;
}

export function rememberOptimisticStatus(sourceId, rowNumber, colType, status, ttlMs = OPTIMISTIC_STATUS_TTL_MS) {
  window.__PP_OPTIMISTIC_STATUS__ ||= new Map();
  window.__PP_OPTIMISTIC_STATUS__.set(optimisticStatusKey(sourceId, rowNumber, colType), {
    status,
    expiresAt: Date.now() + ttlMs,
  });
}

export function clearOptimisticStatus(sourceId, rowNumber, colType) {
  window.__PP_OPTIMISTIC_STATUS__?.delete(optimisticStatusKey(sourceId, rowNumber, colType));
}

function getOptimisticStatus(sourceId, rowNumber, colType = 'status') {
  const store = window.__PP_OPTIMISTIC_STATUS__;
  if (!store) return '';
  const key = optimisticStatusKey(sourceId, rowNumber, colType);
  const pending = store.get(key);
  if (!pending) return '';
  if (pending.expiresAt <= Date.now()) {
    store.delete(key);
    return '';
  }
  return pending.status || '';
}

export function statusBadge(status) {
  const normalizedStatus = normalizeTaskStatusValue(status);
  const c = STATUS_CFG[normalizedStatus] || STATUS_CFG['ยังไม่เริ่ม'];
  return `<span class="sbtn ${c.cls}" style="pointer-events:none">${normalizedStatus}</span>`;
}

export function statusDropdown(sourceId, rowNumber, currentStatus, colType = 'status') {
  const isPublishStatus = colType === 'publishStatus';
  const optimisticStatus = getOptimisticStatus(sourceId, rowNumber, colType);
  const normalizedCurrentStatus = isPublishStatus
    ? normalizePublishStatusValue(optimisticStatus || currentStatus)
    : normalizeTaskStatusValue(optimisticStatus || currentStatus);
  const options = isPublishStatus ? PUBLISH_STATUS_LIST : STATUS_LIST;
  const opts = options.map(s => {
    const c = STATUS_CFG[s];
    return `<div class="dopt"
      data-src="${sourceId}"
      data-row="${rowNumber}"
      data-status="${s}"
      data-col-type="${colType}">
      ${s}
      ${normalizedCurrentStatus === s ? '<span class="dchk">✓</span>' : ''}
    </div>`;
  }).join('');

  const c = STATUS_CFG[normalizedCurrentStatus] || STATUS_CFG['ยังไม่เริ่ม'];
  return `
    <div class="swrap">
      <button class="sbtn ${c.cls}" data-src="${sourceId}" data-row="${rowNumber}" data-col-type="${colType}">
        ${normalizedCurrentStatus}<span class="ca" aria-hidden="true"></span>
      </button>
      <div class="sdd">${opts}</div>
    </div>`;
}

export function normalizeTaskStatusValue(status) {
  const value = String(status || '').trim();
  if (!value || value === 'รอดำเนินการ') return 'ยังไม่เริ่ม';
  if (value === 'กำลังทำ' || value === 'เกินกำหนด') return 'กำลังดำเนินการ';
  if (value === 'ยังไม่เริ่ม' || value === 'กำลังดำเนินการ' || value === 'ลงระบบแล้ว' || value === 'เสร็จแล้ว') {
    return value;
  }
  return 'ยังไม่เริ่ม';
}

export function normalizePublishStatusValue(status) {
  const value = String(status || '').trim();
  if (!value || value === 'ยังไม่เริ่ม') return 'ยังไม่ได้ลง';
  if (value === 'เสร็จแล้ว') return 'เรียบร้อย';
  if (value === 'ยังไม่ได้ลง' || value === 'กำลังดำเนินการ' || value === 'ลงระบบแล้ว' || value === 'เรียบร้อย') {
    return value;
  }
  return 'ยังไม่ได้ลง';
}

function closeStatusDropdowns() {
  document.querySelectorAll('.sdd.open').forEach(dropdown => dropdown.classList.remove('open'));
}

function bindStatusDropdownAutoClose() {
  if (document.body.dataset.boundStatusDropdownClose === '1') return;
  document.body.dataset.boundStatusDropdownClose = '1';

  document.addEventListener('scroll', () => {
    if (document.querySelector('.sdd.open')) closeStatusDropdowns();
  }, { passive: true, capture: true });

  window.addEventListener('wheel', () => {
    if (document.querySelector('.sdd.open')) closeStatusDropdowns();
  }, { passive: true });

  window.addEventListener('touchmove', () => {
    if (document.querySelector('.sdd.open')) closeStatusDropdowns();
  }, { passive: true });
}

// ── BIND STATUS DROPDOWNS ─────────────────────────────────
export function bindStatusDropdowns(container, onStatusChange) {
  bindStatusDropdownAutoClose();

  container.querySelectorAll('.sbtn[data-src]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const dd  = btn.nextElementSibling;
      const was = dd?.classList.contains('open');
      closeStatusDropdowns();
      if (!was && dd) dd.classList.add('open');
    });
  });

  container.querySelectorAll('.dopt').forEach(opt => {
    opt.addEventListener('click', e => {
      e.stopPropagation();
      closeStatusDropdowns();
      const sourceId  = opt.dataset.src;
      const rowNumber = parseInt(opt.dataset.row);
      const status    = opt.dataset.status;
      const colType   = opt.dataset.colType || 'status';
      rememberOptimisticStatus(sourceId, rowNumber, colType, status);
      paintDropdownSelection(opt, status);
      const result = onStatusChange(sourceId, rowNumber, status, colType);
      if (result?.catch) result.catch(err => console.error('Status update failed:', err));
    });
  });
}

function paintDropdownSelection(opt, status) {
  const wrap = opt.closest('.swrap');
  const button = wrap?.querySelector('.sbtn[data-src]');
  if (!button) return;

  const cfg = STATUS_CFG[status] || STATUS_CFG['ยังไม่เริ่ม'];
  button.className = `sbtn ${cfg.cls}`;
  button.innerHTML = `${status}<span class="ca" aria-hidden="true"></span>`;

  wrap.querySelectorAll('.dchk').forEach(check => check.remove());
  opt.insertAdjacentHTML('beforeend', '<span class="dchk">✓</span>');
}

// ── DATE HELPERS ──────────────────────────────────────────
const MONTH_TH = ['','ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const DAY_TH   = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];

export function formatDateHeader(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const [y, m, day] = dateStr.split('-').map(Number);
  return `${DAY_TH[d.getDay()]} · ${day} ${MONTH_TH[m]} ${y}`;
}

export function formatDateCell(dateStr) {
  const [y, m, day] = String(dateStr || '').split('-');
  if (!y || !m || !day) return dateStr || '';
  return `${day.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

export function formatWeekday(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  return DAY_TH[d.getDay()] || '';
}

export function todayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// ── DOM HELPERS ───────────────────────────────────────────
export function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

export function setWidth(id, pct) {
  const el = document.getElementById(id);
  if (el) el.style.width = Math.max(0, Math.min(100, pct)) + '%';
}

// ── MODAL ─────────────────────────────────────────────────
export function openModal(id) {
  document.getElementById(id)?.classList.add('open');
}

export function closeModal(id) {
  document.getElementById(id)?.classList.remove('open');
}

export function bindModalClose(ids) {
  ids.forEach(id => {
    document.getElementById(id)?.addEventListener('click', e => {
      if (e.target.id === id) closeModal(id);
    });
  });
}
