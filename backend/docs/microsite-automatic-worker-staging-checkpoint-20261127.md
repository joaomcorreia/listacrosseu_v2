# MicroSite Automatic Worker Checkpoint — 2026-11-27

## Workspace and scope

- Authoritative workspace: `C:\projects\listacrosseu-live-local-20261121`
- Branch: `feature/category-engine`
- Implementation base: `dea73d9a0925d7fb9c4e819d51275fa949bc9827`
- Scope: automatic MicroSite queue polling, durable single-job claims, safe stale-claim recovery, graceful shutdown, dashboard status polling, service template, and mocked-provider regression coverage.
- No provider request, budget/refresh change, translation mutation, publication, service start, or production access was performed for this checkpoint.
- Unrelated pre-existing modifications and untracked work were preserved and excluded from the checkpoint commit.

## Implementation and verification

- The owner API continues to enqueue work; it does not call the provider. The dedicated Django management command consumes accepted jobs.
- `--continuous` keeps the worker alive across bounded cycles, polls while idle, and pauses/rechecks when the platform budget is exhausted. Without this option the existing bounded command behavior remains available.
- SIGTERM/SIGINT stops new claims and restores prior signal handlers after shutdown. The systemd example uses `flock`, bounded cycles, restart-on-failure, and a 60-second stop timeout; the worker has no network listener or port reservation.
- Database claim tokens/leases prevent two workers from processing the same live job. A stale claim known to be pre-dispatch is safely requeued. A stale claim after dispatch is marked uncertain and is not automatically retried.
- The worker accepts an optional paired `--business-id` / `--target-language` scope and optional channel filter. Candidate selection and claiming both enforce the scope, so a staging daemon can wait for the approved Spanish action without consuming Cathedral Steel's already-pending Portuguese batch. The default worker remains unrestricted for normal queue processing.
- Owner edits made during provider execution are preserved, and stale source responses cannot overwrite newer work.
- The dashboard continues status polling with capped backoff while a job is active, and treats protected original-title fields as complete.
- Verification already completed with mocked responses: 40 backend tests across worker, translation, and public-projection suites; 20 backend batch/scoped-worker/provider-transport tests; 16 frontend tests; TypeScript, targeted ESLint, and `git diff --check` passed.
- Staging preflight on 2026-11-27: the established launcher selects `.codex-recovery-02b-test.sqlite3` with `STAGING_NOINDEX=True`; Cathedral Steel is configured for `en`, `pt`, `es`; Spanish has 11 missing fields and 5 protected `original-preserved` video titles. A Portuguese batch is separately pending, so Spanish worker activation must use the new business/language/channel scope.
- Scoped-worker regression verification: `listings.tests_automatic_translation_worker` and `listings.tests_per_field_translation` passed (36 tests) after adding the scoped wait behavior.

## Local staging activation requirements

1. Start the backend only through `backend/run_local_backend.ps1`. It selects `backend/.codex-recovery-02b-test.sqlite3` and sets `STAGING_NOINDEX=1`; a bare `manage.py` invocation falls back to the empty `backend/db.sqlite3` and is not the staging runtime.
2. Start the existing frontend on its reserved local port, 3012, and backend on 9052. The worker listens on no port.
3. Confirm the backend's runtime database, `STAGING_NOINDEX=True`, existing migration state, translation feature flags, provider configuration availability (without exposing credentials), queue scope, and budget ledger before enabling the worker.
4. Adopt an approved staging budget increase only through `platform_budget_status("staging", allow_increase=True)` after staging configuration and existing usage/reservations are confirmed. This workflow preserves request rows and used capacity; it does not reset them.
5. Enable `MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED` only in the local staging worker process. Keep `MICROSITE_TRANSLATION_PRODUCTION_WORKER_AUTHORIZED=False`; production settings and services remain untouched.
6. The owner must submit the Spanish Generate action. The automatic worker then processes the accepted job; do not invoke a worker command manually for the live test. The provider allowance is at most one additional request and there are no automatic retries.

The worker must not be started until these staging checks pass. The environment seen by a bare shell currently defaults to `STAGING_NOINDEX=False`, so that shell is not sufficient evidence of staging activation.

## Phase B staging readiness — 2026-11-27

- Worker implementation commits: `b331adc` and scoped staging guard `b990f07`.
- Adopted staging cap using `platform_budget_status("staging", allow_increase=True)`: **8 requests / $0.21**. Usage remains 7 requests; exactly **1 request** remains. All 7 request rows and statuses, used count, reserved cost (`$0.12`), and settled cost (`$0.0007239`) were verified unchanged. Budget is not blocked; 5 requests remain uncertain and remain counted.
- Customer refresh allowance remains **3/5 used, 2 remaining**, renewal 2026-12-23.
- Cathedral Steel owner language configuration: primary English, additional Portuguese and Spanish. Spanish scope has **11 eligible fields / 3,139 source characters**, below the 6,000-character single-batch limit. All 5 video-title fields are protected (`original-preserved`) and excluded. The already-pending Portuguese channel is ignored by the Spanish-scoped worker.
- Frontend `http://127.0.0.1:3012/` returned HTTP 200. Backend `http://127.0.0.1:9052/admin/login/` returned HTTP 200. Both processes were started from this workspace; backend uses the established staging launcher database.
- A continuous worker is running with `MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=1` for this staging process only, scoped to business 12591, target `es`, channel `draft`, with one-job bounded cycles. It is waiting for the owner's Generate action; no provider request has been issued and the budget remains 7/8 used.
- Production authorization remains false. No translation was generated or published. Do not stop the worker before the owner action unless the test is cancelled; it will ignore non-Spanish jobs and pause when the single-request budget is exhausted.

Owner-side Spanish Generate action is the next step. After submission, verify the single provider request, saved translations, protected-title statuses, completion/dashboard state, refresh count, and remaining budget. Stop immediately if the request fails; do not retry.
