// ============================================================
// File: frontend/src/components/table.js
// ============================================================
import { statusDropdown, bindStatusDropdowns,
         formatDateHeader, todayStr, addDays,
         setText, setWidth, formatDateCell,
         formatWeekday }                      from './ui.js?v=pub-status-3';

const TYPE_OPTIONS = [
  { label: 'KV', color: '#2563A8', bg: '#EAF2FB' },
  { label: 'AD', color: '#A33A4A', bg: '#FCECEF' },
  { label: 'MV MASTER 4K', color: '#9A6A18', bg: '#FFF4D8' },
  { label: 'MV ANOTHER VER.', color: '#237C8E', bg: '#E8F6F8' },
  { label: 'AD CLIP', color: '#5B6472', bg: '#F0F2F5' },
  { label: 'ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ', color: '#6B4FA1', bg: '#F2EEFA' },
  { label: 'ประชุม', color: '#7C5E22', bg: '#F8F1DF' },
  { label: 'ยังไม่เลือก', color: '#6F7480', bg: '#F3F4F6' },
  { label: 'ใส่เสียง', color: '#34785C', bg: '#EAF7F0' },
  { label: 'ส่งลงระบบ/ลิขสิทธิ์', color: '#4F7288', bg: '#EAF3F7' },
  { label: 'TEASER', color: '#B05E2E', bg: '#FFF0E6' },
  { label: 'Softtalk', color: '#9B5374', bg: '#FBEFF5' },
  { label: 'บ้านครูสลา', color: '#5F7B3A', bg: '#EFF6E6' },
];

const TYPE_STYLE = TYPE_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const ARTIST_OPTIONS = [
  { label: 'ยังไม่ระบุ', color: '#6F7480', bg: '#F3F4F6' },
  { label: 'จ่อย รวมมิตร', color: '#8A5A44', bg: '#F8EFEA' },
  { label: 'ดำ ดัสกร', color: '#4F5F73', bg: '#EEF2F6' },
  { label: 'หนิงๆ คำพะนาง', color: '#9B5374', bg: '#FBEFF5' },
  { label: 'ตัส ชนะชัย', color: '#3F6F86', bg: '#EAF4F7' },
  { label: 'มายด์หมี วิยะดา', color: '#7B5EA7', bg: '#F2EEFA' },
  { label: 'เต้ อธิรัตน์', color: '#8A6A24', bg: '#F8F1DF' },
  { label: 'เอิร์น วราภรณ์', color: '#A15F6D', bg: '#FBEDEF' },
  { label: 'บอล ธนากร', color: '#4F7288', bg: '#EAF3F7' },
  { label: 'หลิว บุญญารัตน์', color: '#5F7B3A', bg: '#EFF6E6' },
  { label: "Song de' GUEST / แขกรับเชิญ", color: '#6B4FA1', bg: '#F2EEFA' },
  { label: 'เอิร์ธ อนาวิน', color: '#34785C', bg: '#EAF7F0' },
  { label: 'ศิลปิน GMM / โปรเจคพิเศษ', color: '#2563A8', bg: '#EAF2FB' },
  { label: 'ครูสลา', color: '#A66A2B', bg: '#FFF0E1' },
];

const ARTIST_STYLE = ARTIST_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const OWNER_OPTIONS = [
  { label: 'เอิร์ธ',        color: '#2E7D6A', bg: '#E6F4F1' },
  { label: 'เบลล์',         color: '#9C6070', bg: '#F6EAED' },
  { label: 'แพรวา',         color: '#7264A3', bg: '#EEEAF6' },
  { label: 'ยังไม่ระบุ',    color: '#6F7480', bg: '#F3F4F6' },
  { label: 'JIPATA PROD.',  color: '#3C5E8A', bg: '#E8EFF7' },
  { label: 'XOFTCORE ST.',  color: '#7A4A5E', bg: '#F3E9ED' },
];

