import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const nativeRequire = createRequire(import.meta.url);

function load(filename) {
  const sourcePath = /\.tsx?$/.test(filename) ? filename : `${filename}.ts`;
  const moduleRecord = { exports: {} };
  const source = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const localRequire = (name) => {
    if (name.startsWith('@/')) return load(resolve('src', name.slice(2)));
    if (name.startsWith('.')) return load(resolve(dirname(sourcePath), name));
    return nativeRequire(name);
  };

  vm.runInThisContext(`(function(require,module,exports){${source}\n})`)(localRequire, moduleRecord, moduleRecord.exports);
  return moduleRecord.exports;
}

const { SUPPORTED_LANGS } = load(resolve('src/lib/lang.ts'));
const { localizedPath } = load(resolve('src/lib/localized-routes.ts'));
const { localizeFinalCtaHref } = load(resolve('src/components/sections/FinalCtaSection.tsx'));

test('homepage CTA routes localize for every supported language', () => {
  const routes = ['about', 'categories', 'countries'];

  for (const lang of SUPPORTED_LANGS) {
    for (const route of routes) {
      const input = `/${route}`;
      assert.equal(localizeFinalCtaHref(input, lang), localizedPath(lang, route));
    }
  }
});

test('localized CTA aliases switch to the active locale and preserve query and fragment', () => {
  assert.equal(
    localizeFinalCtaHref('/pt/sobre?source=home#contact', 'fr'),
    `${localizedPath('fr', 'about')}?source=home#contact`,
  );
  assert.equal(localizeFinalCtaHref('/en/categories?sort=popular', 'nl'), `${localizedPath('nl', 'categories')}?sort=popular`);
});

test('non-public CTA URLs remain unchanged', () => {
  for (const href of ['https://example.test/about', '//example.test/about', '#contact', 'relative/path']) {
    assert.equal(localizeFinalCtaHref(href, 'pt'), href);
  }
});
