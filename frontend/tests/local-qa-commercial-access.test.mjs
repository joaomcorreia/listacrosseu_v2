import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync('src/lib/env.public.ts', 'utf8');
const dashboard = readFileSync('src/components/dashboard/DashboardPageClient.tsx', 'utf8');

function loadPublicEnv(env) {
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const moduleObject = { exports: {} };
  const require = (name) => {
    if (name === '@/lib/backend-url') return { resolveBackendUrl: () => 'http://127.0.0.1:9052' };
    throw new Error(`Unexpected module: ${name}`);
  };
  new Function('require', 'module', 'exports', 'process', compiled)(require, moduleObject, moduleObject.exports, { env });
  return moduleObject.exports;
}

test('local QA environment variables cannot enable development commercial access', () => {
  const development = loadPublicEnv({
    NODE_ENV: 'development',
    NEXT_PUBLIC_STAGING_NOINDEX: '1',
    NEXT_PUBLIC_LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL: '1',
  });
  assert.equal('LOCAL_QA_COMMERCIAL_ACCESS' in development, false);
  assert.equal(development.GENERATED_WEBSITES_ENABLED, false);
  assert.equal(development.CUSTOMER_GENERATED_WEBSITES_ENABLED, false);
});

test('local QA variables cannot enable production commercial access or expose dashboard bypass UI', () => {
  const production = loadPublicEnv({
    NODE_ENV: 'production',
    NEXT_PUBLIC_SITE_URL: 'https://example.invalid',
    NEXT_PUBLIC_API_BASE_URL: 'https://api.example.invalid',
    NEXT_PUBLIC_STAGING_NOINDEX: '1',
    NEXT_PUBLIC_LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL: '1',
    NEXT_PUBLIC_GENERATED_WEBSITES_ENABLED: '1',
    NEXT_PUBLIC_CUSTOMER_GENERATED_WEBSITES_ENABLED: '1',
  });
  assert.equal(production.GENERATED_WEBSITES_ENABLED, false);
  assert.equal(production.CUSTOMER_GENERATED_WEBSITES_ENABLED, false);
  assert.doesNotMatch(source, /LOCAL_QA_COMMERCIAL_ACCESS|NEXT_PUBLIC_LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL/);
  assert.doesNotMatch(dashboard, /LOCAL_QA_COMMERCIAL_ACCESS|Local QA website access/);
});
