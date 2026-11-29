# ListAcrossEU V2 release candidate manifest

- Release identifier: `listacrosseu-v2-rc-20261129`
- Authoritative source: `C:\projects\listacrosseu-live-local-20261121`
- Branch: `feature/category-engine`
- Source commit before this manifest: `cd0bf07196a8b2a00a13df41d6f35c412ba830a8`
- Release tag: `listacrosseu-v2-rc-20261129` (points to the commit containing this manifest)
- Migrations: existing migration chain through `listings.0075_category_classification_code_long`; no new migrations or schema drift detected.

## Included source commits

- `b04412b` prevent local QA commercial access bypass
- `4e5dd73` correct city sitemap and AI provider response fixtures
- `2530fff` enforce staff MFA for admin sessions
- `a7149fa` assert non-disclosure for pending website claims
- `b8b8728` harden MicroSite translation workflows
- `92af63e` complete V2 onboarding and MicroSite workflows
- `ad08b4b` reject legacy QA commercial flags in production
- `867f802` allow database-backed MicroSite recovery coverage
- `cd0bf07` preserve category API contracts and bound feed query counts

## Release scope

This source includes the verified V2 onboarding, account and business claim flow, listing/category discovery, MicroSite editing and recovery, translation workflow, Google Map consent, QR contact functionality, security enforcement and production feature-gate checks. Existing MicroSite and translation object/URL architecture is retained. Commercial generated-website functionality remains governed by production-only gates.

The city sitemap test now supplies the sitemap tuple contract `(city, language, lastmod)`. The AI suggestion fixture supplies provider response headers. Registration/claim tests verify the existing asynchronous `202 Accepted` contract without depending on private claim identifiers; ownership, pending/verified status, tokens and verification behavior remain asserted.

## Verification recorded for this source

- Backend Django suite: 697 tests completed; 2 skipped. The final run completed without failure output. Focused follow-up: 15 category suggestion, navigation and homepage tests passed; claim/email/navigation/homepage set: 32 passed.
- Frontend node regression suite: 146 passed, 0 failed.
- TypeScript: `npx tsc --noEmit --incremental false` passed.
- ESLint: passed with 0 errors and 159 existing warnings.
- Django migration consistency: `manage.py makemigrations --check --dry-run` reported `No changes detected`.
- `git diff --check` passed for the committed changes.

## Explicit exclusions and remaining verification

Local runtime configuration and launch scripts, generated Next.js files, QA checkpoints, category research, temporary scripts and local databases/media remain outside this release scope and have been preserved in the development workspace. No UpCloud features, taxonomy import/publication, production data/configuration, or translation-architecture redesign are included.

This manifest records source verification only. A production-compatible isolated Linux build and the separately authorized production-data migration rehearsal remain required before deployment approval. No production access, migration, service restart or public traffic change was performed for this release preparation.
