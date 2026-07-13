import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appJs = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
const dashboardJs = readFileSync(new URL('../src/components/dashboard.js', import.meta.url), 'utf8');

test('annual song summary appears before per-song promotion progress', () => {
  const summaryIndex = html.indexOf('id="annualSongTitle"');
  const progressIndex = html.indexOf('ความคืบหน้าแต่ละเพลง');

  assert.ok(summaryIndex >= 0, 'annual song summary should exist on the dashboard');
  assert.ok(progressIndex >= 0, 'per-song progress section should exist');
  assert.ok(summaryIndex < progressIndex, 'annual song summary should precede per-song progress');
  assert.match(html, />เพลง<[\s\S]*>ศิลปิน<[\s\S]*>สถานะเพลง</);
  assert.match(html, /id="annualSongMonth"/);
  assert.match(html, /id="annualSongMonth"[\s\S]*class="annual-song-year"[\s\S]*id="annualSongYear"/);
  assert.doesNotMatch(html, /id="annualSongCount"/);
});

test('dashboard summary uses the current calendar month and year', () => {
  assert.match(appJs, /function getDashboardAnnualPeriod\(now = new Date\(\)\)/);
  assert.match(appJs, /monthName: ANNUAL_MONTH_NAMES\[monthIndex\]/);
  assert.match(appJs, /getDashboardAnnualColumnIndex\(headers, 'song'\)/);
  assert.match(appJs, /getDashboardAnnualColumnIndex\(headers, 'artist'\)/);
  assert.match(appJs, /getDashboardAnnualColumnIndex\(headers, 'status'\)/);
  assert.match(appJs, /activeMonthName !== monthName/);
  assert.match(appJs, /activeYear !== year/);
  assert.match(appJs, /api\.getAnnualPlan\(false, \{ year: period\.year, month: period\.monthName \}\)/);
  assert.doesNotMatch(appJs, /DASH_ANNUAL_ITEM_LIMIT|items\.slice\(/);
  assert.match(appJs, /total: items\.length,\s*items,/);
  assert.match(appJs, /song\.toLowerCase\(\).*artist\.toLowerCase\(\).*status\.toLowerCase\(\)/);
});

test('annual summary supports loading, source-empty, error, and ready states', () => {
  assert.match(dashboardJs, /mode === 'loading'/);
  assert.match(dashboardJs, /mode === 'no-source'/);
  assert.match(dashboardJs, /mode === 'error'/);
  assert.match(dashboardJs, /replaceChildren\(list, items\.map\(createAnnualSongRow\)\)/);
  assert.match(html, /id="annualSongViewAll"/);
});
