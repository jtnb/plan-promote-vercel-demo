// ============================================================
// File: frontend/src/lib/errors.js
// User-facing error message helpers
// ============================================================

const DEFAULT_ERROR_MESSAGE = 'กรุณาลองใหม่อีกครั้ง หากยังพบปัญหาให้ติดต่อผู้ดูแลระบบ';
const DEFAULT_SHEET_ERROR_MESSAGE = 'เชื่อมต่อ Google Sheet ไม่สำเร็จ กรุณาตรวจสอบลิงก์และสิทธิ์แชร์';
const DEFAULT_ANNUAL_ERROR_MESSAGE = 'โหลดข้อมูลตารางแผนประจำปีไม่ได้ กรุณาลองอัปเดตตารางอีกครั้ง';
const MAX_VISIBLE_ERROR_LENGTH = 120;

const AUTH_ERROR_RE = /Email not allowed|Unauthorized|Invalid Firebase token|Login API rejected token|auth\/|permission-denied|\btoken\b/i;
const NETWORK_ERROR_RE = /เชื่อมต่อ Apps Script|Failed to fetch|NetworkError|Load failed|CORS|API request failed|API response|ไม่ใช่ JSON|\bJSON\b|\bfetch\b|network/i;
const INTERNAL_ERROR_RE = /API error|Internal error|INTERNAL|server error|reading from storage|Error code|Exception|ScriptError|ReferenceError|TypeError|Cannot read|undefined|null|stack|trace|We're sorry|GAS_URL|deploy|Web App|Unknown action|Missing settings action|not a function|is not defined|storage/i;
const SHEET_TAB_ERROR_RE = /ไม่พบแท็บนี้ใน Google Sheet|Sheet Tab Name ไม่ถูกต้อง|กรุณากรอก Sheet Tab Name|กรุณาระบุชื่อแท็บ|sheet tab/i;
const SHEET_ACCESS_ERROR_RE = /เข้า Google Sheet ไม่ได้|เปิด Google Sheet ไม่ได้|sharing settings|share|permission|access denied|not found|403|401|Spreadsheet|spreadsheets/i;
const SHEET_URL_ERROR_RE = /ลิงก์ Google Sheet ไม่ถูกต้อง|invalid.*(url|sheet)|spreadsheet.*url/i;

export function getRawErrorMessage(err) {
  const raw = String(err?.message || err || '').trim();
  return decodeErrorText(raw).replace(/\s+/g, ' ').trim();
}

export function getProductionErrorMessage(err, fallback = DEFAULT_ERROR_MESSAGE) {
  const message = getRawErrorMessage(err);
  if (!message) return fallback;

  if (/Email not allowed/i.test(message)) {
    return 'บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าใช้งาน';
  }
  if (AUTH_ERROR_RE.test(message)) {
    return 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่';
  }
  if (NETWORK_ERROR_RE.test(message)) {
    return 'เชื่อมต่อระบบไม่ได้ กรุณาลองใหม่อีกครั้ง';
  }
  if (SHEET_TAB_ERROR_RE.test(message)) {
    return 'ไม่พบแท็บนี้ใน Google Sheet - กรุณาตรวจสอบชื่อแท็บอีกครั้ง';
  }
  if (SHEET_URL_ERROR_RE.test(message)) {
    return 'ลิงก์ Google Sheet ไม่ถูกต้อง กรุณาตรวจสอบลิงก์อีกครั้ง';
  }
  if (SHEET_ACCESS_ERROR_RE.test(message)) {
    return 'เปิด Google Sheet ไม่ได้ กรุณาตรวจสอบสิทธิ์แชร์และลิงก์อีกครั้ง';
  }
  if (INTERNAL_ERROR_RE.test(message)) {
    return fallback;
  }
  if (message.length > MAX_VISIBLE_ERROR_LENGTH) {
    return fallback;
  }

  return message;
}

export function getLoginErrorMessage(err) {
  return getProductionErrorMessage(err, 'เข้าสู่ระบบไม่ได้ กรุณาลองใหม่อีกครั้ง');
}

export function getAnnualPlanErrorMessage(err) {
  return getProductionErrorMessage(err, DEFAULT_ANNUAL_ERROR_MESSAGE);
}

export function getSheetConnectionErrorMessage(err, fallback = DEFAULT_SHEET_ERROR_MESSAGE) {
  const message = getRawErrorMessage(err);
  if (!message) return fallback;

  if (isSheetTabError(message)) {
    return 'ไม่พบแท็บนี้ใน Google Sheet - กรุณาตรวจสอบชื่อแท็บอีกครั้ง';
  }
  if (SHEET_URL_ERROR_RE.test(message)) {
    return 'ลิงก์ Google Sheet ไม่ถูกต้อง กรุณาตรวจสอบลิงก์อีกครั้ง';
  }
  if (SHEET_ACCESS_ERROR_RE.test(message)) {
    return 'เปิด Google Sheet ไม่ได้ กรุณาตรวจสอบสิทธิ์แชร์และลิงก์อีกครั้ง';
  }
  if (/Unknown action|validateSheet/i.test(message)) {
    return 'ระบบตรวจสอบ Google Sheet ยังไม่พร้อมใช้งาน กรุณาลองใหม่อีกครั้ง';
  }

  return getProductionErrorMessage(err, fallback);
}

export function isSheetTabError(err) {
  return SHEET_TAB_ERROR_RE.test(getRawErrorMessage(err));
}

function decodeErrorText(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'");
}
