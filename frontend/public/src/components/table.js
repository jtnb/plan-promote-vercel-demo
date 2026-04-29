// ============================================================
// File: frontend/src/components/table.js
// ============================================================
import { statusDropdown, bindStatusDropdowns,
         formatDateHeader, todayStr, addDays,
         setText, setWidth, formatDateCell,
         formatWeekday }                      from './ui.js?v=publish-status-copy-1';

const PLACEHOLDER_BADGE = { color: '#6F7480', bg: '#F3F4F6' };

const TYPE_OPTIONS = [
  { label: 'KV', color: '#3F658A', bg: '#EDF3F8' },
  { label: 'AD', color: '#8E5A63', bg: '#F8EEF1' },
  { label: 'MV MASTER 4K', color: '#8B6A3F', bg: '#F8F3EA' },
  { label: 'MV ANOTHER VER.', color: '#4C7480', bg: '#EDF5F6' },
  { label: 'AD CLIP', color: '#5A6D86', bg: '#EDF3F8' },
  { label: 'ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ', color: '#6D5C8B', bg: '#F1EEF7' },
  { label: 'ประชุม', color: '#7A6544', bg: '#F6F2EA' },
  { label: 'ยังไม่เลือก', ...PLACEHOLDER_BADGE },
  { label: 'ใส่เสียง', color: '#4B7463', bg: '#EDF5F1' },
  { label: 'ส่งลงระบบ/ลิขสิทธิ์', color: '#557285', bg: '#EDF4F7' },
  { label: 'TEASER', color: '#9A684A', bg: '#F9F1EA' },
  { label: 'Softtalk', color: '#8A6175', bg: '#F7EEF3' },
  { label: 'บ้านครูสลา', color: '#667A4E', bg: '#F1F5EB' },
];

const TYPE_STYLE = TYPE_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const ARTIST_OPTIONS = [
  { label: 'ยังไม่ระบุ', ...PLACEHOLDER_BADGE },
  { label: 'จ่อย รวมมิตร', color: '#8A6850', bg: '#F8F2EC' },
  { label: 'ดำ ดัสกร', color: '#566B84', bg: '#EEF3F8' },
  { label: 'หนิงๆ คำพะนาง', color: '#8E6279', bg: '#F8EEF3' },
  { label: 'ตัส ชนะชัย', color: '#547587', bg: '#EDF4F7' },
  { label: 'มายด์หมี วิยะดา', color: '#756595', bg: '#F2EFF7' },
  { label: 'เต้ อธิรัตน์', color: '#88714B', bg: '#F7F2E9' },
  { label: 'เอิร์น วราภรณ์', color: '#9A6A74', bg: '#F8EEF0' },
  { label: 'บอล ธนากร', color: '#5A7183', bg: '#EEF4F6' },
  { label: 'หลิว บุญญารัตน์', color: '#6B7B58', bg: '#F1F5EC' },
  { label: "Song de' GUEST / แขกรับเชิญ", color: '#6F628A', bg: '#F2EEF6' },
  { label: 'เอิร์ธ อนาวิน', color: '#587464', bg: '#EEF5F1' },
  { label: 'ศิลปิน GMM / โปรเจคพิเศษ', color: '#4D6786', bg: '#EEF3F8' },
  { label: 'ครูสลา', color: '#92704A', bg: '#F8F1E8' },
];

const ARTIST_STYLE = ARTIST_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const OWNER_OPTIONS = [
  { label: 'เอิร์ธ',        color: '#587466', bg: '#EEF5F1' },
  { label: 'เบลล์',         color: '#8D6672', bg: '#F7EEF1' },
  { label: 'แพรวา',         color: '#756991', bg: '#F1EEF6' },
  { label: 'ยังไม่ระบุ',    ...PLACEHOLDER_BADGE },
  { label: 'JIPATA PROD.',  color: '#516B86', bg: '#EEF3F8' },
  { label: 'XOFTCORE ST.',  color: '#7A6170', bg: '#F5EDF1' },
];

const OWNER_STYLE = OWNER_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const PUBLISH_OWNER_OPTIONS = [
  { label: 'เอิร์ธ',        color: '#5A7086', bg: '#EEF3F7' },
  { label: 'เบลล์',         color: '#967052', bg: '#F8F1EA' },
  { label: 'แพรวา',         color: '#5F7867', bg: '#EEF5F0' },
  { label: 'ยังไม่ระบุ',    ...PLACEHOLDER_BADGE },
  { label: 'JIPATA PROD.',  color: '#547685', bg: '#EDF4F6' },
  { label: 'XOFTCORE ST.',  color: '#73668D', bg: '#F1EEF6' },
  { label: 'บี',            color: '#8F6878', bg: '#F7EEF2' },
  { label: 'ดิว',           color: '#6D7A58', bg: '#F1F5EA' },
  { label: 'ซอฟ',           color: '#5F7881', bg: '#EEF4F6' },
];

