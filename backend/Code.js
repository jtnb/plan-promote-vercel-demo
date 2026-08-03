// ============================================================
// Plan Promote — Google Apps Script Backend
// File: backend/Code.gs
//
// Setup:
//   1. script.google.com → New Project → paste โค้ดนี้
//   2. แก้ค่า CONFIG ด้านล่าง
//   3. Deploy → New Deployment → Web App
//      Execute as: Me | Access: Anyone
// ============================================================

// ── CONFIG ────────────────────────────────────────────────
const CONFIG = {
  FIRESTORE_PROJECT_ID: "vercel-demo-aeced",
  CONFIG_SHEET_ID: "1-odyLHoTVIO819gP6X-SnnljuIeITmTR82FdyKvcmlA",
  ANNUAL_PLAN_SHEET_URL: "https://docs.google.com/spreadsheets/d/1ulG07x4swlX7tKmcTItIPSm7Anku6WvswFLbMpw1Cdw/edit?usp=sharing",
  ALLOWED_EMAILS: [
    "jantanath.pang@gmail.com",
    "jantanathb@gmail.com",
    "praewa.workonly@gmail.com",
    "susupakit@gmail.com",
    "supakit.bori@gmail.com",
    "nanthapak.nil@gmail.com",
    "beethawat41@gmail.com",
    "earthanawin.official@gmail.com",
    "tiyadabell@gmail.com",
    "songde.trainee@gmail.com",
    "songdegraphic.trainee@gmail.com",
  ],
  FRONTEND_URL: "https://songde-label.vercel.app",
  FIREBASE_API_KEY: "AIzaSyA3i8POV_TVrD9UfRul8g5R5VJwHbZn0d0",
};

// Fallback column index ใน source sheets (0-based)
const DEFAULT_COL = {
  DATE: 0,
  DAY: 1,
  ORDER: 2,
  TIME: 2,
  TYPE: 3,
  TITLE: 4,
  ARTIST: 5,
  DETAIL: 6,
  SIZE: 7,
  OWNER: 8,
  STATUS: 9,
  CHANNEL: 10,
  PUBLISH_OWNER: 11,
  PUBLISH_STATUS: 12,
  NOTE: 13,
  DEADLINE: 0,
};

const HEADER_ALIASES = {
  DATE: ["วัน/เดือน/ปี", "วันที่", "date", "date/month/year"],
  DAY: ["วัน", "day"],
  ORDER: ["ลำดับ", "order", "no", "no."],
  TIME: ["เวลาลงชิ้นงาน", "เวลา", "time"],
  TYPE: ["ประเภทงาน", "ประเภท", "type"],
  TITLE: ["งานจาก mv", "งานจากMV", "เพลง", "ชื่อเพลง", "song", "title", "mv"],
  ARTIST: ["ศิลปิน", "artist"],
  DETAIL: ["รายละเอียดชิ้นงาน", "รายละเอียดงาน", "รายละเอียด", "detail", "description"],
  SIZE: ["ขนาดภาพ", "ไซส์", "ขนาด", "size"],
  OWNER: ["ผู้รับผิดชอบ", "owner", "assignee"],
  STATUS: ["สถานะชิ้นงาน", "สถานะงาน", "สถานะ", "status"],
  CHANNEL: ["ช่องทางที่ปล่อยผลงาน", "ช่องทาง", "channel", "platform"],
  PUBLISH_OWNER: ["ผู้รับผิดชอบลงระบบ", "คนลงระบบ", "publish owner"],
  PUBLISH_STATUS: ["สถานะลงระบบ", "publish status"],
  DEADLINE: ["กำหนดส่ง", "deadline", "due date"],
  NOTE: ["หมายเหตุ", "note", "notes"],
};

const VALID_TASK_STATUS = [
  "ยังไม่เริ่ม",
  "กำลังดำเนินการ",
  "ลงระบบแล้ว",
  "เสร็จแล้ว",
];
const VALID_PUBLISH_STATUS = [
  "ยังไม่ได้ลง",
  "กำลังดำเนินการ",
  "ลงระบบแล้ว",
  "เรียบร้อย",
];
const SOURCE_TYPE_PROMOTE = "promote";
const SOURCE_TYPE_ANNUAL = "annual";
const SOURCE_TAB_NAME = {
  promote: ["Sheet1"],
  annual: ["แผนประจำปี", "Annual", "annual"],
};
const APP_VERSION = "2026-05-09-annual-firestore-v1";
const SOURCE_SYNC_QUEUE_KEY = "sourceSyncQueue:v1";
const SOURCE_SYNC_TRIGGER_HANDLER = "runQueuedSourceSync";

// Run this once manually from Apps Script editor after adding Drive scopes.
function authorizeServices() {
  DriveApp.getRootFolder();
  SpreadsheetApp.openById(CONFIG.CONFIG_SHEET_ID).getName();
  ScriptApp.getProjectTriggers();
  UrlFetchApp.fetch("https://www.googleapis.com/discovery/v1/apis/drive/v3/rest", {
    muteHttpExceptions: true,
  });
  return "authorized";
}

// ── ROUTER ────────────────────────────────────────────────
function doGet(e) {
  const action = e.parameter.action || "";
  const token = e.parameter.token || "";

  // health check ไม่ต้อง auth
  if (action === "health") {
    return respond({
      ok: true,
      ts: Date.now(),
      version: APP_VERSION,
      features: ["validateSheet", "xlsxAutoConvert", "gasUrlFromVercelEnv", "annualPlan", "annualFirestore"],
    });
  }

  if (!verifyToken(token)) return respondErr("Unauthorized", 401);

  try {
    switch (action) {
      case "getSources":
        return respond(getSources());
      case "getAnnualSources":
        return respond(getAnnualSources());
      case "getAllTasks":
        return respond(getAllTasks());
      case "getActivities":
        return respond(getActivities(e.parameter));
      case "getAnnualPlanVersion":
        return respond(getAnnualPlanVersion(e.parameter));
      case "getAnnualPlan":
        return respond(getAnnualPlan(e.parameter));
      case "syncAnnualPlans":
        return respond(syncAllAnnualPlanSources());
      case "bootstrap":
        return respond(getBootstrap());
      case "getPromoteBootstrap":
        return respond(getPromoteBootstrap(e.parameter));
      case "validateSheet":
        return respond(validateSheet(e.parameter));
      default:
        return respondErr("Unknown action: " + action);
    }
  } catch (ex) {
    console.error(ex);
    return respondErr(ex.message);
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (_) {
    return respondErr("Invalid JSON");
  }

  try {
    if (body.action === "exchangeToken") {
      return respond(doPost_exchangeToken(body.googleIdToken));
    }

    const token = body.token || "";
    if (!verifyToken(token)) return respondErr("Unauthorized", 401);

    switch (body.action) {
      case "connectSheet":
        return respond(connectSheet(body));
      case "disconnectSheet":
        return respond(disconnectSheet(body));
      case "editSource":
        return respond(editSource(body));
      case "syncSourceTasks":
        return respond(syncSourceTasks(body));
      case "syncAnnualPlans":
        return respond(syncAllAnnualPlanSources());
      case "pingSource":
        return respond(pingSource(body));
      case "validateSheet":
        return respond(validateSheet(body));
      case "updateStatus":
        return respond(updateStatus(body));
      case "updatePublishStatus":
        return respond(updatePublishStatus(body));
      default:
        return respondErr("Unknown action: " + body.action);
    }
  } catch (ex) {
    console.error(ex);
    return respondErr(ex.message);
  }
}

// ── AUTH ──────────────────────────────────────────────────
// token = base64(email + ':' + timestamp) signed via PropertiesService
// Frontend ส่ง Google ID token มา แล้ว GAS verify email กับ ALLOWED_EMAILS

function verifyToken(token) {
  if (!token) return false;
  try {
    const decoded = Utilities.newBlob(Utilities.base64Decode(token)).getDataAsString();
    const lastPipe = decoded.lastIndexOf("|");
    if (lastPipe < 0) return false;
    const payload = decoded.substring(0, lastPipe);
    const sig     = decoded.substring(lastPipe + 1);
    const [email, ts] = payload.split("|");
    if (Date.now() - parseInt(ts) > 86400000) return false;
    if (!isAllowedEmail(email)) return false;
    const expected = Utilities.base64Encode(
      Utilities.computeHmacSha256Signature(payload, getTokenSecret())
    );
    return sig === expected;
  } catch (_) {
    return false;
  }
}

function resolveActorLabelFromToken(token) {
  if (!token) return "ระบบ";
  try {
    const decoded = Utilities.newBlob(
      Utilities.base64Decode(token),
    ).getDataAsString();
    const [email] = decoded.split("|");
    return String(email || "").trim() || "ระบบ";
  } catch (_) {
    return "ระบบ";
  }
}

// เรียกจาก frontend หลัง Google OAuth สำเร็จ
// body: { googleIdToken }
function doPost_exchangeToken(googleIdToken) {
  const info = verifyGoogleIdToken(googleIdToken);
  const email = String(info.email || "").trim().toLowerCase();
  if (!isAllowedEmail(email)) throw new Error("Email not allowed: " + email);

  const payload = `${email}|${Date.now()}`;
  const sig     = Utilities.base64Encode(
    Utilities.computeHmacSha256Signature(payload, getTokenSecret())
  );
  const token = Utilities.base64Encode(`${payload}|${sig}`);
  return { token, email, name: info.name, picture: info.picture };
}

function verifyGoogleIdToken(idToken) {
  const res = UrlFetchApp.fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" +
    CONFIG.FIREBASE_API_KEY,
    {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ idToken }),
      muteHttpExceptions: true,
    },
  );

  const text = res.getContentText();
  const info = JSON.parse(text);

  if (res.getResponseCode() !== 200 || info.error) {
    throw new Error("Invalid Firebase token: " + (info.error?.message || text));
  }

  const user = info.users && info.users[0];
  if (!user?.email) throw new Error("Firebase token has no email");

  return {
    email: user.email,
    name: user.displayName || user.email,
    picture: user.photoUrl || "",
  };
}

