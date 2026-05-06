// ============================================================
// File: frontend/src/components/report.js
// ============================================================
import { setText, toast } from './ui.js';
import { getMonthDateRange } from '../lib/date.js';
import { escapeAttr, escapeHtml, safeHexColor } from '../lib/html.js';

const REPORT_PUBLISH_OWNERS = ['ดิว', 'บี'];
const REPORT_WORK_OWNERS = ['เบลล์', 'เอิร์ธ'];
const REPORT_OWNER_ORDER = [...REPORT_PUBLISH_OWNERS, ...REPORT_WORK_OWNERS];
const REPORT_PUBLISH_OWNER_SET = new Set(REPORT_PUBLISH_OWNERS);
const REPORT_WORK_OWNER_SET = new Set(REPORT_WORK_OWNERS);
const REPORT_LOGO_SRC = './assets/song-de-logo.svg';
const PENDING_DETAIL_WIDTH = 540;
const PENDING_DETAIL_LINE_HEIGHT = 22;
const PENDING_ROW_MIN_HEIGHT = 58;

let reportLogoPromise = null;

export function initReportFilter(state) {
  const rfEl  = document.getElementById('rf');
  const rtEl  = document.getElementById('rt');
  const range = getMonthDateRange();
  if (rfEl && !rfEl.value) rfEl.value = range.from;
  if (rtEl && !rtEl.value) rtEl.value = range.to;

  const sel = document.getElementById('rs');
  if (sel) {
    const selectedValue = state.reportFilter?.src || sel.value || 'all';
    sel.innerHTML = '<option value="all">ทั้งหมด</option>' +
      state.sources.map(s => `<option value="${escapeAttr(s.id)}" title="${escapeAttr(s.name)}">${escapeHtml(s.name)}</option>`).join('');
    sel.value = [...sel.options].some(option => option.value === selectedValue) ? selectedValue : 'all';
    syncReleaseSelectTitle(sel);
    if (sel.dataset.reportTitleBound !== '1') {
      sel.dataset.reportTitleBound = '1';
      sel.addEventListener('change', () => syncReleaseSelectTitle(sel));
    }
  }
}

function syncReleaseSelectTitle(sel) {
  const label = sel.selectedOptions?.[0]?.textContent?.trim() || 'ทั้งหมด';
  sel.title = label;
  sel.setAttribute('aria-label', `เพลง: ${label}`);
}

export function renderReport(tasks, sources) {
  const owners = buildOwnerStats(tasks);
  renderBarChart(owners, sources);
  syncOpenPersonDetail(owners);
}

// ── OWNER STATS ───────────────────────────────────────────
function buildOwnerStats(tasks) {
  const owners = Object.create(null);

  REPORT_OWNER_ORDER.forEach(owner => {
    owners[owner] = createOwnerStat();
  });

  tasks.forEach(t => {
    const publishOwner = String(t.publishOwner || '').trim();
    const workOwner = String(t.owner || '').trim();

    if (REPORT_PUBLISH_OWNER_SET.has(publishOwner)) {
      addOwnerTask(owners, publishOwner, t, t.publishStatus, 'publish');
    }

    if (REPORT_WORK_OWNER_SET.has(workOwner)) {
      addOwnerTask(owners, workOwner, t, t.status, 'work');
    }
  });

  return owners;
}

function createOwnerStat() {
  return { done:0, prog:0, notStart:0, notPublished:0, total:0, tasks:[] };
}

function addOwnerTask(owners, owner, task, status, statusScope) {
  const cleanStatus = String(status || '').trim();
  const reportStatus = getReportStatusBucket(cleanStatus, statusScope);
  if (!reportStatus) return;

  const stat = owners[owner] || (owners[owner] = createOwnerStat());
  stat.total++;
  stat.tasks.push({ ...task, owner, status: reportStatus.label });
  stat[reportStatus.key]++;
}

function getReportStatusBucket(status, statusScope) {
  if (statusScope === 'publish') {
    if (status === 'เรียบร้อย') return { key:'done', label:'เสร็จแล้ว' };
    if (status === 'กำลังดำเนินการ' || status === 'ลงระบบแล้ว') return { key:'prog', label:'กำลังดำเนินการ' };
    if (status === 'ยังไม่ได้ลง') return { key:'notPublished', label:'ยังไม่ได้ลง' };
    return null;
  }

  if (status === 'เสร็จแล้ว') return { key:'done', label:'เสร็จแล้ว' };
  if (status === 'กำลังดำเนินการ' || status === 'ลงระบบแล้ว') return { key:'prog', label:'กำลังดำเนินการ' };
  if (status === 'ยังไม่เริ่ม') return { key:'notStart', label:'ยังไม่เริ่ม' };
  return null;
}

