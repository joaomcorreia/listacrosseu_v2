# ListAcrossEU Category Engine — Phase 03.1 Implementation Safety Checkpoint

Date: 2026-11-25
Workspace reviewed: C:\projects\listacrosseu-live-local-20261121
Scope: read-only workspace, migration, compatibility, lineage, ports and recovery assessment. No application changes, migrations, database writes, Git operations, service restarts, port changes or deployment occurred.

## Executive result

**NO-GO for Category Engine implementation at this checkpoint.** The approved Phase 03 design is ready for planning, but its implementation prerequisites are unresolved:

1. 152 modified/untracked Git status entries existed at inventory time, including 73 untracked application/config files and the untracked 0060–0069 migration chain. The CSV is included in the captured 152 entries. This Phase 03.1 report was added after capture, so current status has one additional documentation entry.
2. Historical release records identify C:\projects\listacrosseu-clean as the source of truth as of 2026-11-04/05, while the user-approved audit workspace is C:\projects\listacrosseu-live-local-20261121. Their intended release lineage has not been reconciled.
3. Production settings require an injected DATABASE_URL. No approved runtime configuration was read, so the intended deployment engine and applied migration state remain unconfirmed.
4. Migration 0054 explicitly rejects non-SQLite, and depends on SQLite triggers/custom function behavior. Full PostgreSQL migration support is therefore not established.
5. The active local DB checkpoint is through 0067; 0068 and 0069 remain pending. Do not apply or roll back migrations during Category Engine preparation.
6. The central I: backup location exists and has ample free space, but its existing pre-MFA snapshot is from 2026-11-24 and does not preserve the current workspace state.

## 1. Complete modified/untracked file inventory

At capture, Git reported 152 entries: 79 modified tracked files and 73 untracked files. Categorization was 142 application/configuration files and 10 documentation files. No modified/untracked database or generated-runtime file was in Git status. The complete path/status inventory is:

[CSV worktree inventory](C:/projects/listacrosseu-live-local-20261121/backend/docs/category-engine-phase-03-1-worktree-inventory-20261125.csv)

The inventory includes the CSV itself as it existed at capture. This Phase 03.1 report was added after capture; current status therefore has two more documentation entries than the captured count. All files and Git state were preserved.

### Application and unfinished work represented in the inventory

The 142 application/configuration entries span several unfinished areas and share many of the same files:

- **MicroSite / Operations:** modified backend models, dashboard and operations APIs, serializers, defaults, shared layout, claimed/free renderers, owner editors, appearance, language selection, accordion, preview, upload controls, page ordering and videos-related components/tests.
- **Multilingual routing and SEO:** route proxy, localized route/canonical resolver, business/category catch-all pages, language selectors, sitemap/location pages and SEO helpers.
- **MFA/security:** untracked staff MFA service/middleware/API/UI, reset command, security tests and migrations 0064/0068/0069; enforcement has remained an explicitly separate activation decision.
- **Approvals and registration/security:** untracked business approval APIs/services, notification code, claim/security tests and migrations 0061–0063.
- **Translation workflows:** modified translation APIs/services/budget code and untracked worker commands/tests.
- **Generated website editor:** modified shared editor/SEO paths and translation/media dependencies.
- **Dependencies and launch configuration:** modified package manifests/lockfiles and requirements, untracked runtime lock and local backend launcher.

The highest Category Engine overlap risk is backend/listings/models.py, category/listing APIs and serializers, category selection/onboarding, dashboard/claim paths, MicroSite rendering, localized route resolver, migration history and the shared test files. These files already contain unrelated unfinished work; future changes must be reviewed against their current diffs and applied only after an approved baseline is established. Do not replace whole files from HEAD or copy another workspace over them.

### Ignored/runtime/database/private files

Git’s ignored-file inventory contained 57,556 files at inspection. Summary: approximately 53,128 frontend/backend generated/runtime files, 2,028 media files, 31 temporary/research files, 3 database-extension files, 1 private environment file, and 2,365 other ignored files. The ignored state is not in the status CSV; it must be included in a full recovery snapshot or explicitly accounted for in a manifest.

Key metadata only (contents were not read):

- Active local DB checkpoint: backend/.codex-recovery-02b-test.sqlite3, 62,722,048 bytes, last modified 2026-11-24 21:29.
- backend/db.sqlite3 exists but is 0 bytes and is not the authoritative populated DB.
- backend/.env exists (243 bytes); its contents/secrets were not inspected or copied into this report.
- Frontend node_modules and .next exist.
- 1,984 media assets plus 44 other media files were ignored by Git.
- No database or private environment file was part of the modified/untracked Git status list.

The inventory report should not be interpreted as permission to expose, print, stage, or upload the private environment file, databases, media or generated artifacts.

## 2. Preservation strategy for all current work

Before any implementation:

