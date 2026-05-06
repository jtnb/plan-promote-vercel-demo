// ============================================================
// File: frontend/src/components/ui.js
// Shared UI utilities
// ============================================================
import { escapeAttr, escapeHtml } from '../lib/html.js';
import {
  PUBLISH_STATUS_LIST,
  STATUS_CFG,
  STATUS_LIST,
  normalizePublishStatusValue,
  normalizeTaskStatusValue,
} from '../lib/status.js';
import {
  addDaysYmd,
  formatDateCell,
  formatDateHeader,
  formatWeekday,
  todayYmd,
} from '../lib/date.js';

// ── TOAST ─────────────────────────────────────────────────
export function toast(type, title, body) {
  const wrap = document.getElementById('toasts');
  if (!wrap) return;
  const safeType = type === 'err' ? 'err' : 'ok';
  const el = document.createElement('div');
  el.className = `toast ${safeType}`;
  el.setAttribute('role', safeType === 'err' ? 'alert' : 'status');
  el.setAttribute('aria-live', safeType === 'err' ? 'assertive' : 'polite');
  const titleEl = document.createElement('div');
  titleEl.className = 'tt';
  titleEl.textContent = title || '';
  el.append(titleEl);
  if (body) {
    const bodyEl = document.createElement('div');
    bodyEl.className = 'tb';
    bodyEl.textContent = body;
    el.append(bodyEl);
  }
  wrap.appendChild(el);
  while (wrap.children.length > 4) wrap.firstElementChild?.remove();
  setTimeout(() => {
    el.style.transition = 'opacity .25s, transform .25s';
    el.style.opacity    = '0';
    el.style.transform  = 'translateX(8px)';
    setTimeout(() => el.remove(), 250);
  }, 3000);
}

export {
  addDaysYmd as addDays,
  formatDateCell,
  formatDateHeader,
  formatWeekday,
  PUBLISH_STATUS_LIST,
  STATUS_CFG,
  STATUS_LIST,
  normalizePublishStatusValue,
  normalizeTaskStatusValue,
  todayYmd as todayStr,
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
  const sourceAttr = escapeAttr(sourceId);
  const rowAttr = escapeAttr(rowNumber);
  const colTypeAttr = escapeAttr(colType);
  const opts = options.map(s => {
    return `<div class="dopt"
      data-src="${sourceAttr}"
      data-row="${rowAttr}"
      data-status="${escapeAttr(s)}"
      data-col-type="${colTypeAttr}">
      ${escapeHtml(s)}
      ${normalizedCurrentStatus === s ? '<span class="dchk">✓</span>' : ''}
    </div>`;
  }).join('');

  const c = STATUS_CFG[normalizedCurrentStatus] || STATUS_CFG['ยังไม่เริ่ม'];
  return `
    <div class="swrap">
      <button class="sbtn ${c.cls}" data-src="${sourceAttr}" data-row="${rowAttr}" data-col-type="${colTypeAttr}">
        ${escapeHtml(normalizedCurrentStatus)}<span class="ca" aria-hidden="true"></span>
      </button>
      <div class="sdd">${opts}</div>
    </div>`;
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
// Use event delegation: one listener per container instead of per-element.
const _delegatedHandlers = new WeakMap();

export function bindStatusDropdowns(container, onStatusChange) {
  bindStatusDropdownAutoClose();

  if (_delegatedHandlers.has(container)) {
    _delegatedHandlers.get(container).onStatusChange = onStatusChange;
    return;
  }

  const handler = { onStatusChange };
  _delegatedHandlers.set(container, handler);

  container.addEventListener('click', e => {
    const opt = e.target.closest('.dopt');
    if (opt && container.contains(opt)) {
      e.stopPropagation();
      closeStatusDropdowns();
      const sourceId  = opt.dataset.src;
      const rowNumber = parseInt(opt.dataset.row);
      const status    = opt.dataset.status;
      const colType   = opt.dataset.colType || 'status';
      rememberOptimisticStatus(sourceId, rowNumber, colType, status);
      paintDropdownSelection(opt, status);
      const result = handler.onStatusChange(sourceId, rowNumber, status, colType);
      if (result?.catch) result.catch(err => console.error('Status update failed:', err));
      return;
    }
    const btn = e.target.closest('.sbtn[data-src]');
    if (btn && container.contains(btn)) {
      e.stopPropagation();
      const dd  = btn.nextElementSibling;
      const was = dd?.classList.contains('open');
      closeStatusDropdowns();
      if (!was && dd) dd.classList.add('open');
    }
  });
}

function paintDropdownSelection(opt, status) {
  const wrap = opt.closest('.swrap');
  const button = wrap?.querySelector('.sbtn[data-src]');
  if (!button) return;

  const cfg = STATUS_CFG[status] || STATUS_CFG['ยังไม่เริ่ม'];
  button.className = `sbtn ${cfg.cls}`;
  button.innerHTML = `${escapeHtml(status)}<span class="ca" aria-hidden="true"></span>`;

  wrap.querySelectorAll('.dchk').forEach(check => check.remove());
  opt.insertAdjacentHTML('beforeend', '<span class="dchk">✓</span>');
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
