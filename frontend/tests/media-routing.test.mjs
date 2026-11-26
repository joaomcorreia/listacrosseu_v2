import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const nextConfig = readFileSync('next.config.ts', 'utf8');
const publicEnv = readFileSync('src/lib/env.public.ts', 'utf8');
const serverEnv = readFileSync('src/lib/env.server.ts', 'utf8');
const backendUrl = readFileSync('src/lib/backend-url.ts', 'utf8');
const generatedSeo = readFileSync('src/lib/generated-seo.ts', 'utf8');

test('API callers and media rewrites share the configured backend origin', () => {
  assert.match(backendUrl, /http:\/\/127\.0\.0\.1:9052/);
  assert.match(nextConfig, /resolveBackendUrl\(\)/);
  assert.match(serverEnv, /resolveBackendUrl\(\)/);
  assert.match(publicEnv, /resolveBackendUrl\(\)/);
  assert.match(generatedSeo, /INTERNAL_BACKEND_URL/);
  assert.doesNotMatch(nextConfig + publicEnv + serverEnv + generatedSeo, /127\.0\.0\.1:(8000|8020)/);
  assert.match(nextConfig, /source:\s*"\/media\/:path\*"/);
});
