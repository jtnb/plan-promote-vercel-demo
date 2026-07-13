// ============================================================
// File: frontend/src/components/table.js
// ============================================================
import { statusDropdown, bindStatusDropdowns,
         formatDateHeader, todayStr, addDays,
         setText, setWidth, formatDateCell,
         formatWeekday }                      from './ui.js?v=prod-status-sync-28';
import { escapeAttr, escapeHtml, escapeHtmlWithBreaks, safeCssColor } from '../lib/html.js';
import { splitDropdownValues } from '../lib/multi-value.js';

const PLACEHOLDER_BADGE = { color: '#6E726B', bg: '#F2F1EE' };
const TABLE_COLUMN_COUNT = 15;
const CLEAR_FILTER_ICON = `<svg class="clear-filter-icon" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 5h16l-6.5 7.2v4.6l-3 1.8v-6.4L4 5z"/>
  <path d="M5 19 19 5"/>
</svg>`;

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
  return CHANNEL_STYLE[label] || PLACEHOLDER_BADGE;
}

function renderBadgeList(value, placeholder, renderBadge) {
  const labels = splitDropdownValues(value);
  const items = labels.length ? labels : [placeholder];
  return `<span class="badge-list">${items.map(renderBadge).join('')}</span>`;
}

function renderChannelBadge(label) {
  const style = getChannelStyle(label);
  return `<span class="chbadge" style="--ch-color:${style.color};--ch-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function channelBadges(channel) {
  return renderBadgeList(channel, 'ยังไม่ระบุ', renderChannelBadge);
}

// ── SOURCE CHIPS ──────────────────────────────────────────
export function buildSourceChips(sources) {
  const wrap = document.getElementById('schips');
  if (!wrap) return;

  wrap.innerHTML =
    `<button type="button" class="chip on" data-src="all" aria-pressed="true">ทั้งหมด</button>` +
    sources.map(s => {
      const color = safeCssColor(s.color);
      return `<button type="button" class="schip" data-src="${escapeAttr(s.id)}" aria-pressed="false" style="--chip-color:${color}">
        <span class="sdot" style="background:${color}"></span>
        ${escapeHtml(s.name)}
      </button>`;
    }).join('');

  if (!wrap.dataset.bound) {
    wrap.dataset.bound = '1';
    wrap.addEventListener('click', e => {
      const chip = e.target.closest('[data-src]');
      if (!chip) return;
      wrap.querySelectorAll('[data-src]').forEach(c => {
        c.classList.remove('on');
        c.setAttribute('aria-pressed', 'false');
      });
      chip.classList.add('on');
      chip.setAttribute('aria-pressed', 'true');
      document.dispatchEvent(new CustomEvent('filter:src', { detail: chip.dataset.src }));
    });
  }
}

// ── FILTER PANEL ──────────────────────────────────────────
export function initFilterOptions(tasks) {
  const options = buildFilterOptionModel(tasks);
  if (options.signature === filterOptionSignature) return;
  filterOptionSignature = options.signature;

  const chEl  = document.getElementById('fp-ch');
  const ownEl = document.getElementById('fp-own');
  const typeEl = document.getElementById('fp-type');
  const currentChannel = chEl?.value || '';
  const currentOwner = ownEl?.value || '';
  if (chEl) {
    chEl.innerHTML = renderSelectOptions(options.channels);
    chEl.value = currentChannel;
  }
  if (ownEl) {
    ownEl.innerHTML = renderSelectOptions(options.owners);
    ownEl.value = currentOwner;
  }
  if (typeEl) {
    const currentType = typeEl.value;
    typeEl.innerHTML = renderSelectOptions(options.types);
    typeEl.value = currentType;
  }

  const dfEl = document.getElementById('fp-df');
  const dtEl = document.getElementById('fp-dt');
  if (dfEl && !dfEl.value && options.dates.length) dfEl.value = options.dates[0];
  if (dtEl && !dtEl.value && options.dates.length) dtEl.value = options.dates[options.dates.length - 1];
  window.ppSyncPromoteDateDisplays?.();
}

// ── RENDER TABLE ──────────────────────────────────────────
export function renderTable(tasks, sources, onStatusChange, options = {}) {
  updateTableStats(tasks);

  const tbody = document.getElementById('tbody');
  if (!tbody) return;
  tbody.innerHTML = tasks.length ? buildTableBodyHtml(tasks) : renderEmptyTableRow(sources, options);

  // Bind dropdown events
  bindStatusDropdowns(tbody, onStatusChange);
}

function buildFilterOptionModel(tasks) {
  const channels = new Set();
  const owners = new Set();
  const taskTypes = new Set();
  const dates = [];
  let signatureHash = 2166136261;

  for (const task of tasks) {
    const channel = cleanOptionValue(task.channel);
    const owner = cleanOptionValue(task.owner);
    const type = cleanOptionValue(task.type);
    const date = cleanOptionValue(task.date);

    splitDropdownValues(channel).forEach(value => channels.add(value));
    splitDropdownValues(owner).forEach(value => owners.add(value));
    splitDropdownValues(type).forEach(value => taskTypes.add(value));
    if (date) dates.push(date);

    signatureHash = hashFilterField(signatureHash, channel);
    signatureHash = hashFilterField(signatureHash, owner);
    signatureHash = hashFilterField(signatureHash, type);
    signatureHash = hashFilterField(signatureHash, date);
  }

  dates.sort();

  return {
    signature: `${tasks.length}:${signatureHash >>> 0}`,
    channels: sortThaiOptions(channels),
    owners: sortThaiOptions(owners),
    types: [...new Set([...TYPE_OPTIONS.map(t => t.label), ...sortThaiOptions(taskTypes)])],
    dates,
  };
}

function cleanOptionValue(value) {
  return String(value || '').trim();
}

function sortThaiOptions(values) {
  return [...values].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
}

function hashFilterField(hash, value) {
  const text = String(value || '');
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash;
}

function renderSelectOptions(options) {
  return '<option value="">ทั้งหมด</option>' +
    options.map(label => `<option value="${escapeAttr(label)}">${escapeHtml(label)}</option>`).join('');
}

function buildTableBodyHtml(tasks) {
  const today = todayStr();
  const tomorrow = addDays(today, 1);
  const groups = groupTasksByDate(tasks);
  let rowNumber = 1;

  return groups.map(group => {
    const rows = group.tasks.map(task =>
      renderTaskRow(task, rowNumber++, today, tomorrow)
    ).join('');
    return renderGroupHeader(group.date, group.tasks.length, today) + rows;
  }).join('');
}

function groupTasksByDate(tasks) {
  const groups = [];
  const groupByDate = new Map();

  for (const task of tasks) {
    const date = task.date || '';
    let group = groupByDate.get(date);
    if (!group) {
      group = { date, tasks: [] };
      groupByDate.set(date, group);
      groups.push(group);
    }
    group.tasks.push(task);
  }

  return groups;
}

function renderGroupHeader(date, count, today) {
  const isTodayGroup = date === today;
  return `<tr class="ghd"><td colspan="${TABLE_COLUMN_COUNT}">
    <div class="ghd-inner">
      <div class="ghd-title">${formatDateHeader(date)}</div>
      <div class="ghd-meta">
        <span class="ghd-count">${count} งาน</span>
        ${isTodayGroup ? '<span class="ghd-live">วันนี้</span>' : ''}
      </div>
    </div>
  </td></tr>`;
}

function renderTaskRow(task, rowNumber, today, tomorrow) {
  const isTodayRow = task.date === today;
  const noteHtml = escapeHtmlWithBreaks(task.note ?? '');

  return `<tr class="row${isTodayRow ? ' today-row' : ''}" data-date="${escapeAttr(task.date)}">
    <td class="tnum t-center">${rowNumber}</td>
    <td class="tm t-center td-date">${formatDateCell(task.date)}</td>
    <td class="tmut t-center tday${task.day === 'อาทิตย์' ? ' tmut-sun' : ''}">${escapeHtml(task.day)}</td>
    <td class="tm t-center tm-time">${escapeHtml(task.time || '')}</td>
    <td class="t-center td-type">${typeBadges(task.type)}</td>
    <td class="wrap t-center title-cell"><div class="mv-title">${escapeHtml(task.title || '')}</div></td>
    <td class="t-center">${artistBadges(task.artist)}</td>
    <td class="wrap wrap-detail">${renderTaskDetail(task, today, tomorrow)}</td>
    <td class="size-cell"><span class="size-value">${escapeHtml(task.size || '')}</span></td>
    <td class="owner-cell-td">${ownerBadges(task.owner)}</td>
    <td style="text-align:center">${statusDropdown(task.sourceId, task.rowNumber, task.status)}</td>
    <td class="t-center">${channelBadges(task.channel)}</td>
    <td class="publish-owner-cell-td">${publishOwnerBadges(task.publishOwner)}</td>
    <td style="text-align:center">${statusDropdown(task.sourceId, task.rowNumber, task.publishStatus || 'ยังไม่ได้ลง', 'publishStatus')}</td>
    <td class="tmut note-cell"><div class="note-copy">${noteHtml}</div></td>
  </tr>`;
}

function renderTaskDetail(task, today, tomorrow) {
  const urgentBadge = isUrgentTask(task, today, tomorrow)
    ? ' <span class="urgent-badge">ด่วน!</span>'
    : '';
  return `<div class="task-detail">
    <div class="task-detail-main">${escapeHtml(task.detail || '')}${urgentBadge}</div>
  </div>`;
}

function isUrgentTask(task, today, tomorrow) {
  const isUrgentSoon = task.date === today || task.date === tomorrow;
  return isUrgentSoon && (task.status !== 'เสร็จแล้ว' || task.publishStatus !== 'เรียบร้อย');
}

function renderEmptyTableRow(sources = [], options = {}) {
  const hasSources = (sources || []).length > 0;
  const totalTasks = Number(options.totalTasks || 0);
  const activeFilters = Array.isArray(options.activeFilters) ? options.activeFilters.filter(Boolean) : [];
  const isNoSource = !hasSources;
  const isFilterEmpty = hasSources && (totalTasks > 0 || activeFilters.length > 0);
  const stateClass = isNoSource ? 'is-no-source' : isFilterEmpty ? 'is-filter-empty' : 'is-no-rows';
  const kicker = isNoSource ? 'แหล่งข้อมูล' : isFilterEmpty ? 'ผลลัพธ์ว่าง' : 'ยังไม่มีรายการ';
  const title = isNoSource
    ? 'ยังไม่ได้เชื่อมตารางโปรโมตเพลง'
    : isFilterEmpty
      ? 'ไม่พบรายการในผลลัพธ์นี้'
      : 'ยังไม่มีงานโปรโมตเพลง';
  const subtitle = isNoSource
    ? 'เพิ่ม Google Sheet ในหน้าตั้งค่า แล้วอัปเดตตารางเพื่อดึงงานล่าสุด'
    : isFilterEmpty
      ? 'ล้างตัวกรองหรือปรับคำค้นหาเพื่อกลับไปดูรายการที่เกี่ยวข้อง'
      : 'ตรวจสอบข้อมูลใน Sheet แล้วอัปเดตตารางอีกครั้ง';
  const buttonId = isNoSource ? 'promoteEmptyGoSettings' : isFilterEmpty ? 'promoteEmptyClearFilter' : 'promoteEmptyRefresh';
  const buttonLabel = isNoSource ? 'เพิ่มแหล่งข้อมูล' : isFilterEmpty ? 'ล้างตัวกรอง' : 'อัปเดตตาราง';
  const buttonIcon = isFilterEmpty ? CLEAR_FILTER_ICON : '';
  const filterHtml = isFilterEmpty && activeFilters.length
    ? `<div class="promote-empty-filters" aria-label="ตัวกรองที่ใช้อยู่">
        ${activeFilters.map(label => `<span>${escapeHtml(label)}</span>`).join('')}
      </div>`
    : '';

  return `
    <tr class="promote-state-row">
      <td colspan="${TABLE_COLUMN_COUNT}" class="promote-empty-cell">
        <div class="promote-empty-state ${stateClass}" role="status" aria-live="polite">
          <div class="promote-empty-panel">
            <div class="promote-empty-mark" aria-hidden="true">
              ${renderEmptyStateIcon(isNoSource, isFilterEmpty)}
            </div>
            <div class="promote-empty-copy">
              <div class="promote-empty-kicker">${escapeHtml(kicker)}</div>
              <div class="promote-empty-title">${escapeHtml(title)}</div>
              <div class="promote-empty-sub">${escapeHtml(subtitle)}</div>
              ${filterHtml}
              <button type="button" class="promote-empty-action" id="${buttonId}">
                ${buttonIcon}<span>${escapeHtml(buttonLabel)}</span>
              </button>
            </div>
          </div>
        </div>
      </td>
    </tr>`;
}

function renderEmptyStateIcon(isNoSource, isFilterEmpty) {
  if (isNoSource) {
    return `<svg viewBox="0 0 24 24">
      <path d="M6 4h9l3 3v13H6z"/>
      <path d="M14 4v4h4"/>
      <path d="M9 12h6"/>
      <path d="M9 16h4"/>
    </svg>`;
  }
  if (isFilterEmpty) {
    return `<svg viewBox="0 0 24 24">
      <path d="M5 6.5h8.5"/>
      <path d="M5 10.5h5.2"/>
      <path d="M5 14.5h3.4"/>
      <circle cx="14.3" cy="14.3" r="4.2"/>
      <path d="M12.6 14.3H16"/>
      <path d="m17.3 17.3 2.7 2.7"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24">
    <path d="M4 6h16"/>
    <path d="M4 12h16"/>
    <path d="M4 18h10"/>
  </svg>`;
}

export function patchStatusCell(sourceId, rowNumber, status, colType, onStatusChange) {
  const colTypeStr = String(colType || 'status');
  const button = document.querySelector(
    `.sbtn[data-src="${String(sourceId)}"][data-row="${Number(rowNumber)}"][data-col-type="${colTypeStr}"]`
  );
  const cell = button?.closest('td');
  if (!cell) return false;

  cell.innerHTML = statusDropdown(sourceId, rowNumber, status, colType);
  // tbody delegation (set up in renderTable) handles clicks on the replaced content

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

function renderOwnerBadge(label) {
  const style = OWNER_STYLE[label] || PLACEHOLDER_BADGE;
  const textColor = style.text ? `;--owner-text:${style.text}` : '';
  const borderColor = style.border ? `;--owner-border:${style.border}` : '';
  return `<span class="owner-badge" style="--owner-color:${style.color};--owner-bg:${style.bg}${textColor}${borderColor}">${escapeHtml(label)}</span>`;
}

function ownerBadges(owner) {
  return renderBadgeList(owner, 'ยังไม่ระบุ', renderOwnerBadge);
}

function renderPublishOwnerBadge(label) {
  const style = PUBLISH_OWNER_STYLE[label] || PLACEHOLDER_BADGE;
  const textColor = style.text ? `;--owner-text:${style.text}` : '';
  const borderColor = style.border ? `;--owner-border:${style.border}` : '';
  return `<span class="owner-badge" style="--owner-color:${style.color};--owner-bg:${style.bg}${textColor}${borderColor}">${escapeHtml(label)}</span>`;
}

export function publishOwnerBadges(owner) {
  return renderBadgeList(owner, 'ยังไม่ระบุ', renderPublishOwnerBadge);
}

function renderTypeBadge(label) {
  const style = getTypeStyle(label);
  return `<span class="tbadge" style="--type-color:${style.color};--type-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function typeBadges(type) {
  return renderBadgeList(type, 'ยังไม่เลือก', renderTypeBadge);
}

