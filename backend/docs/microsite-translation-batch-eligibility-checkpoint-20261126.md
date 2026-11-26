# MicroSite Translation Batch Eligibility Checkpoint — 2026-11-26

## Workspace and preserved state

- Authoritative workspace: `C:\projects\listacrosseu-live-local-20261121`
- Branch: `feature/category-engine`
- Starting HEAD: `a3b0a69dcbc0752dcff266964e1fa492f28954ce`
- Existing unrelated changes were preserved.
- The active local customer database was read-only throughout. No provider request, worker execution, budget mutation, or translation-record deletion occurred.

## Current Cathedral Steel state

- Saved owner language configuration: English primary, Portuguese and Spanish enabled; Dutch is not enabled.
- Draft translation job `4` remains failed with Portuguese active and 15 failed scoped fields. One existing Portuguese About translation is generated and remains unchanged.
- The 15 failed field identifiers returned by the current owner review API exactly match the persisted failed scope. All 15 have non-empty source text and status `failed`; none is owner-edited stale. Current failed-cell source fingerprints match the active source.
- The batch was created by one prior attempt and has one batch recorded. No pending fields exist.
- The latest job error is the prior `ProviderHTTP400`. The separate “Translation failed” alert reflects that persisted failed job; it does not indicate a new request.
- The old HTTP 409 request body was not persisted, so the exact key(s) rejected during that historical action cannot be reconstructed from the local database or available logs.

## Eligibility findings and change

- Both owner mutation paths allow explicit retries for `failed`, `missing`, or `stale` fields, while protecting owner-edited stale fields. The locked MicroSite UI uses `generate_missing`, whose backend validator allows the failed cells used in Cathedral Steel's retry scope.
- The current review's frontend failure keys and backend retry-eligible fields agree exactly. A stale source fingerprint does not disqualify a failed field; re-enqueue reconciles it to a current missing/stale cell. A non-retryable error still requires explicit owner confirmation in the UI; it does not make the backend field ineligible.
- The present job state does not reproduce the reported eligibility rejection. Validation safeguards were not loosened.
- Backend 409 responses now include each rejected key, current status, and rejection reason. The owner UI shows up to five such details plus a count for any remaining keys. This makes any stale or changed field selection actionable without admitting it to the batch.

## Verification

- A disposable Django test database reproduced Cathedral Steel's shape: one saved Portuguese About translation, 15 failed fields, the actual five video UUIDs and FAQ legacy IDs, a non-retryable `ProviderHTTP400` classification, and one deliberately stale source fingerprint among the failed cells.
- The owner API accepted the 15 failed keys as one pending Portuguese batch. A mocked worker invocation completed exactly one batch; the saved About translation survived, and all 15 fields became generated. The test refresh ledger moved from 2/5 to 3/5 only inside the disposable test database.
- A separate mocked API test confirms a generated field in a missing-field batch receives a 409 identifying its key and `status_not_eligible` reason.
- Backend focused tests: 22 passed.
- Frontend translation generation tests: 13 passed.
- Targeted ESLint and TypeScript `--noEmit` passed.

## Remaining state

- Active customer allowance remains 2/5 refreshes used (3 remaining).
- Active staging platform budget remains 5/6 requests used (1 remaining).
- Automatic worker polling remains disabled. No owner action or actual Portuguese batch was executed in this checkpoint.

## Next safe step

The owner may retry Portuguese through the language-level failed-batch action. If the current review and submitted keys still differ, the UI will now show the rejected key and reason. Reconfirm the resulting pending scope and available request capacity before any separately authorized scoped-worker execution.
