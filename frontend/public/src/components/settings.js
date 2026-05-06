// ============================================================
// File: frontend/src/components/settings.js
// ============================================================
import { toast, openModal, closeModal } from './ui.js';
import { api } from '../lib/api.js';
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

let _settingsSources = [];
let _addSourceType = 'promote';
let _hideAddFormTimer = null;
let _settingsActions = {};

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

// ── RENDER ────────────────────────────────────────────────
export function renderSettings(sources = [], annualSources = []) {
  _settingsSources = [
    ...sources.map(source => ({ ...source, sourceType: source.sourceType || 'promote' })),
    ...annualSources.map(source => ({ ...source, sourceType: source.sourceType || 'annual' })),
  ];
  renderSourceSummary(sources, annualSources);
  renderSourceCards(document.getElementById('scards'), _settingsSources);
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
    return `
    <div class="scard" data-source-type="${sourceType}" style="--src-color:${color};animation:fadeUp .2s ease ${i * .05}s both">
      <span class="scard-disc"></span>
      <div class="scbody">
        <div class="scname-row">
          <div class="scname">${escapeHtml(s.name)}</div>
          <span class="stype-badge" data-source-type="${sourceType}">${label.badge}</span>
        </div>
        <div class="scurl">${escapeHtml(s.url)}</div>
        <div class="scmeta">
          <span class="mbadge ${s.ok !== false ? 'mok' : 'merr'}" title="${escapeAttr(s.error || '')}">
            ${s.ok !== false ? '✓ เชื่อมต่อได้' : '✕ เข้าไม่ได้'}
          </span>
          <span class="mbadge mrows">${escapeHtml(s.rows ?? '?')} แถว</span>
          <span class="msheet">tab: ${escapeHtml(s.sheet)}</span>
        </div>
      </div>
      <div class="scact">
        <button class="ibtn" data-ping="${escapeAttr(s.id)}" title="ทดสอบ">↻</button>
        <button class="ibtn" data-edit="${escapeAttr(s.id)}" title="แก้ไข" style="font-size:11px">✎</button>
        <button class="ibtn del" data-del="${escapeAttr(s.id)}" title="ยกเลิกการเชื่อมต่อ">✕</button>
      </div>
    </div>`;
  }).join('') : `<div class="sempty">ยังไม่มี Google Sheet ที่เชื่อมต่อ</div>`;

  wrap.querySelectorAll('[data-ping]').forEach(btn =>
    btn.addEventListener('click', () => doPing(btn.dataset.ping))
  );
  wrap.querySelectorAll('[data-edit]').forEach(btn =>
    btn.addEventListener('click', () => openEditModal(btn.dataset.edit))
  );
  wrap.querySelectorAll('[data-del]').forEach(btn =>
    btn.addEventListener('click', () => openDisconnectModal(btn.dataset.del))
  );
}

