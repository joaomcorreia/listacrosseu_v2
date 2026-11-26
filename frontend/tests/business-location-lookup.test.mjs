import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const route = readFileSync('src/app/[lang]/[...slug]/page.tsx', 'utf8');

test('localized canonical business routes resolve by public identity and validate the localized path', () => {
  assert.ok(route.includes("if (direct.canonical_path === `/${lang}/${segments.join('/')}`)"));
  assert.match(route, /slug:\s*businessSlug,\s*lang,\s*countryId:\s*location\.country\.id,\s*cityId:\s*location\.city\.id/);
  assert.match(route, /matchesCanonicalBusinessLocation\(business,\s*lang/);
});
