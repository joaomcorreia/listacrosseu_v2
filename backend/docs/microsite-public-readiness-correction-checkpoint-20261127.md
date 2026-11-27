# MicroSite Public Readiness Correction Checkpoint — 2026-11-27

## Result

Corrected public MicroSite translation readiness so protected original-text fields are resolved as satisfied using the same field projection as owner review, while draft and published snapshots remain separate. Protected video titles resolve to their original source text. Public `site_languages.ready` and localized paths include only enabled, complete, published languages.

## Root cause

The owner review projected a protected video title as `original-preserved` and displayed its source text. The public status projection marked it protected but returned an empty translated value. Public readiness requires both a satisfied field status and a nonblank value, so Portuguese and Spanish were excluded from public availability. The public page also initialized MicroSite language to the primary language even when entered through a ready localized route.

## Changes

- Shared field resolver now returns effective value, status, and protection state for owner/public projections.
- Public API and sitemap readiness use the same published review projection; owner review uses the draft projection.
- Added regression coverage for owner/public consistency, protected title rendering, and draft-versus-published readiness boundaries.
- Public MicroSite client initializes from a ready localized route and still honors allowed language query selection.

## Verification

- Backend: `listings.tests_per_field_translation`, `listings.tests_translation_batch_optimization`, and `listings.tests_sitemap_seo` — 41 tests passed.
- Frontend: TypeScript `--noEmit` passed; targeted ESLint passed.
- `git diff --check` passed.
- Live public Cathedral Steel verification on localhost: dropdown includes English, Portuguese, and Spanish; switching/reloading shows the selected language; direct `/pt/...` and `/es/...` routes select the requested language; original video title remains unchanged while descriptions are localized.
- Read-only live API verified published readiness and localized paths for English, Portuguese, and Spanish.

No provider requests were made, no customer refreshes were consumed, and no budget or database reset was performed. Pre-existing unrelated working-tree changes were preserved.
