import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const publicEnv = readFileSync('src/lib/env.public.ts', 'utf8');
const serverEnv = readFileSync('src/lib/env.server.ts', 'utf8');
const routeProxy = readFileSync('route-proxy-logic.ts', 'utf8');
const publicLayout = readFileSync('src/components/Layout.tsx', 'utf8');
const publicSidebar = readFileSync('src/components/Sidebar.tsx', 'utf8');
const ownerDashboard = readFileSync('src/components/dashboard/DashboardPageClient.tsx', 'utf8');
const homepageFeatures = readFileSync('src/components/WhyChooseSection.tsx', 'utf8');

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

test('unavailable commercial navigation and owner promotions follow their production feature gates', () => {
  assert.match(publicLayout, /GENERATED_WEBSITES_ENABLED && \[t\.nav\.businessWebsite, t\.nav\.plansAndServices\]/);
  assert.match(publicSidebar, /visibleLinks\s*=\s*GENERATED_WEBSITES_ENABLED[\s\S]*resolved\.links\.filter/);
  assert.match(publicSidebar, /visibleBody\s*=\s*!GENERATED_WEBSITES_ENABLED[\s\S]*generated website/i);
  assert.match(ownerDashboard, /CUSTOMER_GENERATED_WEBSITES_ENABLED && <section className="mt-10">[\s\S]*Business Website · 1 Language[\s\S]*€9\.95[\s\S]*Launch promo/);
  assert.match(homepageFeatures, /GENERATED_WEBSITES_ENABLED\s*\?\s*resolvedFeatures[\s\S]*resolvedFeatures\.filter\(\(feature\) => feature\.title !== 'Generated website option'\)/);
});