const PUBLISH_OWNER_STYLE = PUBLISH_OWNER_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

// keyword → style (longest/most-specific keywords first)
const CHANNEL_RULES = [
  { key: 'ทุกช่องทาง',      color: '#8F6A4B', bg: '#F8F1EA' },
  { key: 'หมัดหลอย',        color: '#826857', bg: '#F6F0EB' },
  { key: 'ส่องเด้ออ้าย',    color: '#3F7A74', bg: '#E8F5F3' },
  { key: 'บ้านครูสลา',      color: '#546C86', bg: '#EEF3F8' },
  { key: 'จิปาถะ',          color: '#5A7558', bg: '#EEF5EC' },
  { key: 'Softtalk',        color: '#876374', bg: '#F7EEF2' },
  { key: 'ช่อง FC',         color: '#746792', bg: '#F2EEF6' },
  { key: 'ส่วนตัว',         color: '#746792', bg: '#F2EEF6' },
  { key: 'ส่งให้ศิลปิน',    color: '#6E6188', bg: '#F1EEF6' },
  { key: 'ช่องแยก',         color: '#84704E', bg: '#F7F2E8' },
  { key: 'TikTok',          color: '#3E5875', bg: '#E8F0F7' },
  { key: 'SHORTS',          color: '#8B6262', bg: '#F8EEEE' },
  { key: 'YouTube',         color: '#8B6262', bg: '#F8EEEE' },
  { key: 'Facebook',        color: '#4E6C88', bg: '#EDF3F8' },
  { key: 'IG',              color: '#6F657F', bg: '#F2EFF5' },
  { key: 'ยังไม่ระบุ',      ...PLACEHOLDER_BADGE },
];

function getChannelStyle(label) {
  for (const rule of CHANNEL_RULES) {
    if (label.includes(rule.key)) return rule;
  }
  return PLACEHOLDER_BADGE;
}

