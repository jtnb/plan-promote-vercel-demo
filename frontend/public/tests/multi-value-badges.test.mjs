import { test } from 'node:test';
import assert from 'node:assert/strict';

import { splitDropdownValues } from '../src/lib/multi-value.js';
import { publishOwnerBadges } from '../src/components/table.js';
import { getFilteredTasks, state } from '../src/lib/store.js';

test('splits Google Sheets multi-select dropdown values', () => {
  assert.deepEqual(splitDropdownValues('ดิว, บี'), ['ดิว', 'บี']);
  assert.deepEqual(splitDropdownValues(' ดิว\nบี， ซอฟ '), ['ดิว', 'บี', 'ซอฟ']);
  assert.deepEqual(splitDropdownValues('ดิว, ดิว, บี'), ['ดิว', 'บี']);
});

test('renders each publish owner dropdown value as its own badge', () => {
  const html = publishOwnerBadges('ดิว, บี');

  assert.match(html, /class="badge-list"/);
  assert.equal((html.match(/class="owner-badge"/g) || []).length, 2);
  assert.match(html, />ดิว<\/span>/);
  assert.match(html, />บี<\/span>/);
  assert.doesNotMatch(html, />ดิว, บี<\/span>/);
});

test('filters a row by each individual multi-select dropdown value', () => {
  const previousTasks = state.tasks;
  const previousFilters = state.filters;
  state.tasks = [{
    sourceId: 'source-1',
    type: 'KV, AD',
    channel: 'TikTok, YouTube',
    owner: 'ดิว, บี',
    publishOwner: 'ดิว, บี',
    date: '2026-07-13',
    status: 'กำลังทำ',
  }];

  state.filters = {
    src: 'all',
    status: '',
    type: 'AD',
    channel: 'YouTube',
    owner: 'บี',
    dateFrom: '',
    dateTo: '',
    q: '',
    columnSets: { publishOwner: ['ดิว'] },
  };

  try {
    assert.equal(getFilteredTasks().length, 1);
    state.filters.columnSets.publishOwner = ['ซอฟ'];
    assert.equal(getFilteredTasks().length, 0);
  } finally {
    state.tasks = previousTasks;
    state.filters = previousFilters;
  }
});
