import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { translationActionState, translationProgressLabels } from '../src/lib/translation-progress.ts';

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
  assert.match(component, /aria-describedby=\{!generationAvailable \|\| generationQuotaExhausted \? disabledReasonId/);
});

test('bulk controls remain visible but disabled when generation is off', () => {
  assert.match(component, /!isPrimary && <button type="button" disabled=\{dirty \|\| busy \|\| translationPending \|\| Boolean\(actionState\.batchDisabledReason\)\}/);
  assert.match(component, /!isPrimary && <button type="button" disabled=\{dirty \|\| busy \|\| translationPending \|\| Boolean\(actionState\.retryDisabledReason\)\}/);
  assert.match(component, /progressCopy\.generationDisabled/);
  assert.match(component, /progressCopy\.quotaExhausted/);
  assert.match(component, /const canRetryField = field\.status === 'failed' && field\.source\.trim\(\)\.length > 0/);
});

const field = (key, status, value = '', extras = {}) => ({ key, source: `source ${key}`, value, status, ...extras });

test('missing and outdated fields are included in the generate batch', () => {
  const state = translationActionState([
    field('missing', 'missing'),
    field('outdated', 'stale', 'old translation'),
    field('manual-stale', 'stale', 'owner text', { owner_edited: true }),
  ], [], true, 2);
  assert.deepEqual(state.incompleteKeys, ['missing', 'outdated']);
  assert.deepEqual(state.batchKeys, ['missing', 'outdated']);
  assert.equal(state.batchDisabledReason, null);
});

test('a non-retryable failed field can be selected for an explicit combined batch retry', () => {
  const state = translationActionState([
    field('missing', 'missing'),
    field('failed', 'failed', '', { retryable: false }),
  ], ['failed'], true, 2);
  assert.deepEqual(state.failedKeys, ['failed']);
  assert.deepEqual(state.batchKeys, ['missing', 'failed']);
  assert.equal(state.retryDisabledReason, null);
});

test('completed translations keep controls visible but disabled with no-work reasons', () => {
  const state = translationActionState([field('done', 'generated', 'saved translation')], [], true, 2);
  assert.deepEqual(state.batchKeys, []);
  assert.equal(state.batchDisabledReason, 'noIncompleteFields');
  assert.equal(state.retryDisabledReason, 'noFailedFields');
});

test('generation and retry controls remain disabled with localized quota and feature reasons', () => {
  const fields = [field('missing', 'missing'), field('failed', 'failed')];
  const quota = translationActionState(fields, ['failed'], true, 0);
  assert.equal(quota.batchDisabledReason, 'quotaExhausted');
  assert.equal(quota.retryDisabledReason, 'quotaExhausted');
  const disabled = translationActionState(fields, ['failed'], false, 5);
  assert.equal(disabled.batchDisabledReason, 'generationDisabled');
  assert.equal(disabled.retryDisabledReason, 'generationDisabled');
  for (const language of ['en', 'nl', 'pt', 'fr', 'de', 'es']) {
    const labels = translationProgressLabels(language);
    assert.ok(labels.generationDisabled);
    assert.ok(labels.quotaExhausted);
    assert.ok(labels.retryFailedExplanation);
  }
});

test('saved textarea values follow the selected language row and manual save is not feature gated', () => {
  assert.match(component, /const selectedRow = rows\.find\(row => row\.language === target\)/);
  assert.match(component, /value=\{active \? edit\.value : field\.value \|\| ''\}/);
  assert.match(component, /onChange=\{event => \{ setEdit\(\{ language: selectedRow\.language/);
  assert.match(component, /onClick=\{\(\) => void mutate\('edit'\)\}/);
  assert.match(component, /disabled=\{dirty \|\| busy \|\| edit\.revision !== status\?\.revision\}/);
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
