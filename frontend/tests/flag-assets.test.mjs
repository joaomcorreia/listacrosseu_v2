import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { Module } from 'node:module';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const flagsRoot = resolve(frontendRoot, 'public/images/flags');
const manifestPath = resolve(frontendRoot, 'src/lib/flag-asset-codes.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const modulePath = resolve(frontendRoot, 'src/lib/flag-assets.ts');
const compiled = ts.transpile(readFileSync(modulePath, 'utf8'), {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2020,
  esModuleInterop: true,
});
const compiledModule = new Module(modulePath);
compiledModule.filename = modulePath;
compiledModule.paths = Module._nodeModulePaths(dirname(modulePath));
compiledModule._compile(compiled, modulePath);
const { getFlagAssetUrl, getLanguageFlagUrl } = compiledModule.exports;

const styles = ['hero-icon-flags', 'lang-flags', 'rectangle-flags', 'round-flags', 'wave-flags'];

test('flag asset manifest matches the real WebP filenames', () => {
  for (const style of styles) {
    const actual = readdirSync(resolve(flagsRoot, style))
      .filter((name) => name.endsWith('.webp'))
      .map((name) => name.slice(0, -5))
      .sort();
    assert.deepEqual([...manifest[style]].sort(), actual, `${style} manifest is stale`);
  }
});

test('every generated flag URL resolves to an existing WebP asset', () => {
  for (const style of styles) {
    for (const code of manifest[style]) {
      const url = getFlagAssetUrl(style, code);
      assert.ok(url, `${style}/${code} should have a URL`);
      assert.ok(existsSync(resolve(frontendRoot, 'public', `.${url.replaceAll('/', sep)}`)), url);
    }
  }
});

test('language and UK country aliases use the available filenames', () => {
  assert.equal(getLanguageFlagUrl('en'), '/images/flags/lang-flags/uk.webp');
  assert.equal(getFlagAssetUrl('hero-icon-flags', 'GB'), '/images/flags/hero-icon-flags/uk.webp');
  assert.equal(getFlagAssetUrl('round-flags', 'GB'), '/images/flags/round-flags/uk.webp');
  assert.equal(getFlagAssetUrl('rectangle-flags', 'GB'), '/images/flags/rectangle-flags/gb.webp');
  assert.equal(getFlagAssetUrl('round-flags', 'CY'), '/images/flags/round-flags/cy.webp');
  assert.equal(getFlagAssetUrl('round-flags', 'zz'), undefined);
});
