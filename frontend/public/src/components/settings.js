// ============================================================
// File: frontend/src/components/settings.js
// ============================================================
import { toast, openModal, closeModal } from './ui.js';
import {
  getProductionErrorMessage,
  getSheetConnectionErrorMessage,
} from '../lib/errors.js?v=prod-toast-errors-2';
import { escapeAttr, escapeHtml, safeCssColor } from '../lib/html.js';

const SOURCE_LABELS = {
  promote: {
    note: 'เชื่อมกับตารางโปรโมตเพลง',
    nameLabel: 'ชื่อเพลง',
    placeholder: 'เช่น ฮักแท้แต่เก่า',
    badge: 'โปรโมตเพลง',
  },
  annual: {
    note: 'เชื่อมกับตารางแผนประจำปี',
    nameLabel: 'ชื่อแผน',
    placeholder: 'เช่น แผนประจำปี 2026',
    badge: 'แผนประจำปี',
  },
};

const SOURCE_ACTION_LABELS = {
  ping: 'ทดสอบการเชื่อมต่อ',
  edit: 'แก้ไขแหล่งข้อมูล',
  disconnect: 'ตัดการเชื่อมต่อ',
};

const ANNUAL_SOURCE_LIMIT = 1;
const ANNUAL_SOURCE_LIMIT_MESSAGE = 'ตารางแผนประจำปีเพิ่มได้เพียง 1 ชีตเท่านั้น กรุณาแก้ไขชีตเดิมหรือลบออกก่อนเพิ่มใหม่';

let _settingsSources = [];
let _addSourceType = 'promote';
let _hideAddFormTimer = null;
let _settingsActions = {};
const SLOW_ACTION_HINT_MS = 8000;

export function configureSettingsActions(actions = {}) {
  _settingsActions = {
    ..._settingsActions,
    ...actions,
  };
}

function getSettingsAction(name) {
  const action = _settingsActions[name];
  if (typeof action !== 'function') {
    throw new Error(`Missing settings action: ${name}`);
  }
  return action;
}

function getSourceTypeKey(sourceType) {
  return sourceType === 'annual' ? 'annual' : 'promote';
}

function getAnnualSourceCount(excludingId = null) {
  return _settingsSources.filter(source => {
    if (getSourceTypeKey(source?.sourceType) !== 'annual') return false;
    return excludingId === null || String(source?.id) !== String(excludingId);
  }).length;
}

function validateAnnualSourceLimit(sourceType, { excludingId = null, mode = 'add' } = {}) {
  if (getSourceTypeKey(sourceType) !== 'annual') return true;
  if (getAnnualSourceCount(excludingId) < ANNUAL_SOURCE_LIMIT) return true;
  toast(
    'err',
    mode === 'edit' ? 'บันทึกการแก้ไขไม่ได้' : 'เพิ่มแผนประจำปีไม่ได้',
    ANNUAL_SOURCE_LIMIT_MESSAGE
  );
  return false;
}

// ── RENDER ────────────────────────────────────────────────
export function renderSettings(sources = [], annualSources = []) {
  _settingsSources = [
    ...sources.map(source => ({ ...source, sourceType: source.sourceType || 'promote' })),
    ...annualSources.map(source => ({ ...source, sourceType: source.sourceType || 'annual' })),
  ];
  renderSourceSummary(sources, annualSources);
  renderSourceCards(document.getElementById('scards'), _settingsSources);
}

export function setSettingsRefreshBusy(isBusy, message = 'กำลังอัปเดตแหล่งข้อมูล...') {
  const el = document.getElementById('settingsRefreshStatus');
  if (!el) return;
  el.hidden = !isBusy;
  el.classList.toggle('show', isBusy);
  el.setAttribute('aria-busy', String(isBusy));
  el.innerHTML = isBusy
    ? `<span class="vspin" aria-hidden="true"></span><span>${escapeHtml(message)}</span>`
    : '';
}

function renderSourceSummary(sources = [], annualSources = []) {
  const el = document.getElementById('sourceSummary');
  if (!el) return;
  el.innerHTML = `
    <span><strong>${sources.length}</strong> โปรโมตเพลง</span>
    <span><strong>${annualSources.length}</strong> แผนประจำปี</span>
  `;
}

