import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { translationActionState, translationProgress, translationProgressLabels } from '../src/lib/translation-progress.ts';
import { translationTitleProtectionCopy } from '../src/lib/translation-title-protection-copy.ts';
import { translationQueueCopy } from '../src/lib/translationQueueCopy.ts';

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

test('Cathedral Steel failed Portuguese keys survive frontend batching unchanged', () => {
  const keys = [
    '["business","type"]',
    '["videos","items","386e0752-e94e-4be6-b32f-b85f5034c77b","title"]',
    '["videos","items","386e0752-e94e-4be6-b32f-b85f5034c77b","body"]',
    '["videos","items","69be958c-02e2-49ba-a019-9a8dc099d7e4","title"]',
    '["videos","items","69be958c-02e2-49ba-a019-9a8dc099d7e4","body"]',
    '["videos","items","60e9cfa4-99ce-4489-b8d5-349cc8d4bdb9","title"]',
    '["videos","items","60e9cfa4-99ce-4489-b8d5-349cc8d4bdb9","body"]',
    '["videos","items","b61243d4-ed5e-49a1-a7e3-63faabf893c8","title"]',
    '["videos","items","b61243d4-ed5e-49a1-a7e3-63faabf893c8","body"]',
    '["videos","items","c652ff7f-e6a7-4eb6-8d62-aa6779853dca","title"]',
    '["videos","items","c652ff7f-e6a7-4eb6-8d62-aa6779853dca","body"]',
    '["faq","items","legacy-c0119e0fed2e663eb4006fc07adcaf92aceab4309fac2c959e03d2925cb15233","title"]',
    '["faq","items","legacy-c0119e0fed2e663eb4006fc07adcaf92aceab4309fac2c959e03d2925cb15233","body"]',
    '["faq","items","legacy-0e06ade4658283acd5df4362a4d4a366fbc2f4b17ac64899f81a6a72e597f811","title"]',
    '["faq","items","legacy-0e06ade4658283acd5df4362a4d4a366fbc2f4b17ac64899f81a6a72e597f811","body"]',
  ];
  const state = translationActionState(keys.map(key => field(key, 'failed', '', { retryable: false })), keys, true, 3);
  assert.deepEqual(state.failedKeys, keys);
  assert.deepEqual(state.batchKeys, keys);
  assert.match(component, /const keys = failedKeys\.slice\(0, 100\);[\s\S]*?mutate\(status\?\.site_languages\?\.locked \? 'generate_missing' : 'retry', language, undefined, keys\)/);
  assert.match(component, /payload\.ineligible_fields/);
  assert.match(component, /Rejected field/);
});

test('completed translations keep controls visible but disabled with no-work reasons', () => {
  const state = translationActionState([field('done', 'generated', 'saved translation')], [], true, 2);
  assert.deepEqual(state.batchKeys, []);
  assert.equal(state.batchDisabledReason, 'noIncompleteFields');
  assert.equal(state.retryDisabledReason, 'noFailedFields');
});

