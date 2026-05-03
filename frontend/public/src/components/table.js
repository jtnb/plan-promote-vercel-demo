// ============================================================
// File: frontend/src/components/table.js
// ============================================================
import { statusDropdown, bindStatusDropdowns,
         formatDateHeader, todayStr, addDays,
         setText, setWidth, formatDateCell,
         formatWeekday }                      from './ui.js?v=prod-status-sync-28';

const PLACEHOLDER_BADGE = { color: '#6E726B', bg: '#F2F1EE' };

const TYPE_OPTIONS = [
  { label: 'KV', color: '#355E8A', bg: '#EAF1F8' },
  { label: 'AD', color: '#8D5562', bg: '#F8EDF0' },
  { label: 'MV MASTER 4K', color: '#8A6836', bg: '#F7F1E5' },
  { label: 'MV ANOTHER VER.', color: '#3E7B7A', bg: '#E9F4F3' },
  { label: 'AD CLIP', color: '#56657E', bg: '#EEF2F7' },
  { label: 'ถ่ายMV / CONTENT / JPEG PR : ศิลปิน อื่นๆ', color: '#6B5691', bg: '#F1ECF8' },
  { label: 'ประชุม', color: '#6E7443', bg: '#F2F4E8' },
  { label: 'ยังไม่เลือก', ...PLACEHOLDER_BADGE },
  { label: 'ใส่เสียง', color: '#4B7758', bg: '#EDF5EF' },
  { label: 'ส่งลงระบบ/ลิขสิทธิ์', color: '#5C628B', bg: '#EFF0F8' },
  { label: 'TEASER', color: '#A06045', bg: '#F9EEE8' },
  { label: 'Softtalk', color: '#8A5F7E', bg: '#F7EEF4' },
  { label: 'บ้านครูสลา', color: '#5F7650', bg: '#EEF4EB' },
];

const TYPE_STYLE = TYPE_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const ARTIST_OPTIONS = [
  { label: 'ยังไม่ระบุ', ...PLACEHOLDER_BADGE },
  { label: 'จ่อย รวมมิตร', color: '#8A6850', bg: '#F8F2EC' },
  { label: 'ดำ ดัสกร', color: '#536C89', bg: '#EDF3F8' },
  { label: 'หนิงๆ คำพะนาง', color: '#925F7A', bg: '#F8EDF3' },
  { label: 'ตัส ชนะชัย', color: '#3F7A7C', bg: '#EAF4F4' },
  { label: 'มายด์หมี วิยะดา', color: '#74609B', bg: '#F1EDF8' },
  { label: 'เต้ อธิรัตน์', color: '#8B7045', bg: '#F7F1E8' },
  { label: 'เอิร์น วราภรณ์', color: '#A06168', bg: '#F9EDEF' },
  { label: 'บอล ธนากร', color: '#5A657F', bg: '#EEF1F6' },
  { label: 'หลิว บุญญารัตน์', color: '#62784E', bg: '#EEF4EA' },
  { label: "Song de' GUEST / แขกรับเชิญ", color: '#7A5888', bg: '#F3ECF7' },
  { label: 'เอิร์ธ อนาวิน', color: '#4E7A60', bg: '#EBF5EF' },
  { label: 'ศิลปิน GMM / โปรเจคพิเศษ', color: '#2F5F8B', bg: '#E9F1F9' },
  { label: 'ครูสลา', color: '#8F6240', bg: '#F8EEE7' },
];

const ARTIST_STYLE = ARTIST_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const OWNER_OPTIONS = [
  { label: 'เอิร์ธ',        color: '#f86015', bg: '#FFF0E8' },
  { label: 'เบลล์',         color: '#7e0001', bg: '#F8E6E6' },
  { label: 'แพรวา',         color: '#4b0077', bg: '#F4E7FB' },
  { label: 'ยังไม่ระบุ',    ...PLACEHOLDER_BADGE },
  { label: 'JIPATA PROD.',  color: '#456B90', bg: '#EAF2F9' },
  { label: 'XOFTCORE ST.',  color: '#855E7E', bg: '#F6EDF4' },
];