function renderSourceCards(wrap, sources = []) {
  if (!wrap) return;

  wrap.innerHTML = sources.length ? sources.map((s, i) => {
    const sourceType = s.sourceType === 'annual' ? 'annual' : 'promote';
    const label = SOURCE_LABELS[sourceType];
    const color = safeCssColor(s.color);
    const healthLabel = s.ok !== false ? 'เชื่อมต่อได้' : 'เชื่อมต่อไม่ได้';
    const healthTitle = s.ok !== false
      ? healthLabel
      : getSheetConnectionErrorMessage(s.error, 'เชื่อมต่อไม่ได้ กรุณาตรวจสอบสิทธิ์แชร์และลิงก์');
    return `
    <div class="scard" data-source-type="${sourceType}" style="--src-color:${color};animation:fadeUp .2s ease ${i * .05}s both">
      <span class="scard-disc"></span>
      <div class="scbody">
        <div class="scname-row">
          ${renderSourceNameLink(s)}
        </div>
        <div class="scmeta">
          <span class="stype-badge" data-source-type="${sourceType}">${label.badge}</span>
          <span class="mbadge ${s.ok !== false ? 'mok' : 'merr'}" title="${escapeAttr(healthTitle)}">
            ${healthLabel}
          </span>
          <span class="mbadge mrows">${escapeHtml(s.rows ?? '?')} แถว</span>
        </div>
      </div>
      <div class="scact">
        ${renderSourceActionButton('ping', 'data-ping', s.id, s.name)}
        ${renderSourceActionButton('edit', 'data-edit', s.id, s.name)}
        ${renderSourceActionButton('disconnect', 'data-del', s.id, s.name)}
      </div>
    </div>`;
  }).join('') : renderEmptySourceState();

  wrap.querySelectorAll('[data-ping]').forEach(btn =>
    btn.addEventListener('click', () => doPing(btn.dataset.ping, btn))
  );
  wrap.querySelectorAll('[data-edit]').forEach(btn =>
    btn.addEventListener('click', () => openEditModal(btn.dataset.edit))
  );
  wrap.querySelectorAll('[data-del]').forEach(btn =>
    btn.addEventListener('click', () => openDisconnectModal(btn.dataset.del))
  );
}

function renderEmptySourceState() {
  return `
    <div class="sempty" role="status" aria-live="polite">
      <div class="sempty-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M5 4h10l4 4v12H5z"></path>
          <path d="M14 4v5h5"></path>
          <path d="M8 12h8"></path>
          <path d="M8 16h5"></path>
        </svg>
      </div>
      <div class="sempty-copy">
        <div class="sempty-kicker">แหล่งข้อมูล</div>
        <div class="sempty-title">ยังไม่มี Google Sheet ที่เชื่อมไว้</div>
        <div class="sempty-sub">เชื่อมตารางโปรโมตเพลงหรือแผนประจำปี แล้วข้อมูลจะพร้อมใช้บนแดชบอร์ดและตาราง</div>
        <div class="sempty-tags" aria-label="ชนิดแหล่งข้อมูลที่รองรับ">
          <span>โปรโมตเพลง</span>
          <span>แผนประจำปี</span>
        </div>
      </div>
    </div>`;
}