// ── CONNECT SHEET ─────────────────────────────────────────
// body: { name, url, sheet | sheetName, color, sourceType, token }
function connectSheet({ name, url, sheet, sheetName, color, sourceType, tableType }) {
  try {
    if (!name || !url) throw new Error("name and url required");

    const normalizedSourceType = normalizeSourceType(sourceType || tableType);
    const requestedSheetName = sheetName || sheet || "Sheet1";
    const sourceColor = color || "#888888";
    const sourceFile = ensureGoogleSpreadsheet(extractSheetId(url));
    const sheetId = sourceFile.id;
    const sourceUrl = sourceFile.url;
    const ss = SpreadsheetApp.openById(sheetId);
    const targetSheet = getValidatedSourceSheet(ss, requestedSheetName, normalizedSourceType);

    // ตรวจสอบว่าเข้าถึงได้
    const rowCount = Math.max(0, targetSheet.getLastRow() - 1);

    // ติดตั้ง Installable onEdit trigger อัตโนมัติ
    const triggerId = installTrigger(sheetId);

    // บันทึกลง Config Sheet
    const srcId = Date.now().toString();
    const cfg = getConfigSheet();
    cfg.appendRow([
      srcId,
      name,
      sourceUrl,
      targetSheet.getName(),
      sourceColor,
      triggerId,
      new Date().toISOString(),
      normalizedSourceType,
    ]);

    let tasks = [];
    if (normalizedSourceType === SOURCE_TYPE_PROMOTE) {
      const sourceTaskResult = readSheetTasksWithMeta({
        id: srcId,
        name,
        url: sourceUrl,
        sheet: targetSheet.getName(),
        color: sourceColor,
        sourceType: normalizedSourceType,
      });
      tasks = sourceTaskResult.tasks;
      cacheSourceResult(srcId, sourceTaskResult);
      queueSourceSync(srcId, { replace: true });
    } else if (normalizedSourceType === SOURCE_TYPE_ANNUAL) {
      syncAnnualPlanSource({
        id: srcId,
        name,
        url: sourceUrl,
        sheet: targetSheet.getName(),
        color: sourceColor,
        sourceType: normalizedSourceType,
      });
    }

    invalidateSourceListCache();
    return {
      id: srcId,
      name,
      url: sourceUrl,
      sheet: targetSheet.getName(),
      color: sourceColor,
      sourceType: normalizedSourceType,
      rows: rowCount,
      ok: true,
      converted: sourceFile.converted,
      originalUrl: sourceFile.converted ? url : "",
      tasks,
      syncPending: normalizedSourceType === SOURCE_TYPE_PROMOTE,
    };
  } catch (ex) {
    throw new Error("เชื่อมต่อ Google Sheet ไม่ได้: " + ex.message);
  }
}

// ── VALIDATE SHEET ────────────────────────────────────────
// body/query: { url, sheet | sheetName }
function validateSheet({ url, sheet, sheetName, sourceType }) {
  try {
    if (!url) throw new Error("Google Sheet URL required");

    const normalizedSourceType = normalizeSourceType(sourceType);
    const requestedSheetName = sheetName || sheet || "Sheet1";
    const sourceFile = ensureGoogleSpreadsheet(extractSheetId(url));
    const sheetId = sourceFile.id;
    const ss = SpreadsheetApp.openById(sheetId);
    const targetSheet = getValidatedSourceSheet(ss, requestedSheetName, normalizedSourceType);

    const rows = Math.max(0, targetSheet.getLastRow() - 1);
    return {
      ok: true,
      rows,
      sheet: targetSheet.getName(),
      url: sourceFile.url,
      converted: sourceFile.converted,
      originalUrl: sourceFile.converted ? url : "",
      sourceType: normalizedSourceType,
    };
  } catch (ex) {
    const message = String(ex && ex.message ? ex.message : ex);
    const isMissingTab = message.includes('ไม่พบแท็บนี้ใน Google Sheet') || message.includes('Sheet Tab Name ไม่ถูกต้อง') || message.includes('กรุณากรอก Sheet Tab Name');
    return {
      ok: false,
      rows: 0,
      sheet: sheetName || sheet || "Sheet1",
      error: isMissingTab ? message : "เข้า Google Sheet ไม่ได้: " + message,
    };
  }
}

function validateSheetTabName(sheetName) {
  const tab = String(sheetName || "").trim();
  if (!tab) throw new Error("กรุณากรอก Sheet Tab Name");
  return tab;
}

function getValidatedSourceSheet(ss, requestedSheetName) {
  validateSheetTabName(requestedSheetName);
  const sheet = ss.getSheetByName(requestedSheetName);
  if (!sheet) {
    throw new Error('ไม่พบแท็บนี้ใน Google Sheet — กรุณาตรวจสอบชื่อแท็บอีกครั้ง');
  }
  return sheet;
}

function ensureGoogleSpreadsheet(fileId) {
  const file = DriveApp.getFileById(fileId);
  const mime = file.getMimeType();
  if (mime === MimeType.GOOGLE_SHEETS) {
    return {
      id: fileId,
      url: file.getUrl(),
      converted: false,
    };
  }

  if (!isExcelMimeType(mime)) {
    throw new Error(
      "ไฟล์นี้ไม่ใช่ Google Sheets หรือ Excel ที่แปลงได้ (" + mime + ")",
    );
  }

  const props = PropertiesService.getScriptProperties();
  const cacheKey = "convertedSheet:" + fileId;
  const cachedId = props.getProperty(cacheKey);
  if (cachedId) {
    try {
      const cachedFile = DriveApp.getFileById(cachedId);
      if (cachedFile.getMimeType() === MimeType.GOOGLE_SHEETS) {
        return {
          id: cachedId,
          url: cachedFile.getUrl(),
          converted: true,
        };
      }
    } catch (_) {
      props.deleteProperty(cacheKey);
    }
  }

  if (typeof Drive === "undefined" || !Drive.Files || !Drive.Files.create) {
    throw new Error(
      "ต้องเปิดใช้ Advanced Google Service: Drive API ก่อน จึงจะแปลงไฟล์ Excel เป็น Google Sheets อัตโนมัติได้",
    );
  }

  const convertedName = file.getName().replace(/\.(xlsx|xls|xlsm)$/i, "") + " (Google Sheets)";
  const resource = {
    name: convertedName,
    mimeType: MimeType.GOOGLE_SHEETS,
  };

  const parents = file.getParents();
  if (parents.hasNext()) resource.parents = [parents.next().getId()];

  const converted = Drive.Files.create(resource, file.getBlob(), {
    fields: "id,name,mimeType,webViewLink",
    supportsAllDrives: true,
  });

  props.setProperty(cacheKey, converted.id);
  return {
    id: converted.id,
    url: converted.webViewLink || DriveApp.getFileById(converted.id).getUrl(),
    converted: true,
  };
}

function isExcelMimeType(mime) {
  return [
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "application/vnd.ms-excel.sheet.macroEnabled.12",
  ].includes(mime);
}

// ── INSTALL TRIGGER ───────────────────────────────────────
function installTrigger(sheetId) {
  // เช็คว่ามี trigger อยู่แล้วไหม
  const existing = ScriptApp.getProjectTriggers().find(
    (t) => t.getTriggerSourceId() === sheetId,
  );
  if (existing) return existing.getUniqueId();

  // สร้าง trigger ใหม่
  const ss = SpreadsheetApp.openById(sheetId);
  const trigger = ScriptApp.newTrigger("onSheetEdit")
    .forSpreadsheet(ss)
    .onEdit()
    .create();

  return trigger.getUniqueId();
}