// ── BAR CHART ─────────────────────────────────────────────
function renderBarChart(owners, sources) {
  const bchart = document.getElementById('bchart');
  if (!bchart) return;

  const sorted  = Object.entries(owners).sort((a, b) => b[1].total - a[1].total);
  const maxTotal = sorted[0]?.[1]?.total || 1;
  const selectedOwner = document.getElementById('pdet')?.dataset.owner || '';

  bchart.innerHTML = sorted.map(([nm, v]) => {
    const color = ownerColor(nm);
    const isSelected = nm === selectedOwner;
    return `
      <div class="brow${isSelected ? ' is-active' : ''}" data-owner="${escapeAttr(nm)}" style="--owner-color:${color}"
           role="button" tabindex="0" aria-pressed="${isSelected ? 'true' : 'false'}" aria-label="${escapeAttr(`${nm} มี ${v.total} งาน`)}">
        <div class="bname">
          <span class="bname-text">${escapeHtml(nm)}</span>
        </div>
        <div class="btrack">
          <div class="binner" style="width:${v.total / maxTotal * 100}%">
            <div class="bseg" style="flex:${v.done};background:var(--s-done)"></div>
            <div class="bseg" style="flex:${v.prog};background:var(--s-prog)"></div>
            <div class="bseg" style="flex:${v.notStart};background:var(--s-pend)"></div>
            <div class="bseg" style="flex:${v.notPublished};background:var(--s-late)"></div>
          </div>
        </div>
        <div class="bstats" aria-hidden="true">
          <span class="btotal">${v.total} งาน</span>
        </div>
        <div class="bmini" aria-hidden="true">
          <span class="bcount is-done${v.done ? '' : ' is-zero'}">${v.done}</span>
          <span class="bcount is-prog${v.prog ? '' : ' is-zero'}">${v.prog}</span>
          <span class="bcount is-not-start${v.notStart ? '' : ' is-zero'}">${v.notStart}</span>
          <span class="bcount is-not-published${v.notPublished ? '' : ' is-zero'}">${v.notPublished}</span>
        </div>
      </div>`;
  }).join('') || '<div class="report-empty">ไม่มีข้อมูลในช่วงเวลานี้</div>';

  bchart.querySelectorAll('.brow').forEach(row => {
    row.addEventListener('click', () => showPersonDetail(row.dataset.owner, owners));
    row.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      showPersonDetail(row.dataset.owner, owners);
    });
  });
}

// ── PERSON DETAIL ─────────────────────────────────────────
export function showPersonDetail(nm, owners) {
  renderPersonDetail(nm, owners, true);
}

function syncOpenPersonDetail(owners) {
  const pd = document.getElementById('pdet');
  if (!pd?.classList.contains('open')) return;
  const owner = pd.dataset.owner;
  if (!owner || !owners[owner]) {
    pd.classList.remove('open');
    delete pd.dataset.owner;
    setActiveOwnerRow('');
    return;
  }
  renderPersonDetail(owner, owners, false);
}