function getSafeSheetHref(url) {
  const rawUrl = String(url || '').trim();
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    const isGoogleSheet = parsed.hostname === 'docs.google.com'
      && parsed.pathname.includes('/spreadsheets/');
    if (parsed.protocol !== 'https:' || !isGoogleSheet) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function renderSourceNameLink(source) {
  const sourceName = source?.name || 'แหล่งข้อมูล';
  const safeHref = getSafeSheetHref(source?.url);
  if (!safeHref) {
    return `<div class="scname">${escapeHtml(sourceName)}</div>`;
  }
  return `
    <a
      class="scname scname-link"
      href="${escapeAttr(safeHref)}"
      target="_blank"
      rel="noopener noreferrer"
      title="${escapeAttr(`เปิด Google Sheet: ${sourceName}`)}"
      aria-label="${escapeAttr(`เปิด Google Sheet ของ ${sourceName}`)}">
      ${escapeHtml(sourceName)}
    </a>`;
}

function renderSourceActionButton(action, dataAttr, sourceId, sourceName) {
  const label = SOURCE_ACTION_LABELS[action] || 'ดำเนินการ';
  const ariaLabel = `${label}: ${sourceName || 'แหล่งข้อมูล'}`;
  const dangerClass = action === 'disconnect' ? ' del' : '';
  return `
    <button
      type="button"
      class="ibtn${dangerClass}"
      data-action="${escapeAttr(action)}"
      ${dataAttr}="${escapeAttr(sourceId)}"
      aria-label="${escapeAttr(ariaLabel)}"
      aria-busy="false"
      title="${escapeAttr(label)}"
      data-tooltip="${escapeAttr(label)}">
      ${renderSourceActionIcon(action)}
      <span class="sr-only">${escapeHtml(label)}</span>
    </button>`;
}

function renderSourceActionIcon(action) {
  if (action === 'edit') {
    return `
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M12 20h9"></path>
        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5Z"></path>
      </svg>`;
  }
  if (action === 'disconnect') {
    return `
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <path d="M17 7h1a5 5 0 0 1 0 10h-3"></path>
        <path d="M7 17H6A5 5 0 0 1 6 7h3"></path>
        <path d="M8 12h8"></path>
        <path d="m3 3 18 18"></path>
      </svg>`;
  }
  return `
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M21 12a9 9 0 0 1-15.2 6.5"></path>
      <path d="M3 12a9 9 0 0 1 15.2-6.5"></path>
      <path d="M18 2v4h-4"></path>
      <path d="M6 22v-4h4"></path>
    </svg>`;
}

// ── PING ──────────────────────────────────────────────────
async function doPing(id, trigger) {
  setSourceActionBusy(trigger, true);
  try {
    const res = await getSettingsAction('pingSource')(id);
    toast(
      res.ok ? 'ok' : 'err',
      res.ok ? 'เชื่อมต่อแหล่งข้อมูลได้' : 'เชื่อมต่อแหล่งข้อมูลไม่ได้',
      res.ok
        ? `พบ ${res.rows} แถวในไฟล์ต้นทาง`
        : getSheetConnectionErrorMessage(res?.error, 'เชื่อมต่อไม่ได้ กรุณาตรวจสอบสิทธิ์แชร์และลิงก์')
    );
  } catch (err) {
    toast('err', 'เชื่อมต่อแหล่งข้อมูลไม่ได้', getSheetConnectionErrorMessage(err));
  } finally {
    setSourceActionBusy(trigger, false);
  }
}

function setSourceActionBusy(button, isBusy) {
  if (!button) return;
  button.disabled = isBusy;
  button.classList.toggle('is-loading', isBusy);
  button.setAttribute('aria-busy', String(isBusy));
}

// ── ADD FORM ──────────────────────────────────────────────
let _validating = false;

function validateSheetTabName(sheet) {
  const tab = String(sheet || '').trim();
  if (!tab) {
    return {
      ok: false,
      message: 'กรุณาระบุชื่อแท็บ',
    };
  }
  return { ok: true };
}

function setFieldError(fieldId, errorId, message) {
  const input = document.getElementById(fieldId);
  const error = document.getElementById(errorId);
  if (input) {
    input.classList.add('is-invalid');
    input.setAttribute('aria-invalid', 'true');
  }
  if (error) {
    error.hidden = false;
    error.innerHTML = `<span class="ferr-icon">!</span><span class="ferr-text">${escapeHtml(message)}</span>`;
  }
}

function clearFieldError(fieldId, errorId) {
  const input = document.getElementById(fieldId);
  const error = document.getElementById(errorId);
  if (input) {
    input.classList.remove('is-invalid');
    input.setAttribute('aria-invalid', 'false');
  }
  if (error) {
    error.hidden = true;
    error.innerHTML = '';
  }
}

function clearSheetTabError() {
  clearFieldError('fsh', 'fsh-error');
}

function setSheetTabError(message) {
  setFieldError('fsh', 'fsh-error', message);
}

function setNameError(message) {
  setFieldError('fn', 'fn-error', message);
}

function clearNameError() {
  clearFieldError('fn', 'fn-error');
}

function setUrlError(message) {
  setFieldError('fu', 'fu-error', message);
}

function clearUrlError() {
  clearFieldError('fu', 'fu-error');
}

function setColorError(message) {
  setFieldError('fcolor', 'fcolor-error', message);
}

function clearColorError() {
  clearFieldError('fcolor', 'fcolor-error');
}

function setEditNameError(message) {
  setFieldError('em-name', 'em-name-error', message);
}

function clearEditNameError() {
  clearFieldError('em-name', 'em-name-error');
}

function setEditSheetTabError(message) {
  setFieldError('em-sheet', 'em-sheet-error', message);
}

function clearEditSheetTabError() {
  clearFieldError('em-sheet', 'em-sheet-error');
}

function setEditUrlError(message) {
  setFieldError('em-url', 'em-url-error', message);
}

function clearEditUrlError() {
  clearFieldError('em-url', 'em-url-error');
}

function setEditColorError(message) {
  setFieldError('em-color', 'em-color-error', message);
}

function clearEditColorError() {
  clearFieldError('em-color', 'em-color-error');
}

function clearEditFormErrors() {
  clearEditNameError();
  clearEditSheetTabError();
  clearEditUrlError();
  clearEditColorError();
}

function getAddFormValues() {
  return {
    name: document.getElementById('fn')?.value.trim() || '',
    url: document.getElementById('fu')?.value.trim() || '',
    sheet: document.getElementById('fsh')?.value.trim() || '',
    color: document.getElementById('fcolor')?.value.trim() || '',
    sourceType: getSourceTypeKey(document.getElementById('fsourceType')?.value || _addSourceType),
  };
}

function getEditFormValues() {
  return {
    name: document.getElementById('em-name')?.value.trim() || '',
    url: document.getElementById('em-url')?.value.trim() || '',
    sheet: document.getElementById('em-sheet')?.value.trim() || '',
    color: document.getElementById('em-color')?.value.trim() || '',
    sourceType: getSourceTypeKey(document.getElementById('em-source-type')?.value),
  };
}

function validateColorHex(color) {
  const value = String(color || '').trim();
  if (!value) {
    return {
      ok: false,
      message: 'กรุณาระบุสี',
    };
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(value)) {
    return {
      ok: false,
      message: 'กรุณาใส่รหัสสีรูปแบบ #RRGGBB',
    };
  }
  return { ok: true };
}

function validateAddFormFields({ name, url, sheet, color, sourceType }) {
  const label = SOURCE_LABELS[getSourceTypeKey(sourceType)];
  let ok = true;

  if (!name) {
    setNameError(`กรุณาระบุ${label.nameLabel}`);
    ok = false;
  } else {
    clearNameError();
  }

  const sheetCheck = validateSheetTabName(sheet);
  if (!sheetCheck.ok) {
    setSheetTabError(sheetCheck.message);
    ok = false;
  } else {
    clearSheetTabError();
  }

  if (!url) {
    setUrlError('กรุณาระบุลิงก์ Google Sheet');
    ok = false;
  } else {
    clearUrlError();
  }

  const colorCheck = validateColorHex(color);
  if (!colorCheck.ok) {
    setColorError(colorCheck.message);
    ok = false;
  } else {
    clearColorError();
  }

  return ok;
}

function isAddFormLocallyReady() {
  const { name, url, sheet, color } = getAddFormValues();
  return !!name && !!url && !!sheet && validateColorHex(color).ok;
}

function isEditFormLocallyReady() {
  const { name, url, sheet, color } = getEditFormValues();
  return !!name && !!url && !!sheet && validateColorHex(color).ok;
}

function validateEditFormFields({ name, url, sheet, color, sourceType }) {
  const label = SOURCE_LABELS[getSourceTypeKey(sourceType)];
  let ok = true;

  if (!name) {
    setEditNameError(`กรุณาระบุ${label.nameLabel}`);
    ok = false;
  } else {
    clearEditNameError();
  }

  const sheetCheck = validateSheetTabName(sheet);
  if (!sheetCheck.ok) {
    setEditSheetTabError(sheetCheck.message);
    ok = false;
  } else {
    clearEditSheetTabError();
  }

  if (!url) {
    setEditUrlError('กรุณาระบุลิงก์ Google Sheet');
    ok = false;
  } else {
    clearEditUrlError();
  }

  const colorCheck = validateColorHex(color);
  if (!colorCheck.ok) {
    setEditColorError(colorCheck.message);
    ok = false;
  } else {
    clearEditColorError();
  }

  return ok;
}

function setValidateBusy(button, isBusy) {
  if (!button) return;
  button.disabled = isBusy;
  button.classList.toggle('is-loading', isBusy);
  button.setAttribute('aria-busy', String(isBusy));
}

function setBusyButtonLabel(button, isBusy, busyLabel) {
  if (!button) return;
  if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent.trim();
  button.textContent = isBusy ? busyLabel : button.dataset.idleLabel;
}

function startSlowActionHint(callback, delay = SLOW_ACTION_HINT_MS) {
  const timer = window.setTimeout(callback, delay);
  return () => window.clearTimeout(timer);
}

function setAddFormActionBusy(isBusy, label = 'กำลังบันทึก...') {
  const button = document.getElementById('savebtn');
  setValidateBusy(button, isBusy);
  setBusyButtonLabel(button, isBusy, label);
}

function setEditActionBusy(isBusy, label = 'กำลังบันทึก...') {
  const button = document.getElementById('save-edit-btn');
  setValidateBusy(button, isBusy);
  setBusyButtonLabel(button, isBusy, label);
  if (!isBusy) updateEditSaveButtonState();
}

function setDisconnectActionBusy(isBusy) {
  const confirmButton = document.getElementById('confirm-del');
  const cancelButton = document.getElementById('cancel-del');
  if (confirmButton) {
    confirmButton.disabled = isBusy;
    confirmButton.classList.toggle('is-loading', isBusy);
    confirmButton.setAttribute('aria-busy', String(isBusy));
    setBusyButtonLabel(confirmButton, isBusy, 'กำลังถอด...');
  }
  if (cancelButton) cancelButton.disabled = isBusy;
}

function markAddFormDirty() {
  updateSaveButtonState();
}

function markEditFormDirty() {
  updateEditSaveButtonState();
}

function updateSaveButtonState() {
  const savebtn = document.getElementById('savebtn');
  if (!savebtn) return;
  savebtn.disabled = _validating || !isAddFormLocallyReady();
}

function updateEditSaveButtonState() {
  const saveEditBtn = document.getElementById('save-edit-btn');
  if (!saveEditBtn) return;
  saveEditBtn.disabled = _editSaving || !isEditFormLocallyReady();
}

function setColorPreview(preview, color) {
  if (!preview) return;
  const safeColor = safeCssColor(color, '#E05555');
  preview.style.setProperty('--cp', safeColor);
  preview.style.setProperty('background-color', safeColor, 'important');
}

export function bindAddForm() {
  const form = document.getElementById('addform');
  form?.classList.remove('closing');
  const addBtn = document.getElementById('addbtn');
  const sourceTypeSelect = document.getElementById('fsourceType');
  const savBtn = document.getElementById('savebtn');
  const colorInput = document.getElementById('fcolor');
  const colorPrev = document.getElementById('cprev');
  setAddSourceType(_addSourceType);
  setColorPreview(colorPrev, colorInput?.value || '#E05555');

  if (addBtn && addBtn.dataset.boundAddToggle !== '1') {
    addBtn.dataset.boundAddToggle = '1';
    addBtn.addEventListener('click', event => {
      event.preventDefault();
      form?.removeAttribute('inert');
      form?.setAttribute('aria-hidden', 'false');
      form?.classList.add('open');
      addBtn.classList.add('active');
      addBtn.setAttribute('aria-expanded', 'true');
    });
  }

  if (sourceTypeSelect && sourceTypeSelect.dataset.boundSourceType !== '1') {
    sourceTypeSelect.dataset.boundSourceType = '1';
    sourceTypeSelect.addEventListener('change', () => {
      setAddSourceType(sourceTypeSelect.value);
      const nameInput = document.getElementById('fn');
      const sheetInput = document.getElementById('fsh');
      const urlInput = document.getElementById('fu');
      if (nameInput) nameInput.value = '';
      if (sheetInput) sheetInput.value = '';
      if (urlInput) urlInput.value = '';
      clearNameError();
      clearSheetTabError();
      clearUrlError();
      clearColorError();
      markAddFormDirty();
    });
  }

  const cancelAddBtn = document.getElementById('cancel-add');
  if (cancelAddBtn && cancelAddBtn.dataset.boundCancelAdd !== '1') {
    cancelAddBtn.dataset.boundCancelAdd = '1';
    cancelAddBtn.addEventListener('click', event => {
      event.preventDefault();
      closeAddForm();
      window.setTimeout(() => resetAddForm(), 320);
    });
  }

  document.getElementById('fsh')?.addEventListener('input', () => {
    clearSheetTabError();
    markAddFormDirty();
  });
  document.getElementById('fn')?.addEventListener('input', () => {
    clearNameError();
    markAddFormDirty();
  });
  document.getElementById('fu')?.addEventListener('input', () => {
    clearUrlError();
    markAddFormDirty();
  });

  colorInput?.addEventListener('input', () => {
    let v = colorInput.value.trim();
    if (v && !v.startsWith('#')) v = '#' + v;
    colorInput.value = v.toUpperCase().slice(0, 7);
    const colorCheck = validateColorHex(colorInput.value);
    if (colorCheck.ok) {
      setColorPreview(colorPrev, v);
      clearColorError();
    } else if (!document.getElementById('fcolor-error')?.hidden) {
      setColorError(colorCheck.message);
    } else {
      clearColorError();
    }
    updateSaveButtonState();
  });

  updateSaveButtonState();

  savBtn?.addEventListener('click', doSave);
}

function closeAddForm() {
  if (_hideAddFormTimer) {
    window.clearTimeout(_hideAddFormTimer);
    _hideAddFormTimer = null;
  }
  const form = document.getElementById('addform');
  if (!form) return;
  form.classList.add('closing');
  form.classList.remove('open');
  form.setAttribute('aria-hidden', 'true');
  form.setAttribute('inert', '');
  const addBtn = document.getElementById('addbtn');
  addBtn?.classList.remove('active');
  addBtn?.setAttribute('aria-expanded', 'false');
  _hideAddFormTimer = window.setTimeout(() => {
    form.classList.remove('closing');
    _hideAddFormTimer = null;
  }, 320);
}

async function doSave() {
  if (_validating) return;
  const values = getAddFormValues();
  if (!validateAddFormFields(values)) {
    updateSaveButtonState();
    return;
  }
  if (!validateAnnualSourceLimit(values.sourceType, { mode: 'add' })) {
    updateSaveButtonState();
    return;
  }

  _validating = true;
  setAddFormActionBusy(true, 'กำลังเชื่อมต่อ...');
  const stopSlowHint = startSlowActionHint(() => {
    setAddFormActionBusy(true, 'ยังเชื่อมต่ออยู่...');
  });
  try {
    const {
      name: sourceName,
      url,
      sheet,
      color,
      sourceType,
    } = getAddFormValues();
    await getSettingsAction('connectSheet')(sourceName, url, sheet, color, sourceType);
    closeAddForm();
    window.setTimeout(() => resetAddForm(), 180);
    const label = sourceType === 'annual' ? 'แผนประจำปี' : 'โปรโมตเพลง';
    toast('ok', 'เพิ่มแหล่งข้อมูลแล้ว', `"${sourceName}" พร้อมใช้งานในตาราง${label}`);
  } catch (err) {
    const message = getSheetConnectionErrorMessage(err);
    toast('err', 'เพิ่มแหล่งข้อมูลไม่สำเร็จ', message);
  } finally {
    stopSlowHint();
    _validating = false;
    setAddFormActionBusy(false);
    updateSaveButtonState();
  }
}

function setAddSourceType(sourceType) {
  _addSourceType = getSourceTypeKey(sourceType);
  const config = SOURCE_LABELS[_addSourceType];
  const typeInput = document.getElementById('fsourceType');
  const note = document.getElementById('sourceTypeNote');
  const label = document.getElementById('fnameLabel');
  const nameInput = document.getElementById('fn');
  if (typeInput) typeInput.value = _addSourceType;
  if (note) note.textContent = config.note;
  if (label) label.textContent = config.nameLabel;
  if (nameInput) nameInput.placeholder = config.placeholder;
}

function resetAddForm() {
  ['fn', 'fu', 'fsh', 'fcolor'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = id === 'fcolor' ? '#E05555' : '';
  });
  clearNameError();
  clearUrlError();
  clearSheetTabError();
  clearColorError();
  const savebtn = document.getElementById('savebtn');
  if (savebtn) savebtn.disabled = true;
  const form = document.getElementById('addform');
  form?.classList.remove('closing');
  const cprev = document.getElementById('cprev');
  setColorPreview(cprev, '#E05555');
  setAddSourceType(_addSourceType);
}

