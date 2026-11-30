# V2 Post-launch Bugfix 002: Django Admin static assets

**Status:** Verification recorded on the existing maintenance branch. Not deployed.

## Diagnosis

The live Django 6.1.3 process reports `STATIC_ROOT=/var/www/listacross.eu/shared/staticfiles`; Nginx aliases `/static/` to that same directory. The fix5 settings declare only legacy `STATICFILES_STORAGE`. Django 6.1.3 resolves `settings.STORAGES["staticfiles"]` to `django.contrib.staticfiles.storage.StaticFilesStorage`, so the intended WhiteNoise compressed manifest backend is inactive.

The live static directory had no `staticfiles.json`, was last modified on 2026-07-28, and its Admin CSS/JavaScript differed from the files shipped by the installed Django package. A live `collectstatic --dry-run --noinput` reported 157 files to copy. Nginx routing matches `STATIC_ROOT`; the issue is stale, unmanifested output after the runtime upgrade.

The correction explicitly sets `STORAGES.default` to `FileSystemStorage` to retain default/media semantics and `STORAGES.staticfiles` to `CompressedManifestStaticFilesStorage`. The fix is scoped to settings and a regression test.

## Verification results

- Exact maintenance branch source extracted with `git archive` to a temporary directory; no tracked database, media, environment, or key files were present in the archived backend tree.
- `python -m unittest listings.tests_production_settings`: **6 tests passed**.
- `collectstatic --noinput` with the candidate production settings and a temporary SQLite in-memory URL wrote only to an isolated temporary `STATIC_ROOT`; **157 files copied, 453 post-processed**. No production or workspace static directory was used.
- `staticfiles.json` exists and contains 157 mappings. Verified mapped files exist and are nonempty:

| Logical asset | Collected filename | SHA-256 |
| --- | --- | --- |
| `admin/css/base.css` | `admin/css/base.6398cd16ee3d.css` | `ae14209a374f21ffb0455bd07ededfcefc5dab75a334a3221dae23dd6625e175` |
| `admin/css/nav_sidebar.css` | `admin/css/nav_sidebar.f5242f472ed2.css` | `2b7f62c62379d762585b8573213264e59625bfd002fc668f23a000daab915657` |
| `admin/css/responsive.css` | `admin/css/responsive.6b174eab9b55.css` | `f1c2247413a9ca1345ecf0b582e2569e8b1cc4b110283d6357f71b8e857178f5` |
| `admin/js/nav_sidebar.js` | `admin/js/nav_sidebar.1214627ba426.js` | `2cbd0ac87f29075d167374aad826e848569b1f7931f369d5a773ac8f9e2ee74d` |
| `admin/js/theme.js` | `admin/js/theme.759b8d71767c.js` | `d85f3231326ad5dbf940018c2aa3f0fef95a8ccb3606b49a1c3136a21d550a5b` |

- Anonymous `/admin/login/` was HTTP 200; browser console had no CSS/JavaScript errors. This confirms page asset requests execute without console errors, not authenticated screen rendering.
- Business Claim Requests uses Django's standard `ModelAdmin` templates. Existing custom category/import list templates extend standard `admin/change_list.html` or `admin/base_site.html`.
- The owner opened Business Claim Requests in the existing staff Chrome session. The Admin view showed the `WELCOME, JOAO` header and rendered the navigation sidebar, claim-request heading, filters, results table, and pagination. No login, account, or session changes were made. No claim-row/customer details were retained in this report.
- Account ID and active/staff flags were not independently read. The browser bridge exposed the native Chrome window but did not bind its page as a browser tab, so page-specific console/network logs and a clean Admin screenshot could not be collected. The authenticated structure is confirmed; final visual and per-request asset checks should be done through a bound staff test tab before deployment.

## Safe deployment procedure (not executed)

1. Keep the active release and Nginx configuration unchanged. Record the active static root and current `staticfiles.json` (if present); take a protected copy of the manifest and list/hash of existing files for rollback evidence.
2. Run `collectstatic` for the exact approved release into a release-specific temporary directory on the server, never directly against the active static root. Verify settings resolve to `CompressedManifestStaticFilesStorage`, then check manifest mappings, file existence, and checksums.
3. Merge **additively**: copy only the manifest-mapped collected asset files into the existing shared static root. Do not use `--clear`; do not overwrite any existing path with differing bytes. If a mapped target collides with different content, stop and resolve before cutover. This preserves unhashed assets required by the current release. Publish the new `staticfiles.json` atomically only after every mapped file is present and verified.
4. Verify locally from the server that every Admin CSS/JS URL rendered by the candidate resolves through the manifest to an existing file under `STATIC_ROOT`. Verify Nginx's existing `/static/` alias still resolves the same root and return headers/MIME types are correct. Do not change reserved ports or Nginx routing for this correction.
5. Activate the application release only after static verification. Since URLs are content-hashed, new assets use new paths; retain prior unhashed and hashed files. Purge CDN cache only for affected old unhashed Admin paths if needed; the new hashed paths should not require invalidation.
6. Perform authenticated checks for Admin index, Business Claim Requests, and one other representative change-list page. Check CSS/JS HTTP status, rendered layout, and console/network errors.

## Rollback

1. Switch the application back to the previous release and restart only the approved ListAcrossEU service(s) under the separately approved cutover runbook.
2. Keep all newly collected hashed files in place; they are additive and harmless to the old release. Do not delete assets during rollback.
3. If the previous release uses a manifest storage backend, atomically restore the saved previous `staticfiles.json`; if it uses Django's legacy/default static storage as fix5 does, its static references are unhashed and the existing unhashed files remain untouched.
4. Verify the previous Admin login and representative authenticated pages. Retain the new assets until rollback windows and CDN cache lifetimes have elapsed; cleanup requires separate approval.

## Production boundary

Only read-only inspection was performed on production. No static files were collected there, no manifest or cache was changed, and no service, database, or public traffic was modified. The temporary verification directory was isolated and contained build output only. Fix5 privacy protections were not changed.