const OWNER_STYLE = OWNER_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const PUBLISH_OWNER_OPTIONS = [
  { label: 'เอิร์ธ',        color: '#f86015', bg: '#FFF0E8' },
  { label: 'เบลล์',         color: '#7e0001', bg: '#F8E6E6' },
  { label: 'แพรวา',         color: '#4b0077', bg: '#F4E7FB' },
  { label: 'ยังไม่ระบุ',    ...PLACEHOLDER_BADGE },
  { label: 'JIPATA PROD.',  color: '#6A5B92', bg: '#F1EDF8' },
  { label: 'XOFTCORE ST.',  color: '#8A5E80', bg: '#F7EDF4' },
  { label: 'บี',            color: '#70ebfb', bg: '#E9FCFF', text: '#07535C', border: '#38BFD0' },
  { label: 'ดิว',           color: '#19532b', bg: '#E8F4EC' },
  { label: 'ซอฟ',           color: '#d62887', bg: '#FDE7F3' },
];

const PUBLISH_OWNER_STYLE = PUBLISH_OWNER_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

const CHANNEL_OPTIONS = [
  { label: 'ทุกช่องทาง', color: '#8E6541', bg: '#F8F0E8' },
  { label: 'ทุกช่องทาง : ซองเดอ', color: '#6F7A28', bg: '#F2F4E1' },
  { label: 'หมัดหลอย', color: '#8A5B6A', bg: '#F7EDF1' },
  { label: 'หมัดหลอย : tiktok / facebook / youtube', color: '#A14C61', bg: '#F9E9EE' },
  { label: 'ส่องเด้ออ้าย', color: '#1B7E89', bg: '#DDF1F4' },
  { label: 'ส่องเด้ออ้าย : tiktok / facebook / youtube', color: '#2C8A58', bg: '#E4F5E9' },
  { label: 'ซองเดอ', color: '#557A2F', bg: '#EDF5DE' },
  { label: 'เฉพาะ tiktok ซองเดอ', color: '#5955A1', bg: '#EEEDFA' },
  { label: 'เฉพาะ youtube/SHORTS ซองเดอ', color: '#8A507A', bg: '#F6EBF3' },
  { label: 'Facebook/IG ซองเดอ', color: '#1E5A8A', bg: '#E2EEF9' },
  { label: 'บ้านครูสลา', color: '#355F8B', bg: '#E8F0F9' },
  { label: 'บ้านครูสลา : tiktok / facebook / youtube', color: '#2E8899', bg: '#E3F2F5' },
  { label: 'จิปาถะ', color: '#5F7A30', bg: '#EEF4E2' },
  { label: 'จิปาถะ : tiktok / facebook / youtube', color: '#7D6F34', bg: '#F4F1E4' },
  { label: 'Softtalk', color: '#A05E7C', bg: '#F8EDF3' },
  { label: 'ช่อง FC', color: '#2F8454', bg: '#E5F5EA' },
  { label: 'ช่อง FC และ ส่วนตัว ศิลปิน : tiktok / youtube short', color: '#2E7A67', bg: '#E6F4EE' },
  { label: 'ส่วนตัว', color: '#B06A45', bg: '#FAEEE7' },
  { label: 'ส่งให้ศิลปิน', color: '#6A5493', bg: '#F1ECF8' },
  { label: 'ช่องแยก', color: '#756742', bg: '#F4F1E7' },
  { label: 'Youtube ช่องแยก ศิลปิน', color: '#B4553C', bg: '#FAEBE5' },
  { label: 'TikTok', color: '#245D96', bg: '#DCEBFA' },
  { label: 'tiktok', color: '#245D96', bg: '#DCEBFA' },
  { label: 'SHORTS', color: '#B14D62', bg: '#F9E9EE' },
  { label: 'YouTube', color: '#C15B43', bg: '#FAECE6' },
  { label: 'youtube', color: '#C15B43', bg: '#FAECE6' },
  { label: 'Facebook', color: '#1D88A6', bg: '#E3F4F8' },
  { label: 'facebook', color: '#1D88A6', bg: '#E3F4F8' },
  { label: 'IG', color: '#7A5AA0', bg: '#F3EDF9' },
  { label: 'ig', color: '#7A5AA0', bg: '#F3EDF9' },
  { label: 'ยังไม่ระบุ', ...PLACEHOLDER_BADGE },
];

const CHANNEL_STYLE = CHANNEL_OPTIONS.reduce((map, item) => {
  map[item.label] = item;
  return map;
}, {});

