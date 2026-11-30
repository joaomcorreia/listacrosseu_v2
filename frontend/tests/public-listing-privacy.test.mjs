import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const serializer = readFileSync(new URL('../../backend/listings/api/serializers.py', import.meta.url), 'utf8');
const detailPage = readFileSync(new URL('../src/app/[lang]/business/[slug]/page.tsx', import.meta.url), 'utf8');

test('public listing HTML embeds only the server-fetched, privacy-projected listing payload', () => {
  assert.match(detailPage, /\/api\/listings\/businesses\/\$\{slug\}/);
  assert.match(detailPage, /<BusinessDetailPageClient business=\{business\}/);
  assert.match(serializer, /PUBLIC_PREMIUM_SIDEBAR_FIELDS\s*=\s*\(/);
  assert.match(serializer, /public_sidebar\s*=\s*\{/);
  assert.match(serializer, /data\[\"premium_sidebar\"\]\s*=\s*public_sidebar/);
  assert.match(serializer, /if visibility\.get\(\"email\", False\) is False:\s*public_sidebar\.pop\(\"contact_email\", None\)/);
});