// ── REMOVE TRIGGER ────────────────────────────────────────
function removeTrigger(triggerId) {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getUniqueId() === triggerId)
    .forEach((t) => ScriptApp.deleteTrigger(t));
}

function getCachedSheetColumns(sheet, cacheKeyParts) {
  const lastCol = Math.max(sheet.getLastColumn(), 14);
  const cacheKey = "cols:" + cacheKeyParts.concat([sheet.getSheetId(), lastCol]).join(":");
  const cache = CacheService.getScriptCache();
  const cached = cache.get(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (parsed && parsed.col) return { lastCol: parsed.lastCol || lastCol, col: parsed.col };
    } catch (_) { }
  }

  const headers = sheet.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  const col = resolveColumns(headers);
  cache.put(cacheKey, JSON.stringify({ lastCol, col }), 21600);
  return { lastCol, col };
}

function publishSheetStatusVersion(src, rowNumber, field, status, updatedAt) {
  writeFirestore("meta/version", {
    version: Date.now().toString(),
    updatedAt,
    source: src.name,
    sourceId: src.id,
    rowNumber,
    field,
    status,
    updatedVia: "sheet",
  });
}

function publishSheetDataVersion(src, rowNumber, updatedAt) {
  writeFirestore("meta/version", {
    version: Date.now().toString(),
    updatedAt,
    source: src.name,
    sourceId: src.id,
    rowNumber,
    updatedVia: "sheet",
  });
}

function publishAnnualPlanVersion(src, range, updatedAt) {
  writeFirestore("meta/version", {
    version: Date.now().toString(),
    updatedAt,
    source: src.name,
    sourceId: src.id,
    sourceType: SOURCE_TYPE_ANNUAL,
    sheet: src.sheet,
    rowNumber: range.getRow(),
    columnNumber: range.getColumn(),
    rowCount: range.getNumRows(),
    columnCount: range.getNumColumns(),
    updatedVia: "annualSheet",
  });
}

// ── ON SHEET EDIT ─────────────────────────────────────────
// รันอัตโนมัติทุกครั้งที่มีการแก้ไขใน Sheet ที่ Connect แล้ว
// ลูกค้าไม่รู้ว่ามีฟังก์ชันนี้อยู่
function onSheetEdit(e) {
  try {
    const sheetId = e.source.getId();
    const row = e.range.getRow();
    const editedCol = e.range.getColumn() - 1;

    // ข้าม header row
    if (row <= 1) return;

    const sheet = e.range.getSheet();

    // หา source จาก spreadsheet id และชื่อแท็บ เพื่อรองรับไฟล์เดียวที่มีหลาย source
    const src = getAllSourcesCached().find((s) =>
      extractSheetId(s.url) === sheetId && sheet.getName() === s.sheet
    );
    if (!src) return;

    // ทุก edit ใน source → ล้าง task cache ของ source นั้น
    invalidateSourceCache(src.id);

    // อ่านข้อมูล row ที่เปลี่ยนจาก event source โดยตรง เพื่อลดเวลาเปิดไฟล์ซ้ำ
    if (src.sourceType === SOURCE_TYPE_ANNUAL) {
      const updatedAt = new Date().toISOString();
      syncAnnualPlanSource(src, { updatedAt });
      publishAnnualPlanVersion(src, e.range, updatedAt);
      return;
    }

    const { lastCol, col } = getCachedSheetColumns(sheet, [src.id, "edit"]);
    const vals = sheet.getRange(row, 1, 1, lastCol).getDisplayValues()[0];

    if (!cell(vals, col.DATE)) return; // row ว่าง
    if (!hasTaskDetail(vals, col)) {
      deleteFirestoreDoc(`tasks/${src.id}_${row}`);
      publishSheetDataVersion(src, row, new Date().toISOString());
      return;
    }

    const task = buildTask(src, vals, row, col);
    const isStatusEdit = editedCol === col.STATUS;
    const isPublishStatusEdit = editedCol === col.PUBLISH_STATUS;

    const updatedAt = new Date().toISOString();

    if (isStatusEdit) {
      const fromStatus = normalizeTaskStatus(e.oldValue || "ยังไม่เริ่ม");
      const toStatus = normalizeTaskStatus(cell(vals, col.STATUS) || "ยังไม่เริ่ม");
      // ส่งสัญญาณให้ web patch cell ก่อน แล้วค่อยเขียน task เต็มตามหลัง
      publishSheetStatusVersion(src, row, "status", toStatus, updatedAt);
      if (fromStatus !== toStatus) {
        appendActivityLog({
          task,
          field: "status",
          fromStatus,
          toStatus,
          actor: task.owner || "ยังไม่ระบุ",
          updatedVia: "sheet",
        });
      }
    }
    if (isPublishStatusEdit) {
      const fromStatus = normalizePublishStatus(e.oldValue || "");
      const toStatus = normalizePublishStatus(cell(vals, col.PUBLISH_STATUS) || "");
      // ส่งสัญญาณให้ web patch cell ก่อน แล้วค่อยเขียน task เต็มตามหลัง
      publishSheetStatusVersion(src, row, "publishStatus", toStatus, updatedAt);
      if (fromStatus !== toStatus) {
        appendActivityLog({
          task,
          field: "publishStatus",
          fromStatus,
          toStatus,
          actor: task.publishOwner || "ยังไม่ระบุ",
          updatedVia: "sheet",
        });
      }
    }

    // เขียน task เต็มหลัง version signal เพื่อไม่ให้ web ต้องรอ request นี้ก่อนเห็นสถานะ
    writeFirestore(`tasks/${src.id}_${row}`, {
      ...task,
      updatedVia: "sheet",
      updatedAt,
    });

    if (isStatusEdit || isPublishStatusEdit) return;

    // bump version เพื่อให้ polling clients รู้ว่ามีการเปลี่ยนแปลง
    publishSheetDataVersion(src, row, updatedAt);
  } catch (ex) {
    console.error("onSheetEdit error:", ex.message);
  }
}

// ── GET SOURCES ───────────────────────────────────────────
function normalizeSourceType(value) {
  return String(value || SOURCE_TYPE_PROMOTE).trim() === SOURCE_TYPE_ANNUAL
    ? SOURCE_TYPE_ANNUAL
    : SOURCE_TYPE_PROMOTE;
}

function getAllSources() {
  const sheet = getConfigSheet();
  const rows = sheet.getDataRange().getValues().slice(1);
  return rows
    .filter((r) => r[0])
    .map((r) => ({
      id: String(r[0]),
      name: r[1],
      url: r[2],
      sheet: r[3],
      color: r[4],
      triggerId: r[5],
      sourceType: normalizeSourceType(r[7]),
    }));
}

function getSources(sourceType) {
  const targetType = normalizeSourceType(sourceType);
  return getAllSourcesCached().filter((src) => src.sourceType === targetType);
}

function getAnnualSources() {
  return getSources(SOURCE_TYPE_ANNUAL);
}

// ── SOURCE LIST CACHE (30 s) ──────────────────────────────
// Avoids re-reading the config sheet on every API call.
function getAllSourcesCached() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get("sources:all");
  if (cached) {
    try { return JSON.parse(cached); } catch (_) {}
  }
  const sources = getAllSources();
  try { cache.put("sources:all", JSON.stringify(sources), 30); } catch (_) {}
  return sources;
}

function invalidateSourceListCache() {
  try { CacheService.getScriptCache().remove("sources:all"); } catch (_) {}
}

// ── TASK DATA CACHE (5 min) ───────────────────────────────
// Avoids reopening spreadsheets on every bootstrap/poll call.
// Invalidated in onSheetEdit whenever a source's data changes.
function getCachedSourceResult(src, isFresh = false) {
  const cache = CacheService.getScriptCache();
  const key = "stasks:" + src.id;
  if (!isFresh) {
    const cached = cache.get(key);
    if (cached) {
      try { return normalizeSourceResult(JSON.parse(cached)); } catch (_) {}
    }
  }
  const result = normalizeSourceResult(readSheetTasksWithMeta(src));
  const serialized = JSON.stringify(result);
  // CacheService per-key limit is ~100 KB; skip caching oversized sources.
  if (serialized.length < 90000) {
    try { cache.put(key, serialized, 300); } catch (_) {}
  }
  return result;
}

function cacheSourceResult(srcId, result) {
  const normalized = normalizeSourceResult(result);
  const serialized = JSON.stringify(normalized);
  if (serialized.length >= 90000) return normalized;
  try { CacheService.getScriptCache().put("stasks:" + String(srcId), serialized, 300); } catch (_) {}
  return normalized;
}