test('original-preserved video titles count as complete and stay out of generation scopes', () => {
  const fields = [
    field('translated', 'generated', 'Saved translation'),
    field('video-title', 'original-preserved', 'Original title'),
    field('missing', 'missing'),
  ];
  const progress = translationProgress(fields);
  assert.equal(progress.translated, 1);
  assert.equal(progress.originalPreserved, 1);
  assert.equal(progress.completed, 2);
  assert.equal(progress.percent, 67);
  const actions = translationActionState(fields, [], true, 2);
  assert.deepEqual(actions.batchKeys, ['missing']);
  assert.match(component, /checked=\{field\.keep_original !== false\}/);
  assert.match(component, /mutate\('keep_original'/);
  assert.match(component, /field\.status === 'original-preserved' \? field\.source/);
  for (const language of ['en', 'nl', 'pt', 'fr', 'de', 'es']) {
    assert.ok(translationTitleProtectionCopy(language).help);
    assert.ok(translationTitleProtectionCopy(language).keepOriginal);
  }
});

test('translation dashboard keeps checking active jobs with capped backoff until completion', () => {
  assert.match(component, /if \(hasActiveWork\) \{/);
  assert.match(component, /Math\.min\(3000 \* \(2 \*\* Math\.min\(pollAttempts\.current, 3\)\), 15000\)/);
  assert.doesNotMatch(component, /pollAttempts\.current < 20/);
  assert.match(component, /\['generated', 'owner-edited', 'original-preserved'\]\.includes\(field\.status\)/);
});

test('queued status distinguishes worker state and exhausted or unavailable platform capacity', () => {
  assert.match(component, /automatic_worker_enabled\?: boolean/);
  assert.match(component, /automatic_worker_capacity\?: 'available' \| 'paused' \| 'unavailable' \| null/);
  assert.match(component, /!status\?\.automatic_worker_enabled \? queueCopy\.queuedManualWorker/);
  assert.match(component, /automatic_worker_capacity === 'paused' \? queueCopy\.queuedBudgetPaused/);
  assert.match(component, /automatic_worker_capacity === 'unavailable' \? queueCopy\.queuedBudgetUnavailable/);
  assert.match(component, /span>\{queuedStatusText\}<\/span>/);
  for (const language of ['en', 'nl', 'pt', 'fr', 'de', 'es']) {
    assert.ok(translationQueueCopy(language).queuedManualWorker);
    assert.ok(translationQueueCopy(language).queued);
    assert.ok(translationQueueCopy(language).queuedBudgetPaused);
    assert.ok(translationQueueCopy(language).queuedBudgetUnavailable);
  }
});

test('translation generation controls enforce the reported allowance without a QA bypass', () => {
  assert.doesNotMatch(component, /local_qa_unlimited|automatic_worker_pause_reason|unlimited\?: boolean/);
  assert.match(component, /Boolean\(quota && quota\.remaining <= 0\)/);
  assert.match(component, /quotaDisplay = credits \? balanceText :/);
  assert.doesNotMatch(JSON.stringify(translationQueueCopy('en')), /local QA|unlimitedLocal/i);
});

test('Cathedral Steel Portuguese completion includes original-preserved video titles', () => {
  const fields = Array.from({ length: 16 }, (_, index) => index < 5
    ? field(`video-${index}`, 'original-preserved', `Original title ${index}`)
    : field(`translated-${index}`, 'generated', `Saved translation ${index}`));
  const progress = translationProgress(fields);
  assert.equal(progress.total, 16);
  assert.equal(progress.translated, 11);
  assert.equal(progress.originalPreserved, 5);
  assert.equal(progress.completed, 16);
  assert.equal(progress.percent, 100);
  assert.equal(progress.missing, 0);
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
  assert.match(component, /value=\{active \? edit\.value : field\.value \|\| \(field\.status === 'original-preserved' \? field\.source : ''\)\}/);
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

test('selected-language generation covers every incomplete field across batches', () => {
  const fields = Array.from({ length: 140 }, (_, index) => field(
    `field-${index}`, index % 2 ? 'missing' : 'stale', index % 2 ? '' : 'old translation',
  ));
  const state = translationActionState(fields, [], true, 2);
  assert.equal(state.incompleteKeys.length, 140);
  assert.equal(state.batchKeys.length, 100);
  assert.match(component, /const scopedRetryKeys = selectedFailures\.length \? batchKeys : undefined;[\s\S]*?pendingGenerationFields\.current = scopedRetryKeys \|\| incompleteKeys;[\s\S]*?mutate\(batchAction, language, undefined, scopedRetryKeys\)/);
  assert.doesNotMatch(component, /batchTotal > 100/);
  assert.match(api, /requested_fields is None:[\s\S]*?field\['status'\] in \('missing', 'stale'\)/);
});