// ── PING ──────────────────────────────────────────────────
async function doPing(id) {
  toast('ok', 'กำลังทดสอบ...', '');
  try {
    const res = await getSettingsAction('pingSource')(id);
    toast(
      res.ok ? 'ok' : 'err',
      res.ok ? '✓ เชื่อมต่อได้' : '✕ เข้าไม่ได้',
      res.ok ? `พบ ${res.rows} แถว` : 'ตรวจสอบ sharing settings'
    );
  } catch (err) {
    toast('err', 'ทดสอบไม่สำเร็จ', err.message);
  }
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

export function bindAddForm() {
  const form = document.getElementById('addform');
  form?.classList.remove('closing');
  const addBtn = document.getElementById('addbtn');
  const sourceTypeSelect = document.getElementById('fsourceType');
  const savBtn = document.getElementById('savebtn');
  const valBtn = document.getElementById('valbtn');
  const colorInput = document.getElementById('fcolor');
  const colorPrev = document.getElementById('cprev');
  setAddSourceType(_addSourceType);

  if (addBtn && addBtn.dataset.boundAddToggle !== '1') {
    addBtn.dataset.boundAddToggle = '1';
    addBtn.addEventListener('click', event => {
      event.preventDefault();
      form?.classList.add('open');
      addBtn.classList.add('active');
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
      const savebtn = document.getElementById('savebtn');
      if (savebtn) savebtn.disabled = true;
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

  document.getElementById('fsh')?.addEventListener('input', clearSheetTabError);
  document.getElementById('fn')?.addEventListener('input', clearNameError);

  colorInput?.addEventListener('input', () => {
    let v = colorInput.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    colorInput.value = v.toUpperCase().slice(0, 7);
    if (/^#[0-9a-fA-F]{6}$/.test(v)) {
      if (colorPrev) colorPrev.style.setProperty('--cp', v);
    }
  });

  // Enable save button when name + url filled
  ['fn', 'fu'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      const n = document.getElementById('fn')?.value.trim();
      const u = document.getElementById('fu')?.value.trim();
      if (savBtn) savBtn.disabled = !(n && u.includes('spreadsheets'));
    });
  });

  valBtn?.addEventListener('click', doValidate);
  savBtn?.addEventListener('click', doSave);
}

async function doValidate() {
  if (_validating) return;
  const url = document.getElementById('fu')?.value.trim();
  const sourceType = document.getElementById('fsourceType')?.value || _addSourceType;
  const sheet = document.getElementById('fsh')?.value.trim();
  const name = document.getElementById('fn')?.value.trim();
  if (!url) { setUrlError('กรุณาใส่ลิงก์ Google Sheet'); return; }
  if (!name) { setNameError('กรุณาใส่ชื่อเพลง'); return; }

  clearUrlError();
  clearNameError();
  const sheetCheck = validateSheetTabName(sheet, sourceType);
  if (!sheetCheck.ok) {
    setSheetTabError(sheetCheck.message);
    return;
  }
  clearSheetTabError();

  _validating = true;
  try {
    const data = await api.validateSheet(url, sheet, sourceType);
    if (data?.ok === false) throw new Error(data.error || 'เข้า Google Sheet ไม่ได้');
    if (data?.url) {
      const urlInput = document.getElementById('fu');
      if (urlInput) urlInput.value = data.url;
    }

    document.getElementById('savebtn').disabled = false;
  } catch (err) {
    const msg = err.message || 'ทดสอบไม่สำเร็จ';
    if (msg.includes('ไม่พบแท็บนี้ใน Google Sheet') || msg.includes('Sheet Tab Name ไม่ถูกต้อง') || msg.includes('กรุณากรอก Sheet Tab Name')) {
      setSheetTabError('ไม่พบแท็บนี้ใน Google Sheet — กรุณาตรวจสอบชื่อแท็บอีกครั้ง');
    } else {
      const help = msg.includes('Unknown action')
        ? 'Apps Script ยังไม่มี action validateSheet หรือยังไม่ได้ deploy เวอร์ชันล่าสุด'
        : msg;
      setUrlError(help);
    }
  } finally {
    _validating = false;
  }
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
  document.getElementById('addbtn')?.classList.remove('active');
  _hideAddFormTimer = window.setTimeout(() => {
    form.classList.remove('closing');
    _hideAddFormTimer = null;
  }, 320);
}

async function doSave() {
  const sourceName = document.getElementById('fn')?.value.trim();
  const url = document.getElementById('fu')?.value.trim();
  const sheet = document.getElementById('fsh')?.value.trim();
  const color = document.getElementById('fcolor')?.value.trim() || '#888888';
  const sourceType = document.getElementById('fsourceType')?.value || _addSourceType;

  if (!sourceName) { setNameError('กรุณาใส่ชื่อเพลง'); return; }
  clearNameError();
  const sheetCheck = validateSheetTabName(sheet, sourceType);
  if (!sheetCheck.ok) {
    setSheetTabError(sheetCheck.message);
    return;
  }
  clearSheetTabError();

  try {
    await getSettingsAction('connectSheet')(sourceName, url, sheet, color, sourceType);
    closeAddForm();
    window.setTimeout(() => resetAddForm(), 180);
    const label = sourceType === 'annual' ? 'แผนประจำปี' : 'โปรโมตเพลง';
    toast('ok', `เชื่อมต่อ "${sourceName}" แล้ว`, `อัปเดตข้อมูลไปตาราง${label}เรียบร้อย`);
  } catch (err) {
    toast('err', 'เชื่อมต่อไม่สำเร็จ', err.message);
  }
}

function setAddSourceType(sourceType) {
  _addSourceType = sourceType === 'annual' ? 'annual' : 'promote';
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
  const savebtn = document.getElementById('savebtn');
  if (savebtn) savebtn.disabled = true;
  const form = document.getElementById('addform');
  form?.classList.remove('closing');
  const cprev = document.getElementById('cprev');
  if (cprev) cprev.style.setProperty('--cp', '#e05555');
  setAddSourceType(_addSourceType);
}

// ── EDIT MODAL ────────────────────────────────────────────
let _editId = null;

function openEditModal(id) {
  const s = _settingsSources.find(x => String(x.id) === String(id));
  if (!s) return;
  _editId = id;

  const fields = {
    'em-name': s.name,
    'em-sheet': s.sheet,
    'em-url': s.url,
    'em-color': s.color?.toUpperCase(),
    'em-source-type': s.sourceType || 'promote',
  };
  Object.entries(fields).forEach(([fId, val]) => {
    const el = document.getElementById(fId);
    if (el) el.value = val;
  });
  const cprev = document.getElementById('em-cprev');
  const dot = document.getElementById('em-disc');
  if (cprev) cprev.style.setProperty('--cp', s.color);
  if (dot) dot.style.setProperty('--em-cp', s.color);

  openModal('editModal');
}

export function bindEditModal() {
  document.getElementById('em-color')?.addEventListener('input', function () {
    let v = this.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    this.value = v.toUpperCase().slice(0, 7);
    if (/^#[0-9a-fA-F]{6}$/.test(v)) {
      document.getElementById('em-cprev').style.setProperty('--cp', v);
      document.getElementById('em-disc').style.setProperty('--em-cp', v);
    }
  });

  document.getElementById('save-edit-btn')?.addEventListener('click', async () => {
    if (!_editId) return;
    const name = document.getElementById('em-name')?.value.trim();
    const sheet = document.getElementById('em-sheet')?.value.trim();
    const url = document.getElementById('em-url')?.value.trim();
    const color = document.getElementById('em-color')?.value.trim();
    const sourceType = document.getElementById('em-source-type')?.value || 'promote';
    const sheetCheck = validateSheetTabName(sheet, sourceType);
    if (!sheetCheck.ok) {
      setSheetTabError(sheetCheck.message);
      return;
    }
    try {
      await getSettingsAction('editSource')(_editId, name, url, sheet, color, sourceType);
      closeModal('editModal');
      toast('ok', `แก้ไข "${name}" แล้ว`, '');
    } catch (err) {
      toast('err', 'แก้ไขไม่สำเร็จ', err.message);
    }
  });
}

// ── DISCONNECT MODAL ──────────────────────────────────────
let _disconnectId = null;

function openDisconnectModal(id) {
  _disconnectId = id;
  const src = _settingsSources.find(x => String(x.id) === String(id));
  const nameEl = document.getElementById('delName');
  if (nameEl) nameEl.textContent = src?.name || '';
  openModal('delModal');
}

export function bindDisconnectModal() {
  document.getElementById('confirm-del')?.addEventListener('click', async () => {
    if (!_disconnectId) return;
    const src = document.getElementById('delName')?.textContent;
    try {
      await getSettingsAction('disconnectSheet')(_disconnectId);
      closeModal('delModal');
      toast('ok', `ยกเลิกการเชื่อมต่อ "${src}" แล้ว`, 'ข้อมูลใน Google Sheet ยังคงอยู่');
    } catch (err) {
      toast('err', 'ยกเลิกไม่สำเร็จ', err.message);
    } finally {
      _disconnectId = null;
    }
  });
}
