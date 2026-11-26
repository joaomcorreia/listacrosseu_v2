import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const exports = {};
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/micrositeAppearance.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText, { exports });
const resolve = source => exports.resolvePublishedMicrositeAppearance(source, 'about');

test('new sections inherit staff settings without replacing explicit owner values', () => {
  const platform = { microsite_defaults: { about: { background_mode: 'gradient', gradient_color_1: '#123456', border_width: 0, text_color: '#FFFFFF', heading_color: '#112233', body_text_color: '#445566' } } };
  assert.equal(resolve(platform).background_mode, 'gradient');
  assert.equal(resolve(platform).border_width, 0);
  assert.equal(resolve(platform).gradient_color_1, '#123456');
  assert.equal(resolve(platform).heading_color, '#112233');
  assert.equal(resolve(platform).body_text_color, '#445566');
  assert.equal(resolve({ ...platform, background_image: '/media/owner.jpg' }).background_mode, 'image');
  const custom = resolve({ ...platform, microsite_appearance: { about: { background_color: '#112233', text_color: '#999999' } } });
  assert.equal(custom.background_mode, 'color');
  assert.equal(custom.text_color, '#999999');
  assert.equal(custom.heading_color, '#999999');
  assert.equal(custom.body_text_color, '#999999');
  const separateOwnerColors = resolve({ ...platform, microsite_appearance: { about: { heading_color: '#AABBCC', body_text_color: '#778899' } } });
  assert.equal(separateOwnerColors.heading_color, '#AABBCC');
  assert.equal(separateOwnerColors.body_text_color, '#778899');
  assert.equal(resolve({ microsite_defaults: { about: { background_image: '/legacy.jpg' } } }).background_mode, undefined);
});