// ── EDIT MODAL ────────────────────────────────────────────
let _editId = null;
let _editSaving = false;

function openEditModal(id) {
  const s = _settingsSources.find(x => String(x.id) === String(id));
  if (!s) return;
  _editId = id;
  clearEditFormErrors();

  const sourceType = getSourceTypeKey(s.sourceType);
  const idInput = document.getElementById('em-id');
  if (idInput) idInput.value = id;
  const fields = {
    'em-name': s.name || '',
    'em-sheet': s.sheet || '',
    'em-url': s.url || '',
    'em-color': s.color ? String(s.color).toUpperCase() : '#E05555',
    'em-source-type': sourceType,
  };
  Object.entries(fields).forEach(([fId, val]) => {
    const el = document.getElementById(fId);
    if (el) el.value = val;
  });
  setEditSourceType(sourceType);
  const cprev = document.getElementById('em-cprev');
  const sourceColor = safeCssColor(s.color);
  setColorPreview(cprev, sourceColor);
  updateEditSaveButtonState();

  openModal('editModal');
}

function setEditSourceType(sourceType) {
  const type = getSourceTypeKey(sourceType);
  const config = SOURCE_LABELS[type];
  const typeInput = document.getElementById('em-source-type');
  const note = document.getElementById('em-source-note');
  const status = document.getElementById('em-status');
  const label = document.getElementById('em-name-label');
  const nameInput = document.getElementById('em-name');
  if (typeInput) typeInput.value = type;
  if (note) note.textContent = config.note;
  if (status) {
    status.textContent = config.badge;
    status.dataset.sourceType = type;
  }
  if (label) label.textContent = config.nameLabel;
  if (nameInput) nameInput.placeholder = config.placeholder;
}