let filterOptionSignature = '';

function getChannelStyle(label) {
  if (label === 'ยังไม่ระบุ') return PLACEHOLDER_BADGE;
  return CHANNEL_STYLE[label] || { color: 'var(--muted)', bg: 'var(--surface2)' };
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
      `<div class="schip" data-src="${s.id}" style="--chip-color:${s.color}">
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
  const signature = tasks.map(t => [
    t.channel || '',
    t.owner || '',
    t.type || '',
    t.date || '',
  ].join('|')).join('~');
  if (signature === filterOptionSignature) return;
  filterOptionSignature = signature;

  const channels = [...new Set(tasks.map(t => t.channel))].sort();
  const owners   = [...new Set(tasks.map(t => t.owner))].sort();
  const dates    = tasks.map(t => t.date).sort();

  const chEl  = document.getElementById('fp-ch');
  const ownEl = document.getElementById('fp-own');
  const typeEl = document.getElementById('fp-type');
  const currentChannel = chEl?.value || '';
  const currentOwner = ownEl?.value || '';
  if (chEl) {
    chEl.innerHTML = '<option value="">ทั้งหมด</option>' + channels.map(c => `<option>${escapeHtml(c)}</option>`).join('');
    chEl.value = currentChannel;
  }
  if (ownEl) {
    ownEl.innerHTML = '<option value="">ทั้งหมด</option>' + owners.map(o => `<option>${escapeHtml(o)}</option>`).join('');
    ownEl.value = currentOwner;
  }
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
  const tomorrow = addDays(today, 1);
  const groups = {};
  tasks.forEach(t => (groups[t.date] = groups[t.date] || []).push(t));

  let html = '';
  let n    = 1;

  if (!tasks.length) {
    html = `<tr><td colspan="15" style="text-align:center;padding:60px;color:var(--muted)">ไม่พบรายการ</td></tr>`;
  } else {
    Object.keys(groups).sort().forEach(date => {
      const isTodayGroup = date === today;
      html += `<tr class="ghd"><td colspan="15">
        <div class="ghd-inner">
          <div class="ghd-title">${formatDateHeader(date)}</div>
          <div class="ghd-meta">
            <span class="ghd-count">${groups[date].length} งาน</span>
            ${isTodayGroup ? '<span class="ghd-live">วันนี้</span>' : ''}
          </div>
        </div>
      </td></tr>`;
      groups[date].forEach(t => {
        const isTodayRow = t.date === today;
        const isUrgentSoon = t.date === today || t.date === tomorrow;
        const isUrgent = isUrgentSoon && (t.status !== 'เสร็จแล้ว' || t.publishStatus !== 'เรียบร้อย');
        const noteHtml = escapeHtmlWithBreaks(t.note ?? '');

        html += `<tr class="row${isTodayRow ? ' today-row' : ''}" data-date="${escapeHtml(t.date)}">
          <td class="tnum t-center">${n++}</td>
          <td class="tm t-center td-date">${formatDateCell(t.date)}</td>
          <td class="tmut t-center tday${new Date(t.date).getDay() === 0 ? ' tmut-sun' : ''}">${formatWeekday(t.date)}</td>
          <td class="tm t-center tm-time">${escapeHtml(t.time || '')}</td>
          <td class="t-center td-type">${typeBadge(t.type)}</td>
          <td class="wrap t-center title-cell"><div class="mv-title">${escapeHtml(t.title || '')}</div></td>
          <td class="t-center">${artistBadge(t.artist)}</td>
          <td class="wrap wrap-detail">
            <div class="task-detail">
              <div class="task-detail-main">${escapeHtml(t.detail || '')}${isUrgent ? ' <span class="urgent-badge">ด่วน!</span>' : ''}</div>
            </div>
          </td>
          <td class="size-cell"><span class="size-value">${escapeHtml(t.size || '')}</span></td>
          <td class="owner-cell-td">${ownerBadge(t.owner)}</td>
          <td style="text-align:center">${statusDropdown(t.sourceId, t.rowNumber, t.status)}</td>
          <td class="t-center">${channelBadge(t.channel)}</td>
          <td class="publish-owner-cell-td">${publishOwnerBadge(t.publishOwner)}</td>
          <td style="text-align:center">${statusDropdown(t.sourceId, t.rowNumber, t.publishStatus || 'ยังไม่ได้ลง', 'publishStatus')}</td>
          <td class="tmut note-cell"><div class="note-copy">${noteHtml}</div></td>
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

export function patchStatusCell(sourceId, rowNumber, status, colType, onStatusChange) {
  const button = [...document.querySelectorAll('.sbtn[data-src][data-row][data-col-type]')].find(btn =>
    String(btn.dataset.src) === String(sourceId) &&
    Number(btn.dataset.row) === Number(rowNumber) &&
    String(btn.dataset.colType || 'status') === String(colType || 'status')
  );
  const cell = button?.closest('td');
  if (!cell) return false;

  cell.innerHTML = statusDropdown(sourceId, rowNumber, status, colType);
  bindStatusDropdowns(cell, onStatusChange);

  // Update urgent badge in real-time when status changes
  const row = cell.closest('tr');
  if (row) {
    const date = row.dataset.date;
    const today = todayStr();
    const tomorrow = addDays(today, 1);
    const isUrgentSoon = date === today || date === tomorrow;

    if (isUrgentSoon) {
      const actualColType = colType || 'status';
      const otherColType = actualColType === 'status' ? 'publishStatus' : 'status';
      const otherBtn = row.querySelector(`.sbtn[data-col-type="${otherColType}"]`);
      const otherStatus = otherBtn ? otherBtn.textContent.trim() : '';

      const currentStatus = actualColType === 'status' ? status : otherStatus;
      const currentPublishStatus = actualColType === 'publishStatus' ? status : otherStatus;

      const isUrgent = currentStatus !== 'เสร็จแล้ว' || currentPublishStatus !== 'เรียบร้อย';

      const detailMain = row.querySelector('.task-detail-main');
      if (detailMain) {
        const existingBadge = detailMain.querySelector('.urgent-badge');
        if (isUrgent && !existingBadge) {
          detailMain.insertAdjacentHTML('beforeend', ' <span class="urgent-badge">ด่วน!</span>');
        } else if (!isUrgent && existingBadge) {
          existingBadge.remove();
        }
      }
    }
  }

  return true;
}

function ownerInitials(owner) {
  return owner ? owner.slice(0, 2) : '?';
}

function ownerBadge(owner) {
  const label = String(owner || '').trim() || 'ยังไม่ระบุ';
  const style = OWNER_STYLE[label];
  if (!style) return `<span class="owner-name">${escapeHtml(label)}</span>`;
  const textColor = style.text ? `;--owner-text:${style.text}` : '';
  const borderColor = style.border ? `;--owner-border:${style.border}` : '';
  return `<span class="owner-badge" style="--owner-color:${style.color};--owner-bg:${style.bg}${textColor}${borderColor}">${escapeHtml(label)}</span>`;
}

function publishOwnerBadge(owner) {
  const label = String(owner || '').trim() || 'ยังไม่ระบุ';
  const style = PUBLISH_OWNER_STYLE[label];
  if (!style) return `<span class="owner-name">${escapeHtml(label)}</span>`;
  const textColor = style.text ? `;--owner-text:${style.text}` : '';
  const borderColor = style.border ? `;--owner-border:${style.border}` : '';
  return `<span class="owner-badge" style="--owner-color:${style.color};--owner-bg:${style.bg}${textColor}${borderColor}">${escapeHtml(label)}</span>`;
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

function escapeHtmlWithBreaks(value) {
  return escapeHtml(value).replace(/\n/g, '<br>');
}

// ── TABLE STATS ───────────────────────────────────────────
export function updateTableStats(tasks) {
  const t = tasks.length;
  const d = tasks.filter(x => x.publishStatus === 'เรียบร้อย').length;
  const l = tasks.filter(x => x.publishStatus === 'ลงระบบแล้ว').length;
  const p = tasks.filter(x => x.publishStatus === 'กำลังดำเนินการ').length;
  const w = tasks.filter(x => x.publishStatus === 'ยังไม่ได้ลง').length;
  

  setText('stt', t); setText('std', d);
  setText('stp', p); setText('stw', w); setText('stl', l);
  setText('rc',  t + ' งาน');

  if (t) {
    setWidth('pbd', d/t*100); setWidth('pbp', p/t*100);
    setWidth('pbw', w/t*100); setWidth('pbl', l/t*100);
  }
}
