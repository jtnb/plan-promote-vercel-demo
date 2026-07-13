import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const appJs = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');

function getFunctionBody(name) {
  const start = appJs.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} should exist`);
  const openBrace = appJs.indexOf('{', start);
  let depth = 0;

  for (let index = openBrace; index < appJs.length; index += 1) {
    if (appJs[index] === '{') depth += 1;
    if (appJs[index] === '}') depth -= 1;
    if (depth === 0) return appJs.slice(openBrace + 1, index);
  }

  assert.fail(`${name} should have a closing brace`);
}

function makeLocalStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
  };
}

function loadFunction(name, dependencies) {
  const dependencyNames = Object.keys(dependencies);
  const factory = new Function(
    ...dependencyNames,
    `return function ${name}() {${getFunctionBody(name)}};`,
  );
  return factory(...Object.values(dependencies));
}

test('logout retains dashboard activity values while clearing session data', () => {
  const clearSessionData = getFunctionBody('clearSessionData');

  assert.match(clearSessionData, /persistActivityOnlyCache\(\)/);
  assert.doesNotMatch(clearSessionData, /localStorage\.removeItem\(CACHE_STORAGE_KEY\)/);
  assert.doesNotMatch(clearSessionData, /state\.(latestActivities|pendingActivities)\s*=\s*\[\]/);
  assert.match(clearSessionData, /state\.(sources|tasks)\s*=\s*\[\]/);
});

test('logout cache contains activities but excludes workspace and user data', () => {
  const latestActivity = { id: 'latest-1', detail: 'updated' };
  const pendingActivity = { id: 'pending-1', detail: 'pending' };
  const localStorage = makeLocalStorage({
    pp_cache: JSON.stringify({
      sources: [{ id: 'source-1' }],
      tasks: [{ id: 'task-1' }],
      user: { email: 'user@example.com' },
    }),
  });
  const persistActivityOnlyCache = loadFunction('persistActivityOnlyCache', {
    state: {
      latestActivities: [latestActivity],
      pendingActivities: [pendingActivity],
    },
    localStorage,
    CACHE_STORAGE_KEY: 'pp_cache',
    CACHE_SCHEMA_VERSION: 'pp-cache-v3',
  });

  persistActivityOnlyCache();
  const retained = JSON.parse(localStorage.getItem('pp_cache'));

  assert.deepEqual(retained.latestActivities, [latestActivity]);
  assert.deepEqual(retained.pendingActivities, [pendingActivity]);
  assert.deepEqual(Object.keys(retained).sort(), ['at', 'latestActivities', 'pendingActivities', 'version']);
});

test('logout after a reload retains activities already stored in cache', () => {
  const cachedActivity = { id: 'cached-1', detail: 'cached update' };
  const localStorage = makeLocalStorage({
    pp_cache: JSON.stringify({
      sources: [{ id: 'source-1' }],
      latestActivities: [cachedActivity],
      pendingActivities: [],
    }),
  });
  const persistActivityOnlyCache = loadFunction('persistActivityOnlyCache', {
    state: { latestActivities: [], pendingActivities: [] },
    localStorage,
    CACHE_STORAGE_KEY: 'pp_cache',
    CACHE_SCHEMA_VERSION: 'pp-cache-v3',
  });

  persistActivityOnlyCache();

  assert.deepEqual(JSON.parse(localStorage.getItem('pp_cache')).latestActivities, [cachedActivity]);
});

test('activity-only cache is restored before empty workspace cache returns', () => {
  const cachedActivity = { id: 'cached-1', detail: 'cached update' };
  const state = { latestActivities: [], pendingActivities: [] };
  const localStorage = makeLocalStorage({
    pp_cache: JSON.stringify({ latestActivities: [cachedActivity], pendingActivities: [] }),
  });
  const restoreCachedAppState = loadFunction('restoreCachedAppState', {
    localStorage,
    state,
    CACHE_STORAGE_KEY: 'pp_cache',
    normalizeTasks: tasks => tasks || [],
  });

  assert.equal(restoreCachedAppState(), false);
  assert.deepEqual(state.latestActivities, [cachedActivity]);
});
