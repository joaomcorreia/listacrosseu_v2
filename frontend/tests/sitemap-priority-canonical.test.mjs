import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const source = readFileSync(resolve('src/app/sitemap-priority.xml/route.ts'), 'utf8');
const paths = source.match(/const STATIC_PATHS = \[([\s\S]*?)\];/)?.[1] ?? '';
const values = [...paths.matchAll(/["']([^"']+)["']/g)].map((match) => match[1]);

test('priority sitemap canonicalizes country and city paths while preserving locale roots', () => {
  assert.ok(values.includes('/en/'));
  assert.ok(values.includes('/en/belgium'));
  assert.ok(values.includes('/en/belgium/antwerp'));
  assert.ok(values.includes('/en/belgium/anderlecht'));
  assert.ok(values.every((path) => path === '/en/' || !path.endsWith('/')));
});
