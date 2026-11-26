# ListAcrossEU Category Engine — Phase 04.4 Checkpoint

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`
Branch: `feature/category-engine`
Preservation baseline: `787c2a02837ad4b017d9e513608a5970f3bf756e`

## Status

The controlled category proposal import and staff review workflow is implemented and tested on isolated, in-memory SQLite. No taxonomy candidate was staged into the active database, no active database migration was run, and no candidate was approved or published. Pending Phase 04.3 candidates remain pending review; this implementation does not treat any candidate as approved.

## Workflow

1. In Django Admin, choose **Categories → Import proposals for review** (or use the **Category import batches → Upload category proposals** link).
2. Upload UTF-8 CSV or JSON and select **Preview / dry run**. This validates input and shows collision/restricted warnings without writing records.
3. Select **Stage private proposals** to create an audit batch and pending candidate/alias rows. Re-uploading the same bytes with the same source and version is idempotent.
4. Review and edit each candidate in **Category import candidates**. Resolve parent references, map an existing category where appropriate, and review external references. Existing categories are not renamed, reparented, made public, or reassigned by this path.
5. Use **Dry-run selected approvals without saving** to exercise approval constraints inside a transaction that is rolled back, then **Approve selected proposals** to make the selected canonical categories public. Parent candidates selected together are processed before their children.
6. Review aliases independently in **Category import aliases**. Alias approval is separate from canonical-category approval.

Staff rejection and approval actions write import audit events. Django Admin object history records proposal edits. Pending proposal and alias rows are separate from `Category` and `CategoryAlias`; public APIs, selectors, MicroSites, and sitemaps therefore cannot expose them.

The upload accepts CSV or JSON. The Phase 04.3 candidate headers `candidate_key`, `proposed_canonical_name`, `proposed_slug`, `description`, `parent_source_name`, `localized_names`, `localized_slugs`, `external_source`, `external_version`, `external_identifier`, `source_label`, `source_url`, `proposed_visibility`, and `review_notes` are recognized where applicable. JSON may be a candidate list or `{ "metadata": {...}, "candidates": [...], "aliases": [...] }`. Supply a source name and, when source references lack row-level attribution, the source attribution/reuse notice in import metadata or the upload form. A reference must include scheme/source, identifier, and version. Aliases can carry `term` and `language_code`. Unresolved/quarantined references are rejected. Existing category matches are warnings only and require explicit review/mapping. The Phase 04.3 value `not_public_until_approved` is stored as a normal visibility proposal while the separate candidate status remains pending; it does not publish the row.

## Safeguards

- No update/delete of existing `Category` rows is performed by approval. Mapping a proposal to `existing_category` adds only reviewed source-reference mappings; business assignments and category URLs remain untouched.
- Pharmacy IDs 44/201 and Barber 94/Hair Salon 95 are not merged or renamed. Tests preserve the isolated fixture records and business assignment.
- Alias candidates are never auto-approved; the 3,243 Phase 04.3 alias suggestions remain proposal data only.
- Restricted flags and every non-normal visibility mode require the explicit `restricted_review_approved` staff review field before approval.
- Alias normalized-term uniqueness remains enforced by the existing database constraint. Conflicts are warned in preview and rejected transactionally on approval.
- Candidate key and batch checksum constraints prevent duplicate staging. Name/slug collisions and known taxonomy matches are surfaced for review. Invalid slugs and hierarchy cycles are rejected.
- Bulk category approval and alias approval are atomic. Any invalid selected item rolls back the complete action. Dry-run uses the same approval implementation and then rolls the transaction back.
- Legacy direct Category CSV import is redirected to the proposal workflow; read-only category export remains available.
- No generated-website category functionality was changed. Generated website category separation remains as documented in the approved architecture.

## Migrations

Four additive migrations are required before using the feature:

- `0070_controlled_category_import`: Category description and alias language metadata; private import batch, candidate, alias proposal, and audit models; payload/candidate uniqueness constraints.
- `0071_category_import_parent_candidate`: parent proposal relationship for hierarchical staged candidates.
- `0072_category_reference_version_attribution`: version and attribution fields for external classification references.
- `0073_category_import_existing_parent`: staff-selected existing category parent for a pending proposal.

Dependencies are sequential from migration 0069. Historical migrations 0060–0069 were not edited. The new migrations have only been applied by Django’s isolated in-memory test database. They have **not** been applied to the active development database or any populated database. Existing category references retain empty-default version/attribution values until explicitly updated through a reviewed import.

## Verification

Test command (PowerShell, from `backend`):

```powershell
$env:CATEGORY_IMPORT_TEST_MODE='1'
.\.venv\Scripts\python.exe manage.py test listings.tests_category_import_engine listings.tests_admin_import_export listings.tests_visibility_policy listings.tests_category_directory listings.tests_multi_category listings.test_category_hierarchy listings.tests_cuisine_categories --settings=listacrosseu_backend.category_import_test_settings --verbosity 0
```

Result: **46 tests passed**, 0 failed. The in-memory suite included migration application through 0073 and covered CSV/JSON parsing, non-writing preview, pending isolation, idempotency, name/slug/reference collision warnings, parent hierarchy and bulk order, approval dry-run rollback, restricted-category guard, independent multilingual alias approval, alias conflict rollback, atomic failed-approval rollback, existing category/business preservation, and legacy category import redirect. Existing category admin, visibility, directory, hierarchy, cuisine, and multi-category tests also passed.

The actual Phase 04.3 `review_ready_import.csv` was also previewed read-only on a disposable in-memory schema: 513/513 candidates normalized, 0 validation errors, 513 parent-resolution warnings, and 0 database writes. External parent labels are intentionally not auto-linked to candidate names; staff must map or create an approved parent relationship before approval. All 513 remain pending human review.

Also passed:

- `manage.py makemigrations --check --dry-run listings --settings=listacrosseu_backend.category_import_test_settings`
- `manage.py check --settings=listacrosseu_backend.category_import_test_settings`
- `git diff --check` on the implementation files. Repository-wide diff checking also reports a pre-existing trailing blank line in the already-modified Phase 03 architecture document; that file was left untouched.

The test process emitted a missing local `staticfiles` directory warning and expected 400-level request logs from existing dashboard validation tests; all 46 tests passed. This is not browser-based visual verification.

## Rollback and recovery

Before any future populated-database migration, take and verify a transaction-consistent SQLite backup using the approved central backup process. Migration rollback is by restoring the verified pre-migration database backup. Category approvals are atomic per selected bulk operation. A failed action leaves no partial category/reference/audit writes. After a successful approval, do not delete categories as an ad hoc rollback: businesses, references, aliases, parent links, or URLs may have begun using them. Correct a taxonomy entry through reviewed staff action; for a broader import recovery, restore the pre-import database backup during a controlled maintenance/recovery procedure. Preserve the import batch and audit records during ordinary review.

## Remaining blockers and next step

- Review and approve the four migrations before applying them to any populated database.
- No Phase 04.3 candidate dataset has been approved; no import should be run until candidate-level staff approval is complete.
- Cross-language aliases share the existing global normalized-term uniqueness rule; the workflow preserves language metadata but does not allow the same normalized term to target multiple categories in different languages.
- The upload screen was exercised with Django’s test client, not an interactive browser.
- No active database, services, ports, production systems, commits on the preservation branch, remote repository, or deployment target were touched.

Phase 04.4 stops here. No category import into the active development database was performed.
