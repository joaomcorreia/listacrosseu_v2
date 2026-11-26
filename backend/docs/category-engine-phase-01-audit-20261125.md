# ListAcrossEU Category Engine — Phase 01 Audit

Audit date: 2026-11-25  
Scope: read-only audit of the approved live-local development workspace and active SQLite development database. No code, database, migration, service, or Git-history changes were made. This report is an untracked documentation checkpoint only.

## Development checkpoint

- Workspace: `C:\projects\listacrosseu-live-local-20261121`
- Branch / HEAD: `main` / `5b16a2f42c852500b94ec929da2d51e2ceb6aefc`
- Existing worktree status before this audit: 144 modified/untracked entries; preserved.
- Database: `backend\.codex-recovery-02b-test.sqlite3` (62,722,048 bytes at inspection).
- DB access: Python SQLite URI `mode=ro`, `PRAGMA query_only=ON`; journal mode `delete`; foreign-key check returned no violations. File size/mtime were unchanged during the initial model/schema inspection.
- Applied listings migrations: through `0067_microsite_page_order`. `0068_staff_mfa_multiple_devices` and `0069_staff_mfa_recovery_events` are pending. No migrations were run.
- No tests or HTTP requests were run as part of this database audit.

## Category data and schema

- Canonical categories: **274**.
  - **268** are public and `normal` (public directory visibility).
  - **4** are public and `search_only`.
  - **2** are non-public and `normal` (one is the `uncategorized` holding category).
  - **0** currently use `prohibited` visibility.
  - The model has no `is_active` field; `is_public` and `visibility_mode` implement visibility.
- Of the 268 public/normal categories, **194** have at least one eligible published business (including descendants and additional assignments); **74** have no eligible published business.
- Localized names and slugs exist for 120 categories in each of en, pt, nl, fr, de, es. The remaining categories fall back to their canonical name/slug. No duplicate localized labels or slugs were found in those six languages.
- Hierarchy: 187 roots, 87 children; depths are 187 at root, 66 at depth 1, 20 at depth 2, and 1 at depth 3. No parent cycles were found.
- Search aliases: **261**, with unique normalized alias terms.
- Duplicate canonical names under the application's normalization: **2 groups** (IDs 133/136 and 164/168). Canonical slugs remain unique.
- **24** alias terms normalize to a different category's canonical name/slug/localized label. Examples include alias `mortgage advisor` assigned to category 73 while category 72 has that canonical term, and alias `plumbing` assigned to category 80 while category 62 has that canonical term. Resolver precedence favors canonical matches, but autocomplete can show ambiguous choices; review before merging or renaming. No records were changed.
- Classification references: **0** rows.
- Category suggestions: 65 total — 52 approved, 10 pending, 3 rejected; 55 have a linked canonical category.

Business records and assignment state:

- Businesses: **12,578**; `is_published=true`: 12,542; unpublished: 36.
- Public-surface eligibility under `public_businesses()` policy: **12,534**.
- Primary assignments: 12,100 to public/normal categories; 474 to the non-public `uncategorized` holding category; 3 to search-only categories; 1 has no primary category.
- **474 published businesses** use the uncategorized holding category; one additional unpublished business has no primary category. None of these 475 has an additional-category assignment.
- Additional-category join rows: **89** across 70 businesses. No duplicate pairs, primary/additional overlap, non-public/prohibited assignments, or businesses with more than two additional assignments were found. Three assignments target search-only categories.
- Current database data therefore respects the app-level maximum of two additional categories, but that maximum is not represented as a database constraint.

Physical schema:

- `Category`, `CategoryAlias`, `CategoryClassificationReference`, `CategorySuggestion`, `Business`, and the additional-category M2M table have the same columns as their current Django model definitions.
- Category slug uniqueness, alias normalized-term uniqueness, classification-reference uniqueness, M2M pair uniqueness, foreign keys, and the inspected category indexes are present. `PRAGMA foreign_key_check` returned zero rows.
- Category translations are JSON fields on `Category`, not separate translation rows.
- Category-related schema migrations 0016, 0020, 0022, 0023, 0038, 0044, and 0052 are applied. The category table/model has no observed schema mismatch.
- The application as a whole is ahead of this DB on MFA-only migrations 0068 and 0069; this is separate from category schema.

## Existing category architecture

- `listings.Category` is already a local relational taxonomy with stable integer IDs, unique canonical slugs, an optional parent, JSON localized names/slugs, aliases, visibility controls, and template-family recommendations. There is no total row cap. It is stored in the same application database, not in an independent category database.
- Business category assignment is one nullable primary FK plus an additional-category M2M relationship.
- API surfaces include `/api/listings/categories/` (filtered directory listing) and `/api/listings/all-categories/` (the autocomplete list/search), alongside business search endpoints. The category list is currently loaded/scanned in application code; `CategoryAutocomplete` queries after two characters and displays at most eight suggestions.
- Category search matching uses canonical name/slug and aliases. The category serializer returns localized names/slugs, and `resolve_category_term()` also recognizes them, but `CategoryList.get_queryset()` does not include localized names/slugs in its `q` matching. Typing a localized label can therefore fail to find a category unless that term is also an alias.
- The category detail route is `/{lang}/categories/{slug}`; localized country/category routes and category content endpoints also exist. Global, country/category, and city/category sitemap classes are registered. Canonical slug changes use an alias-preserving helper; aliases can redirect to localized canonical paths. Global SEO metadata sets empty categories to noindex; country/city sitemaps apply listing-count thresholds.
- The `CategoryList` implementation's comment says it returns categories with published matches, but the no-query and query branches return `public_categories()` directly. Thus all 268 public/normal categories are returned, including the 74 with no eligible businesses. The category page can exist but is noindex when empty.
- On the public single-page MicroSite, category badges are rendered as `<span>` elements (`SinglePageClaimedMicroSite.tsx`), not links. Existing category cards and directory pages link to category routes, but the MicroSite category requirement is not implemented.
- Category selection is available in business onboarding, claim/review flows, and owner editing. `CategoryAutocomplete` uses localized labels returned from the API, requires two characters before search, and presents up to eight results.

