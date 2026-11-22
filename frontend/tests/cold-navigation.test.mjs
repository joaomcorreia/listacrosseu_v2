import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

function load(name, globals = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(`src/lib/${name}.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports, URL, Map, Set, Date, ...globals });
  return exports;
}

test('public resources coalesce concurrent and sequential requests, then expire', async () => {
  let now = 0, calls = 0;
  const { browserResource } = load('browser-resource', { window: {}, Date: { now: () => now } });
  const get = browserResource(async () => ++calls, 30);
  assert.deepEqual(await Promise.all([get(), get()]), [1, 1]);
  assert.equal(await get(), 1);
  now = 31;
  assert.equal(await get(), 2);
});

test('public resources do not cache failures or share server request data', async () => {
  let calls = 0;
  const { browserResource } = load('browser-resource', { window: {} });
  const get = browserResource(async () => { if (++calls === 1) throw Error('offline'); return calls; });
  await assert.rejects(get());
  assert.equal(await get(), 2);
  const server = load('browser-resource').browserResource(async () => ++calls);
  assert.equal(await server(), 3);
  assert.equal(await server(), 4);
});

test('server-rendered feedback paints without mounting a React subscriber', () => {
  const host = { hidden: true, toggleAttribute(name, value) { this[name] = value; } };
  const label = { hidden: true, className: '' };
  let timer;
  const nav = load('navigation-state', {
    location: { pathname: '/en/categories/restaurants', search: '' },
    document: { querySelector: selector => selector.includes('host') ? host : label },
    setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = undefined; },
  });
  const first = nav.beginNavigation();
  assert.equal(host.hidden, false);
  assert.equal(host['data-navigation-pending'], true);
  nav.completeNavigationAt('/en/categories/restaurants'); // late hydration of source route
  assert.equal(nav.navigationSnapshot(), first);
  timer();
  assert.equal(label.hidden, false);
  assert.equal(label.className, 'navigation-feedback-label');
  const second = nav.beginNavigation();
  nav.endNavigation(first);
  assert.equal(nav.navigationSnapshot(), second);
  nav.completeNavigationAt('/en/business');
  assert.equal(nav.navigationSnapshot(), null);
  assert.equal(host.hidden, true);
  assert.equal(label.hidden, true);
});
