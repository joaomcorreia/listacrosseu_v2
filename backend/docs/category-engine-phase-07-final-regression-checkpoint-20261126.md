# Phase 07 — Final Regression and Build Stabilization Checkpoint

Date: 2026-11-26
Workspace: `C:\projects\listacrosseu-live-local-20261121`
Branch: `feature/category-engine`
Starting HEAD: `8bdc33585053295e6aafe4f8c6c8d73de76af6ad`

## Regression results

- The read-only local SQLite snapshot selected by the existing backend runner contains **726 canonical categories** (724 public), **261 aliases**, **452 imported candidates**, and **61 pending candidates**.
- The snapshot contains 12,578 businesses, 12,577 primary assignments, and 89 additional-category edges. No database writes or migrations were performed.
- Primary and additional category limits are six total, with five additional categories when a primary exists. Registration, unverified claim intake, and owner editing now have explicit tests that allow six and reject seven.
- Localized category autocomplete is tested by translated names and localized slugs in EN, PT, NL, FR, DE, and ES. Category-link tests cover eligible and restricted categories; claimed MicroSite SSR now verifies real anchors and localized canonical routes in all six languages. Unclaimed listing browser verification remains recorded in the Phase 06.1 checkpoint.
- Category directory, relevance/classification, restricted visibility/moderation, canonical URL, and empty-category sitemap tests passed.
- Lightweight generated-website compatibility suites passed. No generated website implementation was changed.
- Existing non-empty translations in the older category snapshot were preserved: 120 values in each secondary language (600 total). The current snapshot has 718 localized names per secondary language and 120 localized slugs per secondary language. Eight public categories (IDs 139, 199, 252, 253, 259, 260, and 261, 263) remain without translated names in the five secondary languages; the 40 locale rows remain the documented manual-decision set from Phase 05.2. No category slugs or public URLs changed.

### Test totals

- Backend: 70 Django tests passed using the hard-isolated in-memory test settings. Coverage includes category directory, multilingual search/localization, category import/moderation, visibility, sitemap SEO, registration, claims, and owner edits.
- Frontend: 99 Node tests passed, including all 20 existing generated-website layout/rendering compatibility cases, localized category links, MicroSite SSR, owner navigation, canonical identity, and route/sitemap logic.
- TypeScript check passed; the production build also completed its TypeScript phase. The changed SSR test passed ESLint.

## Assignment preservation note

The Phase 05.3 checkpoint records a comparison against its fresh same-day backup: primary assignments, additional assignments, aliases, category IDs, and statuses were unchanged by translation application. A separate, older pre-0060 snapshot dated 2026-11-22 differs for one business row: Cathedral Steel has the same canonical slug and primary category, but the older copy has additional category ID 269 (`Music & Entertainment`) as well as ID 271, while the current snapshot has ID 271 only. The business row was re-created under a new ID between those snapshots. All 12,577 business IDs common to the two snapshots have identical primary and additional-category assignments. This historical difference predates Phase 05.3 and was not changed or reconciled in Phase 07; confirm its intended history if the November 22 backup is the required baseline.

## Production build finding

The standard `npm run build` completed successfully with the default Turbopack builder, using Node 24.22.3 and an isolated `NEXT_DIST_DIR`. It compiled, passed TypeScript, collected page data, generated **38/38 static pages**, finalized optimization, and emitted the production route table.

The earlier stall was not reproduced in static generation. Restricted build attempts had worker filesystem `EPERM` errors, and a separate attempt without production URL configuration stopped at `NEXT_PUBLIC_SITE_URL must be configured for production builds`. The successful local-only build supplied `BACKEND_URL` and `NEXT_PUBLIC_API_BASE_URL` as `http://127.0.0.1:9052`, `NEXT_PUBLIC_SITE_URL` as `http://127.0.0.1:3012`, and `NEXT_PUBLIC_STAGING_NOINDEX=1`, with build filesystem access enabled. Static generation then completed promptly. No production host was contacted, and no permanent build configuration change was needed.

## Scope and approval

The existing SSR failure was a stale test expectation: Business/Home is mandatory in the page order and owner UI; optional operations-unavailable pages are suppressed. The test now verifies that contract. No unrelated UI was changed.

Phase 07 regression and build verification are complete. The historical assignment baseline question and eight documented translation decisions remain visible review items. No deployment, production access, service restart, active database change, category import, category merge, URL change, or generated-website expansion occurred. Stop for approval.
