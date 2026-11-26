import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const compiled = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/microsite-page-order.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: compiled.exports });
const { MICROSITE_PAGE_REGISTRY, MICROSITE_SYSTEM_PAGE_ORDER, normalizeMicrositePageOrder, moveMicrositePage, resolvePublicMicrositePageIds } = compiled.exports;

test('normalization fixes Home first, removes duplicates, and appends newly registered pages', () => {
  const result = normalizeMicrositePageOrder(['services', 'products', 'services', 'future_page', 'business']);
  assert.equal(result[0], 'business');
  assert.equal(new Set(result).size, result.length);
  assert.deepEqual(Array.from(result), ['business', 'services', 'products', 'future_page', ...MICROSITE_SYSTEM_PAGE_ORDER.filter(id => !['business', 'services', 'products'].includes(id))]);
});

test('accessible ordering controls cannot move Business/Home from first place', () => {
  const order = normalizeMicrositePageOrder(['business', 'about', 'services']);
  assert.deepEqual(Array.from(moveMicrositePage(order, 'about', 1)), ['business', 'services', 'about', ...order.slice(3)]);
  assert.deepEqual(Array.from(moveMicrositePage(order, 'business', 1)), Array.from(order));
});

test('one registry drives the built-in order and includes the owner-managed catalog pages', () => {
  assert.deepEqual(Array.from(MICROSITE_SYSTEM_PAGE_ORDER), Array.from(MICROSITE_PAGE_REGISTRY, page => page.id));
  assert.ok(MICROSITE_PAGE_REGISTRY.some(page => page.id === 'products'));
  assert.ok(MICROSITE_PAGE_REGISTRY.some(page => page.id === 'services'));
});

test('public navigation follows order and skips unavailable, disabled, empty, and draft-only pages', () => {
  const result = resolvePublicMicrositePageIds({
    pageOrder: ['business', 'videos', 'products', 'about', 'services'],
    globalAvailability: { videos: true, products: true, about: true, services: false },
    sectionEnabled: { videos: true, products: true, about: false, services: true },
    contentAvailable: {
      videos: false, // Existing videos are only in the owner draft.
      products: true,
      about: true,
      services: true,
    },
  });
  assert.deepEqual(Array.from(result), ['business', 'products']);
});

test('published non-empty pages share the same order for desktop, mobile, and previous/next navigation', () => {
  const resolved = resolvePublicMicrositePageIds({
    pageOrder: ['business', 'services', 'products', 'videos'],
    contentAvailable: { services: true, products: true, videos: true },
  });
  assert.deepEqual(Array.from(resolved), ['business', 'services', 'products', 'videos']);
});
