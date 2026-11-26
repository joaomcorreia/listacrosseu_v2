import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const nativeRequire = createRequire(import.meta.url);

function load(filename) {
  const source = readFileSync(filename, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const compiled = { exports: {} };
  const localRequire = (specifier) => {
    if (!specifier.startsWith('.')) return nativeRequire(specifier);
    const base = resolve(dirname(filename), specifier);
    return load(base.endsWith('.ts') ? base : `${base}.ts`);
  };
  vm.runInThisContext(`(function(require,module,exports){${output}\n})`)(localRequire, compiled, compiled.exports);
  return compiled.exports;
}

const { getDirectoryCategoryHref } = load(resolve('src/lib/category-links.ts'));

test('builds category destinations from localized slugs in all supported languages', () => {
  const category = {
    id: 11,
    slug: 'clothing-store',
    is_public: true,
    visibility_mode: 'normal',
    directory_link_eligible: true,
  };
  const cases = [
    ['en', 'clothing-store', '/en/categories/clothing-store'],
    ['pt', 'loja-de-roupa', '/pt/categorias/loja-de-roupa'],
    ['nl', 'kledingwinkel', '/nl/categorieen/kledingwinkel'],
    ['fr', 'magasin-de-vetements', '/fr/categories/magasin-de-vetements'],
    ['de', 'bekleidungsgeschaft', '/de/kategorien/bekleidungsgeschaft'],
    ['es', 'tienda-de-ropa', '/es/categorias/tienda-de-ropa'],
  ];

  for (const [lang, localizedSlug, expected] of cases) {
    assert.equal(getDirectoryCategoryHref({ ...category, localized_slug: localizedSlug }, lang), expected);
  }
});

test('does not link restricted, unpublished, holding, or incomplete categories', () => {
  const category = {
    id: 11,
    slug: 'clothing-store',
    is_public: true,
    visibility_mode: 'normal',
    directory_link_eligible: true,
  };
  const blocked = [
    { ...category, id: undefined },
    { ...category, slug: undefined },
    { ...category, is_public: false },
    { ...category, visibility_mode: 'search_only' },
    { ...category, directory_link_eligible: false },
    { ...category, slug: 'uncategorized' },
  ];

  for (const item of blocked) assert.equal(getDirectoryCategoryHref(item, 'en'), null);
  assert.equal(getDirectoryCategoryHref(null, 'en'), null);
});
