// Shared HTML/CSS escaping helpers for template-rendered UI.
const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => HTML_ESCAPES[char]);
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

export function escapeHtmlWithBreaks(value) {
  return escapeHtml(value).replace(/\n/g, '<br>');
}

export function safeCssColor(value, fallback = '#888888') {
  const color = String(value || '').trim();
  if (/^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(color)) return color;
  if (/^var\(--[A-Za-z0-9_-]+\)$/.test(color)) return color;
  return fallback;
}

export function safeHexColor(value, fallback = '#888888') {
  const color = String(value || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : fallback;
}
