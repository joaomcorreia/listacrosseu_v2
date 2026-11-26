# Category Engine Phase 04.6 — Local Activation Checkpoint

**Date:** 2026-11-26  
**Workspace:** `C:\projects\listacrosseu-live-local-20261121`  
**Branch:** `feature/category-engine`  
**HEAD:** `69918f8` — `Honor configured category assignment limit`  
**Previous phase commit:** `897c6b7` — `Implement Phase 04.5 category workflow`

## Scope and safety

- Work was performed in the authoritative workspace only. No worktree or project directory was created.
- No production access/deployment, service outside ListAcrossEU, generated website, or database other than the active local DB and its disposable rehearsal copy was used.
- MFA enforcement remains disabled (`STAFF_MFA_ENFORCEMENT_ENABLED=0`).
- No proposal was approved or published. No manual listing, category, or assignment changes were submitted.
- Existing worktree changes outside the two category-engine commits were preserved.

## Review, validation, and commits

- Phase 04.5 was reviewed and committed as `897c6b7e7859f933663bb4b032dcbb1a04adaadd` after 51 targeted Django tests passed, `makemigrations --check --dry-run listings` reported no changes, TypeScript passed, and modified-file ESLint had no errors. Its staged-file sensitive-data scan had one heuristic test-fixture password match, manually reviewed as test-only; no credential/key patterns were found.
- Interactive owner-form verification found the Add Your Business path still hard-coded a two-category additional limit. It now reads the configured assignment limit, displays the remaining additional slots after primary selection, and caps additional selections accordingly. This was validated with ESLint, `tsc --noEmit`, `git diff --check`, a credential-pattern scan, and the local browser workflow. The correction is commit `69918f8`.
- `npm run build:windows` could not run because its referenced `frontend/scripts/build.ps1` is absent. A direct production build was started with the local backend URL and `STAGING_NOINDEX=1`, remained at “Creating an optimized production build” for over four minutes without further output, and was stopped. The existing local development frontend remained available and served the corrected code after reload.

## Database backup and migrations

- Fresh SQLite online backup: `I:\JCW-BACKUPS\ListAcrossEU\phase04-6-local-activation-20261126T073043Z\active-local.sqlite3`
- Manifest: `I:\JCW-BACKUPS\ListAcrossEU\phase04-6-local-activation-20261126T073043Z\manifest.json`
- Backup and restore-to-memory validation: `integrity_check=ok`, zero foreign-key violations; source hash did not change during backup.
- Pre-migration and backup counts: 12,578 businesses; 274 categories; 12,577 businesses with primary categories; 89 additional-category edges. Active DB was at listings migration 0067.
- Rehearsed migrations 0068–0075 on a disposable copy; all applied successfully. Counts and assignments were unchanged, integrity and foreign-key checks passed, and MFA enforcement remained false.
- Applied 0068–0075 to the active local DB after rehearsal and backup validation. Post-migration counts remained 12,578 businesses, 274 categories, 12,577 primary assignments, and 89 additional assignments; integrity passed with zero foreign-key violations. Latest listings migration is 0075.

## Private proposal staging

- Source: `research\category-engine\phase04.3-20261126T150000Z\review_ready_import.csv`
- 513 proposals; SHA-256 `3a2b0943afd69c8e3b70a315e81756263c52f245d15658aa28772b018ac0bf8f`.
- Preview validation: 513 normalized; zero errors; 512 warnings.
- Staged in batch 1, privately and without approval/publication. Current candidates: 513 pending, 0 approved/imported; 0 aliases. Categories, businesses, and assignments did not change during staging.

## Local services and browser checks

- Backend is running from this workspace on reserved port 9052; `http://127.0.0.1:9052/healthz/` returned HTTP 200.
- Frontend is running from this workspace on reserved port 3012; `http://localhost:3012/` returned HTTP 200. The existing frontend process hot-reloaded the selector correction; the build attempt did not replace or restart it.
- The backend category-assignment policy endpoint returned `max_categories=6`.
- In the interactive owner dashboard, Add Your Business displayed “up to 6” before a primary category was selected. After selecting “Plumber”, it displayed “up to 5”; five additional category rows were added, then the Add category control disappeared. No form submission occurred.
- Existing public MicroSite `http://localhost:3012/en/netherlands/amsterdam/cathedral-steel` rendered its business content, navigation, location, language and footer successfully. The editor showed it as published with a functioning live URL.
- The Admin tab currently shows the Django login screen. Protected Category Engine Admin pages have **not** yet been interactively verified. The user was asked to complete login in the open browser tab without sharing credentials; awaiting that handoff.

## Manual inspection URLs

- Django Admin: `http://localhost:9052/admin/`
- Category import batches: `http://localhost:9052/admin/listings/categoryimportbatch/`
- Candidate review queue: `http://localhost:9052/admin/listings/categoryimportcandidate/`
- Proposal upload/preview: `http://localhost:9052/admin/listings/categoryimportbatch/upload/`
- Owner Add Your Business selector: `http://localhost:3012/en/dashboard?section=list-business&business=12591`
- Existing Cathedral Steel MicroSite: `http://localhost:3012/en/netherlands/amsterdam/cathedral-steel`

## Remaining gate

## Admin verification addendum

- Admin was verified in the existing Chrome profile labeled **Joao**, using its already authenticated Django Admin tab. The separate Admin window in the Cathedral Steel profile was left untouched. No password or session was changed, reset, or logged out.
- Batch 1 loaded in Admin as **In review**, with the expected source metadata and SHA-256. Candidate review loaded with **513 pending, 0 approved, 0 rejected**.
- The queue counters show **0 restricted-review candidates** and **513 unresolved parent source labels**. The restricted-review filter, visibility filters, and the candidate fields for `restricted_review_required` and `restricted_review_approved` are present. The separate restricted-proposal research set was not staged as part of the 513-row batch.
- Candidate “Butcher Shops” had suggested parent “Shopping & Retail” and source parent label “Food Retail,” but no mapped parent category. The Admin **Dry-run selected approvals without saving** action passed for this one pending candidate and explicitly reported that all temporary writes were rolled back. Its status remained pending; the queue remained 513 pending and 0 approved. This verifies a missing parent mapping does not block the approval path while creating no category.
- No candidate was approved, rejected, or published. Existing business/category/assignment counts remain as recorded above; the dry run rolled back all temporary category and audit writes.

Phase 04.6 Admin verification is complete. Keep the authenticated Joao profile intact and await user approval before any further actions.
