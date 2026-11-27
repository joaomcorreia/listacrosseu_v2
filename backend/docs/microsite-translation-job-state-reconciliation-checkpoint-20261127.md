# MicroSite Translation Job State Reconciliation Checkpoint

Date: 2026-11-27
Scope: Reconcile persisted translation completion with protected-field eligibility before cross-language admission, and synchronize status after owner changes to original-text protection.

## Root cause

The owner review computed protected video titles as original-preserved, so Portuguese displayed as complete. The stored draft row and top-level job could remain pending from before the protection rules were applied. The generate_missing action checked those persisted status values before refreshing effective completion, and rejected an enabled different language with HTTP 409.

## Changes

- Added shared translation job reconciliation that derives each eligible channel status from current fields, target scope, source language, credit blocks, and original-text protection.
- Reconcile status under the existing job lock before admitting a generate_missing action.
- Reconcile persisted status after the owner changes a protected title preference. A queued field can be safely removed from work when the owner chooses to preserve its original text.
- Preserve active worker tokens and claimed/dispatching attempts. Explicit source-language and rollout holds remain intact.
- Ignore credit-blocked fields that are now protected, out of active target scope, or out of field scope when determining effective completion.
- Added regressions for completed Portuguese admitting Spanish, in-flight Portuguese blocking Spanish, failed/protected states, preference changes, refresh accounting, mocked-provider non-use, and independent businesses/languages.

## Verification

- Focused per-field translation suite: 25 tests passed.
- Combined translation, batch, automatic worker, scoped worker, and public projection suites: 60 tests passed.
- Cathedral Steel checked from a disposable database copy. Owner review: 16 Portuguese fields (11 generated, 5 original-preserved); stored status was pending. Reconciliation in a rolled-back disposable transaction computed draft/job status done. Active staging data was not changed.
- The new Spanish and Dutch regression queue actions were tested with the provider mocked and never invoked.
- No real provider request, budget change, refresh change, migration, or publication occurred.

## Scope and continuation

Only backend/listings/services/business_translation.py, backend/listings/api/business_translations.py, backend/listings/tests_per_field_translation.py, and this checkpoint are part of the job-state fix. Existing unrelated working-tree changes were preserved. Continue by loading this checkpoint and verifying the commit before any separately authorized translation action.