function channelBadge(channel) {
  const label = String(channel || '').trim() || 'ยังไม่ระบุ';
  const style = getChannelStyle(label);
  return `<span class="chbadge" style="--ch-color:${style.color};--ch-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

// ── SOURCE CHIPS ──────────────────────────────────────────
export function buildSourceChips(sources) {
  const wrap = document.getElementById('schips');
  if (!wrap) return;

  wrap.innerHTML =
    `<div class="chip on" data-src="all">ทั้งหมด</div>` +
    sources.map(s =>
      `<div class="schip" data-src="${s.id}" style="color:${s.color}">
        <span class="sdot" style="background:${s.color}"></span>
        ${escapeHtml(s.name)}
      </div>`
    ).join('');

  wrap.querySelectorAll('[data-src]').forEach(el => {
    el.addEventListener('click', () => {
      wrap.querySelectorAll('[data-src]').forEach(c => c.classList.remove('on'));
      el.classList.add('on');
      // emit event ให้ app.js จัดการ filter
      document.dispatchEvent(new CustomEvent('filter:src', { detail: el.dataset.src }));
    });
  });
}

// ── FILTER PANEL ──────────────────────────────────────────
export function initFilterOptions(tasks) {
  const channels = [...new Set(tasks.map(t => t.channel))].sort();
  const owners   = [...new Set(tasks.map(t => t.owner))].sort();
  const dates    = tasks.map(t => t.date).sort();

  const chEl  = document.getElementById('fp-ch');
  const ownEl = document.getElementById('fp-own');
  const typeEl = document.getElementById('fp-type');
  if (chEl)  chEl.innerHTML  = '<option value="">ทั้งหมด</option>' + channels.map(c => `<option>${c}</option>`).join('');
  if (ownEl) ownEl.innerHTML = '<option value="">ทั้งหมด</option>' + owners.map(o => `<option>${o}</option>`).join('');
  if (typeEl) {
    const currentType = typeEl.value;
    const taskTypes = [...new Set(tasks.map(t => String(t.type || '').trim()).filter(Boolean))];
    const typeLabels = [...new Set([...TYPE_OPTIONS.map(t => t.label), ...taskTypes])];
    typeEl.innerHTML = '<option value="">ทั้งหมด</option>' +
      typeLabels.map(label => `<option value="${escapeHtml(label)}">${escapeHtml(label)}</option>`).join('');
    typeEl.value = currentType;
  }

  const dfEl = document.getElementById('fp-df');
  const dtEl = document.getElementById('fp-dt');
  if (dfEl && !dfEl.value && dates.length) dfEl.value = dates[0];
  if (dtEl && !dtEl.value && dates.length) dtEl.value = dates[dates.length - 1];
}

// ── RENDER TABLE ──────────────────────────────────────────
export function renderTable(tasks, sources, onStatusChange) {
  updateTableStats(tasks);

  const today  = todayStr();
  const groups = {};
  tasks.forEach(t => (groups[t.date] = groups[t.date] || []).push(t));

  let html = '';
  let n    = 1;

  if (!tasks.length) {
    html = `<tr><td colspan="15" style="text-align:center;padding:60px;color:var(--muted)">ไม่พบรายการ</td></tr>`;
  } else {
    Object.keys(groups).sort().forEach(date => {
      html += `<tr class="ghd"><td colspan="15">${formatDateHeader(date)}</td></tr>`;
      groups[date].forEach(t => {
        const isUrg  = t.status !== 'เสร็จแล้ว' && t.deadline >= today && t.deadline <= addDays(today, 2);

        html += `<tr class="row${isUrg ? ' urg-row' : ''}">
          <td class="tnum t-center">${n++}</td>
          <td class="tm t-center">${formatDateCell(t.date)}</td>
          <td class="tmut t-center tday${new Date(t.date).getDay() === 0 ? ' tmut-sun' : ''}">${formatWeekday(t.date)}</td>
          <td class="tm t-center tm-time" style="color:#000">${t.time}</td>
          <td class="t-center td-type">${typeBadge(t.type)}</td>
          <td class="wrap t-center">${t.title || ''}</td>
          <td class="t-center">${artistBadge(t.artist)}</td>
          <td class="wrap wrap-detail">${t.detail}${isUrg ? '<span class="urgbadge">ด่วน!</span>' : ''}</td>
          <td class="size-cell">${t.size || ''}</td>
          <td class="owner-cell-td">${ownerBadge(t.owner)}</td>
          <td style="text-align:center">${statusDropdown(t.sourceId, t.rowNumber, t.status)}</td>
          <td class="t-center">${channelBadge(t.channel)}</td>
          <td class="publish-owner-cell-td">${publishOwnerBadge(t.publishOwner)}</td>
          <td style="text-align:center">${statusDropdown(t.sourceId, t.rowNumber, t.publishStatus || 'ยังไม่ได้ลง', 'publishStatus')}</td>
          <td class="tmut note-cell">${t.note ?? ''}</td>
        </tr>`;
      });
    });
  }

  const tbody = document.getElementById('tbody');
  if (!tbody) return;
  tbody.innerHTML = html;

  // Bind dropdown events
  bindStatusDropdowns(tbody, onStatusChange);
}

function ownerInitials(owner) {
  return owner ? owner.slice(0, 2) : '?';
}

function ownerBadge(owner) {
  const label = String(owner || '').trim() || 'ยังไม่ระบุ';
  const style = OWNER_STYLE[label];
  if (!style) return `<span class="owner-name">${escapeHtml(label)}</span>`;
  return `<span class="owner-badge" style="--owner-color:${style.color};--owner-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function publishOwnerBadge(owner) {
  const label = String(owner || '').trim() || 'ยังไม่ระบุ';
  const style = PUBLISH_OWNER_STYLE[label];
  if (!style) return `<span class="owner-name">${escapeHtml(label)}</span>`;
  return `<span class="owner-badge" style="--owner-color:${style.color};--owner-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function typeBadge(type) {
  const label = String(type || '').trim() || 'ยังไม่เลือก';
  const style = getTypeStyle(label);
  return `<span class="tbadge" style="--type-color:${style.color};--type-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function artistBadge(artist) {
  const label = String(artist || '').trim() || 'ยังไม่ระบุ';
  const style = getArtistStyle(label);
  return `<span class="artist-badge" style="--artist-color:${style.color};--artist-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function getTypeStyle(label) {
  if (TYPE_STYLE[label]) return TYPE_STYLE[label];
  if (label === 'ยังไม่เลือก') return PLACEHOLDER_BADGE;
  if (label.startsWith('ถ่ายMV / CONTENT')) return TYPE_STYLE['ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ'];
  return { color: 'var(--muted)', bg: 'var(--surface2)' };
}

function getArtistStyle(label) {
  if (label === 'ยังไม่ระบุ') return PLACEHOLDER_BADGE;
  return ARTIST_STYLE[label] || { color: 'var(--muted)', bg: 'var(--surface2)' };
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── TABLE STATS ───────────────────────────────────────────
function updateTableStats(tasks) {
  const t = tasks.length;
  const d = tasks.filter(x => x.status === 'เสร็จแล้ว').length;
  const p = tasks.filter(x => x.status === 'กำลังทำ' || x.status === 'กำลังดำเนินการ').length;
  const w = tasks.filter(x => x.status === 'รอดำเนินการ' || x.status === 'ยังไม่เริ่ม').length;
  const l = tasks.filter(x => x.status === 'เกินกำหนด').length;

  setText('stt', t); setText('std', d);
  setText('stp', p); setText('stw', w); setText('stl', l);
  setText('rc',  t + ' rows');

  if (t) {
    setWidth('pbd', d/t*100); setWidth('pbp', p/t*100);
    setWidth('pbw', w/t*100); setWidth('pbl', l/t*100);
  }
}
