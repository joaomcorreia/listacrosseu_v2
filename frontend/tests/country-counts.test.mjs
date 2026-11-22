import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

test('country totals read fresh data while stable geographic indexes retain caching', async () => {
  const exports = {}, calls = [];
  let count = 25;
  vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/geographic-index.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports, URLSearchParams, require: () => ({ INTERNAL_BACKEND_URL: 'http://backend' }),
    fetch: async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => [{ business_count: count }] }; },
  });
  assert.equal((await exports.fetchPublicCountries('en'))[0].business_count, 25);
  count += 50;
  assert.equal((await exports.fetchPublicCountries('en'))[0].business_count, 75);
  assert.equal(calls.length, 2);
  for (const call of calls) { assert.equal(call.options.cache, 'no-store'); assert.equal(call.options.next, undefined); }
  await exports.fetchPublicCities('en');
  assert.equal(calls[2].options.next.revalidate, 900);
});
