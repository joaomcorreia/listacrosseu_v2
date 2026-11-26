# ListAcrossEU Category Engine — Phase 03.4 Checkpoint

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`
Scope: migration reconciliation and isolated SQLite rehearsal only. No Category Engine implementation was started.

## Migration chain

Migrations 0059–0069 are present in the authoritative workspace. 0059 is tracked; 0060–0069 are untracked development files and remain uncommitted. No missing numbered migration or graph conflict was found. Dependencies resolve as: 0059→0058; 0060→0059; 0061→0060; 0062→0061; 0063→0062; 0064 and 0065 branch from 0063; 0066 merges 0064+0065; 0067→0066; 0068→0067; 0069→0068. Auth-user dependencies are present where required.

0064 adds MFA storage; 0065 adds MicroSite heading/body appearance fields; 0066 is a no-op merge; 0067 adds global/owner page order; 0068 changes the TOTP state/device relation from one-to-one to support multiple devices; 0069 adds secret-free recovery-event auditing. `makemigrations --check --dry-run` and Django system checks passed with both the local framework and isolated production-version framework.

## Isolated migration rehearsal

The Phase 03.2 verified backup remains untouched at `I:\JCW-BACKUPS\ListAcrossEU\phase03-2-verified-20261125T180225Z`. Its local database snapshot hash was verified as `47b6103acf7fa8cf18110c30c827e828cb6a410a3c39d558260158858f3aaf02`.

Fresh disposable copies were created under `I:\JCW-BACKUPS\ListAcrossEU\phase03-4-migration-rehearsal-20261125T234919Z`. The plan contained only 0068 and 0069. Both migrations applied successfully to the restored local development copy using Django 6.1.3 and to a second copy using Django 5.1.15 / DRF 3.16.1 / django-filter 25.1. This is a framework-version rehearsal, not a full rehearsal against production data or production SQLite 3.45.1.

Post-checks on both upgraded copies: SQLite integrity `ok`, zero foreign-key violations, latest listings migration 0069. The rollback rehearsal database also has integrity `ok` and zero FK violations; its migration state remains 0068 after the expected downgrade failure described below. The active development DB was inspected read-only: integrity `ok`, zero FK violations, still at 0067. No command targeted the active database.

Preservation checks against the Phase 03.2 snapshot matched all pre-existing application table counts and row fingerprints, including businesses, categories, aliases, suggestions, category assignments, translations, MicroSite appearance defaults and page-order settings. Counts include 12,578 businesses, 274 categories, 261 aliases, and 89 additional-category assignments. MFA enforcement remained OFF; no MFA state/device/recovery-code records existed in the source or were added by migration. New recovery-event table is empty.

## Tests

- MFA suite on isolated SQLite: 36 tests, 34 passed, 0 failures, 0 errors, 2 PostgreSQL-only tests skipped as expected.
- MicroSite defaults/catalog regression tests: 9 passed.
- Production-framework integration test: 1 passed under Django 5.1.15; Django's test runner used a disposable in-memory DB.
- No test accessed or changed real staff accounts.
- Test-only pinned dependencies were installed under the disposable rehearsal directory, not into the project environment.

SQLite does not prove PostgreSQL row-lock behavior. The prior PostgreSQL-only concurrency checks remain unverified for this environment.

## Rollback limitations

On a disposable copy, 0069→0068 succeeded but dropped the recovery-event table and its synthetic audit row. 0068→0067 failed with `UNIQUE constraint failed` after two devices were created for one state, because the old schema only supports one device. The migration remains recorded at 0068 and the DB passes integrity/FK checks. Reversing 0064 or earlier would remove MFA data and is destructive. For an applied production migration, prefer restoring a verified pre-migration backup rather than attempting a reverse migration after data has accumulated.

## Production-data blocker and release readiness

Production was previously confirmed as SQLite 3.45.1 at `/var/www/listacross.eu/shared/db/db.sqlite3`, with listings migration 0058 and 98 total rows. No authorized, consistent production database copy was available. The old 2026-11-23 SQLite file lacks provenance documentation and was not used. Therefore a complete 0058→0069 rehearsal against a production-consistent copy remains outstanding. Do not infer production-data safety from this local backup test.

Production Django is 5.1.15; local development uses Django 6.1.3 / SQLite 3.53.1. The isolated production-framework copy used SQLite 3.53.1, not production's SQLite 3.45.1. Active production package inspection also found `cryptography` and `qrcode` absent; these are MFA runtime readiness requirements before activation.

Production source provenance remains unresolved and Cloudflare configuration verification is outstanding. These remain deployment blockers. The migration files 0060–0069 being untracked is an additional release-lineage risk.

## Port registry

Conflict check found no collision. The central registry now records local frontend/backend 3012/9052 and Netcup production loopback upstreams 3004/8004, alongside the existing 8787 assignment: `C:\projects\JCW-DOCS\shared\LOCAL-PORT-REGISTRY.md`. No listener or service was changed. The final health probe from this restricted execution context was blocked by local socket permissions; prior environment verification had both local services healthy.

## Outcome

Migration 0068/0069 rehearsal against isolated development-data copies passed integrity and preservation checks. The production-data rehearsal, production SQLite 3.45.1 validation, source provenance, Cloudflare verification, and MFA runtime dependency provisioning remain blockers. Do not authorize production migration or MFA activation on this evidence alone. No application source, database, service, port, Git history, production system, or verified backup was modified.

Artifacts: `I:\JCW-BACKUPS\ListAcrossEU\phase03-4-migration-rehearsal-20261125T234919Z` (including verification JSON and test logs).