function normalizeSourceResult(result) {
  const safe = result && typeof result === "object" ? result : {};
  return {
    rows: Number(safe.rows || 0),
    headers: Array.isArray(safe.headers) ? safe.headers : [],
    tasks: Array.isArray(safe.tasks) ? safe.tasks : [],
  };
}

function getCachedTaskByRow(src, rowNumber) {
  const cache = CacheService.getScriptCache();
  const cached = cache.get("stasks:" + src.id);
  if (!cached) return null;
  try {
    const { tasks } = JSON.parse(cached);
    return (Array.isArray(tasks) ? tasks : []).find((t) => Number(t.rowNumber) === Number(rowNumber)) || null;
  } catch (_) {
    return null;
  }
}

function invalidateSourceCache(srcId) {
  try { CacheService.getScriptCache().remove("stasks:" + String(srcId)); } catch (_) {}
  try { CacheService.getScriptCache().remove("annualMeta:" + String(srcId)); } catch (_) {}
}

// ── GET ALL TASKS ─────────────────────────────────────────
function getAllTasks() {
  const sources = getSources(SOURCE_TYPE_PROMOTE);
  return getAllTasksForSources(sources);
}

function getBootstrap() {
  const promoteData = getPromoteBootstrap();
  return {
    ...promoteData,
    annualSources: getEnrichedAnnualSources(),
  };
}

function getPromoteBootstrap(params) {
  const isFresh = !!params?._ts;
  const { sources, tasks } = getPromoteSourceData(isFresh);
  return {
    sources,
    annualSources: getAnnualSources(),
    tasks,
  };
}

function getPromoteSourceData(isFresh = false) {
  const sources = getSources(SOURCE_TYPE_PROMOTE);
  const enrichedSources = [];
  const allTasks = [];

  sources.forEach((src) => {
    try {
      const result = getCachedSourceResult(src, isFresh);
      enrichedSources.push({
        ...src,
        ok: true,
        rows: result.rows,
        headers: result.headers,
      });
      allTasks.push(...(Array.isArray(result.tasks) ? result.tasks : []));
    } catch (ex) {
      console.error("Error reading " + src.name + ":", ex.message);
      enrichedSources.push({
        ...src,
        ok: false,
        rows: 0,
        error: ex.message,
      });
    }
  });

  return {
    sources: enrichedSources,
    tasks: sortTasks(allTasks),
  };
}

function getEnrichedAnnualSources() {
  const annualSources = getAnnualSources();
  const enrichedAnnualSources = [];

  annualSources.forEach((src) => {
    try {
      const result = getCachedAnnualSourceMeta(src);
      enrichedAnnualSources.push({
        ...src,
        ok: true,
        rows: result.rows,
        headers: result.headers,
      });
    } catch (ex) {
      console.error("Error reading annual " + src.name + ":", ex.message);
      enrichedAnnualSources.push({
        ...src,
        ok: false,
        rows: 0,
        error: ex.message,
      });
    }
  });

  return enrichedAnnualSources;
}

function getCachedAnnualSourceMeta(src) {
  const cache = CacheService.getScriptCache();
  const key = "annualMeta:" + src.id;
  const cached = cache.get(key);
  if (cached) {
    try { return JSON.parse(cached); } catch (_) {}
  }

  const sheetId = extractSheetId(src.url);
  const ss = SpreadsheetApp.openById(sheetId);
  const sheet = src.sheet ? (ss.getSheetByName(src.sheet) || ss.getSheets()[0]) : ss.getSheets()[0];
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  const headerValues = lastRow && lastColumn
    ? sheet.getRange(1, 1, Math.min(2, lastRow), lastColumn).getDisplayValues()
    : [[]];
  const headers = ((headerValues[1] || headerValues[0]) || []).map((header, index) =>
    String(header || "").trim() || `Column ${index + 1}`,
  );
  const result = {
    rows: Math.max(0, lastRow - 2),
    headers,
  };
  try { cache.put(key, JSON.stringify(result), 300); } catch (_) {}
  return result;
}

function getAllTasksForSources(sources) {
  const allTasks = [];

  sources.forEach((src) => {
    try {
      const result = getCachedSourceResult(src);
      allTasks.push(...(Array.isArray(result.tasks) ? result.tasks : []));
    } catch (ex) {
      console.error("Error reading " + src.name + ":", ex.message);
    }
  });

  return sortTasks(allTasks);
}

function sortTasks(tasks) {
  return tasks.sort((a, b) =>
    a.date !== b.date
      ? a.date.localeCompare(b.date)
      : (a.order || 0) - (b.order || 0),
  );
}

function readSheetTasks(src) {
  return readSheetTasksWithMeta(src).tasks;
}

function readSheetTasksWithMeta(src) {
  const sheetId = extractSheetId(src.url);
  const ss = SpreadsheetApp.openById(sheetId);
  const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (lastRow < 1 || lastColumn < 1) {
    return { rows: 0, headers: [], tasks: [] };
  }
  const values = sheet.getRange(1, 1, lastRow, lastColumn).getDisplayValues();
  const headers = values[0] || [];
  const col = resolveColumns(headers);
  const rows = values.slice(1);
  return {
    rows: Math.max(0, lastRow - 1),
    headers: headers.map((h) => String(h || "").trim()),
    tasks: rows
      .map((r, i) => ({ row: r, rowNumber: i + 2 }))
      .filter((item) => cell(item.row, col.DATE))
      .filter((item) => hasTaskDetail(item.row, col))
      .map((item) => buildTask(src, item.row, item.rowNumber, col)),
  };
}

function resolveColumns(headers) {
  const col = {};
  Object.keys(DEFAULT_COL).forEach((key) => {
    col[key] = DEFAULT_COL[key];
  });

  const normalizedHeaders = headers.map(normalizeHeader);
  Object.keys(HEADER_ALIASES).forEach((key) => {
    const aliases = HEADER_ALIASES[key].map(normalizeHeader);
    const idx = normalizedHeaders.findIndex((h) => aliases.includes(h));
    if (idx >= 0) col[key] = idx;
  });

  return col;
}

function normalizeHeader(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function cell(row, idx) {
  return idx === undefined || idx === null || idx < 0 ? "" : row[idx];
}

function hasTaskDetail(row, col) {
  return String(cell(row, col.DETAIL) || "").trim() !== "";
}

function buildTask(src, r, rowNumber, col) {
  const date = fmtDate(cell(r, col.DATE));
  const title = String(cell(r, col.TITLE) || "").trim();
  const status = normalizeTaskStatus(cell(r, col.STATUS) || "ยังไม่เริ่ม");
  const detail = String(cell(r, col.DETAIL) || "").trim();

  return {
    id: `${src.id}_${rowNumber}`,
    sourceId: src.id,
    sourceName: src.name,
    sourceColor: src.color,
    rowNumber,
    date,
    day: formatWeekday(date),
    order: cell(r, col.ORDER) || rowNumber - 1,
    time: cell(r, col.TIME) || "",
    type: cell(r, col.TYPE) || "",
    title,
    song: title,
    artist: cell(r, col.ARTIST) || "",
    size: cell(r, col.SIZE) || "",
    detail,
    channel: cell(r, col.CHANNEL) || "",
    owner: cell(r, col.OWNER) || "",
    publishOwner: cell(r, col.PUBLISH_OWNER) || "",
    publishStatus: normalizePublishStatus(cell(r, col.PUBLISH_STATUS) || ""),
    deadline: fmtDate(cell(r, col.DEADLINE)) || date,
    status,
    note: cell(r, col.NOTE),
  };
}

function normalizeTaskStatus(status) {
  const value = String(status || "").trim();
  if (!value || value === "รอดำเนินการ") return "ยังไม่เริ่ม";
  if (value === "กำลังทำ" || value === "เกินกำหนด") return "กำลังดำเนินการ";
  if (
    value === "ยังไม่เริ่ม" ||
    value === "กำลังดำเนินการ" ||
    value === "ลงระบบแล้ว" ||
    value === "เสร็จแล้ว"
  ) {
    return value;
  }
  return "ยังไม่เริ่ม";
}

function normalizePublishStatus(status) {
  const value = String(status || "").trim();
  if (!value || value === "ยังไม่เริ่ม") return "ยังไม่ได้ลง";
  if (value === "เสร็จแล้ว") return "เรียบร้อย";
  if (
    value === "ยังไม่ได้ลง" ||
    value === "กำลังดำเนินการ" ||
    value === "ลงระบบแล้ว" ||
    value === "เรียบร้อย"
  ) {
    return value;
  }
  return "ยังไม่ได้ลง";
}

// ── UPDATE STATUS ─────────────────────────────────────────
// body: { sourceId, rowNumber, status, token, prevStatus? }
// prevStatus ส่งมาจาก frontend เพื่อข้ามการอ่าน row ซ้ำใน GAS
function updateStatus(params) {
  return updateTaskStatusField(params, {
    validStatuses: VALID_TASK_STATUS,
    columnKey: "STATUS",
    field: "status",
    normalize: normalizeTaskStatus,
    defaultPreviousStatus: "ยังไม่เริ่ม",
    responseKey: "status",
  });
}

function updatePublishStatus(params) {
  return updateTaskStatusField(params, {
    validStatuses: VALID_PUBLISH_STATUS,
    columnKey: "PUBLISH_STATUS",
    field: "publishStatus",
    normalize: normalizePublishStatus,
    defaultPreviousStatus: "",
    responseKey: "publishStatus",
  });
}

function updateTaskStatusField({ sourceId, rowNumber, status, token, prevStatus: clientPrev }, config) {
  if (!config.validStatuses.includes(status)) throw new Error("Invalid status");

  const rowIndex = Number(rowNumber);
  if (!Number.isFinite(rowIndex) || rowIndex < 2) throw new Error("Invalid rowNumber");
  const src = getAllSourcesCached().find((s) => s.id === String(sourceId));
  if (!src) throw new Error("Source not found");

  const ss = SpreadsheetApp.openById(extractSheetId(src.url));
  const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];
  const { lastCol, col } = getCachedSheetColumns(sheet, [src.id, "web"]);
  const updatedAt = new Date().toISOString();
  const taskId = `${sourceId}_${rowIndex}`;
  const actor = resolveActorLabelFromToken(token);

  const clientPrevNorm = String(clientPrev || "").trim();
  const useClientPrev = config.validStatuses.includes(clientPrevNorm);

  let prevStatus, taskForLog;
  if (useClientPrev) {
    prevStatus = clientPrevNorm;
    taskForLog = getCachedTaskByRow(src, rowIndex)
      || { id: taskId, sourceId, sourceName: src.name, rowNumber: rowIndex };
  } else {
    const rowValues = sheet.getRange(rowIndex, 1, 1, lastCol).getDisplayValues()[0];
    prevStatus = config.normalize(cell(rowValues, col[config.columnKey]) || config.defaultPreviousStatus);
    taskForLog = buildTask(src, rowValues, rowIndex, col);
  }

  sheet.getRange(rowIndex, col[config.columnKey] + 1).setValue(status);
  writeFirestore(`tasks/${taskId}`, { [config.field]: status, updatedAt, updatedVia: "webapp" }, true);

  if (prevStatus !== status) {
    appendActivityLog({
      task: taskForLog,
      field: config.field,
      fromStatus: prevStatus,
      toStatus: status,
      actor,
      updatedVia: "webapp",
    });
  }

  invalidateSourceCache(src.id);
  return { taskId, [config.responseKey]: status, updatedAt };
}

