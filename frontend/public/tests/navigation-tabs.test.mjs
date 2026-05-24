import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

function getTopNavMarkup() {
  const match = html.match(/<nav class="nav">([\s\S]*?)<\/nav>/);
  assert.ok(match, 'top navigation should exist');
  return match[1];
}

test('top navigation shows promote and annual tables as separate tabs', () => {
  const nav = getTopNavMarkup();

  assert.doesNotMatch(nav, /id="tableNavDropdown"|id="tableNavMenu"|data-table-nav-toggle|nav-caret/);
  assert.match(
    nav,
    /<button[^>]*data-page="table"[^>]*data-table-mode="promote"[^>]*>\s*ตารางโปรโมตเพลง\s*<\/button>\s*<button[^>]*data-page="table"[^>]*data-table-mode="annual"[^>]*>\s*ตารางแผนประจำปี\s*<\/button>/,
  );
});

test('table mode navigation activates the matching top-level tab', () => {
  assert.match(appJs, /btn\.dataset\.page === 'table' && btn\.dataset\.tableMode/);
  assert.match(appJs, /data-page="table"\]\[data-table-mode="\$\{mode\}"\]/);
  assert.match(appJs, /active && \(!isTopTableNav \|\| state\.page === 'table'\)/);
});
