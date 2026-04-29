// ============================================================
// File: frontend/src/components/dashboard.js
// ============================================================
import { setText, todayStr, addDays, formatDateHeader } from './ui.js?v=local-date-4';

export function renderDash(state, stats) {
  renderSetupMode(state);
  renderKPIs(state, stats);
  renderHeroMeta(state);
  renderSourceProgress(state);
  renderDeadlineAlerts(state);
  renderActivityLog(state);
}

function getEffectiveSources(state) {
  const sourceList = Array.isArray(state.sources) ? state.sources.filter(Boolean) : [];
  if (sourceList.length) return sourceList;

  const taskList = Array.isArray(state.tasks) ? state.tasks : [];
  const seen = new Map();
  taskList.forEach(task => {
    const sourceId = String(task?.sourceId || '').trim();
    if (!sourceId || seen.has(sourceId)) return;
    seen.set(sourceId, {
      id: sourceId,
      name: String(task?.sourceName || task?.title || 'ไม่ระบุชื่อเพลง').trim(),
      color: String(task?.sourceColor || '#d38a1f').trim() || '#d38a1f',
      rows: 0,
      ok: true,
    });
  });
  return [...seen.values()];
}

function hasConnectedSources(state) {
  return getEffectiveSources(state).length > 0;
}

function renderSetupMode(state) {
  const page = document.getElementById('page-dash');
  const card = document.getElementById('dashSetupCard');
  const isOnboarding = !state.loading && !hasConnectedSources(state);
  page?.classList.toggle('dash-onboarding', isOnboarding);
  if (card) card.hidden = !isOnboarding;
}

function renderHeroMeta(state) {
  const userNameText = String(state.user?.name || '').trim();
  const userRoleText = String(state.user?.role || '').trim();
  setText('dash-user-name', userNameText);
  setText('dash-user-role', userRoleText);
  const userName = document.getElementById('dash-user-name');
  const userRole = document.getElementById('dash-user-role');
  const greetingSep = document.querySelector('.dash-greeting-sep');
  if (userName) userName.hidden = !userNameText;
  if (userRole) userRole.hidden = !userRoleText;
  if (greetingSep) greetingSep.hidden = !(userNameText && userRoleText);
  const dashSync = document.getElementById('dashSync');
  if (dashSync && state.lastSync) {
    const syncTime = state.lastSync.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
    dashSync.textContent = `วันนี้ ${syncTime} น.`;
  }
}

// ── KPI CARDS ─────────────────────────────────────────────
function renderKPIs(state, stats) {
  const sources = getEffectiveSources(state);
  const today = todayStr();
  const deadline = addDays(today, 2);
  const totals = state.tasks.reduce((acc, task) => {
    if (task.publishStatus === 'เรียบร้อย') acc.publishDone += 1;
    if (task.status !== 'เสร็จแล้ว' && task.date && task.date <= deadline) acc.urgent48h += 1;
    switch (task.publishStatus) {
      case 'เรียบร้อย': acc.weightedProgress += 100; break;
      case 'ลงระบบแล้ว': acc.weightedProgress += 60; break;
      case 'กำลังดำเนินการ': acc.weightedProgress += 25; break;
      default: break;
    }
    return acc;
  }, { publishDone: 0, urgent48h: 0, weightedProgress: 0 });
  const pct = stats.total ? Math.round(totals.weightedProgress / stats.total) : 0;

  setText('k-total', stats.total);
  setText('k-done',  totals.publishDone);
  setText('k-pct',   pct + '%');
  setText('k-urg',   totals.urgent48h);
  setText('k-src',   sources.length);
  setText('k-done-t', `จาก ${stats.total} งาน`);
  setText('k-urg-t',  'งานค้างและคิวเร่ง');
}