function getActivities(params) {
  const limit = Math.max(1, Math.min(500, Number(params.limit || 200)));
  return listFirestoreActivities(limit);
}

function getAnnualPlan(params) {
  const annualSources = getAnnualSources();
  if (!annualSources.length) return getEmptyAnnualPlan(params);

  const isFresh = !!params?._ts;
  const filter = normalizeAnnualPlanFilter(params);
  const scriptCache = CacheService.getScriptCache();
  const dataCacheKey =
    "annualPlan:" +
    annualSources.map((s) => s.id).sort().join(",") +
    ":" +
    (filter.year || "all");

  if (!isFresh) {
    try {
      const cached = scriptCache.get(dataCacheKey);
      if (cached) return JSON.parse(cached);
    } catch (_) {}
  }

  const result = getAnnualPlanForSources(annualSources, params);

  try { scriptCache.put(dataCacheKey, JSON.stringify(result), 300); } catch (_) {}
  return result;
}

function getAnnualPlanVersion(params) {
  const sources = getAnnualSources();
  if (!sources.length) {
    return {
      version: "no-annual-source",
      updatedAt: "",
      sourceCount: 0,
      sources: [],
      noSource: true,
    };
  }

  const scriptCache = CacheService.getScriptCache();
  const versionCacheKey = "annualPlanVersion:" + sources.map((s) => s.id).sort().join(",");
  const isFresh = !!params?._ts;
  if (!isFresh) {
    try {
      const cached = scriptCache.get(versionCacheKey);
      if (cached) return JSON.parse(cached);
    } catch (_) {}
  }

  const items = sources.map((src) => {
    const file = DriveApp.getFileById(extractSheetId(src.url));
    const updatedAt = file.getLastUpdated().toISOString();
    return {
      sourceId: src.id,
      sourceName: src.name,
      sheet: src.sheet || "",
      updatedAt,
    };
  });
  const version = items
    .map((item) => `${item.sourceId}:${item.updatedAt}`)
    .sort()
    .join("|");
  const latestUpdatedAt = items.reduce(
    (latest, item) => (!latest || item.updatedAt > latest ? item.updatedAt : latest),
    "",
  );
  const result = {
    version,
    updatedAt: latestUpdatedAt,
    sourceCount: items.length,
    sources: items,
  };

  try { scriptCache.put(versionCacheKey, JSON.stringify(result), 10); } catch (_) {}
  return result;
}

function getEmptyAnnualPlan(params) {
  return {
    url: "",
    sheet: "",
    sourceName: "",
    sourceCount: 0,
    headers: [],
    rows: [],
    filter: normalizeAnnualPlanFilter(params),
    updatedAt: new Date().toISOString(),
    noSource: true,
    emptyReason: "noAnnualSource",
  };
}

