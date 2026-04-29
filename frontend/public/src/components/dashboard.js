// ============================================================
// File: frontend/src/components/dashboard.js
// ============================================================
import { setText, todayStr, addDays, formatDateHeader } from './ui.js';

export function renderDash(state, stats) {
  renderKPIs(state, stats);
  renderHeroMeta(state);
  renderSourceProgress(state);
  renderDeadlineAlerts(state.tasks);
  renderActivityLog(state.tasks);
}

function renderHeroMeta(state) {
  const userNameText = String(state.user?.name || '').trim();
  const userRoleText = String(state.user?.role || '').trim();
  setText('dash-user-name', userNameText);
  setText('dash-user-role', userRoleText);
  const userName = document.getElementById('dash-user-name');
  const userRole = document.getElementById('dash-user-role');
  const greetingSep = document.querySelector('.dash-greeting-sep');
  if (userName) userName.style.color = state.user?.color || '';
  if (userName) userName.hidden = !userNameText;
  if (userRole) userRole.hidden = !userRoleText;
  if (greetingSep) greetingSep.hidden = !(userNameText && userRoleText);
  setText('dash-project-count', state.sources.length);
  setText('dash-team-count', new Set(state.tasks.map(t => t.owner).filter(Boolean)).size);
  const dashSync = document.getElementById('dashSync');
  if (dashSync && state.lastSync) {
    const syncTime = state.lastSync.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
    dashSync.textContent = `วันนี้ ${syncTime}`;
  }
}

// ── KPI CARDS ─────────────────────────────────────────────
function renderKPIs(state, stats) {
  const pct = stats.total ? Math.round(stats.done / stats.total * 100) : 0;
  const today = todayStr();
  const urgent = state.tasks.filter(t =>
    t.status !== 'เสร็จแล้ว' &&
    t.deadline >= today &&
    t.deadline <= addDays(today, 2)
  );

  setText('k-total', stats.total);
  setText('k-done',  stats.done);
  setText('k-pct',   pct + '%');
  setText('k-urg',   urgent.length);
  setText('k-src',   state.sources.length);
  setText('k-done-t', `${stats.done} จาก ${stats.total}`);
  setText('k-urg-t',  urgent.length > 0 ? 'ต้องติดตามก่อนปล่อยงาน' : 'ไม่มีงานเร่งด่วน');
}

// ── SOURCE PROGRESS ───────────────────────────────────────
function renderSourceProgress(state) {
  const grid = document.getElementById('spGrid');
  if (!grid) return;

  grid.innerHTML = state.sources.map(s => {
    const rows = state.tasks.filter(t => t.sourceId === s.id);
    const d = rows.filter(t => t.status === 'เสร็จแล้ว').length;
    const p = rows.filter(t => t.status === 'กำลังทำ' || t.status === 'กำลังดำเนินการ').length;
    const w = rows.filter(t => t.status === 'รอดำเนินการ' || t.status === 'ยังไม่เริ่ม').length;
    const l = rows.filter(t => t.status === 'เกินกำหนด').length;
    const total = rows.length;
    const pct = total ? Math.round(d / total * 100) : 0;
    const col = pct >= 70 ? 'var(--s-done)' : pct >= 40 ? 'var(--s-pend)' : 'var(--s-late)';

    return `
      <div class="sp-card" style="--src-color:${s.color}">
        <div class="sp-head">
          <span class="sp-disc" style="--src-color:${s.color}"></span>
          <span class="sp-name">${s.name}</span>
          <span class="sp-pct" style="color:${col}">${pct}%</span>
        </div>
        <div class="sp-bar">
          <div class="sp-seg" style="width:${total ? d/total*100 : 0}%;background:var(--s-done)"></div>
          <div class="sp-seg" style="width:${total ? p/total*100 : 0}%;background:var(--s-prog)"></div>
          <div class="sp-seg" style="width:${total ? w/total*100 : 0}%;background:var(--s-pend)"></div>
          <div class="sp-seg" style="width:${total ? l/total*100 : 0}%;background:var(--s-late)"></div>
        </div>
        <div class="sp-stats">
          <span class="sp-stat">เสร็จ <b>${d}</b></span>
          <span class="sp-stat">ทำอยู่ <b>${p}</b></span>
          <span class="sp-stat">รอ <b>${w}</b></span>
          <span class="sp-stat">รวม <b>${total}</b></span>
        </div>
      </div>`;
  }).join('');
}

