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
  assert.equal(resolve({ ...platform, microsite_appearance: { about: { background_mode: 'image', background_image: '/media/owner.jpg' } } }).background_mode, 'image');
  const custom = resolve({ ...platform, microsite_appearance: { about: { background_color: '#112233', text_color: '#999999' } } });
  assert.equal(custom.background_mode, 'color');
  assert.equal(custom.text_color, '#999999');
  assert.equal(custom.heading_color, '#999999');
  assert.equal(custom.body_text_color, '#999999');
  const separateOwnerColors = resolve({ ...platform, microsite_appearance: { about: { heading_color: '#AABBCC', body_text_color: '#778899' } } });
  assert.equal(separateOwnerColors.heading_color, '#AABBCC');
  assert.equal(separateOwnerColors.body_text_color, '#778899');
  assert.equal(resolve({ microsite_defaults: { about: { background_image: '/legacy.jpg' } } }).background_mode, 'image');
});

test('an explicit owner background mode overrides inherited and legacy image backgrounds', () => {
  const source = {
    background_image: '/legacy-owner.jpg',
    microsite_defaults: { about: { background_mode: 'image', background_image: '/platform.jpg' } },
    microsite_appearance: { about: { background_mode: 'gradient', gradient_color_1: '#123456' } },
  };
  const result = resolve(source);
  assert.equal(result.background_mode, 'gradient');
  assert.equal(result.gradient_color_1, '#123456');
  assert.equal(result.background_image, '');
});

test('section platform images supersede a legacy global image while business keeps its owner image', () => {
  const source = {
    background_image: '/legacy-owner.jpg',
    microsite_defaults: {
      about: { background_mode: 'image', background_image: '/platform-about.jpg' },
      business: { background_image: '/platform-business.jpg' },
    },
  };
  assert.equal(resolve(source).background_image, '/platform-about.jpg');
  assert.equal(exports.resolvePublishedMicrositeAppearance(source, 'business').background_image, '/legacy-owner.jpg');
});

test('platform color defaults suppress a legacy global image fallback', () => {
  const source = {
    background_image: '/legacy-owner.jpg',
    microsite_defaults: { about: { background_color: '#ABCDEF', background_image: '', overlay_opacity: 0.2 } },
  };
  const result = resolve(source);
  assert.equal(result.background_mode, 'color');
  assert.equal(result.background_color, '#ABCDEF');
  assert.equal(result.background_image, '');
  assert.equal(result.overlay_opacity, 0.2);
});

test('sparse sections inherit the latest platform defaults and explicit owner values win', () => {
  const source = {
    microsite_defaults: { about: { background_mode: 'color', background_color: '#ABCDEF', overlay_color: '#010203', overlay_opacity: 0.25, heading_color: '#111111', body_text_color: '#222222', border_color: '#333333', border_width: 2 } },
    microsite_appearance: { about: { body_text_color: '#444444', border_width: 0 } },
  };
  const result = resolve(source);
  assert.equal(result.background_mode, 'color');
  assert.equal(result.background_color, '#ABCDEF');
  assert.equal(result.overlay_color, '#010203');
  assert.equal(result.overlay_opacity, 0.25);
  assert.equal(result.heading_color, '#111111');
  assert.equal(result.body_text_color, '#444444');
  assert.equal(result.border_color, '#333333');
  assert.equal(result.border_width, 0);
});