function getAnnualPlanForSources(sources, params) {
  const filter = normalizeAnnualPlanFilter(params);
  const plans = sources.map((src) => readAnnualPlanSource(src, filter));
  const headers = plans.reduce(
    (selected, plan) => (plan.headers.length > selected.length ? plan.headers : selected),
    [],
  );
  const rows = [];

  plans.forEach((plan) => {
    const width = Math.max(headers.length, plan.headers.length);
    filterAnnualPlanRows(plan.rows, plan.headers.length, filter).forEach((row) => {
      rows.push({
        ...row,
        cells: Array.from({ length: width }, (_, index) => row.cells?.[index] || ""),
        sourceId: plan.sourceId,
        sourceName: plan.sourceName,
        sourceColor: plan.sourceColor,
      });
    });
  });

  return {
    url: plans[0]?.url || "",
    sheet: plans[0]?.sheet || "",
    sourceName: plans[0]?.sourceName || "",
    sourceCount: plans.length,
    headers,
    rows,
    filter,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeAnnualPlanFilter(params) {
  return {
    year: String(params?.year || "").trim(),
    month: String(params?.month || "").trim(),
    q: String(params?.q || "").trim().toLowerCase(),
  };
}

function parseAnnualPlanMonthTitle(title) {
  const text = String(title || "").trim();
  const match = text.match(/^(มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)(?:\s+([0-9]{2,4}))?/);
  if (!match) return null;
  const rawYear = String(match[2] || "").trim();
  let displayYear = "";
  if (rawYear) {
    const year = Number(rawYear);
    if (Number.isFinite(year)) {
      displayYear = rawYear.length <= 2 ? String(2000 + year) : year >= 2400 ? String(year - 543) : String(year);
    }
  }
  return { monthName: match[1], displayYear };
}

function isAnnualPlanMonthHeader(cells, headerCount) {
  if (!parseAnnualPlanMonthTitle(cells?.[0])) return false;
  for (let i = 1; i < headerCount; i++) {
    if (String(cells?.[i] || "").trim()) return false;
  }
  return true;
}

function filterAnnualPlanRows(rows, headerCount, filter) {
  if (!filter.year && !filter.month && !filter.q) return rows;

  const output = [];
  let activeMonthRow = null;
  let activeMonthMatches = false;
  let pendingRows = [];

  function flushMonth() {
    if (!activeMonthRow) return;
    if (pendingRows.length) {
      output.push(activeMonthRow);
      pendingRows.forEach((row) => output.push(row));
    }
  }

  rows.forEach((row) => {
    const cells = row.cells || [];
    if (isAnnualPlanMonthHeader(cells, headerCount)) {
      flushMonth();
      activeMonthRow = row;
      pendingRows = [];
      const parsed = parseAnnualPlanMonthTitle(cells[0]);
      activeMonthMatches =
        (!filter.month || parsed?.monthName === filter.month) &&
        (!filter.year || parsed?.displayYear === filter.year);
      return;
    }

    if (!activeMonthMatches) return;
    if (filter.q && !cells.some((cell) => String(cell || "").toLowerCase().includes(filter.q))) return;
    pendingRows.push(row);
  });

  flushMonth();
  return output;
}

function readAnnualPlanSource(src, filter) {
  const sheetId = extractSheetId(src.url);
  const ss = SpreadsheetApp.openById(sheetId);
  const sheet = src.sheet ? (ss.getSheetByName(src.sheet) || ss.getSheets()[0]) : ss.getSheets()[0];
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();
  if (lastRow < 1 || lastColumn < 1) {
    return {
      sourceId: src.id,
      sourceName: src.name,
      sourceColor: src.color,
      url: ss.getUrl(),
      sheet: sheet.getName(),
      headers: [],
      rows: [],
      updatedAt: new Date().toISOString(),
    };
  }

  const headerValues = sheet.getRange(1, 1, Math.min(2, lastRow), lastColumn).getDisplayValues();

  // ใช้ row 2 เป็น header เสมอ, row 3+ เป็นข้อมูล
  const headers = (headerValues[1] || headerValues[0]).map((header, index) =>
    String(header || "").trim() || `Column ${index + 1}`,
  );

  const rows = readAnnualPlanRows(sheet, lastRow, lastColumn, headers.length, filter);

  return {
    sourceId: src.id,
    sourceName: src.name,
    sourceColor: src.color,
    url: ss.getUrl(),
    sheet: sheet.getName(),
    headers,
    rows,
    updatedAt: new Date().toISOString(),
  };
}

function syncAnnualPlanSource(src, options) {
  if (!src || src.sourceType !== SOURCE_TYPE_ANNUAL) return { synced: false, skipped: true };
  const plan = readAnnualPlanSource(src, {});
  const updatedAt = options?.updatedAt || plan.updatedAt || new Date().toISOString();
  const sourceId = String(src.id || plan.sourceId || "");
  if (!sourceId) throw new Error("annual source id required");

  const rows = Array.isArray(plan.rows) ? plan.rows : [];
  const keepIds = new Set(rows.map((row) => `${sourceId}_${row.rowNumber}`));
  const metaDocName = `projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/annualPlans/${sourceId}`;
  const writes = [
    {
      update: {
        name: metaDocName,
        fields: toFirestoreFields({
          id: sourceId,
          sourceId,
          sourceName: plan.sourceName || src.name || "",
          sourceColor: plan.sourceColor || src.color || "",
          url: plan.url || src.url || "",
          sheet: plan.sheet || src.sheet || "",
          headersJson: JSON.stringify(plan.headers || []),
          rowCount: rows.length,
          updatedAt,
          updatedVia: options?.updatedVia || "sheet",
        }),
      },
    },
  ];

  rows.forEach((row) => {
    const docId = `${sourceId}_${row.rowNumber}`;
    writes.push({
      update: {
        name: `projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/annualRows/${docId}`,
        fields: toFirestoreFields({
          id: docId,
          sourceId,
          sourceName: plan.sourceName || src.name || "",
          sourceColor: plan.sourceColor || src.color || "",
          url: plan.url || src.url || "",
          sheet: plan.sheet || src.sheet || "",
          rowNumber: Number(row.rowNumber || 0),
          cellsJson: JSON.stringify(row.cells || []),
          updatedAt,
          updatedVia: options?.updatedVia || "sheet",
        }),
      },
    });
  });

  commitFirestoreWrites(writes);
  deleteFirestoreCollectionBySource("annualRows", sourceId, keepIds);
  return { synced: true, sourceId, rows: rows.length, updatedAt };
}

function syncAllAnnualPlanSources() {
  return getAnnualSources().map((src) => syncAnnualPlanSource(src, { updatedVia: "manualSync" }));
}

function mapAnnualPlanRows(values, startRowNumber) {
  return values
    .map((row, index) => ({
      rowNumber: startRowNumber + index,
      cells: row.map((cellValue) => String(cellValue || "")),
    }))
    .filter((row) => row.cells.some((cellValue) => String(cellValue || "").trim()));
}

function readAnnualPlanRows(sheet, lastRow, lastColumn, headerCount, filter) {
  if (lastRow <= 2) return [];
  if (!filter?.year && !filter?.month) {
    const values = sheet.getRange(3, 1, lastRow - 2, lastColumn).getDisplayValues();
    return filterAnnualPlanRows(mapAnnualPlanRows(values, 3), headerCount, filter || {});
  }

  const firstColumnValues = sheet.getRange(3, 1, lastRow - 2, 1).getDisplayValues();
  const sections = [];
  let currentSection = null;

  firstColumnValues.forEach((row, index) => {
    const rowNumber = index + 3;
    const title = String(row[0] || "").trim();
    const parsed = parseAnnualPlanMonthTitle(title);
    if (!parsed) return;

    if (currentSection) currentSection.endRow = rowNumber - 1;
    currentSection = {
      startRow: rowNumber,
      endRow: lastRow,
      matches: (!filter.month || parsed.monthName === filter.month) &&
        (!filter.year || parsed.displayYear === filter.year),
    };
    sections.push(currentSection);
  });

  const rows = [];
  sections.filter((section) => section.matches).forEach((section) => {
    const rowCount = Math.max(0, section.endRow - section.startRow + 1);
    if (!rowCount) return;
    const values = sheet.getRange(section.startRow, 1, rowCount, lastColumn).getDisplayValues();
    mapAnnualPlanRows(values, section.startRow).forEach((row) => rows.push(row));
  });

  return filterAnnualPlanRows(rows, headerCount, filter || {});
}

// ── EDIT SOURCE ───────────────────────────────────────────
function editSource({ id, name, url, sheet, color, sourceType }) {
  const cfg = getConfigSheet();
  const rows = cfg.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      const r = i + 1;
      const previousSource = {
        id: String(rows[i][0]),
        name: rows[i][1],
        url: rows[i][2],
        sheet: rows[i][3],
        color: rows[i][4],
        triggerId: rows[i][5],
        sourceType: normalizeSourceType(rows[i][7]),
      };
      const nextSourceType = sourceType ? normalizeSourceType(sourceType) : previousSource.sourceType;
      const nextSource = {
        ...previousSource,
        name: name || previousSource.name,
        url: url || previousSource.url,
        sheet: sheet || previousSource.sheet,
        color: color || previousSource.color,
        sourceType: nextSourceType,
      };
      const previousSheetId = extractSheetId(previousSource.url);
      const requestedSheetId = extractSheetId(nextSource.url);
      const connectionChanged =
        previousSheetId !== requestedSheetId ||
        String(previousSource.sheet || "") !== String(nextSource.sheet || "") ||
        previousSource.sourceType !== nextSourceType;

      let nextTasks;
      if (connectionChanged) {
        const sourceFile = ensureGoogleSpreadsheet(requestedSheetId);
        const ss = SpreadsheetApp.openById(sourceFile.id);
        const targetSheet = getValidatedSourceSheet(ss, nextSource.sheet, nextSourceType);
        nextSource.url = sourceFile.url;
        nextSource.sheet = targetSheet.getName();
        nextSource.rows = Math.max(0, targetSheet.getLastRow() - 1);
        nextSource.converted = sourceFile.converted;
        nextSource.originalUrl = sourceFile.converted ? url : "";

        if (previousSheetId !== sourceFile.id) {
          if (previousSource.triggerId) removeTrigger(previousSource.triggerId);
          nextSource.triggerId = installTrigger(sourceFile.id);
        }

        if (nextSourceType === SOURCE_TYPE_PROMOTE) {
          const sourceTaskResult = readSheetTasksWithMeta(nextSource);
          nextTasks = sourceTaskResult.tasks;
          cacheSourceResult(id, sourceTaskResult);
          queueSourceSync(id, { replace: true });
          if (previousSource.sourceType === SOURCE_TYPE_ANNUAL) {
            deleteFirestoreCollectionBySource("annualRows", id);
            deleteFirestoreDoc(`annualPlans/${id}`);
          }
        } else if (previousSource.sourceType === SOURCE_TYPE_PROMOTE) {
          queueSourceSync(id, { deleteOnly: true });
          syncAnnualPlanSource(nextSource);
        } else if (nextSourceType === SOURCE_TYPE_ANNUAL) {
          syncAnnualPlanSource(nextSource);
        }
      }

      cfg.getRange(r, 2, 1, 7).setValues([[
        nextSource.name,
        nextSource.url,
        nextSource.sheet,
        nextSource.color,
        nextSource.triggerId || previousSource.triggerId || "",
        rows[i][6] || new Date().toISOString(),
        nextSourceType,
      ]]);

      if (!connectionChanged && nextSourceType === SOURCE_TYPE_ANNUAL) {
        syncAnnualPlanSource(nextSource, { updatedVia: "sourceEdit" });
      }
      if (nextTasks) nextSource.tasks = nextTasks;
      if (previousSource.sourceType === SOURCE_TYPE_PROMOTE && nextSourceType === SOURCE_TYPE_ANNUAL) {
        nextSource.tasks = [];
        nextSource.syncPending = true;
      }
      if (nextTasks) nextSource.syncPending = true;

      invalidateSourceListCache();
      invalidateSourceCache(id);
      return nextSource;
    }
  }
  throw new Error("Source not found: " + id);
}

