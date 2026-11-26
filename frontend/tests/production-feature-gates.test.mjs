import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const publicEnv = readFileSync('src/lib/env.public.ts', 'utf8');
const serverEnv = readFileSync('src/lib/env.server.ts', 'utf8');
const routeProxy = readFileSync('route-proxy-logic.ts', 'utf8');

test('production frontend feature gates use production-only opt-ins', () => {
  assert.match(publicEnv, /process\.env\.NODE_ENV === "production"[\s\S]*NEXT_PUBLIC_PRODUCTION_GENERATED_WEBSITES_ENABLED/);
  assert.match(publicEnv, /process\.env\.NODE_ENV === "production"[\s\S]*NEXT_PUBLIC_PRODUCTION_CUSTOMER_GENERATED_WEBSITES_ENABLED/);
  assert.match(serverEnv, /process\.env\.NODE_ENV === "production"[\s\S]*PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR/);
  assert.match(routeProxy, /process\.env\.NODE_ENV === "production"[\s\S]*PRODUCTION_ENABLE_VISUAL_HOMEPAGE_EDITOR/);
});

test('development-only feature variables are confined to non-production branches', () => {
  assert.match(publicEnv, /:\s*featureFlagEnabled\(process\.env\.NEXT_PUBLIC_GENERATED_WEBSITES_ENABLED\)/);
  assert.match(publicEnv, /:\s*featureFlagEnabled\(process\.env\.NEXT_PUBLIC_CUSTOMER_GENERATED_WEBSITES_ENABLED\)/);
  assert.match(serverEnv, /:\s*process\.env\.ENABLE_VISUAL_HOMEPAGE_EDITOR === "1"/);
  assert.match(routeProxy, /:\s*process\.env\.ENABLE_VISUAL_HOMEPAGE_EDITOR === "1"/);
});
