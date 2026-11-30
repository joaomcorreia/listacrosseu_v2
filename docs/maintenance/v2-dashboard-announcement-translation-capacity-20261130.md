# V2 dashboard announcement and translation capacity release

## Scope

- Add one localized, editable customer dashboard announcement for `en`, `nl`, `pt`, `fr`, `es`, and `de`.
- Expose the active announcement only through an authenticated dashboard API. Staff manage it through the staff-only Operations Dashboard control.
- Store dismissal in the browser under the announcement revision. Saving a changed announcement increments the revision, so a dismissed prior revision appears again.
- Keep announcement rendering out of public listing components. The notice contains no email-send behavior.
- Show distinct translation queued, processing, completed, failed, capacity-paused, and temporarily-unavailable messages.
- Preserve the active production translation worker, request budget, job records, refresh allowances, MFA and commercial gates.

## Database migration

Migration `listings.0076_customer_dashboard_announcement` depends on `0075_category_classification_code_long`. It creates one announcement-settings row and seeds the localized notice text. It does not update existing user, listing, claim, translation, media, or accounting rows.

Before deployment, take the established consistent encrypted database backup. Apply migration 0076 after the new backend code is staged and before the new application is made active. Verify `showmigrations listings`, the new row, and normal customer/admin API permissions.

## Deployment and rollback

1. Keep public traffic on the current release while the complete candidate, static build, migration, and service configuration are staged.
2. Take and verify a fresh encrypted database backup. Keep existing releases, media, configuration, and the translation-worker unit intact.
3. Run migration 0076 against the production database after the write-freeze checkpoint. The migration is additive and seeds only the new announcement row.
4. Switch the ListAcrossEU application release using the approved service procedure. Keep the translation worker running; this change does not alter its command, feature flags, job schema, budgets, or provider behavior. Do not restart other hosted projects.
5. Verify the public listing routes do not render the notice, authenticated customers see localized copy, dismissal hides only the current revision, staff can edit and toggle the announcement, and translation status copy reflects each state. Confirm no customer email was sent.
6. Reopen normal traffic only after those checks pass.

For an application rollback, switch the app release back and leave migration 0076 and its table in place. The previous application ignores the additive table, and leaving it avoids losing edits made through Operations. Do not reverse migration 0076 as part of an application rollback. Restore the database backup only if a separate database-integrity failure requires it, following the existing database-aware rollback procedure.

## Verification performed locally

- Backend announcement API tests cover anonymous denial, customer localization, staff editing, revision changes, disabled visibility, and customer write denial.
- Frontend regression tests cover dashboard-only wiring, responsive layout classes, support `mailto:` link, revision-keyed dismissal, all six languages, and explicit translation states.
- Django migration consistency was checked with `makemigrations --check --dry-run`.

Browser-session verification and production deployment remain separate release-approval steps.
