import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const client = readFileSync(new URL('../src/components/premium/PublicGeneratedWebsiteClient.tsx', import.meta.url), 'utf8');
const template = readFileSync(new URL('../src/components/premium/GeneratedWebsiteTemplate.tsx', import.meta.url), 'utf8');

test('standalone generated website previews return to the authenticated same-origin owner preview', () => {
  const openPreview = template.match(/function openStandalonePreview\(\) \{[\s\S]*?\n  \}/)?.[0] || '';
  assert.match(openPreview, /new URL\(`\/\$\{lang\}\/premium-preview`/);
  assert.match(openPreview, /searchParams\.set\('business', businessId\)/);
  assert.doesNotMatch(openPreview, /preview_token|generatedWebsiteHostUrl/);
});

test('legacy preview API requests include browser session credentials and disable caching', () => {
  assert.match(client, /fetch\(withConfiguredPublicApiUrl\([\s\S]*?credentials: 'include', cache: 'no-store'/);
});