// ── SOURCE PROGRESS ───────────────────────────────────────
function renderSourceProgress(state) {
  const grid = document.getElementById('spGrid');
  if (!grid) return;
  const sources = getEffectiveSources(state);

  if (!sources.length) {
    grid.innerHTML = `
      <div class="dash-empty sp-empty">
        <div class="empty-title">ยังไม่มีข้อมูลความคืบหน้าของเพลง</div>
        <div class="empty-copy empty-copy-inline">เพิ่ม Google Sheet ในหน้าตั้งค่าเพื่อเริ่มติดตามแต่ละเพลง</div>
      </div>`;
    return;
  }

  const tasksBySource = state.tasks.reduce((map, task) => {
    const key = String(task.sourceId || '');
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(task);
    return map;
  }, new Map());

  grid.innerHTML = sources.map(s => {
    const rows = tasksBySource.get(String(s.id)) || [];
    const done = rows.filter(t => t.publishStatus === 'เรียบร้อย').length;
    const live = rows.filter(t => t.publishStatus === 'ลงระบบแล้ว').length;
    const prog = rows.filter(t => t.publishStatus === 'กำลังดำเนินการ').length;
    const pend = rows.filter(t => t.publishStatus === 'ยังไม่ได้ลง').length;
    const total = rows.length;
    const weighted = rows.reduce((sum, task) => {
      switch (task.publishStatus) {
        case 'เรียบร้อย': return sum + 100;
        case 'ลงระบบแล้ว': return sum + 60;
        case 'กำลังดำเนินการ': return sum + 25;
        default: return sum;
      }
    }, 0);
    const pct = total ? Math.round(weighted / total) : 0;
    const col = pct >= 70 ? 'var(--sb-done)' : pct >= 40 ? 'var(--sb-prog)' : 'var(--sb-pend)';

    return `
      <div class="sp-card" style="--src-color:${s.color}">
        <div class="sp-head">
          <span class="sp-disc" style="--src-color:${s.color}"></span>
          <span class="sp-name">${s.name}</span>
          <span class="sp-pct" style="color:${col}">${pct}%</span>
        </div>
        <div class="sp-bar">
          <div class="sp-seg" style="width:${total ? done/total*100 : 0}%;background:var(--sb-done)"></div>
          <div class="sp-seg" style="width:${total ? live/total*100 : 0}%;background:var(--sb-live)"></div>
          <div class="sp-seg" style="width:${total ? prog/total*100 : 0}%;background:var(--sb-prog)"></div>
          <div class="sp-seg" style="width:${total ? pend/total*100 : 0}%;background:var(--sb-pend)"></div>
        </div>
        <div class="sp-stats">
          <span class="sp-stat">เรียบร้อย <b>${done}</b></span>
          <span class="sp-stat">ลงระบบแล้ว <b>${live}</b></span>
          <span class="sp-stat">กำลังดำเนินการ <b>${prog}</b></span>
          <span class="sp-stat">ยังไม่ได้ลง <b>${pend}</b></span>
        </div>
      </div>`;
  }).join('');
}

// ── DEADLINE ALERTS ───────────────────────────────────────
function renderDeadlineAlerts(state) {
  const tasks = state.tasks || [];
  const hasSources = hasConnectedSources(state);
  const today = todayStr();
  const tomorrow = addDays(today, 1);
  const urgent = tasks
    .filter(t => t.status !== 'เสร็จแล้ว' && t.date && t.date <= addDays(today, 2))
    .sort((a, b) => a.date.localeCompare(b.date));

  setText('dlBadge', urgent.length + ' งาน');

  const list = document.getElementById('dlList');
  if (!list) return;

  if (!hasSources) {
    list.innerHTML = `
      <div class="dash-empty">
        <div class="empty-title">ยังไม่มีรายการงานด่วน</div>
        <div class="empty-copy empty-copy-inline">เพิ่ม Google Sheet ก่อน เพื่อให้ระบบติดตามงานที่ต้องส่งภายใน 48 ชั่วโมง</div>
      </div>`;
    return;
  }

  list.innerHTML = urgent.length
    ? urgent.map(t => {
        const isLate = t.date < today;
        const isUrgentSoon = t.date === today || t.date === tomorrow;
        const overdueDate = `${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`;
        const shortDate = isLate
          ? `เกินกำหนด<span class="dl-time-sub">${overdueDate}</span>`
          : `${t.date.slice(8, 10)}/${t.date.slice(5, 7)}`;
        return `
          <div class="dl-row${isLate ? '' : ' warn'}">
            <span class="dl-time">${shortDate}</span>
            <span class="dl-song-stack">
              <span class="dl-src" style="background:${t.sourceColor}22;color:${t.sourceColor}">
                ${escapeHtml(t.sourceName)}
              </span>
              <span class="dl-type">${escapeHtml(t.type || 'ไม่ระบุประเภทงาน')}</span>
            </span>
            <span class="dl-detail">${escapeHtml(t.detail || 'ไม่ระบุ')}${isUrgentSoon ? ' <span class="dl-urgent-badge">ด่วน!</span>' : ''}</span>
            <span class="dl-owner-tag">${escapeHtml(t.owner || 'ยังไม่ระบุ')}</span>
          </div>`;
      }).join('')
    : '<div class="dash-empty">ไม่มีงานด่วนใน 48 ชั่วโมงข้างหน้า</div>';
}