const OWNER_STYLE = OWNER_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const PUBLISH_OWNER_OPTIONS = [
  { label: 'เอิร์ธ',        color: '#4A6FA5', bg: '#EAF0F8' },
  { label: 'เบลล์',         color: '#A0683A', bg: '#F8EFE6' },
  { label: 'แพรวา',         color: '#4A7B5A', bg: '#EAF3EE' },
  { label: 'ยังไม่ระบุ',    color: '#7A7570', bg: '#F4F2F0' },
  { label: 'JIPATA PROD.',  color: '#2A7080', bg: '#E4F2F5' },
  { label: 'XOFTCORE ST.',  color: '#6A4E8A', bg: '#EDE8F5' },
  { label: 'บี',            color: '#A05070', bg: '#F5EAF0' },
  { label: 'ดิว',           color: '#6A7A30', bg: '#EFF3E0' },
  { label: 'ซอฟ',           color: '#8A4A35', bg: '#F5EAE5' },
];

const PUBLISH_OWNER_STYLE = PUBLISH_OWNER_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

// keyword → style (longest/most-specific keywords first)
const CHANNEL_RULES = [
  { key: 'ทุกช่องทาง',      color: '#A84F1A', bg: '#FFF0E6' },
  { key: 'หมัดหลอย',        color: '#7A5230', bg: '#F5EDE5' },
  { key: 'ส่องเด้ออ้าย',    color: '#2A7868', bg: '#E4F3F0' },
  { key: 'บ้านครูสลา',      color: '#2560A0', bg: '#E4EEF8' },
  { key: 'จิปาถะ',          color: '#246038', bg: '#E4F2EA' },
  { key: 'Softtalk',        color: '#8A4060', bg: '#F6EAF0' },
  { key: 'ช่อง FC',         color: '#7050A8', bg: '#EEE8F8' },
  { key: 'ส่วนตัว',         color: '#7050A8', bg: '#EEE8F8' },
  { key: 'ส่งให้ศิลปิน',    color: '#502880', bg: '#EBE4F6' },
  { key: 'ช่องแยก',         color: '#8A7020', bg: '#F8F2DC' },
  { key: 'TikTok',          color: '#1C2030', bg: '#D6D8E0' },
  { key: 'SHORTS',          color: '#B02020', bg: '#FCEAEA' },
  { key: 'YouTube',         color: '#B02020', bg: '#FCEAEA' },
  { key: 'Facebook',        color: '#1A4FA3', bg: '#E8EEF7' },
  { key: 'IG',              color: '#1A4FA3', bg: '#E8EEF7' },
  { key: 'ยังไม่ระบุ',      color: '#6F7480', bg: '#F3F4F6' },
];

function getChannelStyle(label) {
  for (const rule of CHANNEL_RULES) {
    if (label.includes(rule.key)) return rule;
  }
  return { color: '#6F7480', bg: '#F3F4F6' };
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
        ${s.name.length > 7 ? s.name.slice(0,7) + '…' : s.name}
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
          <td class="tmut t-center${new Date(t.date).getDay() === 0 ? ' tmut-sun' : ''}">${formatWeekday(t.date)}</td>
          <td class="tm t-center tm-time" style="color:#000">${t.time}</td>
          <td class="t-center td-type">${typeBadge(t.type)}</td>
          <td class="wrap t-center">${t.title || ''}</td>
          <td class="t-center">${artistBadge(t.artist)}</td>
          <td class="wrap wrap-detail">${t.detail}${isUrg ? '<span class="urgbadge">ด่วน!</span>' : ''}</td>
          <td style="color:#000;text-align:center">${t.size || ''}</td>
          <td style="text-align:center">${ownerBadge(t.owner)}</td>
          <td style="text-align:center">${statusDropdown(t.sourceId, t.rowNumber, t.status)}</td>
          <td class="t-center">${channelBadge(t.channel)}</td>
          <td class="t-center">${publishOwnerBadge(t.publishOwner)}</td>
          <td style="text-align:center">${statusDropdown(t.sourceId, t.rowNumber, t.publishStatus || 'ยังไม่เริ่ม', 'publishStatus')}</td>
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
  if (label.startsWith('ถ่ายMV / CONTENT')) return TYPE_STYLE['ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ'];
  return { color: 'var(--muted)', bg: 'var(--surface2)' };
}

function getArtistStyle(label) {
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