## Assignment limits and validation

- Product/UI rule: one primary category plus up to two additional categories. `MAX_ADDITIONAL_CATEGORIES = 2` is enforced in application validation. The join table itself only enforces unique business/category pairs; direct ORM/import writes could exceed two.
- Additional IDs must be a list/tuple of integer-like, unique values, cannot repeat the primary ID, and must resolve to public categories in `normal` or `search_only` mode; `uncategorized` is excluded.
- Primary category choice lists normally expose only public/normal categories, but several direct-ID server paths validate only `is_public` and exclude `uncategorized`; they do not consistently reject `search_only` or `prohibited` visibility. This affects creation and claimed-listing draft/publish/edit paths. The current DB has no prohibited categories, but the mode check should be centralized before the restricted taxonomy is expanded.
- Unknown terms can be submitted as suggestions. Staff can approve/reject suggestions, select an existing category or create a canonical category, set visibility, and link the suggestion to the listing. Pending suggestions block publication in the claimed-listing workflow.
- Caveat: verified business submissions with an unresolved category term call `create_canonical_category()` immediately, creating a public category instead of waiting for staff suggestion approval. This makes category moderation conditional rather than universal and creates a category-abuse risk.
- Relevance support is deterministic, not semantic/ML classification. Term resolution accepts normalized canonical names/slugs, localized names/slugs and aliases with conservative singular/plural variants. Import classification has a small explicit approved mapping; unmatched terms return `needs_review`. Search-only categories/businesses can appear only through explicitly relevant search paths. Prohibited/non-public categories are withheld from public surfaces, with stricter behavior for additional categories.
- Business submission approval (`BusinessSubmissionReview`) and category suggestion moderation are separate workflows.

## Taxonomy/import source evaluation

- **NACE Rev. 2.1:** A strong reference/crosswalk for EU economic-activity concepts, not necessarily the exact customer-facing directory taxonomy. The repository includes `seed_nace_taxonomy.py`, which proposes reviewed parent groups, aliases, and `CategoryClassificationReference` rows; the active DB has zero such references, so this seed has not populated the taxonomy here. NACE 2.1 is the current EU statistical activity classification for statistics from 2025 onward. It assigns a principal activity to a statistical unit, whereas ListAcrossEU currently allows multiple business categories; use it as traceable reference metadata and reviewed mappings, not as an automatic forced replacement. [Eurostat NACE overview](https://ec.europa.eu/eurostat/web/nace/overview), [Eurostat guidance](https://ec.europa.eu/eurostat/web/nace/guidance).
- **OpenStreetMap:** Existing code supports staff-reviewed OSM business import and OSM-derived location discovery. The one-record importer requires staff review and an explicit internal `Category`; it does not create/import an OSM category taxonomy. OSM's free-tagging model and community-agreed tag combinations are useful as candidate labels/mapping inputs, but should be crosswalked and reviewed rather than treated as a controlled canonical category registry. [OpenStreetMap Map Features](https://wiki.openstreetmap.org/wiki/Map_Key).
- **ESCO:** No ESCO integration or category-reference rows exist. ESCO is a multilingual classification of occupations and skills/competences, not a business-activity taxonomy. It could supplement profession/service terminology, but is not a substitute for NACE or the directory's business category hierarchy. [ESCO classification](https://esco.ec.europa.eu/en/classification), [ESCO FAQ](https://esco.ec.europa.eu/en/about-esco/faq).
- `CategoryClassificationReference` can store scheme, code, label, level, and source URL, but current import classification does not consume that table; it currently relies on names, aliases, and explicit code mappings.

## Phase 02 recommendations

1. Confirm the intended customer-facing taxonomy and whether the three-category assignment limit is a product rule; do not confuse that per-business limit with the uncapped number of category records.
2. Preserve category IDs, current business assignments, and canonical/localized SEO slugs. Prefer retiring categories through visibility and aliases over deletion; `Business.category` uses `SET_NULL` on category deletion.
3. Resolve the two duplicate-name groups and 24 alias/canonical collisions by reviewed alias/merge rules. Do not merge automatically.
4. Centralize primary and additional category validation so all API/import paths enforce public status and allowed visibility. Require staff review for new public canonical category creation, including verified-owner suggestions, unless a deliberately approved exception is defined.
5. Make eligible public MicroSite category badges link through the localized canonical URL resolver; preserve private, search-only, prohibited, and empty-page policies.
6. Fix translated autocomplete lookup and scale it with indexed normalized search and bounded/paginated responses rather than scanning the full category list per keystroke.
7. Decide whether public category APIs should omit zero-listing categories or retain them as noindex pages; make implementation match its existing comment and sitemap/page policy.
8. Use NACE/OSM/ESCO as separately attributed, versioned reference mappings with human review; do not bulk import or alter records without a separate approved phase.

## Verification boundary

This was a static source and read-only active-database audit only. No automated test suite was run. No records, categories, assignments, configuration, service state, migrations, or Git history were changed. The audit report itself is a new untracked documentation file; existing modifications and untracked development work remain preserved.