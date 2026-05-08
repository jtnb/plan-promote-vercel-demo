// ============================================================
// File: frontend/src/lib/api.js
// ============================================================

import { assertConfig, config } from './config.js';
const GAS_URL = config.GAS_URL;
const DEFAULT_REQUEST_TIMEOUT_MS = 75000;

// ── TOKEN MANAGEMENT ──────────────────────────────────────
let _token = localStorage.getItem('gas_token') || '';

export function setToken(token) {
  _token = token;
  localStorage.setItem('gas_token', token);
}

export function clearToken() {
  _token = '';
  localStorage.removeItem('gas_token');
}

export function hasToken() {
  return !!_token;
}

// ── BASE FETCH ────────────────────────────────────────────
async function gasGet(action, params = {}) {
  assertConfig();
  const url = new URL(GAS_URL, window.location.origin);
  url.searchParams.set('action', action);
  url.searchParams.set('token', _token);
  appendSearchParams(url, params);

  const json = await fetchJson(url.toString());
  if (!json.ok) throw new Error(json.error || 'API error');
  return json.data;
}

async function gasPost(action, body = {}) {
  assertConfig();
  const json = await fetchJson(GAS_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body:    JSON.stringify({ action, token: _token, ...body }),
  });
  if (!json.ok) throw new Error(json.error || 'API error');
  return json.data;
}

async function fetchJson(url, options = {}, { timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = {}) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const fetchOptions = { ...(options || {}) };
  let timeoutId = null;
  if (controller) {
    fetchOptions.signal = controller.signal;
    const setTimer = typeof window !== 'undefined' ? window.setTimeout.bind(window) : setTimeout;
    timeoutId = setTimer(() => controller.abort(), timeoutMs);
  }

  let res;
  try {
    res = await fetch(url, fetchOptions);
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('คำขอใช้เวลานานเกินไป กรุณาตรวจสอบอินเทอร์เน็ตหรือทดลองใหม่อีกครั้ง');
    }
    throw new Error(
      err instanceof TypeError
        ? 'เชื่อมต่อ Apps Script ไม่ได้ กรุณาเช็ค URL deploy, สิทธิ์ Web App หรือ browser block/CORS'
        : err.message
    );
  } finally {
    if (timeoutId) {
      const clearTimer = typeof window !== 'undefined' ? window.clearTimeout.bind(window) : clearTimeout;
      clearTimer(timeoutId);
    }
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    const msg = res.ok
      ? 'API response ไม่ใช่ JSON'
      : `API request failed (${res.status})${text ? ': ' + text.slice(0, 160) : ''}`;
    throw new Error(msg);
  }
}

function appendSearchParams(url, params = {}) {
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    url.searchParams.set(key, String(value));
  });
}

// ── AUTH ──────────────────────────────────────────────────
// แลก Google ID Token เป็น GAS token
export async function exchangeToken(googleIdToken) {
  assertConfig();
  const json = await fetchJson(GAS_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body:    JSON.stringify({ action: 'exchangeToken', googleIdToken }),
  });
  if (!json.ok) throw new Error(json.error || 'Login API rejected token');
  setToken(json.data.token);
  return json.data;
}

// ── API FUNCTIONS ─────────────────────────────────────────
export const api = {
  bootstrap:        ()                          => gasGet('bootstrap'),
  getPromoteBootstrap: (fresh = false)           => gasGet('getPromoteBootstrap', fresh ? { _ts: Date.now() } : {}),
  getSources:       ()                          => gasGet('getSources'),
  getAnnualSources: ()                          => gasGet('getAnnualSources'),
  getAllTasks:       ()                          => gasGet('getAllTasks'),
  getActivities:    (limit = 200)              => gasGet('getActivities',    { limit }),
  getAnnualPlanVersion: ()                      => gasGet('getAnnualPlanVersion', { _ts: Date.now() }),
  getAnnualPlan:     (fresh = false, filters = {}) => gasGet('getAnnualPlan', { ...(fresh ? { _ts: Date.now() } : {}), ...filters }),
  connectSheet:     (name, url, sheet, color, sourceType = 'promote') => gasPost('connectSheet', { name, url, sheet, color, sourceType }),
  disconnectSheet:  (id)                        => gasPost('disconnectSheet', { id }),
  editSource:       (id, name, url, sheet, color, sourceType) => gasPost('editSource', { id, name, url, sheet, color, sourceType }),
  syncSourceTasks:  (id, options = {})          => gasPost('syncSourceTasks', { id, ...options }),
  pingSource:       (id)                        => gasPost('pingSource',      { id }),
  validateSheet:    (url, sheet, sourceType)    => gasGet('validateSheet',     { url, sheet, sourceType }),
  updateStatus:        (sourceId, rowNumber, status, prevStatus) => gasPost('updateStatus',        { sourceId, rowNumber, status, ...(prevStatus !== undefined ? { prevStatus } : {}) }),
  updatePublishStatus: (sourceId, rowNumber, status, prevStatus) => gasPost('updatePublishStatus', { sourceId, rowNumber, status, ...(prevStatus !== undefined ? { prevStatus } : {}) }),
};
