// ============================================================
// File: frontend/src/components/report.js
// ============================================================
import { setText, toast } from './ui.js';
import { escapeAttr, escapeHtml, safeHexColor } from '../lib/html.js';

export function initReportFilter(state) {
  const dates = state.tasks.map(t => t.date).sort();
  const rfEl  = document.getElementById('rf');
  const rtEl  = document.getElementById('rt');
  if (rfEl && !rfEl.value && dates.length) rfEl.value = dates[0];
  if (rtEl && !rtEl.value && dates.length) rtEl.value = dates[dates.length - 1];

  const sel = document.getElementById('rs');
  if (sel) {
    sel.innerHTML = '<option value="all">ทั้งหมด</option>' +
      state.sources.map(s => `<option value="${escapeAttr(s.id)}">${escapeHtml(s.name)}</option>`).join('');
  }
}

export function renderReport(tasks, sources) {
  renderSummaryCards(tasks);
  const owners = buildOwnerStats(tasks);
  renderOverloadSection(owners, tasks.length);
  renderBarChart(owners, sources);
}

// ── SUMMARY CARDS ─────────────────────────────────────────
function renderSummaryCards(tasks) {
  const total = tasks.length;
  const done  = tasks.filter(t => t.status === 'เสร็จแล้ว').length;
  const prog  = tasks.filter(t =>
    t.status === 'กำลังทำ' ||
    t.status === 'กำลังดำเนินการ' ||
    t.status === 'รอดำเนินการ' ||
    t.status === 'ยังไม่เริ่ม'
  ).length;
  const pct   = total ? Math.round(done / total * 100) : 0;

  setText('rpt', total);
  setText('rpd', done);
  setText('rpp', prog);
  setText('rpc', pct + '%');
}

// ── OWNER STATS ───────────────────────────────────────────
function buildOwnerStats(tasks) {
  const owners = Object.create(null);
  tasks.forEach(t => {
    const owner = String(t.owner || 'ยังไม่ระบุ');
    if (!owners[owner]) {
      owners[owner] = { done:0, prog:0, pend:0, late:0, total:0, tasks:[] };
    }
    owners[owner].total++;
    owners[owner].tasks.push(t);
    if      (t.status === 'เสร็จแล้ว')   owners[owner].done++;
    else if (t.status === 'กำลังทำ' || t.status === 'กำลังดำเนินการ') owners[owner].prog++;
    else if (t.status === 'รอดำเนินการ' || t.status === 'ยังไม่เริ่ม') owners[owner].pend++;
    else if (t.status === 'เกินกำหนด')   owners[owner].late++;
  });
  return owners;
}

// ── OVERLOAD SECTION ──────────────────────────────────────
function renderOverloadSection(owners, totalTasks) {
  const sorted     = Object.entries(owners).sort((a, b) => b[1].total - a[1].total);
  const avg        = totalTasks / Math.max(sorted.length, 1);
  const overloaded = sorted.filter(([, v]) => v.total > avg * 1.8).map(([k]) => k);

  const olsec = document.getElementById('olsec');
  const olban = document.getElementById('olbanner');

  if (!overloaded.length) {
    olsec?.classList.remove('show');
    if (olban) olban.style.display = 'none';
    return;
  }

  olsec?.classList.add('show');
  if (olban) olban.style.display = 'flex';

  setText('oldtl',
    `มี ${overloaded.length} คนที่มีงานมากกว่าค่าเฉลี่ย · ค่าเฉลี่ย ${Math.round(avg)} งาน/คน`
  );

  const chips = document.getElementById('olchips');
  if (chips) {
    chips.innerHTML = overloaded.map(nm => {
      const v = owners[nm];
      const r = Math.round(v.total / avg * 10) / 10;
      return `<button class="olchip" data-owner="${escapeAttr(nm)}">${escapeHtml(nm)} · ${v.total} งาน (${r}x)</button>`;
    }).join('');
    chips.querySelectorAll('.olchip').forEach(btn =>
      btn.addEventListener('click', () => showPersonDetail(btn.dataset.owner, owners))
    );
  }

  const grid = document.getElementById('olgrid');
  if (grid) {
    grid.innerHTML = overloaded.map((nm, ci) =>
      buildOlCard(nm, owners[nm], avg, ci)
    ).join('');
    grid.querySelectorAll('.olcard,.olcta').forEach(el =>
      el.addEventListener('click', e => {
        e.stopPropagation();
        showPersonDetail(el.dataset.owner, owners);
      })
    );
  }
}

