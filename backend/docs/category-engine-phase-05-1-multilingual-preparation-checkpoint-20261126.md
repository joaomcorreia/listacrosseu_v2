# Category Engine — Phase 05.1 Preparation Checkpoint

Date: 2026-11-26  
Workspace: `C:\projects\listacrosseu-live-local-20261121`  
Branch: `feature/category-engine`  
HEAD at audit: `69918f8b36a5845ace4ea0a78dbf40c96da2b650`

## Scope and safety

- Read-only audit of the active local database configured by `backend/run_local_backend.ps1` (`backend/.codex-recovery-02b-test.sqlite3`).
- No database writes, migrations, import, alias creation, production access, or URL changes were performed.
- The 61 pending import candidates remain pending; the 452 imported candidates remain unchanged.
- Restricted category visibility was checked on the public autocomplete endpoint and preserved.
- Existing application and documentation changes were preserved.

## Coverage

The database contains 726 canonical categories and 261 aliases. The canonical English name and slug provide fallback coverage for all 726 categories. For each secondary locale—Portuguese (Portugal), Dutch, French, German, and Spanish—120 categories have stored localized names and 120 have stored localized slugs. Each locale is therefore missing 606 stored names and 606 stored slugs.

No malformed/replacement-character entries were detected in the stored localized fields. Existing translations and slugs are retained as-is. Audit detail for every category, including visibility and current values, is in [category-engine-phase-05-1-translation-coverage-20261126.csv](category-engine-phase-05-1-translation-coverage-20261126.csv).

## Conflicts requiring disposition

- Category IDs 24 (`Pizza Restaurants`) and 207 (`Pizzeria`) resolve to the same effective `pizzeria` route slug in NL, FR, DE, and ES. ID 24 already has localized names/slugs, so changing it would affect established routes. Keep the collision unresolved until staff chooses a canonical route and redirect strategy.
- IDs 133/136 share the same canonical display name (“Baby & Children's Clothing Store”) but have different slugs.
- IDs 164/168 share the same canonical display name (“Packaging Compliance & Regulatory Services”) but have different slugs.

These are recorded in [category-engine-phase-05-1-existing-conflicts-20261126.csv](category-engine-phase-05-1-existing-conflicts-20261126.csv). No records were merged or altered. The duplicate names need semantic review; the localized slug collision needs a URL/redirect decision before any changed slug is considered.

## Autocomplete verification

The owner category autocomplete calls `/api/listings/all-categories/` with the selected language. The serializer already returns localized labels, localized slugs, and category aliases. The endpoint previously searched only canonical names, canonical slugs, and aliases; it omitted localized names/slugs.

The endpoint search now includes existing localized names and slugs in the same lookup while retaining the existing public category queryset. Local Django client checks returned:

- Portuguese localized name query: matched the expected category and returned its Portuguese label.
- Existing alias query: matched the expected canonical category.
- Public `search_only` category: remained absent from this public autocomplete result.

The backend code change is confined to `CategoryList` search behavior in `backend/listings/api/views.py`. The endpoint continues using the 261 current aliases only; no alias proposals were created/imported.

## Translation and alias workflow proposal

1. Build a staged translation batch keyed by immutable category ID and locale. Use official multilingual NACE labels when a category has a verified NACE mapping, then edit for customer-facing terminology. Treat official classification text as a terminology source, not automatically as the preferred storefront label. Eurostat identifies NACE Rev. 2.1 as the current classification and the EU Vocabularies record lists its official-language distributions; Eurostat’s SKOS model uses multilingual preferred labels. ([NACE Rev. 2.1 record](https://data.europa.eu/data/datasets/nace2-1?locale=en), [Eurostat SKOS modeling](https://cros.ec.europa.eu/book-page/modeling-eurostats-statistical-classifications-showvoc), [Eurostat NACE overview](https://ec.europa.eu/eurostat/web/nace/))
2. Preserve all existing localized names/slugs. Draft only missing locale values; never infer a translated value from a slug.
3. Generate localized slugs from approved names, then compare each effective route against all current localized slugs and canonical fallback slugs. Reject collisions for staff disposition. Keep established routes unchanged unless a redirect and canonical URL plan has been approved.
4. Prepare language-tagged search alias suggestions separately from names/slugs. Normalize and check each alias against canonical names, localized names/slugs, existing aliases, and other categories. Import no suggestions automatically; retain restricted visibility rules on every result path.
5. Review staged batches by locale, use rollback-capable import, and report accepted, skipped, duplicate, and conflicting rows. Translation work is a category taxonomy operation and must not consume business website translation credits.

## Remaining work / checkpoint status

The coverage and conflict inventories are prepared, but the 3,030 missing secondary-language name values and 3,030 missing localized-slug values have not been drafted. The authoritative multilingual terminology distribution was identified, but it is not present in the workspace as a directly usable source file. No unverified machine translations or speculative slugs were written. The next preparation pass should obtain the authoritative multilingual labels and map them by verified classification code, then produce reviewed, collision-checked proposal batches. Translation approval/import remains pending.

The 3,243 earlier alias suggestions were not imported or treated as approved. Existing aliases remain untouched. Generated website translation remains separate from category translation. Phase 05.1 is checkpointed for review; no bulk translation update has been performed.
