# ListAcrossEU Category Engine — Phase 03 Architecture and Implementation Design

Date: 2026-11-25
Workspace: C:\projects\listacrosseu-live-local-20261121
Foundation: Phase 01 audit and Phase 02 source/licensing report
Status: planning only; no application code, database, migrations, services, Git history, or production systems changed.

## 1. Recommendation and implementation readiness

Extend the existing Category identity and public route system. Do not replace the 274 existing categories, their primary keys, business foreign keys, canonical/localized slugs, or aliases. Treat ListAcrossEU Category as the canonical customer-facing concept; source taxonomies contribute references and reviewed mappings only.

The design is implementable in incremental migrations, but implementation is **not ready to begin yet**. The authoritative worktree is dirty (144 modified/untracked status entries), the deployment lineage and actual target DB engine are not established by approved local configuration, and MFA migrations 0068–0069 remain pending on the active development DB. Preserve all changes; do not clean or stash. First identify a safe implementation baseline, confirm migration history on a disposable copy, and establish the intended deployment DB engine through approved configuration.

## 2. Current architecture to reuse

- listings.Category: stable integer identity, unique canonical slug, optional protected parent, localized names/slugs JSON, visibility mode, public flag and template recommendation.
- CategoryAlias: normalized unique term associated with one category.
- CategoryClassificationReference: multiple source-code references per category are supported, but rows lack source version and license/attribution metadata.
- CategorySuggestion and its moderation/admin path; category_suggestions.py normalization, term resolution, canonical creation and suggestion resolution.
- category_assignments.py: additional-category resolution and assignment helper; extend this as the single assignment policy entry point.
- Business.category primary FK and Business.additional_categories M2M; preserve both existing relations/rows during a staged migration.
- Category APIs: /api/listings/categories/ and /api/listings/all-categories/; CategorySerializer, CategoryList, and current autocomplete component.
- Existing category page routes, category canonical resolver, country/city category pages, sitemap classes and SEO metadata/noindex logic.
- Staff Django admin for Category, aliases and suggestions; extend for review/audit, not a parallel dashboard.
- MicroSite category badge in SinglePageClaimedMicroSite.tsx and free MicroSite component need one shared eligibility/link helper.
- Existing migration 0044 introduced classification references; 0038 hierarchy; 0052 visibility modes. Reuse existing slug alias/redirect behavior after verification.

Known issues from Phase 01: public category q-search omits localized names/slugs; autocomplete is bounded to 8; public category list behavior differs from its comment about empty categories; primary direct-ID paths do not all enforce visibility mode; verified submissions can create public canonical categories without review; 24 aliases collide with a different category’s canonical term; two duplicate canonical-name groups exist; MicroSite category badges are spans, not links.

## 3. Category identity, translations, references and merging

### Canonical identity and translations

Keep the Category row and primary key as durable identity. No imposed maximum. Keep the optional parent relationship; reject self-parenting and cycles. Continue current localized name/slug fields for compatibility and add localized descriptions. Fallback is requested language → default name/description/slug → unavailable state. Validate localized slug uniqueness before publication. If indexed localized search or DB-enforced locale/slug uniqueness becomes necessary, propose a dedicated translation model separately; do not silently replace current JSON fields.

### Aliases and ambiguity

Add language semantics to CategoryAlias in stages. Existing language-unknown rows become und, never guessed locale values. New aliases record a language code or und. Keep current global uniqueness until existing collisions are reviewed and locale-aware resolution ships. Then move to uniqueness by language plus normalized term. Resolve locale-first; canonical names/slugs win over aliases. If multiple eligible categories match, return an ambiguous result/suggestion, not an arbitrary first row. Admin collision screens must show all matches before saving.

### External references

Extend CategoryClassificationReference with source version/release, durable concept URI/identifier, license identifier/URL, required attribution statement, release date/checksum and review status. Retain existing scheme/code/label/level/source_url. Historical versions coexist; never overwrite the meaning of a previous code. Uniqueness should include category, scheme, version and code. Permit one source concept to map to multiple categories only through distinct reviewed references. NACE and ESCO are eligible only as licensed, versioned and staff-reviewed mappings. Exclude bulk OSM; do not import ISIC or Schema.org until rights review.

### Merge and permanent redirects

Add an explicit merge/tombstone reference and CategorySlugRedirect/history table. A staff-only merge transaction locks source/target, rejects self/loops, checks visibility and localization conflicts, transfers references/aliases only after collision review, and reassigns current primary/additional assignments only after explicit approval. Record each changed assignment’s prior/target category and reason in append-only audit history. Mark source non-public/merged but retain its row and ID. Never delete a category as part of merge.

