# MicroSite Translation Batch Optimization Checkpoint

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`
Branch: `feature/category-engine`

## Implementation

- Scoped owner generation now batches eligible missing and stale fields for one business and one target language. The dashboard also lets owners select retryable failed fields to include in a batch.
- Existing 6,000 source-character grouping remains enforced. A field larger than the full batch cap is marked failed without being sent.
- One scoped worker invocation processes one provider batch only. Its field set and target language must exactly match the queued scope; it does not loop or retry automatically.
- Translation requests use strict JSON Schema with stable field keys. The service and worker reject incomplete, extra, empty, or oversized field values before saving results.
- Draft reconciliation merges by stable field identifier and source fingerprint. Current valid generated values and owner edits survive; invalid generated values remain stale for owner review. Owner edits remain ineligible for automated refresh.
- Existing per-field editing, failure handling, refresh reservation, credit reservation/settlement, and platform budget controls remain in their existing service paths.

## Validation

- Django: `listings.tests_translation_batch_optimization`, `listings.tests_per_field_translation`, and `listings.tests_scoped_translation_worker` passed on Django's disposable test database (24 tests).
- Frontend: `eslint` passed for `ContentTranslationControls.tsx`; `tsc --noEmit` passed.
- Python compile checks and `git diff --check` passed.
- Provider calls were mocked. No customer refresh was consumed and no translation was generated for Cathedral Steel.
- No database schema change was made.

## Deferred

- Do not generate Cathedral Steel translations until separately approved.
- No actual provider request, production configuration, database write, or worker activation was performed in this task.
- Existing unrelated uncommitted workspace changes and research artifacts were preserved and excluded from the implementation commit.

## Implementation commit

The implementation and this checkpoint are recorded together in the commit containing this file.
