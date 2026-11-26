# ListAcrossEU Category Engine — Phase 03.5 Safe Local Development Baseline

Date: 2026-11-26
Authoritative workspace: `C:\projects\listacrosseu-live-local-20261121`
Scope: read-only baseline preparation. No code, database, service, port or Git history changes were made. No production access occurred.

## Backup revalidation and subsequent changes

The verified Phase 03.2 backup at `I:\JCW-BACKUPS\ListAcrossEU\phase03-2-verified-20261125T180225Z` remains intact. Its workspace verification reports 62,381 source files matched, no missing/extra/unreadable/mismatched paths, and a 62,382-file snapshot including the active-database artifact. The active database snapshot hash remains `47b6103acf7fa8cf18110c30c827e828cb6a410a3c39d558260158858f3aaf02`; database verification records integrity `ok`, zero FK violations, and 12,578 businesses.

The authoritative workspace and backup have the same HEAD (`5b16a2f42c852500b94ec929da2d51e2ceb6aefc`) and the same Git status inventory (144 status entries). SHA-256 comparisons for every currently modified tracked file and every untracked file show only two subsequent files absent from the backup: `backend/docs/category-engine-phase-03-4-migration-reconciliation-20261126.md` and `backend/docs/category-engine-phase-03-4-1-production-upgrade-rehearsal-20261126.md`. These are documentation checkpoints; no subsequent application or database file differences were found in that set. The verified backup was not changed.

## Current Git baseline and worktree inventory

- Branch: `main`; HEAD: `5b16a2f42c852500b94ec929da2d51e2ceb6aefc` (`Keep private MicroSite drafts out of public listing responses`, 2026-11-22).
- 79 tracked files modified: 29 backend and 50 frontend.
- 76 untracked files: 48 backend, 24 frontend, and 4 deployment documentation/example files.
- Backend modified work spans settings/runtime, content and hero settings, listing APIs/models, category/location and category assignment surfaces, registration/claim/approval/translation, MicroSite defaults, and tests.
- Backend untracked work includes migrations 0060–0069, MFA storage/enforcement/recovery, business approval and translation worker modules, tests, an isolated runtime lock, launcher and documentation.
- Frontend modified work spans localized routing/SEO, listing and dashboard/MicroSite views, operations settings, appearance/order, translations and tests. Untracked UI includes staff MFA, approval operations, MicroSite appearance/accordion/upload components, page ordering and tests.
- `deploy/` has four untracked documentation/example files; these are configuration guidance/examples, not proof of a release package.
- `backend/docs/` contains Category Engine audit/design/checkpoints and MFA docs. The Phase 03.4 and 03.4.1 checkpoints postdate the verified workspace snapshot.

This is a file inventory, not a line-by-line correctness/security approval of all unfinished code. Preserve the complete dirty state before any implementation work.

## Migration reconciliation

Migration files 0060–0069 all exist but are untracked. The active development DB records `listings` migration 0067 as latest. Read-only checks today report SQLite integrity `ok`, zero FK violations, 12,578 businesses and 274 categories. Do not remove, regenerate, reorder or rewrite the untracked historical migration files: 0060–0067 are already represented in the active database migration ledger, and 0068–0069 were tested only on isolated copies.

The reviewed dependency chain remains: 0059→0058; 0060→0059; 0061→0060; 0062→0061; 0063→0062; 0064 and 0065 branch from 0063; 0066 merges 0064+0065; 0067→0066; 0068→0067; 0069→0068. 0064 is MFA storage, 0065 MicroSite text colors, 0067 page ordering, 0068 multiple MFA devices, and 0069 MFA recovery-event audit storage. The Phase 03.4 disposable migration and rollback findings remain applicable. The active DB and MFA enforcement setting were not changed during this phase.

## Private/ignored versus Git-eligible material

Confirmed ignore rules cover `backend/.env`, `backend/.env.*`, `backend/.codex-recovery-*`, and `backend/media/`. The active recovery DB is ignored. None of the untracked path names matched environment files, SQLite/DB files, private keys, credential/secret names, logs, media or upload paths. This was a path/inventory review, not a secret-scanning certification of file contents.