// ── DEADLINE ALERTS ───────────────────────────────────────
function renderDeadlineAlerts(tasks) {
  const today = todayStr();
  const urgent = tasks
    .filter(t => t.status !== 'เสร็จแล้ว' && t.deadline >= today && t.deadline <= addDays(today, 2))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));

  setText('dlBadge', urgent.length + ' งาน');

  const list = document.getElementById('dlList');
  if (!list) return;

  list.innerHTML = urgent.length
    ? urgent.slice(0, 5).map(t => {
        const isLate = t.deadline < today;
        return `
          <div class="dl-row${isLate ? '' : ' warn'}">
            <span class="dl-time">${isLate ? 'เกินกำหนด' : t.deadline.slice(5)}</span>
            <span class="dl-src" style="background:${t.sourceColor}22;color:${t.sourceColor}">
              ${t.sourceName.slice(0, 6)}
            </span>
            <span class="dl-detail">${t.detail}</span>
            <span class="dl-owner-tag">
              <span class="dl-owner-av">${ownerInitials(t.owner)}</span>
              ${t.owner}
            </span>
          </div>`;
      }).join('')
    : '<div class="dash-empty">ไม่มีงานด่วนใน 48 ชั่วโมงข้างหน้า</div>';
}

// ── ACTIVITY LOG ──────────────────────────────────────────
function renderActivityLog(tasks) {
  const list = document.getElementById('actList');
  if (!list) return;

  // สร้าง mock activity จากงานที่เสร็จล่าสุด
  const recentDone = tasks
    .filter(t => t.status === 'เสร็จแล้ว' && t.updatedAt)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))
    .slice(0, 5);

  const STATUS_COLOR = {
    'เสร็จแล้ว':   { cls: 'sdone', icon: '✓' },
    'กำลังดำเนินการ': { cls: 'sprog', icon: '→' },
    'กำลังทำ':     { cls: 'sprog', icon: '→' },
    'ยังไม่เริ่ม': { cls: 'spend', icon: '○' },
    'รอดำเนินการ': { cls: 'spend', icon: '○' },
    'เกินกำหนด':   { cls: 'slate', icon: '!' },
  };

  if (!recentDone.length) {
    list.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:12px 0">ยังไม่มี activity</div>';
    return;
  }

  list.innerHTML = recentDone.map(t => {
    const cfg  = STATUS_COLOR[t.status] || STATUS_COLOR['รอดำเนินการ'];
    const init = t.owner ? t.owner.replace('น้อง','').replace('พี่','').slice(0,2) : '?';
    const timeAgo = formatTimeAgo(t.updatedAt);

    return `
      <div class="act-row">
        <div class="act-av" style="background:var(--accent)">${init}</div>
        <div class="act-body">
          <div class="act-txt">
            <b>${t.owner}</b> เปลี่ยน
            <b>${t.detail.slice(0, 28)}${t.detail.length > 28 ? '…' : ''}</b>
            → <span style="color:var(--s-done)">${t.status}</span>
          </div>
          <div class="act-time">${timeAgo}</div>
        </div>
        <span class="act-badge ${cfg.cls}">${t.status}</span>
      </div>`;
  }).join('');
}

function formatTimeAgo(isoStr) {
  if (!isoStr) return '–';
  const diff = Date.now() - new Date(isoStr).getTime();
  const min  = Math.floor(diff / 60000);
  if (min < 1)  return 'เมื่อกี้';
  if (min < 60) return `${min} นาทีที่แล้ว`;
  const hr = Math.floor(min / 60);
  if (hr < 24)  return `${hr} ชม. ที่แล้ว`;
  return `${Math.floor(hr / 24)} วันที่แล้ว`;
}

function ownerInitials(owner) {
  return owner ? owner.replace('น้อง','').replace('พี่','').slice(0, 2) : '?';
}
