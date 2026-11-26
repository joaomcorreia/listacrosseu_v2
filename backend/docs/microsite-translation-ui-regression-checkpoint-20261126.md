# MicroSite Translation UI Regression Fix Checkpoint — 2026-11-26

## Workspace

- Authoritative workspace: `C:\projects\listacrosseu-live-local-20261121`
- Branch: `feature/category-engine`
- Base commit: `aeac5cbd5dae47bdbc19de6447d84f5ab5237cb5`
- Preserve all pre-existing modified and untracked files; this checkpoint is limited to translation UI regression work.

## Implemented

- Translation Generate, Retry, and Update controls remain visible and are disabled with localized explanations when generation is disabled, the allowance is exhausted, or the relevant work set is empty.
- Failed fields can be retried only through a new explicit owner action; retries of previously non-retryable failures require a localized confirmation that the technical issue was resolved. Backend language, scope, revision, feature-flag, active-job, and customer allowance checks remain in force. Worker retries remain disabled.
- Explicit Retry may include failed and missing/outdated fields together; owner-edited stale text remains protected.
- Manual text editing and saving stay independent of generation availability.
- Translation textareas remain bound to the currently selected language's saved field values.
- Added state-helper tests and a mocked backend regression test. Existing section layout and progress displays are retained.

## Verification

- Frontend Node tests: `node --test tests/content-translation-generation.test.mjs` — 12 passed.
- Frontend ESLint for changed UI/helper files — passed.
- Frontend TypeScript check `npx tsc --noEmit` — passed.
- Backend mocked test `listings.tests_per_field_translation.PerFieldTranslationGenerationTests.test_owner_can_explicitly_retry_a_previously_non_retryable_provider_failure` — passed in Django test database; mocked HTTP 400 followed by a mocked successful explicit retry, with one provider-function invocation per worker run and no automatic retry.
- Cathedral Steel owner Chrome profile interactive verification: Generate disabled with no-work reason, Retry visible with explanation for 15 failed Portuguese fields, progress retained at 1/16, Portuguese About translation present, target switched PT → ES → PT with the Spanish empty textarea remaining empty and the saved Portuguese value restored unchanged.
- At verification time: local owner page showed 3 of 5 refreshes remaining. No UI mutations or provider requests were made.
- Frontend/backend local services were responsive during owner page verification (localhost ports 3012 and 9052).

## Resume boundary

Do not retry Portuguese translation as part of this UI fix. The enabled Retry action is intentionally an explicit owner-requested provider attempt; proceed only under the separate previously approved translation-request authorization. Do not increase/reset budgets, modify Cathedral Steel translation data, call production, or introduce worktrees.