export function bindEditModal() {
  const sourceTypeSelect = document.getElementById('em-source-type');
  if (sourceTypeSelect && sourceTypeSelect.dataset.boundEditSourceType !== '1') {
    sourceTypeSelect.dataset.boundEditSourceType = '1';
    sourceTypeSelect.addEventListener('change', () => {
      setEditSourceType(sourceTypeSelect.value);
      clearEditFormErrors();
      markEditFormDirty();
    });
  }

  [
    ['em-name', clearEditNameError],
    ['em-sheet', clearEditSheetTabError],
    ['em-url', clearEditUrlError],
  ].forEach(([id, clearError]) => {
    const input = document.getElementById(id);
    if (!input || input.dataset.boundEditInput === '1') return;
    input.dataset.boundEditInput = '1';
    input.addEventListener('input', () => {
      clearError();
      markEditFormDirty();
    });
  });

  const editColorInput = document.getElementById('em-color');
  if (editColorInput && editColorInput.dataset.boundEditColor !== '1') {
    editColorInput.dataset.boundEditColor = '1';
    editColorInput.addEventListener('input', function () {
      let v = this.value.trim();
      if (v && !v.startsWith('#')) v = '#' + v;
      this.value = v.toUpperCase().slice(0, 7);
      const colorCheck = validateColorHex(this.value);
      if (colorCheck.ok) {
        setColorPreview(document.getElementById('em-cprev'), this.value);
        clearEditColorError();
      } else if (!document.getElementById('em-color-error')?.hidden) {
        setEditColorError(colorCheck.message);
      }
      markEditFormDirty();
    });
  }

  const saveEditBtn = document.getElementById('save-edit-btn');
  if (saveEditBtn && saveEditBtn.dataset.boundSaveEdit !== '1') {
    saveEditBtn.dataset.boundSaveEdit = '1';
    saveEditBtn.addEventListener('click', async () => {
      if (!_editId || _editSaving) return;
      const values = getEditFormValues();
      if (!validateEditFormFields(values)) {
        updateEditSaveButtonState();
        return;
      }
      if (!validateAnnualSourceLimit(values.sourceType, { excludingId: _editId, mode: 'edit' })) {
        updateEditSaveButtonState();
        return;
      }

      _editSaving = true;
      setEditActionBusy(true, 'กำลังบันทึก...');
      const stopSlowHint = startSlowActionHint(() => {
        setEditActionBusy(true, 'ยังบันทึกอยู่...');
      });
      try {
        const {
          name: nextName,
          sheet: nextSheet,
          url: nextUrl,
          color: nextColor,
          sourceType: nextSourceType,
        } = getEditFormValues();
        await getSettingsAction('editSource')(_editId, nextName, nextUrl, nextSheet, nextColor, nextSourceType);
        closeModal('editModal');
        toast('ok', 'บันทึกการแก้ไขแล้ว', `อัปเดต "${nextName}" เรียบร้อย`);
      } catch (err) {
        const message = getSheetConnectionErrorMessage(err, 'บันทึกการแก้ไขไม่ได้ กรุณาลองใหม่อีกครั้ง');
        toast('err', 'บันทึกการแก้ไขไม่สำเร็จ', message);
      } finally {
        stopSlowHint();
        _editSaving = false;
        setEditActionBusy(false);
        updateEditSaveButtonState();
      }
    });
  }
}

