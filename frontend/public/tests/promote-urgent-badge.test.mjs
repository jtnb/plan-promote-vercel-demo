import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const styleCss = readFileSync(new URL('../style.css', import.meta.url), 'utf8');

function getRuleBlock(selector) {
  const escapedSelector = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = styleCss.match(new RegExp(`${escapedSelector}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `${selector} rule should exist`);
  return match[1];
}

test('promote table urgent badge blinks', () => {
  const urgentBadgeRule = getRuleBlock('#page-table .urgent-badge');

  assert.match(
    urgentBadgeRule,
    /animation:\s*tableUrgentBadgeBlink\s+[\d.]+s\s+ease-in-out\s+infinite/,
  );
  assert.match(styleCss, /@keyframes\s+tableUrgentBadgeBlink\s*\{/);
  assert.match(
    styleCss,
    /@keyframes\s+tableUrgentBadgeBlink\s*\{[\s\S]*50%\s*\{\s*opacity:\s*\.[0-9]+;\s*\}/,
  );
});
