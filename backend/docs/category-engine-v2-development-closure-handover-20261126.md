# Category Engine — V2 Development Closure and Release Handover

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`
Branch: `feature/category-engine`
Final implementation commit: `7f13a3016c2f9d4d75df6f418e5ad512cea20204`

## Closure status

The ListAcrossEU Category Engine is **development-complete for V2**. Phase 07 regression testing and the local production build completed successfully. This closes local V2 development; production release preparation and deployment remain a separate, explicitly authorized task.

All subsequent ListAcrossEU development must continue in the sole authoritative workspace at `C:\projects\listacrosseu-live-local-20261121`. Preserve the existing worktree and browser-profile policies in the root `AGENTS.md`. Do not create a new worktree, project directory, or repository.

The implementation commit above is the final V2 Category Engine implementation baseline. The Phase 07 results are in [the final regression checkpoint](category-engine-phase-07-final-regression-checkpoint-20261126.md).

## V2 state to carry into release preparation

The verified local snapshot records:

- 726 canonical categories, 724 public.
- 261 existing aliases; the 3,243 alias suggestions were not bulk imported.
- 452 candidates approved/imported locally; 61 candidates remain pending and unpublished.
- 12,578 businesses, 12,577 primary assignments, and 89 additional-category assignment edges.
- Six categories maximum per business, including the primary category.
- 718 localized category names in each secondary language (PT-PT, NL, FR, DE, ES); 120 existing localized slugs per secondary language.

These counts describe the local verification snapshot. Reconcile production independently before assuming its records or migration state match.

## Deferred items

1. **Pending category candidates:** leave all 61 pending. The 43 candidates requiring staff decisions and 18 recommended for rejection or deferral remain documented in their Phase 04.7.1 inventories. Do not approve or publish them automatically.
2. **Translation exceptions:** eight public categories—IDs 139, 199, 252, 253, 259, 260, 261, and 263—have 40 unresolved localized-name rows across the five secondary languages. Keep them pending staff scope/label decisions; do not invent translations during deployment.
3. **Localized SEO slugs:** localized slug proposals remain staged only. 3,004 proposed values would change an effective route; 86 proposal rows had collisions. No public URLs were changed. Require a reviewed redirect/canonical plan before any localized-slug update.
4. **Existing conflict groups:** keep category ID pairs 24/207, 133/136, and 164/168 separate. Do not merge, rename, or change their established routes without a separately approved resolution and URL plan.
5. **Alias suggestions:** do not import the 3,243 suggestions in bulk. Reconcile and approve individual aliases only through a separately reviewed workflow.
6. **Hierarchy:** parent-category assignment remains optional. Unresolved parent labels are not blockers for category validity or approval; do not require a full manual hierarchy organization.
7. **Restricted activities:** preserve existing visibility and moderation policies. Apply no automatic publication to restricted or sensitive categories; unresolved policy decisions need staff review.
8. **Generated websites:** preserve the independent website-specific category architecture. Do not copy ListAcrossEU directory assignments into generated websites or expand generated-website behavior as part of release preparation.

## Historical Cathedral Steel assignment discrepancy

The older pre-0060 snapshot dated 2026-11-22 records Cathedral Steel with additional categories 269 (`Music & Entertainment`) and 271 (`AI-Music`). The 2026-11-26 local snapshot records the same business slug and primary category but only additional category 271; the row has a different business ID. All 12,577 business IDs common to the two snapshots have matching primary and additional-category assignments. The Phase 05.3 checkpoint separately records that assignments matched its fresh same-day backup during translation application.

This is a historical snapshot difference with unresolved provenance. **Do not automatically restore, remove, or otherwise modify either assignment.** If release preparation requires reconciliation, compare authoritative source records and the relevant backup history, then obtain a specific decision before changing it.

## Production release requirements

No production database, production service, or deployment was accessed for V2 closure. The future release-preparation task must obtain explicit production authorization and then:

1. Pin the application to implementation commit `7f13a3016c2f9d4d75df6f418e5ad512cea20204`; verify workspace, branch, schema/migration state, and production target before any connection.
2. Create a fresh, independently verified production database backup. Rehearse the exact transfer on a disposable production clone with matching schema and constraints. Stop on backup, migration, ID, slug, alias, or assignment conflicts.
3. Produce a reviewed, checksummed allowlist/export for the approved canonical category records. Compare production and local data first; preserve existing IDs, names, slugs, URLs, aliases, parent-nullability, visibility, and business assignment edges. Insert only records confirmed missing and compatible. Do not replace the production taxonomy wholesale or merge conflicts.
4. Transfer category translations as a separate allowlisted names-only operation. Fill missing locale values without overwriting existing non-empty translations. Exclude the 40 unresolved rows. Do not apply proposed localized slugs or alter effective URLs until the redirect/canonical plan is approved.
5. Keep the 61 pending candidates and all alias suggestions out of the transfer. Do not automatically publish categories. Preserve restricted-category visibility and moderation.
6. Run a rollback-only dry run against the production clone, review exact record and relationship deltas, then obtain approval for the production operation. Apply in a controlled transaction or resumable batch with an audited rollback path.
7. After any separately authorized deployment, verify canonical category IDs/counts, localized name coverage, aliases, business assignments, localized search/autocomplete, category canonical resolution, restricted visibility, and empty-category sitemap exclusion against the pre-transfer backup and allowlist.

Until that separate approval, all production transfer steps above remain deferred. No migrations, production changes, URL changes, category merges, or database updates are authorized by this closure checkpoint.

## Preservation note

Existing uncommitted workspace changes were preserved. This handover records closure and future release requirements only; it does not alter application code, databases, branch state, or existing work.
