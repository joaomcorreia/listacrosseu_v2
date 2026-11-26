import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const compiled = { exports: {} };
const compile = (file) => {
  const compiledFile = { exports: {} };
  vm.runInNewContext(ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, { exports: compiledFile.exports, require: () => ({ MICROSITE_PAGE_REGISTRY: compile('src/lib/microsite-page-order.ts').MICROSITE_PAGE_REGISTRY }) });
  return compiledFile.exports;
};
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/owner-microsite-navigation.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: compiled.exports, require: () => ({ MICROSITE_PAGE_REGISTRY: compile('src/lib/microsite-page-order.ts').MICROSITE_PAGE_REGISTRY }) });

const { OWNER_MICROSITE_SECTIONS, resolveOwnerMicroSiteSection } = compiled.exports;

test('owner sidebar exposes the supported free MicroSite sections in editor order', () => {
  assert.deepEqual(Array.from(OWNER_MICROSITE_SECTIONS, (section) => section.id), [
    'business', 'about', 'what_we_do', 'why_choose', 'products', 'services', 'photos', 'videos', 'hours', 'faq', 'contact',
  ]);
});

test('invalid section navigation safely falls back to Business details', () => {
  assert.equal(resolveOwnerMicroSiteSection('opening_hours'), 'hours');
  assert.equal(resolveOwnerMicroSiteSection('products'), 'products');
  assert.equal(resolveOwnerMicroSiteSection('services'), 'services');
  assert.equal(resolveOwnerMicroSiteSection('faq'), 'faq');
  assert.equal(resolveOwnerMicroSiteSection('unknown'), 'business');
  assert.equal(resolveOwnerMicroSiteSection(null), 'business');
});