function buildOlCard(nm, v, avg, ci) {
  const pD  = v.total ? v.done / v.total * 100 : 0;
  const pP  = v.total ? v.prog / v.total * 100 : 0;
  const pW  = v.total ? v.pend / v.total * 100 : 0;
  const pL  = v.total ? v.late / v.total * 100 : 0;
  const r   = Math.round(v.total / avg * 10) / 10;
  const nd  = v.tasks.filter(t => t.status !== 'เสร็จแล้ว')
                .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  const more = v.tasks.filter(t => t.status !== 'เสร็จแล้ว').length - 3;

  const STATUS_DOT = {
    'เสร็จแล้ว':'var(--s-done)','กำลังทำ':'var(--s-prog)',
    'กำลังดำเนินการ':'var(--s-prog)','รอดำเนินการ':'var(--s-pend)',
    'ยังไม่เริ่ม':'var(--s-pend)','เกินกำหนด':'var(--s-late)',
  };

  const taskItems = nd.map(t => `
    <div class="oltrow">
      <span class="oltdot" style="background:${STATUS_DOT[t.status] || 'var(--s-pend)'}"></span>
      <span class="olttxt">${escapeHtml(t.detail)}</span>
      <span class="oltdate">${escapeHtml(String(t.date || '').slice(5))}</span>
    </div>`).join('');

  return `
    <div class="olcard" style="animation-delay:${ci * .07}s" data-owner="${escapeAttr(nm)}">
      <div class="olhead">
        <div class="olav" style="background:var(--accent)">
          ${escapeHtml(nm.replace('น้อง','').replace('พี่','').slice(0,2))}
        </div>
        <div>
          <div class="olname">${escapeHtml(nm)}</div>
          <div class="olsub">เสร็จแล้ว ${Math.round(pD)}%</div>
        </div>
        <div class="olratio">
          <div class="olrn">${r}x</div>
          <div class="olrl">vs เฉลี่ย</div>
        </div>
      </div>
      <div class="olbar">
        <div class="olbs" style="width:${pD}%;background:var(--s-done)"></div>
        <div class="olbs" style="width:${pP}%;background:var(--s-prog)"></div>
        <div class="olbs" style="width:${pW}%;background:var(--s-pend)"></div>
        <div class="olbs" style="width:${pL}%;background:var(--s-late)"></div>
      </div>
      <div class="olstats">
        <div class="olst"><div class="olsn">${v.total}</div><div class="olsl">ทั้งหมด</div></div>
        <div class="olst"><div class="olsn" style="color:var(--s-done)">${v.done}</div><div class="olsl">เสร็จ</div></div>
        <div class="olst"><div class="olsn" style="color:var(--s-prog)">${v.prog}</div><div class="olsl">ทำอยู่</div></div>
        <div class="olst"><div class="olsn" style="color:var(--s-pend)">${v.pend}</div><div class="olsl">รอ</div></div>
        <div class="olst"><div class="olsn" style="color:var(--s-late)">${v.late}</div><div class="olsl">เกิน</div></div>
      </div>
      ${nd.length ? `
        <div class="oltlbl">งานที่ยังค้างอยู่</div>
        <div class="oltlist">${taskItems}</div>
        ${more > 0 ? `<div class="olmore">+ อีก ${more} งาน</div>` : ''}
      ` : ''}
      <button class="olcta" data-owner="${escapeAttr(nm)}">ดูงานทั้งหมด →</button>
    </div>`;
}

