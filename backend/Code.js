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
  CONFIG_SHEET_ID: "1MJprnskr0u6a_TMKtgwmOSmPEqDFkPL_w5wWWvGn6R0",
  ANNUAL_PLAN_SHEET_URL: "https://docs.google.com/spreadsheets/d/1ulG07x4swlX7tKmcTItIPSm7Anku6WvswFLbMpw1Cdw/edit?usp=sharing",
  ALLOWED_EMAILS: ["jantanath.pang@gmail.com", "jantanathb@gmail.com"],
  FRONTEND_URL: "https://plan-promote-vercel-demo.vercel.app",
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
const APP_VERSION = "2026-05-02-annual-plan-v1";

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
      features: ["validateSheet", "xlsxAutoConvert", "gasUrlFromVercelEnv", "annualPlan"],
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
      case "getAnnualPlan":
        return respond(getAnnualPlan());
      case "bootstrap":
        return respond(getBootstrap());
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
    const decoded = Utilities.newBlob(
      Utilities.base64Decode(token),
    ).getDataAsString();
    const [email, ts] = decoded.split("|");
    // token หมดอายุใน 24 ชั่วโมง
    if (Date.now() - parseInt(ts) > 86400000) return false;
    return isAllowedEmail(email);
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
  const email = String(info.email || "")
    .trim()
    .toLowerCase();

  if (!isAllowedEmail(email)) throw new Error("Email not allowed: " + email);

  const token = Utilities.base64Encode(`${email}|${Date.now()}`);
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
    const targetSheet = ss.getSheetByName(requestedSheetName) || ss.getSheets()[0];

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

    if (normalizedSourceType === SOURCE_TYPE_PROMOTE) {
      // sync ข้อมูลเข้า Firestore ครั้งแรก
      const tasks = readSheetTasks({
        id: srcId,
        name,
        url: sourceUrl,
        sheet: targetSheet.getName(),
        color: sourceColor,
        sourceType: normalizedSourceType,
      });
      batchWriteFirestore(tasks);
    }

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
    };
  } catch (ex) {
    throw new Error("เชื่อมต่อ Google Sheet ไม่ได้: " + ex.message);
  }
}