function renderArtistBadge(label) {
  const style = getArtistStyle(label);
  return `<span class="artist-badge" style="--artist-color:${style.color};--artist-bg:${style.bg}">${escapeHtml(label)}</span>`;
}

function artistBadges(artist) {
  return renderBadgeList(artist, 'ยังไม่ระบุ', renderArtistBadge);
}

function getTypeStyle(label) {
  if (TYPE_STYLE[label]) return TYPE_STYLE[label];
  if (label === 'ยังไม่เลือก') return PLACEHOLDER_BADGE;
  return PLACEHOLDER_BADGE;
}

function getArtistStyle(label) {
  if (label === 'ยังไม่ระบุ') return PLACEHOLDER_BADGE;
  return ARTIST_STYLE[label] || PLACEHOLDER_BADGE;
}

// ── TABLE STATS ───────────────────────────────────────────
export function updateTableStats(tasks) {
  const t = tasks.length;
  let d = 0, l = 0, p = 0, w = 0;
  for (const x of tasks) {
    const ps = x.publishStatus;
    if      (ps === 'เรียบร้อย')        d++;
    else if (ps === 'ลงระบบแล้ว')       l++;
    else if (ps === 'กำลังดำเนินการ')   p++;
    else if (ps === 'ยังไม่ได้ลง')      w++;
  }

  setText('stt', t); setText('std', d);
  setText('stp', p); setText('stw', w); setText('stl', l);
  setText('rc',  t + ' งาน');

  if (t) {
    setWidth('pbd', d/t*100); setWidth('pbp', p/t*100);
    setWidth('pbw', w/t*100); setWidth('pbl', l/t*100);
  } else {
    setWidth('pbd', 0); setWidth('pbp', 0);
    setWidth('pbw', 0); setWidth('pbl', 0);
  }
}