Store old canonical and localized slugs; route old global/country/city paths through the shared resolver to a permanent redirect to the target’s localized canonical URL, preserving route context. Ambiguous localized old slugs must not guess. Bound/flatten redirect chains transactionally. Existing URLs stay stable until an explicitly approved merge or slug change.

## 4. Business assignment and relevance policy

Keep the primary FK and additional M2M API shape. Replace scattered checks and MAX_ADDITIONAL_CATEGORIES with one CategoryAssignmentPolicy service used in registration, claims, owner edits, staff corrections, imports, serializers and API writes. Keep the current effective limit of two additional categories until product approves a new value; make it configurable, not hardcoded. Do not couple policy to subscription pricing in this phase.

For auditability, convert the additional M2M to an explicit through model using the existing join-table name and preserving business/category pair rows. Add assignment source/status/created/reviewed metadata and an append-only assignment event log. Preserve Business.category. Validate duplicates, primary overlap, redundant ancestor/descendant combinations if policy forbids them, hidden/non-public/prohibited categories and configured limits. Use a transactional validation path and DB uniqueness for each secondary pair; a cross-table primary/secondary constraint cannot be represented as a simple DB constraint.

Recommendations may use deterministic term matching, locale/alias resolution, hierarchy, NACE/ESCO crosswalk evidence and business activity/description. Suggestions remain advisory; no model automatically changes assignments or publication state. Restricted matches require staff review. Unknown owner-entered terms create pending CategorySuggestion only, never public categories. Staff approval can map to an existing category or explicitly create a canonical category in the same audited transaction.

## 5. Moderation and restricted categories

Centralize the decision over is_public, visibility_mode, approval state, business publication, and route scope. Preserve modes: normal can appear on eligible public surfaces; search_only is available only to explicitly relevant search; prohibited never appears in public selection/discovery. Do not collapse these into an is_public check.

Add append-only CategoryModerationEvent records for actor, action, target category/business, old/new state, reason, timestamp and source request/reference. Avoid unnecessary PII. Extend Django admin for suggestion review, assignment correction, restricted visibility, merges and event inspection. Keep category suggestion moderation separate from BusinessSubmissionReview; pending category suggestions must not bypass publication moderation. No custom Operations UI unless native admin is inadequate.

## 6. MicroSite links, canonical URLs and SEO

Use one shared category-link eligibility helper and canonical URL resolver for free/claimed MicroSite badges, category cards, category pages, API canonical/hreflang metadata and sitemaps. Render a real HTML anchor only for public, normal, approved, route-eligible categories. Search-only/prohibited/private categories are not passively exposed or linked. Apply identical rules to both MicroSite types and preserve the draft-preview boundary.

Use localized global route by default. Use country/city category route only where explicit page context exists and the resolver confirms it. Parent/child links use the same resolver. Preserve current noindex behavior for empty pages; define one documented threshold for country/city pages and exclude noindex pages from sitemap. Canonical/hreflang only target published localized routes and redirect aliases. Do not duplicate Yoast/general SEO. Missing translation falls back to existing canonical slug/label, never a fabricated translation.

Autocomplete matches localized names/slugs, aliases and approved source terms, with locale-first resolution, bounded results and disambiguating parent context. Do not reveal restricted metadata. Empty categories may be editor-selectable only under policy; selection must not imply an indexable public page.

## 7. Controlled taxonomy import

Use staff-only staged imports; no writes directly from live source APIs into Category.

1. Register source/version, URL, license, attribution, release date and checksum.
2. Load licensed records into a staging inventory outside runtime models until import scope is approved.
3. Classify each as parent, business category, subcategory, specialization, alias, restricted or unsuitable.
4. Preview exact ID/slug/name matches, semantic candidates, duplicates, collisions, proposed parents, languages, provenance and create/update/retire actions.
5. Dry-run is side-effect free. Uncertain matches and every new public category require approval.
6. Use deterministic source/version/record idempotency key and manifest hash.
7. Execute approved batches atomically with row locks and unique constraints; abort on integrity/provenance failure; record per-row outcomes.
8. Taxonomy refresh never deletes categories or changes business assignments. Deprecation/merge is a separate reviewed action.
9. Import ledger records before/after and attribution. Rollback only unused source-created/reference rows. Never rollback by deleting customer categories or restoring stale assignments.
10. Require disposable DB rehearsal and separate rollout approval.

Bulk OSM and unapproved ISIC/Schema.org content remain out of scope.

## 8. Schema, API and frontend changes

Likely schema work, in separate reviewed migrations: localized description field; staged language field/uniqueness for aliases; reference version/license/attribution fields; slug history/redirect and merge audit; configurable assignment policy; explicit additional through model backed by existing join table; assignment and moderation events; import source/version/job/manifest metadata. Add measured indexes for category visibility/parent, alias locale+normalized term, reference scheme/version/code and assignment lookups. Confirm target-engine support before using partial or JSON-specific indexes.