1. Freeze edits long enough to capture a timestamped filesystem inventory and SHA-256 manifest of every tracked, modified, untracked and ignored file. Include the .git directory, all untracked application files, migration files, local launchers, docs, private configuration, databases, media and generated state. Keep private files access-restricted.
2. Create a unique, create-once full workspace snapshot under the I: central backup root. Do not overwrite the pre-MFA backup or any existing target. Keep a manifest containing relative path, byte length, hash, attributes and copy/verification result; separate secret-bearing files in a restricted area or encrypted archive.
3. For the live SQLite DB, use SQLite’s online backup API to create a consistent snapshot rather than copying the open database file. Run integrity_check, compare expected business/category counts and migration ledger on the copy, hash it, and test restore into a separate disposable location. Never run checks that write to the authoritative DB.
4. Verify the copied file hashes against the source manifest; record skipped/changed/unreadable files and retry or stop on mismatch. Keep a second independent copy if available; I: is a local central destination, not proof of off-device backup.
5. Test restoration of source files and the DB snapshot in an isolated directory before relying on the backup. Do not restore onto the authoritative workspace or any service path.
6. Preserve the existing backup I:\JCW-BACKUPS\ListAcrossEU\pre-mfa-20261124 unchanged. It contains a prior workspace snapshot directory, checkpoint/rollback notes and a SHA-256 manifest, but it is a pre-MFA historical checkpoint rather than a backup of the current state.

Read-only destination check: I:\JCW-BACKUPS\ListAcrossEU exists; the pre-mfa-20261124 directory exists and is readable. Its ACL lists SYSTEM, Administrators and the current user with full control. I: had approximately 1.42 TB free. No new backup was created and no old backup was modified in this phase.

## 3. Migrations and risks

### 0054_business_public_lookup_key.py

- Dependency: listings.0053_business_moderation_visibility.
- Adds Business.public_lookup_key, populates it in batches from name/slug/ID, and adds two lookup indexes.
- Installs SQLite triggers to keep the key current on insert and name/slug changes. Trigger SQL calls listacross_public_key_v1, a SQLite-registered function.
- A RunPython guard explicitly raises on any database vendor other than SQLite. This is intentional fail-closed behavior, not a transient migration issue.
- PostgreSQL risk: a fresh/full PostgreSQL chain stops at 0054. Bypassing the guard would not make the SQLite trigger SQL or registered UDF available. Do not fake/mark 0054 applied or remove the guard. Actual supported deployment must be determined before a migration plan.
- Reverse operations drop the triggers and then remove indexes/field. This removes the materialized public lookup key and can break code expecting it; restore/forward repair requires rehearsal.

### 0068_staff_mfa_multiple_devices.py

- Dependency: listings.0067_microsite_page_order.
- Changes StaffTOTPDevice.state from one-to-one to a many-device ForeignKey and adds device_name. This enables independent authenticator devices per staff state.
- No data migration is defined. SQLite may rebuild the table for the constraint change; rehearse on a disposable copy and verify all devices.
- Reversing after multiple devices exist may fail when restoring the one-to-one uniqueness constraint; names and multiple-device support would be lost or require a deliberate data policy. MFA data must not be rolled back casually.

### 0069_staff_mfa_recovery_events.py

- Dependencies: listings.0068 and swappable AUTH_USER_MODEL.
- Creates StaffMFARecoveryEvent with a nullable user reference and secret-free recovery action/reason, username/operator identifiers, security-version values and timestamp.
- It creates an audit table; it does not activate MFA. Reverse migration deletes the table and its recovery-event history. Retention/privacy for operator and username fields should be settled before operational rollout.

Phase 01’s database checkpoint says listings migrations are applied through 0067; 0068–0069 are pending. Migration source files 0060–0069 are currently untracked in this Git worktree, so their presence in the working directory is not proof that the checked-in HEAD or any release candidate contains them. Preserve and review these exact files before creating any later migration. No migration command was run.

## 4. SQLite/PostgreSQL compatibility

- Local production settings accept SQLite or PostgreSQL URLs, but that capability is configuration parsing only; it does not demonstrate whole-project migration support.
- The active development DB checkpoint is SQLite. The established local launcher explicitly points to backend/.codex-recovery-02b-test.sqlite3. backend/db.sqlite3 is empty.
- Migration 0054 is SQLite-only and the historical chain is not PostgreSQL-migratable as written.
- 0068 and 0069 use ordinary Django schema operations that are generally supported by both engines, but no claim of end-to-end compatibility is made without running them in isolated databases on the actual target engine.
- Existing PostgreSQL test-only schema synchronization is not evidence that historical migrations run under PostgreSQL.
- Required before implementation migration design: establish the intended deployment engine, inspect the real release’s applied migration state using approved read-only access, preserve migration 0054’s guard, and rehearse any proposed engine-specific change on an isolated disposable DB. Do not change the DB engine to make tests pass.

## 5. Deployment/release lineage

Available records are inconsistent in date/scope and do not identify the current authoritative release candidate:

- JCW-DOCS ListAcrossEU Project Status (last reconciled 2026-11-05) identifies source workspace C:\projects\listacrosseu-clean and main at 318d15311c600908ec6e2be27349a67cb0354ad8. The BusinessWebpage architecture note (2026-11-04) likewise calls listacrosseu-clean the source of truth.
- Those records describe November 4/5 work and staging evidence, not the later user-approved live-local audit workspace at HEAD 5b16a2f42c852500b94ec929da2d51e2ceb6aefc.
- A server backup note says the old jcw-web-01/UpCloud staging context is separate from Netcup production and that its prior backup was incomplete. It is historical; no server was contacted.
- deploy/PRODUCTION_SETTINGS.md says production obtains DATABASE_URL from injected service configuration. The protected runtime configuration and active release were not inspected in this phase. deploy/TRANSLATION_WORKER.md also says the checked-in examples do not establish an authoritative Netcup systemd convention.
- Thus, neither the current code workspace nor historical staging notes alone confirm the Netcup release candidate, database engine or applied migration state.

To confirm the release candidate safely, an authorized operator must identify the intended source commit/worktree, compare it with the current deployment release manifest/commit and approved change record, inspect the effective service configuration without exposing credentials, identify engine/database path and applied migration state read-only, and reconcile any divergence. Do not infer production from directory recency or from the retired/stopped staging records.

## 6. Port assignments and current services

The local port registry at C:\projects\JCW-DOCS\shared\LOCAL-PORT-REGISTRY.md contains only JCW Company Core on 8787; it has no ListAcrossEU entry for 3012 or 9052. The user-reserved ports are nevertheless verified as the actual ListAcrossEU listeners:

| Port | Read-only process evidence | Health |
|---|---|---|
| 3012 frontend | PID 49036, node.exe; parent command runs Next dev on 127.0.0.1:3012; paths resolve under the approved frontend workspace; owner is current user. | http://127.0.0.1:3012/ returned HTTP 200. |
| 9052 backend | PID 48748, python.exe; manage.py runserver 127.0.0.1:9052; paths resolve under the approved backend workspace; owner is current user. Established launcher sets the active SQLite URL/path. | http://127.0.0.1:9052/healthz/ returned HTTP 200. |

Both bind only to loopback. No process was stopped or restarted. Record these reservations in the central port registry only in a separately approved documentation action.

## 7. Recommended Git checkpoint and branch approach

- Keep main at 5b16a2f42c852500b94ec929da2d51e2ceb6aefc. Do not commit this mixed state as one change: it includes unfinished MicroSite/routing/translation/approval/security work and untracked migrations.
- Use the verified full filesystem snapshot as the recovery baseline, not Git alone; ordinary Git commits do not capture untracked/private/runtime files, and broad staging risks including unrelated MFA or data.
- After the release source is confirmed, create a new isolated worktree/branch for Category Engine from the agreed candidate commit. Do not branch from an arbitrary dirty snapshot and do not sync the two historical workspaces.
- Carry across only reviewed Category Engine dependencies from the preserved snapshot. For shared model, API, route and editor files, review and isolate relevant hunks with explicit file hashes. Keep MFA/security work out of category commits unless a separately reviewed shared dependency requires it.
- Before any checkpoint commit, require owner-approved scope, clean candidate diff, migrations present/tracked with their complete dependency chain, secret/data scan, tests on disposable DB and a matching backup manifest. Commit narrowly to a dedicated branch; never force push.
- No commit, branch change, staging or synchronization happened in this checkpoint.

## 8. Blockers before Category Engine implementation

1. Inventory and preserve all 152 captured status entries plus ignored/private state; identify the source/owner and intended disposition of each unfinished workstream.
2. Reconcile listacrosseu-clean and live-local histories and establish which commit/workspace is the authorized Category Engine base.
3. Confirm target deployment engine and applied migration state through approved read-only configuration; do not access production until approved.
4. Resolve the SQLite-only migration 0054 compatibility question for the target engine without removing its guard or rewriting migration history.
5. Reconcile untracked migrations 0060–0069 against the intended branch and active DB migration ledger; keep 0068/0069 pending and MFA off.
6. Create and restore-verify a current full workspace + consistent DB backup under a new unique I: directory; the 2026-11-24 backup is not current-state coverage.
7. Review overlaps in shared category/model/API/autocomplete/MicroSite files before choosing implementation hunks.
8. Confirm port 3012/9052 entries in the central registry and preserve loopback binding.
9. Approve the Phase 03 policy decisions: effective configurable secondary-category default, restricted-category treatment, merge/assignment semantics and category-page SEO thresholds.

## Phase 03.1 checkpoint status

The complete categorized Git inventory is linked above. Read-only service checks returned HTTP 200. The authoritative current development state is preserved. No app code, database, migration, port, branch, service or deployment state was changed. **Await approval before implementation or any backup execution.**

