export const THAI_MONTH_SHORT = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const THAI_WEEKDAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

export function toLocalYmd(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayYmd() {
  return toLocalYmd(new Date());
}

export function addDaysToDate(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function addDaysYmd(dateStr, days) {
  return toLocalYmd(addDaysToDate(new Date(`${dateStr}T00:00:00`), days));
}

export function getMonthDateRange(reference = new Date()) {
  return {
    from: toLocalYmd(new Date(reference.getFullYear(), reference.getMonth(), 1)),
    to: toLocalYmd(new Date(reference.getFullYear(), reference.getMonth() + 1, 0)),
  };
}

export function formatDateHeader(dateStr) {
  const date = new Date(`${dateStr}T00:00:00`);
  const [year, month, day] = String(dateStr || '').split('-').map(Number);
  if (!year || !month || !day) return dateStr || '';
  return `${THAI_WEEKDAYS[date.getDay()] || ''} · ${day} ${THAI_MONTH_SHORT[month] || ''} ${year}`;
}

export function formatDateCell(dateStr) {
  const [year, month, day] = String(dateStr || '').split('-');
  if (!year || !month || !day) return dateStr || '';
  return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
}

export function formatWeekday(dateStr) {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  return THAI_WEEKDAYS[date.getDay()] || '';
}
