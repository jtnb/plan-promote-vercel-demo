// ============================================================
// File: frontend/src/components/table.js
// ============================================================
import { statusDropdown, bindStatusDropdowns,
         formatDateHeader, todayStr, addDays,
         setText, setWidth, formatDateCell,
         formatWeekday }                      from './ui.js';
import { updateStatus }                        from '../app.js';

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
  if (chEl)  chEl.innerHTML  = '<option value="">ทั้งหมด</option>' + channels.map(c => `<option>${c}</option>`).join('');
  if (ownEl) ownEl.innerHTML = '<option value="">ทั้งหมด</option>' + owners.map(o => `<option>${o}</option>`).join('');

  const dfEl = document.getElementById('fp-df');
  const dtEl = document.getElementById('fp-dt');
  if (dfEl && !dfEl.value && dates.length) dfEl.value = dates[0];
  if (dtEl && !dtEl.value && dates.length) dtEl.value = dates[dates.length - 1];
}

// ── RENDER TABLE ──────────────────────────────────────────
export function renderTable(tasks, sources) {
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
          <td class="tnum">${String(n++).padStart(2,'0')}</td>
          <td class="tm">${formatDateCell(t.date)}</td>
          <td class="tmut">${formatWeekday(t.date)}</td>
          <td class="tm" style="color:var(--accent)">${t.time}</td>
          <td><span class="tbadge">${t.type}</span></td>
          <td class="wrap">${t.title || t.song || t.sourceName}</td>
          <td>${t.artist || ''}</td>
          <td class="wrap">${t.detail}${isUrg ? '<span class="urgbadge">ด่วน!</span>' : ''}</td>
          <td><span class="sztag">${t.size || ''}</span></td>
          <td>
            <span class="owner-cell">
              <span class="owner-av">${ownerInitials(t.owner)}</span>
              <span class="owner-name">${t.owner}</span>
            </span>
          </td>
          <td>${statusDropdown(t.sourceId, t.rowNumber, t.status)}</td>
          <td style="font-size:12px">${t.channel}</td>
          <td>
            <span class="owner-cell">
              <span class="owner-av">${ownerInitials(t.publishOwner)}</span>
              <span class="owner-name">${t.publishOwner || ''}</span>
            </span>
          </td>
          <td><span class="sztag">${t.publishStatus || ''}</span></td>
          <td class="tmut">${t.note}</td>
        </tr>`;
      });
    });
  }

  const tbody = document.getElementById('tbody');
  if (!tbody) return;
  tbody.innerHTML = html;

  // Bind dropdown events
  bindStatusDropdowns(tbody, updateStatus);
}

function ownerInitials(owner) {
  return owner ? owner.replace('น้อง','').replace('พี่','').slice(0, 2) : '?';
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