function renderPersonDetail(nm, owners, shouldScroll) {
  const v    = owners[nm];
  if (!v) return;
  const done = v.done;
  const pct  = v.total ? Math.round(done / v.total * 100) : 0;

  const pd = document.getElementById('pdet');
  if (!pd) return;
  pd.classList.add('open');
  pd.dataset.owner = nm;
  setActiveOwnerRow(nm);

  setText('pdnm', nm);
  setText('pdmt', `${v.total} งานในช่วงนี้ · เสร็จแล้ว ${done} งาน (${pct}%)`);

  const STATUS_CLS = {
    'เสร็จแล้ว':'sdone','กำลังทำ':'sprog','กำลังดำเนินการ':'sprog',
    'เรียบร้อย':'sdone','ลงระบบแล้ว':'sprog',
    'รอดำเนินการ':'spend','ยังไม่เริ่ม':'spend','ยังไม่ได้ลง':'slate','เกินกำหนด':'slate',
  };

  const pdtk = document.getElementById('pdtk');
  if (pdtk) {
    pdtk.innerHTML = v.tasks
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(t => {
        const sourceColor = safeHexColor(t.sourceColor, '#888888');
        const displayDate = formatReportShortDate(t.date);
        return `
        <div class="tkrow" style="border-left-color:${sourceColor}">
          <span class="tkdate">${escapeHtml(displayDate)}</span>
          <span class="tk-song-stack">
            <span class="tksrc" style="background:${sourceColor}22;color:${sourceColor}">
              ${escapeHtml(t.sourceName || t.song || t.title || 'ไม่ระบุเพลง')}
            </span>
            <span class="tktype">${escapeHtml(t.type || 'ไม่ระบุประเภทงาน')}</span>
          </span>
          <span class="tkdet">${escapeHtml(t.detail)}</span>
          <span class="sbtn ${STATUS_CLS[t.status] || 'spend'}">
            ${escapeHtml(t.status)}
          </span>
        </div>`;
      }).join('')
      || '<div class="report-empty">ไม่มีงานในช่วงวันที่เลือก</div>';
  }

  if (shouldScroll) pd.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function setActiveOwnerRow(owner) {
  const selectedOwner = String(owner || '');
  document.querySelectorAll('#bchart .brow').forEach(row => {
    const isActive = Boolean(selectedOwner) && row.dataset.owner === selectedOwner;
    row.classList.toggle('is-active', isActive);
    row.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}

function formatReportShortDate(date) {
  const value = String(date || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value.slice(8, 10)}/${value.slice(5, 7)}`;
  return value;
}

function ownerColor(owner) {
  const ownerColors = {
    'ดิว': '#19532b',
    'บี': '#70ebfb',
    'เอิร์ธ': '#f86015',
    'เบลล์': '#7e0001'
  };
  if (ownerColors[owner]) return ownerColors[owner];
  const colors = ['#c9472b', '#b8893a', '#7a3a99', '#3d7a4a', '#2a5fa3'];
  let hash = 0;
  for (const ch of String(owner || '')) hash += ch.charCodeAt(0);
  return colors[hash % colors.length];
}

// ── EXPORT ────────────────────────────────────────────────
export function exportCSV(tasks) {
  const reportTasks = Array.isArray(tasks) ? tasks : [];
  try {
    const headers = [
      'ลำดับ',
      'วันที่',
      'วัน',
      'เวลา',
      'เพลง / Release',
      'ประเภทงาน',
      'รายละเอียดงาน',
      'ช่องทาง',
      'ผู้รับผิดชอบงาน',
      'สถานะงาน',
      'ผู้รับผิดชอบลงระบบ',
      'สถานะลงระบบ',
      'กำหนดส่ง',
      'ศิลปิน',
      'ขนาดภาพ',
      'หมายเหตุ',
    ];
    const rows = reportTasks
      .slice()
      .sort((a, b) =>
        String(a.date || '').localeCompare(String(b.date || '')) ||
        String(a.time || '').localeCompare(String(b.time || '')) ||
        String(a.sourceName || a.title || '').localeCompare(String(b.sourceName || b.title || '')) ||
        String(a.type || '').localeCompare(String(b.type || ''))
      )
      .map((t, index) => [
        index + 1,
        formatCsvDate(t.date),
        cleanCsvText(t.day),
        cleanCsvText(t.time),
        cleanCsvText(t.sourceName || t.song || t.title),
        cleanCsvText(t.type),
        cleanCsvText(t.detail),
        cleanCsvText(t.channel),
        cleanCsvText(t.owner),
        cleanCsvText(t.status),
        cleanCsvText(t.publishOwner),
        cleanCsvText(t.publishStatus),
        formatCsvDate(t.deadline),
        cleanCsvText(t.artist),
        cleanCsvText(t.size),
        cleanCsvText(t.note),
      ].map(csvCell).join(','));

    const csv  = [headers.map(csvCell).join(','), ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `music-promotion-schedule-${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('ok', 'สร้างไฟล์ CSV แล้ว', reportExportToastBody(reportTasks.length));
  } catch (err) {
    toast('err', 'สร้างไฟล์ CSV ไม่สำเร็จ', getReportExportErrorMessage(err));
  }
}

function cleanCsvText(value, fallback = '-') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

function formatCsvDate(value) {
  const text = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text.slice(8, 10)}/${text.slice(5, 7)}/${text.slice(0, 4)}`;
  return cleanCsvText(text);
}

export async function exportPDF(tasks) {
  const reportTasks = Array.isArray(tasks) ? tasks : [];
  const button = document.getElementById('export-pdf-btn');
  const oldLabel = button?.querySelector('span')?.textContent || 'PDF';
  setPdfButtonBusy(button, true, 'กำลังสร้าง...');

  try {
    const canvas = await renderReportCanvas(reportTasks);
    const pdfBlob = await buildPdfBlobFromCanvas(canvas);
    const filename = `music-promotion-schedule-report-${new Date().toISOString().slice(0,10)}.pdf`;
    downloadBlob(pdfBlob, filename);
    toast('ok', 'สร้างไฟล์ PDF แล้ว', reportExportToastBody(reportTasks.length));
  } catch (err) {
    toast('err', 'สร้างไฟล์ PDF ไม่สำเร็จ', getReportExportErrorMessage(err));
  } finally {
    setPdfButtonBusy(button, false, oldLabel);
  }
}

function reportExportToastBody(count) {
  const total = Number.isFinite(Number(count)) ? Number(count) : 0;
  return total > 0 ? `${total} รายการในรายงาน` : 'ไม่มีรายการในช่วงที่เลือก';
}

function getReportExportErrorMessage(err) {
  const message = String(err?.message || '').trim();
  if (message.includes('เบราว์เซอร์ไม่รองรับ')) return message;
  return 'กรุณาลองใหม่อีกครั้ง หากยังพบปัญหาให้รีโหลดหน้าแล้วลองใหม่';
}

function setPdfButtonBusy(button, busy, label) {
  if (!button) return;
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  const labelEl = button.querySelector('span');
  if (labelEl) labelEl.textContent = label;
}

async function renderReportCanvas(tasks) {
  const reportTasks = Array.isArray(tasks) ? tasks : [];
  const owners = buildOwnerStats(reportTasks);
  const ownerRows = Object.entries(owners).sort((a, b) => b[1].total - a[1].total);
  const completion = buildReportCompletionStats(owners);
  const pendingTasks = buildPendingStatusTasks(owners)
    .sort((a, b) => statusPriority(a.status) - statusPriority(b.status) || String(a.date || '').localeCompare(String(b.date || '')));

  const total = reportTasks.length;
  const maxTotal = ownerRows[0]?.[1]?.total || 1;
  const chartRows = ownerRows.length || 1;
  const chartHeight = 108 + chartRows * 78 + 26;
  const measureCanvas = document.createElement('canvas');
  const measureCtx = measureCanvas.getContext('2d');
  if (!measureCtx) throw new Error('เบราว์เซอร์ไม่รองรับการสร้าง PDF');
  const pendingRows = buildPendingTaskRows(measureCtx, pendingTasks);
  const pendingRowsHeight = pendingRows.reduce((sum, row) => sum + row.height, 0);
  const pendingHeight = 142 + (pendingRows.length ? pendingRowsHeight : PENDING_ROW_MIN_HEIGHT);
  const width = 1200;
  const height = Math.max(860, 32 + 132 + 26 + 118 + 30 + chartHeight + 28 + pendingHeight + 18);
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('เบราว์เซอร์ไม่รองรับการสร้าง PDF');
  ctx.scale(scale, scale);
  ctx.textBaseline = 'alphabetic';

  const palette = reportPalette();
  const meta = reportExportMeta();
  const logo = await loadReportLogo();
  drawPdfBackground(ctx, width, height, palette);
  drawPdfHeader(ctx, meta, palette, logo);

  drawMetricCard(ctx, 32, 190, 267, 118, 'งานทั้งหมด', total, 'รายการในช่วงที่เลือก', palette.ink, palette);
  drawMetricCard(ctx, 315, 190, 267, 118, 'เสร็จแล้ว', `${completion.done}/${completion.total}`, 'ชิ้นงาน + ลงระบบ', palette.done, palette);
  drawMetricCard(ctx, 598, 190, 267, 118, 'ยังต้องติดตาม', completion.active, 'สถานะที่ยังไม่เสร็จ', palette.prog, palette);
  drawMetricCard(ctx, 881, 190, 287, 118, 'อัตราเสร็จสิ้น', `${completion.pct}%`, 'คิดจากสถานะทั้ง 2 ส่วน', palette.accent, palette);

  const chartY = 338;
  drawOwnerChart(ctx, 32, chartY, 1136, chartHeight, ownerRows, maxTotal, palette);
  drawPendingTasks(ctx, 32, chartY + chartHeight + 28, 1136, pendingHeight, pendingRows, completion.total, palette);

  return canvas;
}

function buildReportCompletionStats(owners) {
  const stats = Object.values(owners || {});
  const total = stats.reduce((sum, stat) => sum + (stat.total || 0), 0);
  const done = stats.reduce((sum, stat) => sum + (stat.done || 0), 0);
  const active = Math.max(total - done, 0);
  const pct = total ? Math.round(done / total * 100) : 0;
  return { total, done, active, pct };
}

function buildPendingStatusTasks(owners) {
  return Object.values(owners || {})
    .flatMap(stat => stat.tasks || [])
    .filter(task => task.status !== 'เสร็จแล้ว');
}

function loadReportLogo() {
  if (!reportLogoPromise) {
    reportLogoPromise = new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = new URL(REPORT_LOGO_SRC, window.location.href).href;
    });
  }
  return reportLogoPromise;
}

function reportPalette() {
  return {
    bg: '#fbf8f2',
    panel: '#fffdf8',
    panel2: '#f7efe4',
    ink: '#1c1c1a',
    text2: '#4a4540',
    muted: '#81766b',
    line: '#e7d8c6',
    accent: '#c9472b',
    gold: '#b8893a',
    done: '#426B57',
    doneBg: '#EAF2ED',
    prog: '#B7791F',
    progBg: '#FFFBEB',
    pend: '#2563EB',
    pendBg: '#EAF1FF',
    late: '#B42318',
    lateBg: '#FEF3F2',
    white: '#ffffff',
  };
}

function reportExportMeta() {
  const from = document.getElementById('rf')?.value || '';
  const to = document.getElementById('rt')?.value || '';
  const releaseSelect = document.getElementById('rs');
  const release = releaseSelect?.selectedOptions?.[0]?.textContent?.trim() || 'ทั้งหมด';
  return {
    from: formatReportDate(from),
    to: formatReportDate(to),
    release,
    generatedAt: new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }),
  };
}

function formatReportDate(value) {
  if (!value) return 'ทั้งหมด';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('th-TH', { day: '2-digit', month: 'short', year: 'numeric' });
}

function drawPdfBackground(ctx, width, height, palette) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  const grad = ctx.createLinearGradient(0, 0, width, 230);
  grad.addColorStop(0, '#fff7ee');
  grad.addColorStop(0.55, '#fbf8f2');
  grad.addColorStop(1, '#f6eee4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 250);
  ctx.fillStyle = 'rgba(201, 71, 43, 0.08)';
  ctx.fillRect(0, 0, width, 5);
}

function drawPdfHeader(ctx, meta, palette, logo) {
  drawPanel(ctx, 32, 28, 1136, 132, 18, palette);
  drawPdfLogo(ctx, 58, 54, 58, 58, palette, logo);

  setFont(ctx, 13, 800);
  ctx.fillStyle = palette.accent;
  ctx.fillText('MUSIC PROMOTION SCHEDULE REPORT', 132, 65);
  setFont(ctx, 34, 800);
  ctx.fillStyle = palette.ink;
  ctx.fillText('สรุปสถานะงานทีม', 132, 104);
  setFont(ctx, 15, 500);
  ctx.fillStyle = palette.muted;
  ctx.fillText('ภาพรวมภาระงาน สถานะ และความพร้อมก่อนลงระบบ', 132, 132);

  const rightX = 835;
  drawMetaPill(ctx, `วันที่ ${meta.from} - ${meta.to}`, rightX, 60, palette);
  drawMetaPill(ctx, `เพลง: ${meta.release}`, rightX, 92, palette);
  ctx.textAlign = 'right';
  setFont(ctx, 12, 500);
  ctx.fillStyle = palette.muted;
  ctx.fillText(`สร้างเมื่อ ${meta.generatedAt}`, 1134, 144);
  ctx.textAlign = 'left';
}

function drawPdfLogo(ctx, x, y, w, h, palette, logo) {
  drawRoundRect(ctx, x, y, w, h, 14, palette.white, palette.line);

  if (!logo) {
    drawRoundRect(ctx, x + 2, y + 2, w - 4, h - 4, 12, palette.accent);
    setFont(ctx, 24, 800);
    ctx.fillStyle = palette.white;
    ctx.textAlign = 'center';
    ctx.fillText('PP', x + w / 2, y + h / 2 + 8);
    ctx.textAlign = 'left';
    return;
  }

  const inset = 7;
  const maxW = w - inset * 2;
  const maxH = h - inset * 2;
  const ratio = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight);
  const drawW = logo.naturalWidth * ratio;
  const drawH = logo.naturalHeight * ratio;
  ctx.drawImage(logo, x + (w - drawW) / 2, y + (h - drawH) / 2, drawW, drawH);
}

function drawMetricCard(ctx, x, y, w, h, label, value, note, color, palette) {
  drawPanel(ctx, x, y, w, h, 14, palette);
  drawRoundRect(ctx, x + 18, y + 18, 8, 82, 4, color);
  const textX = x + 42;
  const maxTextW = w - 62;
  setFont(ctx, 16, 700);
  ctx.fillStyle = palette.muted;
  ctx.fillText(fitText(ctx, label, maxTextW), textX, y + 40);
  setFont(ctx, 16, 800);
  ctx.fillStyle = color;
  ctx.fillText(fitText(ctx, String(value), maxTextW), textX, y + 70);
  setFont(ctx, 16, 500);
  ctx.fillStyle = palette.text2;
  ctx.fillText(fitText(ctx, note, maxTextW), textX, y + 100);
}

function drawOwnerChart(ctx, x, y, w, h, rows, maxTotal, palette) {
  drawPanel(ctx, x, y, w, h, 16, palette);
  setFont(ctx, 22, 800);
  ctx.fillStyle = palette.ink;
  ctx.fillText('ภาระงานแยกตามผู้รับผิดชอบ', x + 28, y + 42);
  setFont(ctx, 16, 500);
  ctx.fillStyle = palette.muted;
  ctx.fillText('เรียงจากจำนวนงานมากไปน้อย พร้อมสัดส่วนสถานะงาน', x + 28, y + 66);

  const legend = [
    ['เสร็จแล้ว', palette.done],
    ['กำลังดำเนินการ', palette.prog],
    ['ยังไม่เริ่ม', palette.pend],
    ['ยังไม่ได้ลง', palette.late],
  ];
  setFont(ctx, 16, 600);
  const legendDot = 14;
  const legendTextGap = 8;
  const legendItemGap = 30;
  const legendWidths = legend.map(([label]) => legendDot + legendTextGap + ctx.measureText(label).width);
  const legendTotalW = legendWidths.reduce((sum, itemW) => sum + itemW, 0) + legendItemGap * (legend.length - 1);
  let lx = x + w - 28 - legendTotalW;
  legend.forEach(([label, color]) => {
    drawRoundRect(ctx, lx, y + 29, legendDot, legendDot, 5, color);
    setFont(ctx, 16, 600);
    ctx.fillStyle = palette.text2;
    ctx.fillText(label, lx + legendDot + legendTextGap, y + 42);
    lx += legendDot + legendTextGap + ctx.measureText(label).width + legendItemGap;
  });

  if (!rows.length) {
    setFont(ctx, 16, 700);
    ctx.fillStyle = palette.muted;
    ctx.fillText('ไม่มีข้อมูลในช่วงเวลานี้', x + 28, y + 122);
    return;
  }

  const rowStartY = y + 112;
  rows.forEach(([owner, stat], index) => {
    const rowY = rowStartY + index * 78;
    if (index % 2 === 0) drawRoundRect(ctx, x + 18, rowY - 36, w - 36, 66, 10, '#fbf6ef');
    setFont(ctx, 16, 800);
    ctx.fillStyle = palette.ink;
    ctx.fillText(fitText(ctx, owner, 226), x + 34, rowY - 4);
    setFont(ctx, 16, 600);
    ctx.fillStyle = palette.muted;
    ctx.fillText(fitText(ctx, `เสร็จแล้ว ${stat.done} จาก ${stat.total} งาน`, 226), x + 34, rowY + 22);

    drawStackedBar(ctx, x + 300, rowY - 20, 650, 20, stat, maxTotal, palette);
    setFont(ctx, 16, 800);
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'right';
    ctx.fillText(`${stat.total} งาน`, x + w - 34, rowY + 1);
    ctx.textAlign = 'left';
  });
}

function buildPendingTaskRows(ctx, tasks) {
  setFont(ctx, 16, 600);
  return tasks.map(task => {
    const detailLines = wrapTextLines(ctx, task.detail || '-', PENDING_DETAIL_WIDTH);
    const detailHeight = detailLines.length * PENDING_DETAIL_LINE_HEIGHT;
    const rowHeight = Math.max(PENDING_ROW_MIN_HEIGHT, 36 + detailHeight);
    return { task, detailLines, height: rowHeight };
  });
}

function drawPendingTasks(ctx, x, y, w, h, rows, totalTasks, palette) {
  drawPanel(ctx, x, y, w, h, 16, palette);
  setFont(ctx, 22, 800);
  ctx.fillStyle = palette.ink;
  ctx.fillText('รายการที่ต้องติดตาม', x + 28, y + 42);
  setFont(ctx, 16, 500);
  ctx.fillStyle = palette.muted;
  const note = rows.length
    ? `แสดงสถานะที่ยังไม่เสร็จทั้งหมด ${rows.length} รายการ`
    : totalTasks ? 'สถานะทั้งหมดในช่วงนี้เสร็จเรียบร้อยแล้ว' : 'ไม่มีข้อมูลในช่วงเวลานี้';
  ctx.fillText(note, x + 28, y + 70);

  const columns = {
    date: { label: 'วัน', left: 34, width: 72 },
    owner: { label: 'ผู้รับผิดชอบ', left: 146, width: 146 },
    detail: { label: 'รายละเอียด', left: 320, width: PENDING_DETAIL_WIDTH },
    status: { label: 'สถานะ', left: 904, width: 150 },
  };
  setFont(ctx, 16, 800);
  ctx.fillStyle = palette.muted;
  Object.values(columns).forEach(column => {
    drawCenteredText(ctx, column.label, x + column.left + column.width / 2, y + 106);
  });
  drawLine(ctx, x + 28, y + 120, x + w - 28, y + 120, palette.line);

  if (!rows.length) {
    setFont(ctx, 16, 700);
    ctx.fillStyle = palette.muted;
    ctx.fillText(totalTasks ? 'สถานะทั้งหมดในช่วงนี้เสร็จเรียบร้อยแล้ว' : 'ยังไม่มีรายการสำหรับสร้างรายงาน', x + 34, y + 164);
    return;
  }

  let rowTop = y + 128;
  rows.forEach(({ task, detailLines, height: rowHeight }, index) => {
    const rowY = rowTop + 32;
    if (index % 2 === 0) drawRoundRect(ctx, x + 18, rowTop, w - 36, rowHeight - 10, 8, '#fbf6ef');
    setFont(ctx, 16, 700);
    ctx.fillStyle = palette.text2;
    drawCenteredText(ctx, fitText(ctx, formatShortDate(task.date), columns.date.width), x + columns.date.left + columns.date.width / 2, rowY);
    drawCenteredText(ctx, fitText(ctx, task.owner || 'ยังไม่ระบุ', columns.owner.width), x + columns.owner.left + columns.owner.width / 2, rowY);
    setFont(ctx, 16, 600);
    ctx.fillStyle = palette.ink;
    detailLines.forEach((line, lineIndex) => {
      ctx.fillText(line, x + columns.detail.left, rowY + lineIndex * PENDING_DETAIL_LINE_HEIGHT);
    });
    drawStatusPill(ctx, task.status || 'รอดำเนินการ', x + columns.status.left, rowTop + (rowHeight - 32) / 2, palette);
    rowTop += rowHeight;
  });
}

function drawStackedBar(ctx, x, y, w, h, stat, maxTotal, palette) {
  const fillWidth = Math.max(6, w * (stat.total / Math.max(maxTotal, 1)));
  const parts = [
    [stat.done || 0, palette.done],
    [stat.prog || 0, palette.prog],
    [stat.notStart || 0, palette.pend],
    [stat.notPublished || 0, palette.late],
  ];
  const sum = parts.reduce((acc, [count]) => acc + count, 0) || stat.total || 1;

  ctx.save();
  roundedRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = '#eadfce';
  ctx.fill();
  roundedRectPath(ctx, x, y, fillWidth, h, h / 2);
  ctx.clip();
  let cx = x;
  parts.forEach(([count, color]) => {
    if (!count) return;
    const segmentWidth = fillWidth * count / sum;
    ctx.fillStyle = color;
    ctx.fillRect(cx, y, segmentWidth, h);
    cx += segmentWidth;
  });
  ctx.restore();
}

function drawStatusPill(ctx, status, x, y, palette) {
  const colors = statusColors(status, palette);
  setFont(ctx, 16, 800);
  const text = String(status || 'รอดำเนินการ');
  const width = 150;
  const height = 32;
  drawRoundRect(ctx, x, y, width, height, 16, colors.bg, colors.color);
  ctx.fillStyle = colors.color;
  ctx.textAlign = 'center';
  ctx.fillText(fitText(ctx, text, width - 28), x + width / 2, y + 22);
  ctx.textAlign = 'left';
}

function drawCenteredText(ctx, text, centerX, y) {
  ctx.textAlign = 'center';
  ctx.fillText(text, centerX, y);
  ctx.textAlign = 'left';
}

function statusColors(status, palette) {
  if (status === 'เสร็จแล้ว') return { color: palette.done, bg: palette.doneBg };
  if (status === 'กำลังทำ' || status === 'กำลังดำเนินการ' || status === 'ลงระบบแล้ว') return { color: palette.prog, bg: palette.progBg };
  if (status === 'เกินกำหนด' || status === 'ยังไม่ได้ลง') return { color: palette.late, bg: palette.lateBg };
  return { color: palette.pend, bg: palette.pendBg };
}

function statusPriority(status) {
  if (status === 'เกินกำหนด') return 0;
  if (status === 'กำลังทำ' || status === 'กำลังดำเนินการ' || status === 'ลงระบบแล้ว') return 1;
  if (status === 'รอดำเนินการ' || status === 'ยังไม่เริ่ม' || status === 'ยังไม่ได้ลง') return 2;
  return 3;
}

function drawPanel(ctx, x, y, w, h, radius, palette) {
  ctx.save();
  ctx.shadowColor = 'rgba(64, 50, 36, 0.09)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  drawRoundRect(ctx, x, y, w, h, radius, palette.panel, palette.line);
  ctx.restore();
}

function drawMetaPill(ctx, text, x, y, palette) {
  setFont(ctx, 12, 700);
  const width = Math.min(300, ctx.measureText(text).width + 26);
  drawRoundRect(ctx, x, y, width, 24, 12, palette.panel2, palette.line);
  ctx.fillStyle = palette.text2;
  ctx.fillText(fitText(ctx, text, width - 24), x + 13, y + 17);
}

function drawLine(ctx, x1, y1, x2, y2, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function drawRoundRect(ctx, x, y, w, h, radius, fill, stroke) {
  roundedRectPath(ctx, x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function roundedRectPath(ctx, x, y, w, h, radius) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function setFont(ctx, size, weight = 500) {
  ctx.font = `${weight} ${size}px "IBM Plex Sans Thai","IBM Plex Sans",Arial,sans-serif`;
}

function fitText(ctx, text, maxWidth) {
  const value = String(text ?? '');
  if (ctx.measureText(value).width <= maxWidth) return value;
  let lo = 0;
  let hi = value.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(value.slice(0, mid) + '...').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return value.slice(0, Math.max(0, lo)) + '...';
}

function wrapTextLines(ctx, text, maxWidth) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim() || '-';
  const segments = typeof Intl !== 'undefined' && Intl.Segmenter
    ? Array.from(new Intl.Segmenter('th', { granularity: 'word' }).segment(value), item => item.segment)
    : value.split(/(\s+)/).filter(Boolean);
  const lines = [];
  let line = '';

  segments.forEach(segment => {
    if (!segment.trim() && !line) return;
    const candidate = line ? line + segment : segment.trimStart();
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        return;
      }
    }

    if (line.trim()) lines.push(line.trimEnd());
    const next = segment.trimStart();
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
      return;
    }

    const broken = breakLongText(ctx, next, maxWidth);
    lines.push(...broken.slice(0, -1));
    line = broken[broken.length - 1] || '';
  });

  if (line.trim()) lines.push(line.trimEnd());
  return lines.length ? lines : ['-'];
}

function breakLongText(ctx, text, maxWidth) {
  const chars = Array.from(String(text || ''));
  const lines = [];
  let line = '';
  chars.forEach(char => {
    const candidate = line + char;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
      return;
    }
    lines.push(line);
    line = char.trimStart();
  });
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function formatShortDate(value) {
  if (!value) return '-';
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return `${text.slice(8, 10)}/${text.slice(5, 7)}`;
  return text;
}

async function buildPdfBlobFromCanvas(canvas) {
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 24;
  const contentWidth = pageWidth - margin * 2;
  const contentHeight = pageHeight - margin * 2;
  const ratio = contentWidth / canvas.width;
  const pageCanvasHeight = Math.floor(contentHeight / ratio);
  const pages = [];

  for (let y = 0; y < canvas.height; y += pageCanvasHeight) {
    const sliceHeight = Math.min(pageCanvasHeight, canvas.height - y);
    const slice = document.createElement('canvas');
    slice.width = canvas.width;
    slice.height = sliceHeight;
    const ctx = slice.getContext('2d');
    ctx.fillStyle = '#fbf8f2';
    ctx.fillRect(0, 0, slice.width, slice.height);
    ctx.drawImage(canvas, 0, y, canvas.width, sliceHeight, 0, 0, slice.width, slice.height);
    pages.push({
      width: slice.width,
      height: slice.height,
      widthPt: contentWidth,
      heightPt: slice.height * ratio,
      bytes: dataUrlToBytes(slice.toDataURL('image/jpeg', 0.94)),
    });
  }

  return createPdfBlob(pages, pageWidth, pageHeight, margin);
}

function dataUrlToBytes(dataUrl) {
  const binary = atob(dataUrl.split(',')[1] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function createPdfBlob(pages, pageWidth, pageHeight, margin) {
  const chunks = [];
  const offsets = [0];
  let length = 0;
  const encoder = new TextEncoder();

  const appendString = text => appendBytes(encoder.encode(text));
  const appendBytes = bytes => {
    chunks.push(bytes);
    length += bytes.length;
  };
  const addObject = (id, write) => {
    offsets[id] = length;
    appendString(`${id} 0 obj\n`);
    write();
    appendString('\nendobj\n');
  };

  appendString('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const pageObjectIds = pages.map((_, index) => 5 + index * 3);
  addObject(1, () => appendString('<< /Type /Catalog /Pages 2 0 R >>'));
  addObject(2, () => appendString(`<< /Type /Pages /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`));

  pages.forEach((page, index) => {
    const imageId = 3 + index * 3;
    const contentId = 4 + index * 3;
    const pageId = 5 + index * 3;
    const imageName = `Im${index + 1}`;
    const y = pageHeight - margin - page.heightPt;
    const content = `q\n${formatPdfNumber(page.widthPt)} 0 0 ${formatPdfNumber(page.heightPt)} ${formatPdfNumber(margin)} ${formatPdfNumber(y)} cm\n/${imageName} Do\nQ`;

    addObject(imageId, () => {
      appendString(`<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`);
      appendBytes(page.bytes);
      appendString('\nendstream');
    });
    addObject(contentId, () => appendString(`<< /Length ${encoder.encode(content).length} >>\nstream\n${content}\nendstream`));
    addObject(pageId, () => appendString(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /${imageName} ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`));
  });

  const xrefOffset = length;
  appendString(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let id = 1; id < offsets.length; id++) {
    appendString(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  appendString(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  return new Blob(chunks, { type: 'application/pdf' });
}

function formatPdfNumber(value) {
  return Number(value).toFixed(2).replace(/\.?0+$/, '');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