API: centralize resolver, assignment validation and public visibility filter; add localized description, fallback and safe canonical URL to serializer as needed; fix translated autocomplete; retain endpoint and response compatibility. Add staff preview/dry-run/review APIs only if Django admin cannot provide needed workflow. Public APIs must never create categories or expose restricted metadata.

Frontend: locale-aware CategoryAutocomplete, disambiguation and pending-suggestion state; owner editors show recommendations without auto-assignment; admin supports collisions, corrections, merges and import review; free/claimed MicroSite badges become anchors only when eligible. No generated website engine changes in this proposal.

## 9. Migration and testing plan

Use expand/backfill/verify/contract. First identify target branch and DB engine, preserve an isolated DB snapshot, and inspect migration history. Rehearse the full chain and new migrations on disposable DB copies with the intended engine. Add nullable/defaulted fields and new audit/source tables first. Backfill aliases as und and secondary assignments into the explicit through model while preserving pairs. Verify IDs, slugs, category/business counts, assignments, constraints, URLs and settings before switching reads/writes. Retain old fields/table until later reviewed contract work. Avoid long-lived dual-write unless deployment requires rolling compatibility. Prefer forward repair; rollback of merges requires event-specific, restore-tested handling.

Automated coverage must include: migration preservation; hierarchy cycles; locale fallback and slug uniqueness; alias collisions/ambiguity; merge permissions/atomicity/redirect loops; all assignment-write paths and policy limits; search_only/prohibited/hidden rules; unknown suggestions remain pending; staff correction history; public MicroSite anchors and canonical localized targets; drafts excluded; empty/noindex and sitemap parity; import checksum/preview/dry-run/idempotency/rollback/provenance; and query-count/performance at thousands of categories on confirmed DB engine.

## 10. Safety and rollout prerequisites

### Dirty worktree

Read-only status check: branch main, HEAD 5b16a2f42c852500b94ec929da2d51e2ceb6aefc, 144 modified/untracked entries. Do not clean, stash, stage or overwrite. Before implementation, produce a categorized inventory of these files, identify the authoritative sources for category/MicroSite changes, and establish an isolated branch/worktree from an explicitly agreed candidate while preserving required uncommitted dependencies. No repository synchronization is approved.

### Pending migrations

Phase 01’s active DB snapshot is backend/.codex-recovery-02b-test.sqlite3, listing migrations through 0067; 0068 and 0069 are pending. Migrations 0064/0068/0069 concern MFA; 0065 adds MicroSite heading/body colors; 0067 adds global page ordering; 0066 merges branches. Do not apply/rollback any migration for category work. Before a later migration, reconcile code and migration state on a disposable copy. MFA enforcement and accounts remain untouched.

### Deployment lineage and engine

Local production settings require an injected DATABASE_URL and code supports both SQLite and PostgreSQL. Repository configuration and local defaults do not identify the actual deployed database. The local MFA readiness note also says the target engine is unconfirmed; no approved production configuration was inspected in this phase. Historical migration 0054 rejects PostgreSQL, so neither test-only PostgreSQL schema sync nor the mere PostgreSQL settings option establishes full migration support. Intended deployment commit/worktree is also not established. These are **hard implementation/rollout gates**: obtain approved read-only runtime configuration and release lineage, determine DB engine and applied migrations, then rehearse exact migrations on that engine. Do not access or change production as part of this plan.

## 11. Recommended implementation order

0. Workspace and deployment lineage gate: preserve/manifest dirty work; agree source commit/worktree; establish DB engine and migration history through approved read-only access; create isolated disposable copy.
1. Policy gate: approve restricted-category behavior, configurable default assignment limit (retain effective two pending decision), empty/insufficient page thresholds, and merge/redirect policy.
2. Foundation schema: localized descriptions, reference provenance/version, slug history and audit structures; no category or assignment edits.
3. Resolver and validation: locale-aware categories/aliases, ambiguity handling, public eligibility and one assignment policy across all server write paths.
4. Moderation: prevent public category creation from unreviewed owner submissions; pending suggestion and admin correction/audit workflow.
5. Assignment model: backfill explicit secondary through rows from existing join table and preserve current effective limit until approved.
6. SEO/MicroSite: shared canonical resolver, HTML links, parent/child navigation, canonical/hreflang/sitemap consistency.
7. NACE/ESCO importer staging: source/version manifest, reviewable inventory, preview/dry-run, idempotent import and attribution; no OSM bulk extraction.
8. Index/query performance tests and operational review on confirmed engine.
9. Separate backup, migration rehearsal and rollout approval. This proposal grants no deployment or data-import approval.

## Phase 03 checkpoint

