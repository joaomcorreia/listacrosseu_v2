# MicroSite maintenance preflight — 2026-12-01

## Upload incident finding

Read-only production diagnostics confirmed repeated HTTP 500 responses from claimed-listing background-image uploads. Django logged `PermissionError` while attempting to create the per-business directory under `/var/www/listacross.eu/shared/media/claimed_listing_backgrounds/`. The parent directory is `root:root` mode `0750`, while the backend runs as `www-data`; the service account cannot traverse or write there. Nginx accepts request bodies up to 25 MB and application validation permits 10 MB, so the observed failure is a storage permission error, not the body-size limit.

No production files, permissions, services, database, or media were changed during investigation. The application candidate covers successful upload, replacement, draft persistence, and public rendering. The application code does not itself fix the server storage permissions.

For a separately approved production correction, grant only the upload directory group access for `www-data` (for example owner `root`, group `www-data`, setgid directory mode `2770`) after confirming the deployed process identity and parent path. Do not recursively change shared media permissions. Verify upload-directory traversal and write access as `www-data`, then perform an owner-approved upload/replacement test and inspect resulting ownership. Keep an immediate permission rollback command ready.

## Candidate verification limits

The authenticated browser verification must use the existing Cathedral Steel owner Chrome profile, not the staff Joao profile. No owner-session changes, draft edits, or publication actions are authorized as part of this preparation. Desktop/mobile verification and announcement/sidebar visual verification remain pending until the correct owner profile is available.