Likely Git-eligible after review: application source, migration files, tests, lockfiles, launcher scripts, non-secret deployment examples and documentation. Keep local environment files, recovery/production databases, backups, media/uploads, caches, generated build output, logs, credentials and keys out of Git. Before staging, run an explicit staged-path allowlist and secret scan; inspect all deployment examples and lockfiles for environment-specific values. Do not blanket-add the tree.

## Unfinished work and Category Engine overlap

Unfinished changes include staff MFA steps (models/services/endpoints/UI and 0064/0068/0069), approval notifications/workflows (0063 and related APIs), MicroSite defaults/colors/page ordering (0060/0065/0067), claim drafts (0061), registration shared throttling (0062), translation workers/translations, and public multilingual canonical routing/SEO. These should be preserved and checkpointed as existing work, not rewritten as part of category implementation.

Category work will intersect the existing `Category` and business assignment models, assignment validation, category suggestions/moderation, category API and autocomplete, localized category/country/city routes, sitemap/canonical URL behavior, and MicroSite category links. The currently modified frontend location-page implementation is a direct route/SEO overlap. Before implementation, map current category IDs, assignment rules and public paths against the Phase 01 audit, then isolate category-specific changes and tests without changing those identifiers or URLs.

## Proposed Git checkpoint and branch strategy (not executed)

1. Keep current `main` at `5b16a2f42c852500b94ec929da2d51e2ceb6aefc`; do not reset, stash, clean, switch or commit before approval.
2. After approval, create a preservation checkpoint branch from this exact HEAD and capture the complete reviewed dirty worktree, including untracked application/migration/test/docs files, as an explicitly named WIP checkpoint. Do not include ignored runtime/private files. Use a staged-path allowlist and verify the staged diff and secret scan before committing.
3. Keep the checkpoint as the recovery baseline; do not treat it as production-ready or deployable.
4. Create a separate Category Engine feature branch from the approved checkpoint, with category-only commits and disposable-database tests. Keep MFA and unrelated work intact and avoid mixing their changes into Category Engine commits.
5. Reconcile any overlap by reviewing small diffs and migration dependencies; never rewrite migrations already recorded by the active database.

This branch/commit plan is a proposal only. No branch or commit was created.

## Isolated database and migration testing procedure

- Never use the active development DB for migration rehearsals. Create each test DB from a fresh SQLite online backup/restore of the verified source; record source hash, destination hash, and provenance.
- Run `showmigrations`/migration plan against the copy; review all operations/dependencies before applying. Keep MFA enforcement disabled in test settings unless a specific isolated security test explicitly requires enabling it.
- Apply only the requested chain to the disposable copy. Then run Django system checks and migration consistency checks; SQLite `integrity_check`, `foreign_key_check`; table/row counts and fingerprints for businesses, users/accounts, claims, categories, translations, assignments, MicroSite settings and relationships.
- Run focused automated tests using only the disposable DB. Disable outbound email, payment, AI, analytics and other external integrations. Use isolated temporary ports if service-level tests are later authorized.
- Rehearse rollback by restoring a separate copy of the verified pre-migration backup. Prefer backup restoration over reversing data-bearing migrations such as 0069/0068 after records exist. Never overwrite the source backup or active DB.

## Ports and separate readiness gates

Central `C:\projects\JCW-DOCS\shared\LOCAL-PORT-REGISTRY.md` records local ListAcrossEU frontend/backend ports 3012/9052 and Netcup production loopback upstreams 3004/8004. No assignment change is proposed. This checkpoint did not restart services or conduct socket probes.

**Local development readiness:** the recovery snapshot and active DB are valid; migration state is 0067. The broad dirty worktree is not yet checkpointed, migrations 0060–0069 remain untracked, and unfinished overlapping features need preservation/review. Category Engine implementation should wait for approval of a safe Git checkpoint and migration-file inclusion plan.

**Production/deployment readiness:** still NO-GO. Phase 03.4.1 remains blocked on approved production backup-only access and a consistent production DB copy. Production source provenance and Cloudflare verification remain outstanding. Do not infer deployment readiness from local tests or this baseline. Production migration rehearsal and separate deployment authorization remain mandatory.

## Outcome

Baseline prepared and saved for review. No application files, database, backup, service, port assignment, Git branch or commit was changed. No Category Engine implementation was started. Await approval before checkpointing or implementation.
