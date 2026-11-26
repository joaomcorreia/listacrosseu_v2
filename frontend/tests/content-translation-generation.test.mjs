import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const component = readFileSync('src/components/dashboard/ContentTranslationControls.tsx', 'utf8');
const api = readFileSync('../backend/listings/api/business_translations.py', 'utf8');
const service = readFileSync('../backend/listings/services/business_translation.py', 'utf8');

test('dedicated translation workspace exposes scoped field and bulk generation controls', () => {
  assert.match(component, /progressCopy\.generate/);
  assert.match(component, /progressCopy\.regenerate/);
  assert.match(component, /copy\.generateMissing/);
  assert.match(component, /field_keys: fieldKeys/);
  assert.match(component, /aria-busy=\{fieldGenerating\}/);
});

test('language cards keep name and status together, wrap actions, and separate progress details', () => {
  assert.match(component, /flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2/);
  assert.match(component, /languageStateLabel\}<\/span>/);
  assert.match(component, /sm:flex-row sm:flex-wrap sm:items-center sm:justify-between/);
  assert.match(component, /flex min-w-0 flex-wrap gap-2/);
  assert.match(component, /mt-3 flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs/);
  assert.match(component, /role="progressbar"/);
});

test('eligible field controls stay visible when generation is disabled', () => {
  assert.match(component, /const generationAvailable = status\?\.generation_enabled === true/);
  assert.match(component, /generationEligible && <div/);
  assert.match(component, /disabled=\{!generationAvailable \|\|/);
  assert.match(component, /progressCopy\.generationDisabled/);
  assert.match(component, /aria-describedby=\{!generationAvailable \? disabledReasonId/);
});

test('bulk controls remain visible but disabled when generation is off', () => {
  assert.match(component, /missingKeys\.length > 0 && <button/);
  assert.match(component, /retryableFailure && <button/);
  assert.match(component, /disabled=\{!status\?\.generation_enabled \|\| dirty \|\| busy/);
  assert.match(component, /field\.status === 'failed' && field\.retryable === true/);
});

test('queued work is distinct from active generation', () => {
  assert.match(component, /queue_status\?: 'queued' \| 'generating' \| null/);
  assert.match(component, /field\.queue_status === 'queued'/);
  assert.match(component, /field\.queue_status === 'generating'/);
  assert.match(component, /status\?\.status === 'pending'/);
  assert.match(component, /status\?\.status === 'running'/);
  assert.match(component, /fieldQueued \? queueCopy\.queuedLabel/);
});

test('regeneration is explicit and cannot target owner-edited cells', () => {
  assert.match(component, /window\.confirm\(progressCopy\.confirmRegenerate\)/);
  assert.match(api, /\{'generated'\} if payload\['action'\] == 'regenerate'/);
  assert.match(service, /previous\.get\('status'\) == 'owner-edited'/);
  assert.match(service, /Explicit regeneration may replace only machine output/);
});

test('generation remains feature-gated and draft scoped', () => {
  assert.match(api, /MICROSITE_TRANSLATION_GENERATION_ENABLED/);
  assert.match(api, /business, channel='draft'/);
  assert.match(service, /Draft translation work is private/);
});
