// ============================================================
// File: frontend/src/components/settings.js
// ============================================================
import { toast, openModal, closeModal } from './ui.js';
import { api } from '../lib/api.js';
import {
  connectSheet, disconnectSheet,
  editSource, pingSource
} from '../app.js';

const SOURCE_LABELS = {
  promote: {
    note: 'Sync ข้อมูลไปตารางโปรโมตเพลง',
    nameLabel: 'ชื่อเพลง / Project',
    placeholder: 'เช่น ฮักแท้แต่เก่า',
    badge: 'โปรโมตเพลง',
  },
  annual: {
    note: 'Sync ข้อมูลไปตารางแผนประจำปี',
    nameLabel: 'ชื่อแผน / Project',
    placeholder: 'เช่น แผนประจำปี 2026',
    badge: 'แผนประจำปี',
  },
};

let _settingsSources = [];
let _addSourceType = 'promote';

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
    return `
    <div class="scard" data-source-type="${sourceType}" style="--src-color:${s.color};animation:fadeUp .2s ease ${i * .05}s both">
      <span class="scard-disc"></span>
      <div class="scbody">
        <div class="scname-row">
          <div class="scname">${s.name}</div>
          <span class="stype-badge" data-source-type="${sourceType}">${label.badge}</span>
        </div>
        <div class="scurl">${s.url}</div>
        <div class="scmeta">
          <span class="mbadge ${s.ok !== false ? 'mok' : 'merr'}" title="${escapeAttr(s.error || '')}">
            ${s.ok !== false ? '✓ เชื่อมต่อได้' : '✕ เข้าไม่ได้'}
          </span>
          <span class="mbadge mrows">${s.rows ?? '?'} แถว</span>
          <span class="msheet">tab: ${s.sheet}</span>
        </div>
      </div>
      <div class="scact">
        <button class="ibtn" data-ping="${s.id}" title="ทดสอบ">↻</button>
        <button class="ibtn" data-edit="${s.id}" title="แก้ไข" style="font-size:11px">✎</button>
        <button class="ibtn del" data-del="${s.id}" title="ยกเลิกการเชื่อมต่อ">✕</button>
      </div>
    </div>`;
  }).join('') : `<div class="sempty">ยังไม่มี Google Sheet source</div>`;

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

function escapeAttr(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// ── PING ──────────────────────────────────────────────────
async function doPing(id) {
  toast('ok', 'กำลังทดสอบ...', '');
  try {
    const res = await pingSource(id);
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

export function bindAddForm() {
  const form = document.getElementById('addform');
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
    });
  }

  if (sourceTypeSelect && sourceTypeSelect.dataset.boundSourceType !== '1') {
    sourceTypeSelect.dataset.boundSourceType = '1';
    sourceTypeSelect.addEventListener('change', () => setAddSourceType(sourceTypeSelect.value));
  }

  document.getElementById('cancel-add')?.addEventListener('click', () => {
    form?.classList.remove('open');
    resetAddForm();
  });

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
  if (!url) { toast('err', 'กรุณาใส่ URL', ''); return; }

  const vm = document.getElementById('vmsg');
  if (vm) { vm.className = 'vmsg chk show'; vm.innerHTML = '<span class="vspin"></span> กำลังทดสอบ...'; }

  _validating = true;
  try {
    const sheet = document.getElementById('fsh')?.value.trim() || 'Sheet1';
    const data = await api.validateSheet(url, sheet);
    if (data?.ok === false) throw new Error(data.error || 'เข้า Google Sheet ไม่ได้');
    if (data?.url) {
      const urlInput = document.getElementById('fu');
      if (urlInput) urlInput.value = data.url;
    }

    if (vm) {
      vm.className = 'vmsg ok show';
      vm.innerHTML = data?.converted
        ? `✓ แปลงเป็น Google Sheets แล้ว · พบ ${data?.rows || '?'} แถว`
        : `✓ เชื่อมต่อได้ · พบ ${data?.rows || '?'} แถว`;
    }
    document.getElementById('savebtn').disabled = false;
  } catch (err) {
    const msg = err.message || 'ทดสอบไม่สำเร็จ';
    const help = msg.includes('Unknown action')
      ? 'Apps Script ยังไม่มี action validateSheet หรือยังไม่ได้ deploy เวอร์ชันล่าสุด'
      : msg;
    if (vm) { vm.className = 'vmsg err show'; vm.innerHTML = `✕ ${help}`; }
  } finally {
    _validating = false;
  }
}

async function doSave() {
  const name = document.getElementById('fn')?.value.trim();
  const url = document.getElementById('fu')?.value.trim();
  const sheet = document.getElementById('fsh')?.value.trim() || 'Sheet1';
  const color = document.getElementById('fcolor')?.value.trim() || '#888888';
  const sourceType = document.getElementById('fsourceType')?.value || _addSourceType;

  try {
    await connectSheet(name, url, sheet, color, sourceType);
    document.getElementById('addform')?.classList.remove('open');
    resetAddForm();
    const label = sourceType === 'annual' ? 'แผนประจำปี' : 'โปรโมตเพลง';
    toast('ok', `เชื่อมต่อ "${name}" แล้ว`, `sync ไปตาราง${label}เรียบร้อย`);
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
  ['fn', 'fu', 'fcolor'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = id === 'fcolor' ? '#E05555' : '';
  });
  const fsh = document.getElementById('fsh');
  if (fsh) fsh.value = 'Sheet1';
  const vm = document.getElementById('vmsg');
  if (vm) vm.className = 'vmsg';
  const savebtn = document.getElementById('savebtn');
  if (savebtn) savebtn.disabled = true;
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
    try {
      await editSource(_editId, name, url, sheet, color, sourceType);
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
      await disconnectSheet(_disconnectId);
      closeModal('delModal');
      toast('ok', `ยกเลิกการเชื่อมต่อ "${src}" แล้ว`, 'ข้อมูลใน Google Sheet ยังคงอยู่');
    } catch (err) {
      toast('err', 'ยกเลิกไม่สำเร็จ', err.message);
    } finally {
      _disconnectId = null;
    }
  });
}