// ── DISCONNECT SHEET ──────────────────────────────────────
function disconnectSheet({ id }) {
  const sources = getAllSources();
  const src = sources.find((s) => s.id === String(id));
  if (!src) throw new Error("Source not found");

  // ลบ trigger
  if (src.triggerId) removeTrigger(src.triggerId);

  // ลบออกจาก Config Sheet
  const cfg = getConfigSheet();
  const rows = cfg.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      cfg.deleteRow(i + 1);
      break;
    }
  }

  if (src.sourceType === SOURCE_TYPE_PROMOTE) {
    deleteFirestoreByPrefix(`tasks/${id}_`);
    deleteFirestoreActivitiesBySource(id);
  } else if (src.sourceType === SOURCE_TYPE_ANNUAL) {
    deleteFirestoreCollectionBySource("annualRows", id);
    deleteFirestoreDoc(`annualPlans/${id}`);
  }

  invalidateSourceListCache();
  invalidateSourceCache(id);
  return { deleted: id };
}

// ── PING SOURCE ───────────────────────────────────────────
function pingSource({ id }) {
  const src = getAllSources().find((s) => s.id === String(id));
  if (!src) throw new Error("Source not found");
  try {
    const ss = SpreadsheetApp.openById(extractSheetId(src.url));
    const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];
    const rows = Math.max(0, sheet.getLastRow() - 1);
    return { id, ok: true, rows };
  } catch (_) {
    return { id, ok: false, rows: 0 };
  }
}

function syncSourceTasks({ id, replace = true, deleteOnly = false }) {
  return syncSourceTasksById(id, { replace, deleteOnly, clearQueue: true });
}

function syncSourceTasksById(id, { replace = true, deleteOnly = false, clearQueue = false } = {}) {
  const sourceId = String(id || "");
  if (!sourceId) throw new Error("source id required");
  const src = getAllSources().find((s) => s.id === sourceId);

  if (deleteOnly || !src || src.sourceType !== SOURCE_TYPE_PROMOTE) {
    deleteFirestoreByPrefix(`tasks/${sourceId}_`);
    deleteFirestoreActivitiesBySource(sourceId);
    invalidateSourceCache(sourceId);
    if (clearQueue) removeSourceSyncQueueItem(sourceId);
    return { id: sourceId, synced: true, deleted: true, tasks: 0 };
  }

  const result = getCachedSourceResult(src);
  const tasks = result.tasks || [];
  batchWriteFirestore(tasks);
  if (replace) {
    deleteFirestoreByPrefix(
      `tasks/${sourceId}_`,
      new Set(tasks.map((task) => String(task.id))),
    );
  }
  cacheSourceResult(sourceId, result);
  if (clearQueue) removeSourceSyncQueueItem(sourceId);
  return {
    id: sourceId,
    synced: true,
    deleted: false,
    tasks: tasks.length,
    rows: result.rows,
  };
}

function queueSourceSync(sourceId, options) {
  const id = String(sourceId || "");
  if (!id) return;
  const props = PropertiesService.getScriptProperties();
  const queue = readSourceSyncQueue(props);
  queue[id] = {
    id,
    replace: options?.replace !== false,
    deleteOnly: !!options?.deleteOnly,
    enqueuedAt: new Date().toISOString(),
  };
  props.setProperty(SOURCE_SYNC_QUEUE_KEY, JSON.stringify(queue));
  ensureSourceSyncTrigger();
}

function readSourceSyncQueue(props = PropertiesService.getScriptProperties()) {
  try {
    return JSON.parse(props.getProperty(SOURCE_SYNC_QUEUE_KEY) || "{}") || {};
  } catch (_) {
    return {};
  }
}

function removeSourceSyncQueueItem(sourceId) {
  const props = PropertiesService.getScriptProperties();
  const queue = readSourceSyncQueue(props);
  delete queue[String(sourceId || "")];
  props.setProperty(SOURCE_SYNC_QUEUE_KEY, JSON.stringify(queue));
}

function ensureSourceSyncTrigger() {
  const exists = ScriptApp.getProjectTriggers().some((trigger) =>
    trigger.getHandlerFunction && trigger.getHandlerFunction() === SOURCE_SYNC_TRIGGER_HANDLER
  );
  if (!exists) {
    ScriptApp.newTrigger(SOURCE_SYNC_TRIGGER_HANDLER)
      .timeBased()
      .after(60 * 1000)
      .create();
  }
}

function runQueuedSourceSync() {
  const props = PropertiesService.getScriptProperties();
  const queue = readSourceSyncQueue(props);
  const items = Object.values(queue);
  const remaining = {};

  items.forEach((item) => {
    try {
      syncSourceTasksById(item.id, {
        replace: item.replace !== false,
        deleteOnly: !!item.deleteOnly,
        clearQueue: false,
      });
    } catch (ex) {
      console.error("Queued source sync failed:", item.id, ex.message);
      remaining[item.id] = item;
    }
  });

  props.setProperty(SOURCE_SYNC_QUEUE_KEY, JSON.stringify(remaining));
  if (!Object.keys(remaining).length) {
    ScriptApp.getProjectTriggers()
      .filter((trigger) => trigger.getHandlerFunction && trigger.getHandlerFunction() === SOURCE_SYNC_TRIGGER_HANDLER)
      .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  } else {
    ensureSourceSyncTrigger();
  }
}

// ── FIRESTORE HELPERS ─────────────────────────────────────
function getFirestoreToken() {
  return ScriptApp.getOAuthToken();
}

function firestoreUrl(path) {
  return `https://firestore.googleapis.com/v1/projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/${path}`;
}

function toFirestoreFields(data) {
  const fields = {};
  Object.entries(data || {}).forEach(([k, v]) => {
    if (typeof v === "number") {
      fields[k] = Number.isInteger(v) ? { integerValue: v } : { doubleValue: v };
    } else if (typeof v === "boolean") {
      fields[k] = { booleanValue: v };
    } else {
      fields[k] = { stringValue: String(v ?? "") };
    }
  });
  return fields;
}

function writeFirestore(path, data, merge = false) {
  const fields = toFirestoreFields(data);

  const url =
    firestoreUrl(path) +
    (merge
      ? "?updateMask.fieldPaths=" +
      Object.keys(data).join("&updateMask.fieldPaths=")
      : "");
  UrlFetchApp.fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: "Bearer " + getFirestoreToken(),
      "Content-Type": "application/json",
    },
    payload: JSON.stringify({ fields }),
    muteHttpExceptions: true,
  });
}

function batchWriteFirestore(tasks) {
  if (!Array.isArray(tasks) || !tasks.length) return;
  // แบ่งเป็น batch ละ 500 (Firestore limit)
  const now = new Date().toISOString();
  const writes = tasks.map((task) => {
      // ถ้า task ไม่มี updatedAt (buildTask ไม่ใส่แล้ว) ให้ใช้เวลา sync
    const taskWithTs = task.updatedAt ? task : { ...task, updatedAt: now };
    const fields = {};
    Object.entries(taskWithTs).forEach(([k, v]) => {
      fields[k] =
        typeof v === "number"
          ? { integerValue: v }
          : { stringValue: String(v) };
    });
    return {
      update: {
        name: `projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/tasks/${taskWithTs.id}`,
        fields,
      },
    };
  });

  commitFirestoreWrites(writes);
}

function commitFirestoreWrites(writes) {
  if (!Array.isArray(writes) || !writes.length) return;
  const requests = [];
  for (let i = 0; i < writes.length; i += 500) {
    requests.push({
      url: `https://firestore.googleapis.com/v1/projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents:commit`,
      method: "POST",
      headers: {
        Authorization: "Bearer " + getFirestoreToken(),
        "Content-Type": "application/json",
      },
      payload: JSON.stringify({ writes: writes.slice(i, i + 500) }),
      muteHttpExceptions: true,
    });
  }
  UrlFetchApp.fetchAll(requests);
}

function deleteFirestoreByPrefix(prefix, keepIds) {
  const keep = keepIds instanceof Set ? keepIds : new Set(Array.from(keepIds || []).map(String));
  const deletes = listFirestoreTaskDocumentNamesByPrefix(prefix)
    .filter((name) => {
      const docId = name.split("/").pop();
      return !keep.has(docId);
    })
    .map((name) => ({ delete: name }));
  commitFirestoreWrites(deletes);
}

function deleteFirestoreCollectionBySource(collectionId, sourceId, keepIds) {
  const keep = keepIds instanceof Set ? keepIds : new Set(Array.from(keepIds || []).map(String));
  const deletes = listFirestoreDocumentNamesByCollectionSource(collectionId, sourceId)
    .filter((name) => {
      if (!keep.size) return true;
      const docId = name.split("/").pop();
      return !keep.has(docId);
    })
    .map((name) => ({ delete: name }));
  commitFirestoreWrites(deletes);
}

