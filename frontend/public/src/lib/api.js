// ============================================================
// File: frontend/src/lib/api.js
// ============================================================

import { config } from './config.js';
const GAS_URL = config.GAS_URL;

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
  const url = new URL(GAS_URL);
  url.searchParams.set('action', action);
  url.searchParams.set('token', _token);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res  = await fetch(url.toString());
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'API error');
  return json.data;
}

async function gasPost(action, body = {}) {
  const res  = await fetch(GAS_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ action, token: _token, ...body }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'API error');
  return json.data;
}

// ── AUTH ──────────────────────────────────────────────────
// แลก Google ID Token เป็น GAS token
export async function exchangeToken(googleIdToken) {
  const res  = await fetch(GAS_URL, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ action: 'exchangeToken', googleIdToken }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  setToken(json.data.token);
  return json.data;
}

// ── API FUNCTIONS ─────────────────────────────────────────
export const api = {
  getSources:       ()                          => gasGet('getSources'),
  getAllTasks:       ()                          => gasGet('getAllTasks'),
  connectSheet:     (name, url, sheet, color)   => gasPost('connectSheet',    { name, url, sheet, color }),
  disconnectSheet:  (id)                        => gasPost('disconnectSheet', { id }),
  editSource:       (id, name, url, sheet, color) => gasPost('editSource',   { id, name, url, sheet, color }),
  pingSource:       (id)                        => gasPost('pingSource',      { id }),
  updateStatus:     (sourceId, rowNumber, status) => gasPost('updateStatus', { sourceId, rowNumber, status }),
};