// ── ACTIVITY LOG ──────────────────────────────────────────
function renderActivityLog(state) {
  const list = document.getElementById('actList');
  if (!list) return;
  const activities = state.latestActivities || [];
  const hasSources = hasConnectedSources(state);

  const recentUpdates = activities
    .slice()
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, 20);

  const STATUS_COLOR = {
    'เสร็จแล้ว': { cls: 'sdone' },
    'เรียบร้อย': { cls: 'sdone' },
    'ลงระบบแล้ว': { cls: 'sdone2' },
    'กำลังดำเนินการ': { cls: 'sprog' },
    'กำลังทำ': { cls: 'sprog' },
    'ยังไม่เริ่ม': { cls: 'spend' },
    'รอดำเนินการ': { cls: 'spend' },
    'ยังไม่ได้ลง': { cls: 'spend' },
    'เกินกำหนด': { cls: 'slate' },
  };

  if (!recentUpdates.length) {
    list.innerHTML = `
      <div class="act-empty">
        <div class="empty-title act-empty-title">ยังไม่มีรายการอัปเดตล่าสุด</div>
        <div class="empty-copy act-empty-copy">${!hasSources
          ? 'เมื่อเชื่อม Google Sheet แล้ว รายการนี้จะแสดงการเปลี่ยนสถานะงานและสถานะลงระบบล่าสุด'
          : 'รายการนี้จะแสดงการเปลี่ยนสถานะงานและสถานะลงระบบล่าสุดจากทีม'}</div>
      </div>`;
    return;
  }

  list.innerHTML = recentUpdates.map(activity => {
    const fromCfg = STATUS_COLOR[activity.fromStatus] || STATUS_COLOR['ยังไม่เริ่ม'];
    const toCfg = STATUS_COLOR[activity.toStatus] || STATUS_COLOR['ยังไม่เริ่ม'];
    const timeAgo = formatActivityTime(activity.updatedAt);
    const detailText = String(activity.detail || '').trim();
    const actorText = String(activity.actor || 'ระบบ').trim();
    const kindText = activity.scopeLabel === 'ลงระบบ'
      ? 'อัปเดตสถานะลงระบบ'
      : 'อัปเดตสถานะชิ้นงาน';

    return `
      <div class="act-row">
        <div class="act-marker" aria-hidden="true"></div>
        <div class="act-body">
          <div class="act-topline">
            <span class="act-actor">${escapeHtml(actorText)}</span>
            <span class="act-kind">${kindText}</span>
          </div>
          <div class="act-detail-card">
            ${escapeHtmlWithBreaks(detailText || 'ไม่ระบุรายละเอียดชิ้นงาน')}
          </div>
          <div class="act-change-row">
            <span class="act-status-label">เปลี่ยนจาก</span>
            <span class="act-status-flow">
              <span class="act-badge ${fromCfg.cls}">${activity.fromStatus}</span>
              <span class="act-arrow" aria-hidden="true">→</span>
              <span class="act-badge ${toCfg.cls}">${activity.toStatus}</span>
            </span>
          </div>
          <div class="act-time">${timeAgo}</div>
        </div>
      </div>`;
  }).join('');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function escapeHtmlWithBreaks(value) {
  return escapeHtml(value).replace(/\n/g, '<br>');
}

function formatActivityTime(isoStr) {
  if (!isoStr) return '–';
  const now = new Date();
  const target = new Date(isoStr);
  const diff = now.getTime() - target.getTime();
  const min  = Math.floor(diff / 60000);
  if (min < 1)  return 'เมื่อกี้';
  if (min < 60) return `${min} นาทีที่แล้ว`;

  const isSameDay =
    now.getFullYear() === target.getFullYear() &&
    now.getMonth() === target.getMonth() &&
    now.getDate() === target.getDate();
  if (isSameDay) {
    return `วันนี้ ${formatHourMinute(target)}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === target.getFullYear() &&
    yesterday.getMonth() === target.getMonth() &&
    yesterday.getDate() === target.getDate();
  if (isYesterday) return 'เมื่อวาน';

  return `${String(target.getDate()).padStart(2, '0')}/${String(target.getMonth() + 1).padStart(2, '0')}/${target.getFullYear()}`;
}

function formatHourMinute(date) {
  return date.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function ownerInitials(owner) {
  return owner ? owner.replace('น้อง','').replace('พี่','').slice(0, 2) : '?';
}
