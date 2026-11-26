# MicroSite Original Text Protection Checkpoint

Date: 2026-11-26

## Scope and outcome

Implemented field-level original-text protection for MicroSite video titles. The work was based on authoritative workspace commit `053e49794af7ca6fc247a83ed519f1f3d12e472e` on branch `feature/category-engine`.

- Video titles default to `original-preserved` for every source and target language. Their effective status satisfies translation completion and publication readiness.
- Owners can toggle **Keep original text** without queuing translation work, charging credits, or consuming a customer refresh. Unchecking makes a title eligible for an explicitly requested translation; owners can also enter and save a manual title.
- Toggling preservation does not erase a previously saved translation. The saved title reappears when preservation is turned off.
- Protected titles are omitted from worker pending sets, retry scopes, failure transitions, and translation credit reservations.
- A source change makes an opted-in localized title stale. Public rendering falls back to the current source title until its localization is updated.
- An unchanged provider response is not considered a generated translation. Regular unchanged fields remain missing; unchanged video titles resolve to original-preserved under the default preference.
- Dashboard progress counts original-preserved fields as complete while showing them separately from translated fields.

## Verification

- Backend: `backend/.venv/Scripts/python.exe manage.py test listings.tests_microsite_public_projection listings.tests_per_field_translation` — 25 tests passed. Tests use Django's disposable test database and mocked provider responses.
- Frontend: `node --test tests/content-translation-generation.test.mjs` — 15 tests passed.
- Frontend TypeScript: `npx tsc --noEmit` — passed.
- Frontend ESLint: targeted translation component, progress helper, copy module, and regression test — passed.
- Projection coverage includes English and Portuguese source titles, public fallback/rendering, manual localization, source changes, unchanged provider output, and publication readiness.
- Cathedral Steel was checked through a read-only SQLite connection to the local staging database. Portuguese is 16/16 complete: 11 translated and 5 original-preserved; Portuguese is in the ready-language list. Existing text was not edited.
- The staging platform allowance remained at 7/7 requests used. Cathedral Steel retained 2 of 5 customer refreshes. Refresh records and provider request records were only read; no provider request was issued.
- Browser interaction was not run as part of this checkpoint.

## Continuation notes

The active local database still has the historical translation job row marked pending; the review endpoint projects it as done because all Portuguese fields are now either translated or original-preserved. No database state was changed to force this display.

Pre-existing workspace edits and untracked files were left in place and excluded from the implementation commit. No production, new worktree, or additional business was accessed.