function listFirestoreTaskDocumentNamesByPrefix(prefix) {
  const sourceId = getSourceIdFromTaskPrefix(prefix);
  if (sourceId) return listFirestoreTaskDocumentNamesBySource(sourceId);

  const names = [];
  let pageToken = "";
  do {
    const url = firestoreUrl("tasks") + `?pageSize=500${pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""}`;
    const res = JSON.parse(
      UrlFetchApp.fetch(url, {
        headers: { Authorization: "Bearer " + getFirestoreToken() },
        muteHttpExceptions: true,
      }).getContentText(),
    );
    (res.documents || []).forEach((doc) => {
      if (doc.name && doc.name.includes(prefix)) names.push(doc.name);
    });
    pageToken = res.nextPageToken || "";
  } while (pageToken);
  return names;
}

function getSourceIdFromTaskPrefix(prefix) {
  const match = String(prefix || "").match(/^tasks\/(.+)_$/);
  return match ? match[1] : "";
}

function listFirestoreTaskDocumentNamesBySource(sourceId) {
  return listFirestoreDocumentNamesByCollectionSource("tasks", sourceId);
}

function listFirestoreDocumentNamesByCollectionSource(collectionId, sourceId) {
  const url = `https://firestore.googleapis.com/v1/projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents:runQuery`;
  const payload = {
    structuredQuery: {
      from: [{ collectionId }],
      where: {
        fieldFilter: {
          field: { fieldPath: "sourceId" },
          op: "EQUAL",
          value: { stringValue: String(sourceId || "") },
        },
      },
    },
  };
  const raw = UrlFetchApp.fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + getFirestoreToken(),
      "Content-Type": "application/json",
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  }).getContentText();
  return JSON.parse(raw)
    .map((row) => row.document?.name)
    .filter(Boolean);
}

function deleteFirestoreActivitiesBySource(sourceId) {
  const deletes = queryActivitiesBySource(sourceId, 500)
    .filter((activity) => activity.id)
    .map((activity) => ({
      delete: `projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/activities/${activity.id}`,
    }));
  commitFirestoreWrites(deletes);
}

function deleteFirestoreDoc(path) {
  UrlFetchApp.fetch(firestoreUrl(path), {
    method: "DELETE",
    headers: { Authorization: "Bearer " + getFirestoreToken() },
    muteHttpExceptions: true,
  });
}

function appendActivityLog({ task, field, fromStatus, toStatus, actor, updatedVia }) {
  const updatedAt = new Date().toISOString();
  const eventType = field === "publishStatus" ? "publish_status" : "work_status";
  const scopeLabel = field === "publishStatus" ? "ลงระบบ" : "สถานะงาน";
  const activityId = buildActivityId(task.id, eventType, toStatus, updatedVia, updatedAt);
  const activity = {
    id: activityId,
    taskId: task.id,
    sourceId: task.sourceId,
    sourceName: task.sourceName,
    detail: formatActivityDetail(task),
    owner: task.owner || "",
    actor: actor || "ระบบ",
    eventType,
    scopeLabel,
    fromStatus: fromStatus || "",
    toStatus: toStatus || "",
    updatedAt,
    updatedVia: updatedVia || "system",
  };
  writeFirestore(`activities/${activityId}`, activity, false);
  return activity;
}

function formatActivityDetail(task) {
  const type = String(task.type || "").trim();
  const mv = String(task.title || task.song || "").trim();
  const date = formatActivityDate(task.date || task.deadline || "");
  const detail = [type, mv, date ? "O/A: " + date : ""]
    .filter(Boolean)
    .join("\n")
    .trim();
  return detail || String(task.detail || task.title || "").trim();
}

function formatActivityDate(value) {
  const text = String(value || "").trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return text;
}

function buildActivityId(taskId, eventType, toStatus, updatedVia, updatedAt) {
  const bucketMs = 5 * 60 * 1000;
  const bucket = Math.floor(new Date(updatedAt).getTime() / bucketMs);
  const raw = [taskId, eventType, toStatus, updatedVia || "system", bucket].map((value) => String(value || "")).join("|");
  return Utilities.base64EncodeWebSafe(raw).replace(/=+$/g, "");
}

function listFirestoreActivities(limit) {
  return runFirestoreActivityQuery({
    orderBy: [{ field: { fieldPath: "updatedAt" }, direction: "DESCENDING" }],
    limit,
  });
}

function queryActivitiesBySource(sourceId, limit) {
  return runFirestoreActivityQuery({
    where: {
      fieldFilter: {
        field: { fieldPath: "sourceId" },
        op: "EQUAL",
        value: { stringValue: String(sourceId || "") },
      },
    },
    limit: Math.max(1, Math.min(500, Number(limit || 200))),
  });
}

function runFirestoreActivityQuery({ where, orderBy, limit }) {
  const url = `https://firestore.googleapis.com/v1/projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents:runQuery`;
  const structuredQuery = {
    from: [{ collectionId: "activities" }],
    limit,
  };
  if (where) structuredQuery.where = where;
  if (orderBy) structuredQuery.orderBy = orderBy;

  const payload = {
    structuredQuery: {
      ...structuredQuery,
    },
  };
  const raw = UrlFetchApp.fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + getFirestoreToken(),
      "Content-Type": "application/json",
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  }).getContentText();

  const rows = JSON.parse(raw);
  return rows
    .map((row) => row.document && decodeFirestoreDocument(row.document))
    .filter(Boolean);
}


function decodeFirestoreDocument(doc) {
  const fields = doc.fields || {};
  const data = {};
  Object.keys(fields).forEach((key) => {
    data[key] = decodeFirestoreValue(fields[key]);
  });
  if (!data.id) data.id = String(doc.name || "").split("/").pop();
  return data;
}

function decodeFirestoreValue(field) {
  if (field.stringValue !== undefined) return field.stringValue;
  if (field.integerValue !== undefined) return Number(field.integerValue);
  if (field.doubleValue !== undefined) return Number(field.doubleValue);
  if (field.booleanValue !== undefined) return field.booleanValue;
  if (field.timestampValue !== undefined) return field.timestampValue;
  return "";
}

// ── HELPERS ───────────────────────────────────────────────
function getConfigSheet() {
  const ss = SpreadsheetApp.openById(CONFIG.CONFIG_SHEET_ID);
  let sheet = ss.getSheetByName("sources");
  if (!sheet) {
    sheet = ss.insertSheet("sources");
    sheet.appendRow([
      "id",
      "name",
      "url",
      "sheet",
      "color",
      "triggerId",
      "createdAt",
      "sourceType",
    ]);
  }
  const headers = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 8)).getValues()[0];
  if (!headers[7]) sheet.getRange(1, 8).setValue("sourceType");
  return sheet;
}

function extractSheetId(url) {
  const m = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!m) throw new Error("Invalid Sheets URL: " + url);
  return m[1];
}

function fmtDate(val) {
  if (!val) return "";
  if (val instanceof Date)
    return Utilities.formatDate(val, Session.getScriptTimeZone(), "yyyy-MM-dd");
  const text = String(val).trim();
  const slash = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slash) {
    const day = slash[1].padStart(2, "0");
    const month = slash[2].padStart(2, "0");
    return `${slash[3]}-${month}-${day}`;
  }
  return text;
}

function formatWeekday(dateStr) {
  if (!dateStr) return "";
  const date = new Date(dateStr + "T00:00:00");
  const days = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
  return days[date.getDay()] || "";
}

function logActivity(sourceName, rowNumber, status) {
  try {
    const ss = SpreadsheetApp.openById(CONFIG.CONFIG_SHEET_ID);
    let log = ss.getSheetByName("activity_log");
    if (!log) {
      log = ss.insertSheet("activity_log");
      log.appendRow(["ts", "source", "row", "status"]);
    }
    log.appendRow([new Date().toISOString(), sourceName, rowNumber, status]);
  } catch (_) { }
}

function respond(data) {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, data }),
  ).setMimeType(ContentService.MimeType.JSON);
}

function respondErr(msg, code = 400) {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: false, error: msg, code }),
  ).setMimeType(ContentService.MimeType.JSON);
}

function isAllowedEmail(email) {
  return CONFIG.ALLOWED_EMAILS.includes(
    String(email || "").trim().toLowerCase(),
  );
}

// Auto-generates and persists a signing secret on first use.
function getTokenSecret() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty("TOKEN_SECRET");
  if (!secret) {
    secret = Utilities.getUuid() + "-" + Utilities.getUuid();
    props.setProperty("TOKEN_SECRET", secret);
  }
  return secret;
}