// ── BAR CHART ─────────────────────────────────────────────
function renderBarChart(owners, sources) {
  const bchart = document.getElementById('bchart');
  if (!bchart) return;

  const sorted  = Object.entries(owners).sort((a, b) => b[1].total - a[1].total);
  const maxTotal = sorted[0]?.[1]?.total || 1;

  bchart.innerHTML = sorted.map(([nm, v]) => {
    const pct = v.total ? Math.round(v.done / v.total * 100) : 0;
    const color = ownerColor(nm);
    return `
      <div class="brow" data-owner="${escapeAttr(nm)}">
        <div class="bname" style="color:${color}">
          <span class="bname-av" style="background:${color}">${escapeHtml(ownerInitials(nm))}</span>
          ${escapeHtml(nm)}
        </div>
        <div class="btrack">
          <div class="binner" style="width:${v.total / maxTotal * 100}%">
            <div class="bseg" style="flex:${v.done};background:var(--s-done)"></div>
            <div class="bseg" style="flex:${v.prog};background:var(--s-prog)"></div>
            <div class="bseg" style="flex:${v.pend};background:var(--s-pend)"></div>
            <div class="bseg" style="flex:${v.late};background:var(--s-late)"></div>
          </div>
        </div>
        <div class="btotal">${v.total} งาน</div>
        <div class="bpct">${pct}%</div>
      </div>`;
  }).join('') || '<div style="color:var(--muted);padding:20px 0;font-size:13px">ไม่มีข้อมูล</div>';

  bchart.querySelectorAll('.brow').forEach(row =>
    row.addEventListener('click', () => showPersonDetail(row.dataset.owner, owners))
  );
}

// ── PERSON DETAIL ─────────────────────────────────────────
export function showPersonDetail(nm, owners) {
  const v    = owners[nm];
  if (!v) return;
  const done = v.done;
  const pct  = v.total ? Math.round(done / v.total * 100) : 0;

  const pd = document.getElementById('pdet');
  if (!pd) return;
  pd.classList.add('open');
  pd.dataset.owner = nm;

  const pdav = document.getElementById('pdav');
  if (pdav) {
    pdav.style.background = ownerColor(nm);
    pdav.textContent = ownerInitials(nm);
  }
  setText('pdnm', nm);
  setText('pdmt', `${v.total} งานในช่วงนี้ · เสร็จแล้ว ${done} งาน (${pct}%)`);

  const STATUS_CLS = {
    'เสร็จแล้ว':'sdone','กำลังทำ':'sprog','กำลังดำเนินการ':'sprog',
    'รอดำเนินการ':'spend','ยังไม่เริ่ม':'spend','เกินกำหนด':'slate',
  };

  const pdtk = document.getElementById('pdtk');
  if (pdtk) {
    pdtk.innerHTML = v.tasks
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(t => {
        const sourceColor = safeHexColor(t.sourceColor, '#888888');
        return `
        <div class="tkrow" style="border-left-color:${sourceColor}">
          <span class="tkdate">${escapeHtml(String(t.date || '').slice(5))}</span>
          <span class="tksrc" style="background:${sourceColor}22;color:${sourceColor}">
            ${escapeHtml(String(t.sourceName || '').slice(0, 6))}
          </span>
          <span class="tkdet">${escapeHtml(t.detail)}</span>
          <span class="sbtn ${STATUS_CLS[t.status] || 'spend'}"
                style="pointer-events:none;font-size:10px;padding:2px 7px">
            ${escapeHtml(t.status)}
          </span>
        </div>`;
      }).join('')
      || '<div style="color:var(--muted)">ไม่มีงาน</div>';
  }

  pd.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function ownerInitials(owner) {
  return owner ? owner.replace('น้อง','').replace('พี่','').slice(0, 2) : '?';
}

function ownerColor(owner) {
  const colors = ['#c9472b', '#b8893a', '#7a3a99', '#3d7a4a', '#2a5fa3'];
  let hash = 0;
  for (const ch of String(owner || '')) hash += ch.charCodeAt(0);
  return colors[hash % colors.length];
}

// ── EXPORT ────────────────────────────────────────────────
export function exportCSV(tasks) {
  const headers = [
    'วัน/เดือน/ปี',
    'วัน',
    'เวลา',
    'ประเภทงาน',
    'งานจาก MV',
    'ศิลปิน',
    'รายละเอียดชิ้นงาน',
    'ขนาดภาพ',
    'ผู้รับผิดชอบ',
    'สถานะชิ้นงาน',
    'ช่องทางที่ปล่อยผลงาน',
    'ผู้รับผิดชอบลงระบบ',
    'สถานะลงระบบ',
    'หมายเหตุ',
  ];
  const rows    = tasks.map(t => [
    t.date, t.day, t.time, t.type, t.title || '',
    t.artist, t.detail, t.size, t.owner, t.status,
    t.channel, t.publishOwner, t.publishStatus, t.note,
  ].map(v => `"${String(v).replace(/"/g,'""')}"`).join(','));

  const csv  = [headers.join(','), ...rows].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `plan-promote-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast('ok', 'Export CSV สำเร็จ', `${tasks.length} รายการ`);
}
