# Category Engine Phase 04.7.1 — Practical Bulk Review Checkpoint

**Date:** 2026-11-26  
**Workspace:** `C:\projects\listacrosseu-live-local-20261121`  
**Branch:** `feature/category-engine`  
**HEAD:** `69918f8b36a5845ace4ea0a78dbf40c96da2b650`

## Revised recommendation

The prior Phase 04.7 recommendation to select only two candidates is superseded by this practical review. A new pass applies the user's scalable rule: recommend recognizable commercial activities and genuine business services for bulk approval, including specialized activities, without requiring parent mappings or translations. Exceptions require a specific duplicate, policy, ambiguity, or directory-fit reason.

| Inventory | Count | Treatment |
|---|---:|---|
| Recommended for bulk approval | **452** | Commercial activity/service with no identified exact duplicate, unresolved overlap, policy signal, or opaque residual label |
| Requires specific staff decisions | **43** | 9 candidates in semantic scope-overlap groups; 34 candidates needing restricted/sensitive activity eligibility or moderation decisions |
| Recommended for rejection or deferral | **18** | 14 opaque residual “other” labels; 4 unclear directory-fit classifications |
| Total | **513** | Every candidate appears exactly once |

## Exception reasons

**Staff decisions (43):**

- **9 semantic-overlap candidates:** NACE 95.10 and Mobile Device Repair; NACE 52.10 and Self-Storage Facilities; NACE 88.91 and Childcare and Daycare; NACE 82.30, Event Planning, and Wedding Planning. Decide whether each pair/group is one canonical category, a specialty, or a search alias before approval.
- **34 sensitive or potentially regulated activities:** alcohol production, pharmaceutical/agrochemical and nuclear-fuel activity, financial/credit/investment/insurance/pension activity, and clinical, care, social-work, or childcare services. Confirm eligibility and moderation treatment. These are screening signals, not legal findings. The candidates currently have no `restricted_review_required` flag set, so this staff screen preserves a decision point without changing the moderation data. The separate 56-item restricted-category inventory remains separate.

**Rejection or deferral (18):**

- **14 opaque residual labels:** the NACE name is an “other” catch-all that does not tell customers which specific business/service it represents. Each row identifies its proposed name and needs a public-facing name/scope decision.
- **4 unclear directory-fit items:** holding companies, trade unions, religious organisations, and political organisations. Decide whether to exclude them or define a concrete customer-facing directory use case.

No candidate is excluded merely because it is new, specialized, missing a parent, or missing translations. In the 452 bulk recommendations, parent mappings remain unassigned and localized names/slugs remain missing; these are not approval blockers under this review. All 513 English slugs remain unique against each other and existing category slugs. Exact normalized name/alias collisions remain zero. The 38 prior lexical-similarity cases remain screened false positives, not duplicates.

## Saved inventories

- `backend/docs/category-engine-phase-04-7.1-recommended-bulk-approval-20261126.csv` — 452 candidates.
- `backend/docs/category-engine-phase-04-7.1-requires-staff-decision-20261126.csv` — 43 candidates, each with a specific staff-decision reason.
- `backend/docs/category-engine-phase-04-7.1-reject-or-defer-20261126.csv` — 18 candidates, each with a specific exception reason.
- The Phase 04.7 review CSV and checkpoint remain preserved as the earlier, now superseded recommendation. Source evidence remains under `research/category-engine/phase04.3-20261126T150000Z/`.

## State and safeguards

A read-only database recheck shows 274 existing categories, 261 aliases, and all 513 candidates still `pending`. No approval, import, publication, category assignment, or hierarchy change was performed. No production access, database write, service change, worktree, or additional development directory was used. The independent generated-website category architecture and permanent browser profile policy were not changed.

**Approval state:** three inventories are prepared for review only. Awaiting approval before any import, approval, or publication action.
