# Category Engine — Phase 05.2 Translation Preparation Checkpoint

Date: 2026-11-26  
Workspace: `C:\projects\listacrosseu-live-local-20261121`  
Branch: `feature/category-engine`  
HEAD: `69918f8b36a5845ace4ea0a78dbf40c96da2b650`

## Status

All **3,030 missing localized category-name proposals** are prepared in 12 resumable batches: 606 each for PT-PT, NL, FR, DE, and ES. The 745 proposals from the earlier checkpoint were preserved. No translations or slugs were applied to the database.

The primary [translation inventory](category-engine-phase-05-2-translation-inventory-20261126.csv) has one row per category and locale, proposed name and slug, translation source, NACE reference where available, review status, collision status, and URL-change disposition. All 12 batches are complete in [batch progress](category-engine-phase-05-2-batch-progress-20261126.csv). Individual batch CSVs remain available for resumability and audit.

## Validation results

- 3,030 rows; exactly 606 for each target language; no duplicate category-language keys or blank proposals.
- Every proposed slug matches the local Django slug generator applied to its proposed name.
- Slugs were compared against current localized routes, canonical fallback routes, and other staged proposals. **86 category-language rows** have a route/slug conflict and are quarantined.
- **2,908 rows** are marked `ready_for_bulk`; **122 rows** are exceptions requiring staff decisions. The exceptions inventory separates 86 slug/route conflict rows and 36 ambiguous-source/scope rows.
- **3,004 proposed localized slugs differ from the current effective route** and therefore require a redirect/canonical plan before they can be applied. The remaining 26 preserve the current effective route. No URL was changed.

The full exception list is [category-engine-phase-05-2-manual-exceptions-20261126.csv](category-engine-phase-05-2-manual-exceptions-20261126.csv), with collisions detailed in [category-engine-phase-05-2-slug-conflicts-20261126.csv](category-engine-phase-05-2-slug-conflicts-20261126.csv).

## Terminology and review

452 categories have verified NACE Rev. 2.1 code references, carried into 2,260 proposal rows. The multilingual NACE source is publicly available and modeled with multilingual preferred labels, but its label payload was not available locally for direct comparison during this preparation. Accordingly, those rows are identified honestly as AI-assisted, NACE-aligned customer-facing drafts—not as verbatim official translations. The source of the reference vocabulary is the [NACE Rev. 2.1 record](https://data.europa.eu/data/datasets/nace2-1?locale=en) and [Eurostat’s SKOS classification model](https://cros.ec.europa.eu/book-page/modeling-eurostats-statistical-classifications-showvoc). Other categories use AI-assisted commercial wording. No paid translation service or customer translation credit was used.

Quarantined scope ambiguities include category 139 (`Blockchain Servicesji`), 199 (`Rest Areas`), 252 (`o2softuk`), 253 (stairlift information/referrals), 259 (`bathroom`), 260 (lens replacement), 261 (broad Arabic trade label), and 263 (applicant tracking system). The existing conflict pairs 24/207, 133/136, and 164/168 remain unchanged; separate resolution recommendations are in [category-engine-phase-05-2-conflict-resolution-recommendations-20261126.csv](category-engine-phase-05-2-conflict-resolution-recommendations-20261126.csv). Other duplicate or overlapping slug pairs are independently quarantined in the exceptions inventory and do not block unrelated proposals.

## Safety and remaining step

- Read-only audit of the active local database configured by `backend/run_local_backend.ps1`.
- Database integrity remains `ok`; counts remain 726 categories, 120 existing localized names per secondary language, 452 imported candidates, and 61 pending candidates.
- No database translation updates, category merges, alias imports, migrations, production access, or unrelated application changes were made.
- Translation processing is independent from customer website translation credits.

**Preparation is complete. Stop here before database updates.** Any application of these translations must preserve the existing localized values and wait for route/redirect planning for the 3,004 proposed URL changes, plus staff disposition of the quarantined exceptions.
