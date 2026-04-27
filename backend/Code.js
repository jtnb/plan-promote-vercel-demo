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
  ALLOWED_EMAILS: ["jantanath.pang@gmail.com", "jantanathb@gmail.com"],
  FRONTEND_URL: "https://plan-promote-vercel-demo.vercel.app",
  FIREBASE_API_KEY: "AIzaSyA3i8POV_TVrD9UfRul8g5R5VJwHbZn0d0",
};

// Column index ใน source sheets (0-based)
const COL = {
  DATE: 0,
  DAY: 1,
  ORDER: 2,
  TIME: 3,
  TYPE: 4,
  SIZE: 5,
  DETAIL: 6,
  CHANNEL: 7,
  OWNER: 8,
  DEADLINE: 9,
  STATUS: 10,
  NOTE: 11,
};

const VALID_STATUS = ["เสร็จแล้ว", "กำลังทำ", "รอดำเนินการ", "เกินกำหนด"];
const APP_VERSION = "2026-04-27-xlsx-convert-v2";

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
      features: ["validateSheet", "xlsxAutoConvert", "gasUrlFromVercelEnv"],
    });
  }

  if (!verifyToken(token)) return respondErr("Unauthorized", 401);

  try {
    switch (action) {
      case "getSources":
        return respond(getSources());
      case "getAllTasks":
        return respond(getAllTasks());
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
// body: { name, url, sheet | sheetName, color, token }
function connectSheet({ name, url, sheet, sheetName, color }) {
  try {
    if (!name || !url) throw new Error("name and url required");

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
    ]);

    // sync ข้อมูลเข้า Firestore ครั้งแรก
    const tasks = readSheetTasks({
      id: srcId,
      name,
      url: sourceUrl,
      sheet: targetSheet.getName(),
      color: sourceColor,
    });
    batchWriteFirestore(tasks);

    return {
      id: srcId,
      name,
      url: sourceUrl,
      sheet: targetSheet.getName(),
      color: sourceColor,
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

// ── ON SHEET EDIT ─────────────────────────────────────────
// รันอัตโนมัติทุกครั้งที่มีการแก้ไขใน Sheet ที่ Connect แล้ว
// ลูกค้าไม่รู้ว่ามีฟังก์ชันนี้อยู่
function onSheetEdit(e) {
  try {
    const sheetId = e.source.getId();
    const row = e.range.getRow();
    const col = e.range.getColumn();

    // ข้าม header row
    if (row <= 1) return;

    // หา source จาก sheetId
    const src = getSources().find((s) => extractSheetId(s.url) === sheetId);
    if (!src) return;

    // อ่านข้อมูล row ที่เปลี่ยน
    const ss = SpreadsheetApp.openById(sheetId);
    const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];
    const vals = sheet.getRange(row, 1, 1, 12).getValues()[0];

    if (!vals[COL.DATE]) return; // row ว่าง

    const task = buildTask(src, vals, row);

    // เขียนลง Firestore เฉพาะ row ที่เปลี่ยน
    writeFirestore(`tasks/${src.id}_${row}`, task);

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
function getSources() {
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
    }));
}

// ── GET ALL TASKS ─────────────────────────────────────────
function getAllTasks() {
  const sources = getSources();
  return getAllTasksForSources(sources);
}

function getBootstrap() {
  const sources = getSources();
  const enrichedSources = [];
  const allTasks = [];

  sources.forEach((src) => {
    try {
      const result = readSheetTasksWithMeta(src);
      enrichedSources.push({
        ...src,
        ok: true,
        rows: result.rows,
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

  return {
    sources: enrichedSources,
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
  const rows = sheet.getDataRange().getValues().slice(1);
  return {
    rows: Math.max(0, sheet.getLastRow() - 1),
    tasks: rows
      .filter((r) => r[COL.DATE])
      .map((r, i) => buildTask(src, r, i + 2)),
  };
}

function buildTask(src, r, rowNumber) {
  return {
    id: `${src.id}_${rowNumber}`,
    sourceId: src.id,
    sourceName: src.name,
    sourceColor: src.color,
    rowNumber,
    date: fmtDate(r[COL.DATE]),
    day: r[COL.DAY] || "",
    order: r[COL.ORDER] || 0,
    time: r[COL.TIME] || "",
    type: r[COL.TYPE] || "",
    size: r[COL.SIZE] || "",
    detail: r[COL.DETAIL] || "",
    channel: r[COL.CHANNEL] || "",
    owner: r[COL.OWNER] || "",
    deadline: fmtDate(r[COL.DEADLINE]),
    status: r[COL.STATUS] || "รอดำเนินการ",
    note: r[COL.NOTE] || "",
    updatedAt: new Date().toISOString(),
  };
}

// ── UPDATE STATUS ─────────────────────────────────────────
// body: { sourceId, rowNumber, status, token }
function updateStatus({ sourceId, rowNumber, status }) {
  if (!VALID_STATUS.includes(status)) throw new Error("Invalid status");

  const src = getSources().find((s) => s.id === String(sourceId));
  if (!src) throw new Error("Source not found");

  const ss = SpreadsheetApp.openById(extractSheetId(src.url));
  const sheet = ss.getSheetByName(src.sheet) || ss.getSheets()[0];

  // เขียนลง Sheet
  sheet.getRange(rowNumber, COL.STATUS + 1).setValue(status);

  // เขียนลง Firestore ทันที
  const taskId = `${sourceId}_${rowNumber}`;
  writeFirestore(
    `tasks/${taskId}`,
    {
      status,
      updatedAt: new Date().toISOString(),
      updatedVia: "webapp",
    },
    true,
  ); // merge = true

  // bump version
  writeFirestore("meta/version", {
    version: Date.now().toString(),
    updatedAt: new Date().toISOString(),
  });

  logActivity(src.name, rowNumber, status);
  return { taskId, status, updatedAt: new Date().toISOString() };
}

// ── EDIT SOURCE ───────────────────────────────────────────
function editSource({ id, name, url, sheet, color }) {
  const cfg = getConfigSheet();
  const rows = cfg.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      const r = i + 1;
      if (name) cfg.getRange(r, 2).setValue(name);
      if (url) cfg.getRange(r, 3).setValue(url);
      if (sheet) cfg.getRange(r, 4).setValue(sheet);
      if (color) cfg.getRange(r, 5).setValue(color);
      return { id, name, url, sheet, color };
    }
  }
  throw new Error("Source not found: " + id);
}

// ── DISCONNECT SHEET ──────────────────────────────────────
function disconnectSheet({ id }) {
  const sources = getSources();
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

  // ลบ tasks ของ source นี้จาก Firestore
  deleteFirestoreByPrefix(`tasks/${id}_`);

  return { deleted: id };
}

// ── PING SOURCE ───────────────────────────────────────────
function pingSource({ id }) {
  const src = getSources().find((s) => s.id === String(id));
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
    ]);
  }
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
  return String(val);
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
