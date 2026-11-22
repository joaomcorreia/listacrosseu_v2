/* eslint-disable @typescript-eslint/no-require-imports -- Standalone CommonJS Node test runner. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const Module = require('node:module');
const filename = path.resolve(__dirname, '../src/lib/hero-scene.ts');
const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const sceneModule = new Module(filename, module);
sceneModule._compile(compiled.outputText, filename);
const { heroTime, resolveScene, STAR_COUNTS, timeLabel } = sceneModule.exports;

test('day/night boundaries are exclusive and stars cannot appear in daytime', () => {
  for (const minute of [0, 419, 1140, 1439]) assert.equal(heroTime(minute).isDay, false);
  for (const minute of [420, 600, 780, 1020, 1139]) assert.equal(heroTime(minute).isDay, true);
});
test('morning, midday and afternoon have distinct sun positions', () => {
  const morning = heroTime(600), midday = heroTime(780), evening = heroTime(1020);
  assert.ok(morning.x < midday.x && midday.x < evening.x);
  assert.ok(evening.x - morning.x > 40);
  assert.ok(midday.y < morning.y && midday.y < evening.y);
});
test('moon progresses smoothly through midnight', () => {
  assert.ok(heroTime(1200).x < heroTime(0).x);
  assert.ok(heroTime(0).x < heroTime(360).x);
  assert.ok(Math.abs(heroTime(1439).x - heroTime(0).x) < .2);
});
test('arc remains bounded at 320, 375, tablet, desktop and wide desktop widths', () => {
  for (const width of [320, 375, 768, 1366, 1920]) {
    for (let minute = 0; minute < 1440; minute++) {
      const frame = heroTime(minute);
      const x = width * frame.x / 100;
      assert.ok(x >= 15 && x <= width - 15);
      assert.ok(frame.y >= 4 && frame.y <= 11);
      assert.ok(frame.daylight >= 0 && frame.daylight <= 1);
    }
  }
});
test('legacy settings remain valid and get new defaults', () => {
  const legacy = resolveScene({ starCount: 98, starsEnabled: true, nightOpacity: .7 });
  assert.equal(legacy.nightOpacity, .7);
  assert.equal(legacy.starCount, 98);
  assert.equal(legacy.starDensity, 'high');
  assert.equal(STAR_COUNTS[legacy.starDensity], 32);
  assert.equal(legacy.nightOverlayColor, '#000000');
  assert.equal(legacy.celestialEnabled, true);
  assert.equal(resolveScene({ starsEnabled: false }).starsEnabled, false);
});
test('preview labels include midnight and 23:59', () => {
  assert.equal(timeLabel(0), '00:00');
  assert.equal(timeLabel(1439), '23:59');
});