// ── VALIDATE SHEET ────────────────────────────────────────
// body/query: { url, sheet | sheetName }
function validateSheet({ url, sheet, sheetName }) {
  try {
    if (!url) throw new Error("Google Sheet URL required");

    const sourceFile = ensureGoogleSpreadsheet(extractSheetId(url));
    const sheetId = sourceFile.id;
    const ss = SpreadsheetApp.openById(sheetId);
    const requestedSheetName = sheetName || sheet || "Sheet1";
    const targetSheet = ss.getSheetByName(requestedSheetName);
    if (!targetSheet) throw new Error("Sheet tab not found: " + requestedSheetName);

    const rows = Math.max(0, targetSheet.getLastRow() - 1);
    return {
      ok: true,
      rows,
      sheet: targetSheet.getName(),
      url: sourceFile.url,
      converted: sourceFile.converted,
      originalUrl: sourceFile.converted ? url : "",
    };
  } catch (ex) {
    return {
      ok: false,
      rows: 0,
      sheet: sheetName || sheet || "Sheet1",
      error: "เข้า Google Sheet ไม่ได้: " + ex.message,
    };
  }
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

    // หา source จาก sheetId
    const src = getSources(SOURCE_TYPE_PROMOTE).find((s) => extractSheetId(s.url) === sheetId);
    if (!src) return;

    // อ่านข้อมูล row ที่เปลี่ยนจาก event source โดยตรง เพื่อลดเวลาเปิดไฟล์ซ้ำ
    const sheet = e.range.getSheet();
    if (sheet.getName() !== src.sheet) return;
    const { lastCol, col } = getCachedSheetColumns(sheet, [src.id, "edit"]);
    const vals = sheet.getRange(row, 1, 1, lastCol).getDisplayValues()[0];

    if (!cell(vals, col.DATE)) return; // row ว่าง
    if (!hasTaskDetail(vals, col)) {
      deleteFirestoreDoc(`tasks/${src.id}_${row}`);
      writeFirestore("meta/version", {
        version: Date.now().toString(),
        updatedAt: new Date().toISOString(),
        source: src.name,
      });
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
    writeFirestore("meta/version", {
      version: Date.now().toString(),
      updatedAt: new Date().toISOString(),
      source: src.name,
    });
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
  return getAllSources().filter((src) => src.sourceType === targetType);
}

function getAnnualSources() {
  return getSources(SOURCE_TYPE_ANNUAL);
}

// ── GET ALL TASKS ─────────────────────────────────────────
function getAllTasks() {
  const sources = getSources(SOURCE_TYPE_PROMOTE);
  return getAllTasksForSources(sources);
}

function getBootstrap() {
  const sources = getSources(SOURCE_TYPE_PROMOTE);
  const annualSources = getAnnualSources();
  const enrichedSources = [];
  const enrichedAnnualSources = [];
  const allTasks = [];

  sources.forEach((src) => {
    try {
      const result = readSheetTasksWithMeta(src);
      enrichedSources.push({
        ...src,
        ok: true,
        rows: result.rows,
        headers: result.headers,
      });
      allTasks.push(...result.tasks);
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

  annualSources.forEach((src) => {
    try {
      const result = readAnnualPlanSource(src);
      enrichedAnnualSources.push({
        ...src,
        ok: true,
        rows: result.rows.length,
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

  return {
    sources: enrichedSources,
    annualSources: enrichedAnnualSources,
    tasks: sortTasks(allTasks),
  };
}

function getAllTasksForSources(sources) {
  const allTasks = [];

  sources.forEach((src) => {
    try {
      const result = readSheetTasksWithMeta(src);
      allTasks.push(...result.tasks);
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
    updatedAt: new Date().toISOString(),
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
// body: { sourceId, rowNumber, status, token }
function updateStatus({ sourceId, rowNumber, status, token }) {
  if (!VALID_TASK_STATUS.includes(status)) throw new Error("Invalid status");

  const src = getSources(SOURCE_TYPE_PROMOTE).find((s) => s.id === String(sourceId));
  if (!src) throw new Error("Source not found");

  const ss = SpreadsheetApp.openById(extractSheetId(src.url));
  const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];
  const { lastCol, col } = getCachedSheetColumns(sheet, [src.id, "web"]);
  const rowValues = sheet.getRange(rowNumber, 1, 1, lastCol).getDisplayValues()[0];
  const prevStatus = normalizeTaskStatus(cell(rowValues, col.STATUS) || "ยังไม่เริ่ม");
  const nextRowValues = rowValues.slice();
  nextRowValues[col.STATUS] = status;
  const nextTask = buildTask(src, nextRowValues, rowNumber, col);
  const actor = resolveActorLabelFromToken(token);
  const updatedAt = new Date().toISOString();

  // เขียนลง Sheet
  sheet.getRange(rowNumber, col.STATUS + 1).setValue(status);

  // เขียนลง Firestore ทันที
  const taskId = `${sourceId}_${rowNumber}`;
  writeFirestore(
    `tasks/${taskId}`,
    {
      status,
      updatedAt,
      updatedVia: "webapp",
    },
    true,
  ); // merge = true

  if (prevStatus !== status) {
    appendActivityLog({
      task: nextTask,
      field: "status",
      fromStatus: prevStatus,
      toStatus: status,
      actor,
      updatedVia: "webapp",
    });
  }

  return { taskId, status, updatedAt };
}

function updatePublishStatus({ sourceId, rowNumber, status, token }) {
  if (!VALID_PUBLISH_STATUS.includes(status)) throw new Error("Invalid status");

  const src = getSources(SOURCE_TYPE_PROMOTE).find((s) => s.id === String(sourceId));
  if (!src) throw new Error("Source not found");

  const ss = SpreadsheetApp.openById(extractSheetId(src.url));
  const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];
  const { lastCol, col } = getCachedSheetColumns(sheet, [src.id, "web"]);
  const rowValues = sheet.getRange(rowNumber, 1, 1, lastCol).getDisplayValues()[0];
  const prevStatus = normalizePublishStatus(cell(rowValues, col.PUBLISH_STATUS) || "");
  const nextRowValues = rowValues.slice();
  nextRowValues[col.PUBLISH_STATUS] = status;
  const nextTask = buildTask(src, nextRowValues, rowNumber, col);
  const actor = resolveActorLabelFromToken(token);
  const updatedAt = new Date().toISOString();

  sheet.getRange(rowNumber, col.PUBLISH_STATUS + 1).setValue(status);

  const taskId = `${sourceId}_${rowNumber}`;
  writeFirestore(`tasks/${taskId}`, { publishStatus: status, updatedAt, updatedVia: "webapp" }, true);

  if (prevStatus !== status) {
    appendActivityLog({
      task: nextTask,
      field: "publishStatus",
      fromStatus: prevStatus,
      toStatus: status,
      actor,
      updatedVia: "webapp",
    });
  }

  return { taskId, publishStatus: status, updatedAt };
}

function getActivities(params) {
  const limit = Math.max(1, Math.min(500, Number(params.limit || 200)));
  return listFirestoreActivities(limit);
}

function getAnnualPlan() {
  const annualSources = getAnnualSources();
  if (annualSources.length) return getAnnualPlanForSources(annualSources);

  return getAnnualPlanForSources([{
    id: "annual-default",
    name: "ตารางแผนประจำปี",
    url: CONFIG.ANNUAL_PLAN_SHEET_URL,
    sheet: "",
    color: "#888888",
    sourceType: SOURCE_TYPE_ANNUAL,
  }]);
}

function getAnnualPlanForSources(sources) {
  const plans = sources.map(readAnnualPlanSource);
  const headers = plans.reduce(
    (selected, plan) => (plan.headers.length > selected.length ? plan.headers : selected),
    [],
  );
  const rows = [];

  plans.forEach((plan) => {
    const width = Math.max(headers.length, plan.headers.length);
    plan.rows.forEach((row) => {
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
    updatedAt: new Date().toISOString(),
  };
}

function readAnnualPlanSource(src) {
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

  const values = sheet.getRange(1, 1, lastRow, lastColumn).getDisplayValues();
  const headers = values[0].map((header, index) =>
    String(header || "").trim() || `Column ${index + 1}`,
  );
  const rows = values
    .slice(1)
    .map((row, index) => ({
      rowNumber: index + 2,
      cells: row.map((cellValue) => String(cellValue || "")),
    }))
    .filter((row) => row.cells.some((cellValue) => String(cellValue || "").trim()));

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
        sourceType: normalizeSourceType(rows[i][7]),
      };
      const nextSourceType = sourceType ? normalizeSourceType(sourceType) : previousSource.sourceType;
      if (name) cfg.getRange(r, 2).setValue(name);
      if (url) cfg.getRange(r, 3).setValue(url);
      if (sheet) cfg.getRange(r, 4).setValue(sheet);
      if (color) cfg.getRange(r, 5).setValue(color);
      cfg.getRange(r, 8).setValue(nextSourceType);

      const nextSource = {
        ...previousSource,
        name: name || previousSource.name,
        url: url || previousSource.url,
        sheet: sheet || previousSource.sheet,
        color: color || previousSource.color,
        sourceType: nextSourceType,
      };

      if (previousSource.sourceType !== nextSourceType) {
        if (nextSourceType === SOURCE_TYPE_ANNUAL) {
          deleteFirestoreByPrefix(`tasks/${id}_`);
          deleteFirestoreActivitiesBySource(id);
        } else {
          batchWriteFirestore(readSheetTasks(nextSource));
        }
      }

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
    // ลบ tasks ของ source นี้จาก Firestore
    deleteFirestoreByPrefix(`tasks/${id}_`);
    deleteFirestoreActivitiesBySource(id);
  }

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

// ── FIRESTORE HELPERS ─────────────────────────────────────
function getFirestoreToken() {
  return ScriptApp.getOAuthToken();
}

function firestoreUrl(path) {
  return `https://firestore.googleapis.com/v1/projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/${path}`;
}

function writeFirestore(path, data, merge = false) {
  const fields = {};
  Object.entries(data).forEach(([k, v]) => {
    if (typeof v === "string") fields[k] = { stringValue: v };
    else if (typeof v === "number") fields[k] = { integerValue: v };
    else if (typeof v === "boolean") fields[k] = { booleanValue: v };
    else fields[k] = { stringValue: String(v) };
  });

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
  // แบ่งเป็น batch ละ 500 (Firestore limit)
  const batches = [];
  for (let i = 0; i < tasks.length; i += 500) {
    batches.push(tasks.slice(i, i + 500));
  }

  batches.forEach((batch) => {
    const writes = batch.map((task) => {
      const fields = {};
      Object.entries(task).forEach(([k, v]) => {
        fields[k] =
          typeof v === "number"
            ? { integerValue: v }
            : { stringValue: String(v) };
      });
      return {
        update: {
          name: `projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents/tasks/${task.id}`,
          fields,
        },
      };
    });

    UrlFetchApp.fetch(
      `https://firestore.googleapis.com/v1/projects/${CONFIG.FIRESTORE_PROJECT_ID}/databases/(default)/documents:commit`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + getFirestoreToken(),
          "Content-Type": "application/json",
        },
        payload: JSON.stringify({ writes }),
        muteHttpExceptions: true,
      },
    );
  });
}

function deleteFirestoreByPrefix(prefix) {
  // list แล้วลบทีละตัว (Firestore ไม่มี bulk delete)
  const url = firestoreUrl("tasks") + `?pageSize=300`;
  const res = JSON.parse(
    UrlFetchApp.fetch(url, {
      headers: { Authorization: "Bearer " + getFirestoreToken() },
      muteHttpExceptions: true,
    }).getContentText(),
  );

  (res.documents || [])
    .filter((doc) => doc.name.includes(prefix))
    .forEach((doc) => {
      UrlFetchApp.fetch(`https://firestore.googleapis.com/v1/${doc.name}`, {
        method: "DELETE",
        headers: { Authorization: "Bearer " + getFirestoreToken() },
        muteHttpExceptions: true,
      });
    });
}

function deleteFirestoreActivitiesBySource(sourceId) {
  queryActivitiesBySource(sourceId, 500).forEach((activity) => {
    if (activity.id) deleteFirestoreDoc(`activities/${activity.id}`);
  });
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
  const detail = [type, mv, date ? "OA: " + date : ""]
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
    String(email || "")
      .trim()
      .toLowerCase(),
  );
}
