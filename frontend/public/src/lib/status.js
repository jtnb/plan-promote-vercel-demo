export const STATUS_LIST = ['ยังไม่เริ่ม', 'กำลังดำเนินการ', 'ลงระบบแล้ว', 'เสร็จแล้ว'];
export const PUBLISH_STATUS_LIST = ['ยังไม่ได้ลง', 'กำลังดำเนินการ', 'ลงระบบแล้ว', 'เรียบร้อย'];

export const STATUS_CFG = {
  'เสร็จแล้ว':      { cls: 'sdone', dot: 'var(--s-done)' },
  'เรียบร้อย':      { cls: 'sdone', dot: 'var(--s-done)' },
  'ลงระบบแล้ว':     { cls: 'sdone2', dot: 'var(--s-done2)' },
  'กำลังดำเนินการ': { cls: 'sprog', dot: 'var(--s-prog)' },
  'กำลังทำ':        { cls: 'sprog', dot: 'var(--s-prog)' },
  'ยังไม่เริ่ม':    { cls: 'spend', dot: 'var(--s-pend)' },
  'ยังไม่ได้ลง':    { cls: 'spend', dot: 'var(--s-pend)' },
  'รอดำเนินการ':    { cls: 'spend', dot: 'var(--s-pend)' },
  'เกินกำหนด':      { cls: 'slate', dot: 'var(--s-late)' },
};

export function normalizeTaskStatusValue(status) {
  const value = String(status || '').trim();
  if (!value || value === 'รอดำเนินการ') return 'ยังไม่เริ่ม';
  if (value === 'กำลังทำ' || value === 'เกินกำหนด') return 'กำลังดำเนินการ';
  if (STATUS_LIST.includes(value)) return value;
  return 'ยังไม่เริ่ม';
}

export function normalizePublishStatusValue(status) {
  const value = String(status || '').trim();
  if (!value || value === 'ยังไม่เริ่ม') return 'ยังไม่ได้ลง';
  if (value === 'เสร็จแล้ว') return 'เรียบร้อย';
  if (PUBLISH_STATUS_LIST.includes(value)) return value;
  return 'ยังไม่ได้ลง';
}