// ── DISCONNECT MODAL ──────────────────────────────────────
let _disconnectId = null;

function openDisconnectModal(id) {
  _disconnectId = id;
  const src = _settingsSources.find(x => String(x.id) === String(id));
  const nameEl = document.getElementById('delName');
  const typeEl = document.getElementById('delType');
  const sourceType = getSourceTypeKey(src?.sourceType);
  const sourceLabel = SOURCE_LABELS[sourceType];
  if (nameEl) nameEl.textContent = src?.name || '';
  if (typeEl) {
    typeEl.textContent = sourceLabel.badge;
    typeEl.dataset.sourceType = sourceType;
  }
  openModal('delModal');
}

export function bindDisconnectModal() {
  document.getElementById('confirm-del')?.addEventListener('click', async () => {
    if (!_disconnectId) return;
    const disconnectId = _disconnectId;
    const src = document.getElementById('delName')?.textContent;
    setDisconnectActionBusy(true);
    const stopSlowHint = startSlowActionHint(() => {
      setBusyButtonLabel(document.getElementById('confirm-del'), true, 'ยังถอดอยู่...');
    });
    try {
      await getSettingsAction('disconnectSheet')(disconnectId);
      closeModal('delModal');
      toast('ok', 'ยกเลิกการเชื่อมต่อแล้ว', `"${src}" ถูกนำออกจากระบบ ข้อมูลในไฟล์ต้นทางยังคงอยู่`);
    } catch (err) {
      toast('err', 'ยกเลิกการเชื่อมต่อไม่สำเร็จ', getProductionErrorMessage(err, 'ยกเลิกการเชื่อมต่อไม่ได้ กรุณาลองใหม่อีกครั้ง'));
    } finally {
      stopSlowHint();
      _disconnectId = null;
      setDisconnectActionBusy(false);
    }
  });
}