Saved as an architecture proposal only. No executable migration or implementation changes. Await explicit approval before implementation.

## Phase 04.2 — approved product rules and taxonomy validation (2026-11-26)

This section supplements the architecture above and records approved product requirements. It does not authorize schema changes, imports, publication, implementation, or deployment.

### Category taxonomy disposition

- Keep the 274 existing category IDs, all business assignments, and public URLs intact. The reviewed database snapshot remains at Listings migration 0067; no database changes were made for this phase.
- Treat NACE Rev. 2.1 as a versioned activity crosswalk, not a literal customer-facing category tree. The 604 NACE activity candidates are preliminary records. Their source wording was converted to customer-readable draft labels for review only; validate terminology, granularity, country relevance and hierarchy before any canonical creation.
- Do not create a canonical category for every ESCO occupation. All 847 proposed new ESCO occupation rows are classified as occupation/reference concepts, not automatic directory categories. A concept can support a category/alias only after confirming an actual public business offering and a suitable existing or approved canonical target.
- Preserve multilingual ESCO preferred, alternative and hidden labels with source URI/version for review. The 81,564 alternative-label records are source terms, not importable aliases by default. Never attach them to an arbitrary category based on text alone.
- Resolve NACE’s 149 repeated labels as hierarchy duplication: one activity concept per repeated label group, select the most specific available class as its principal crosswalk reference, and retain all parent/group/class identifiers and hierarchy relationships. This does not merge existing ListAcrossEU categories.
- Resolve each of the ten ambiguous ESCO-to-existing matches in the review file without creating IDs. In particular, keep Barber and Hair Salon, Website Design and Web Development, and Mortgage Adviser and Financial Adviser distinct. Protect existing ID 274 while reviewing its relationship to ID 26; no merge/rename is authorized.
- Keep 56 restricted/sensitive candidates in the separate staff policy review file. Their keyword flags are screening signals only. Default them to unpublished pending policy/legal review and preserve existing visibility/moderation policy.
- Exclude 13 public administration, household own-use and extraterritorial classifications from the present commercial directory proposal. Defer 2,073 additional ESCO occupations until their customer-facing business relevance is established.
- The NACE hierarchy graph check found no missing parent link or cycle in the extracted NACE rows. The existing ESCO parent graph was not certified because the v1.2.0 archive/count discrepancy still requires a version-consistent complete package.
- The proposed baseline projection is 878 canonical categories only under the unrealistic condition that all 604 distinct NACE customer-label proposals are later approved. This is not a target, cap or import count. Each independently validated service category can increase the count; no artificial maximum applies.
- Add a later customer discovery pass for gaps such as mobile-device/electronics repair, locksmith services, pest control, heat-pump and solar installation, pet grooming/boarding, childcare, driving schools, coworking and self-storage. These are gap-review candidates only; exact-string scan found no current category match, but semantic overlap must be checked before proposing new IDs.

### Free MicroSite category display

- The Free MicroSite displays only approved ListAcrossEU business-category assignments that pass the existing visibility and moderation rules.
- Each category shown on the homepage is a real HTML link to the localized ListAcrossEU category page only when the category is public, link-eligible, approved and has a canonical localized route.
- Search-only, prohibited, hidden, draft or otherwise ineligible categories are not displayed as passive labels or links. Existing moderation and restricted-category policy remains authoritative.
- The shared category eligibility helper and canonical URL resolver described above apply to Free MicroSites and claimed MicroSites consistently.

### Paid generated websites

- Each One-Page or Multi-Page generated website remains attached to its originating business and MicroSite. A business may own multiple generated websites.
- Directory category assignments are not copied or automatically displayed on generated websites.
- If an owner has configured website-specific categories, the generated website displays those website-specific values. They are independent content/settings and can link to relevant internal website sections or pages.
- If no website-specific categories exist, omit the entire category block, including its heading, wrapper and spacing.
- Website generation, editing, publication or category-section changes must not replace, remove or mutate the source business’s ListAcrossEU/MicroSite category assignments.

### Source validation blockers

- ESCO v1.2.0 archive parsing reports 3,046 distinct occupation URIs while official ESCO information reports 3,039 occupations. The exact seven-record delta could not be identified reliably from the available archive alone. Obtain the current official package/delta and reconcile identifiers before any ESCO mapping or hierarchy import.
- The existing unapplied `seed_nace_taxonomy` command’s section letters are stale for Rev. 2.1 (including J–N and P–R), and legacy codes such as G45, S96, M69, N79, R93, S95 and J58.21 need explicit source-code crosswalk. Do not run the seed command until its mappings are corrected and reviewed.

Research-only detailed dispositions and machine-readable files are in `research/category-engine/phase04.2-20261126T142500Z/`. All records remain unapproved and unpublished.

