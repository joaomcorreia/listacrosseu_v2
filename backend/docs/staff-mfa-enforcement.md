# Staff MFA Authentication, Enrollment, and Recovery (Steps 4E–4G)

Step 4E provides request authorization. Step 4F adds staff-only authenticator enrollment, TOTP challenge, and one-time recovery-code verification. `STAFF_MFA_ENFORCEMENT_ENABLED` defaults to `false`; no account or database flag was changed.

Step 4G adds a local emergency reset command and verified MFA-management actions. Device removal and recovery-code replacement require current assurance no older than `STAFF_MFA_SESSION_ASSURANCE_MAX_AGE_SECONDS` (12 hours by default). Adding or removing a confirmed device and replacing recovery codes increments `security_version`, invalidating all previous assurances. The caller that adds a device is re-assured by the TOTP used to confirm it; removal and code replacement require the caller to challenge again. At least one confirmed device must remain during ordinary removal.

Password reset never enrolls MFA, authenticates the user, or creates a session. Django's password session hash invalidates existing sessions after a password reset; a subsequent password login remains restricted by the staff MFA policy until a fresh MFA challenge succeeds. Business-owner password and session behavior remains unchanged.

## Single-administrator emergency recovery

Use the command only from an authenticated local infrastructure shell with access to the intended application database. Confirm the deployment/environment and database connection before running it. Identify the target by exact Django username; the command refuses non-staff accounts and requires an exact typed confirmation (or the same value via `--confirm-username` in a controlled non-interactive invocation).

```powershell
python manage.py reset_staff_mfa --username <exact-staff-username> --reason lost_devices
```

Allowed reason codes are `lost_devices`, `lost_recovery_codes`, and `suspected_compromise`; free-form notes are intentionally not accepted. The command creates no session and does not change the account password, role, or other staff accounts. It deletes only the selected staff member's enrolled devices and recovery-code records, marks that MFA state disabled, increments its security version, and writes an audit event containing the target, local OS operator, reason code, timestamp, and before/after version without authentication secrets. The user then signs in with their existing password, enrolls a new authenticator, verifies its TOTP, and saves the newly issued recovery codes. Keep enforcement disabled until the new factor is verified and operational readiness is confirmed.

## Enrollment and challenge

Staff can enroll up to five independently named authenticator devices. Each receives a random 160-bit TOTP seed, encrypted at rest using the Step 4D AES-GCM keyring. The UI displays an inline QR code using the standard `otpauth://totp/` format supported by Google Authenticator and Microsoft Authenticator, with a one-time manual setup key as a fallback. Enrollment stays pending for 15 minutes and activates only after a valid six-digit TOTP is verified. TOTP uses SHA-1, 30-second periods, and a one-step clock-drift window; accepted counters cannot be replayed.

The initial confirmed device creates ten random recovery codes. The plaintext codes are returned once in the confirmation response; only PBKDF2 hashes are stored. A recovery code is consumed atomically and once. Adding a second device does not replace existing devices or regenerate recovery codes. Setup secrets and recovery codes are returned only in uncached HTTPS API responses, never in URLs or application logs. Clients do not persist them in browser storage.

The responsive `/[lang]/staff-mfa` screen handles first-time setup, device management, challenge, recovery-code verification, and one-time recovery-code display. It is available to staff from the dashboard. Business-owner authorization and login behavior are unchanged. MFA API attempts are rate-limited through the shared database throttle.

## Enforcement behavior

When enabled, all authenticated Django staff and superuser requests require a current session assurance bound to the user ID, `StaffMFAState.security_version`, and the current `is_staff`/`is_superuser` role signature. Assurance expires after 12 hours by default (`STAFF_MFA_SESSION_ASSURANCE_MAX_AGE_SECONDS`). Changes to those staff roles increment the MFA security version, invalidating existing assurances even if a role is quickly restored before another request. The middleware covers Django admin, Operations APIs, content administration, and other Django endpoints. DRF session authentication and its default permission repeat the policy for API views, including views with explicit permission overrides. Staff HTTP Basic authentication is rejected while enforcement is on. Non-staff business-owner behavior and the enforcement-off path remain unchanged.

Until assured, an authenticated staff session may reach only first-time enrollment, challenge, recovery-code verification, and logout paths. Enrollment of another device on an already-enabled account requires current MFA assurance; enrollment cannot reset MFA for a password-only session. Equivalent API paths under the legacy `/api/listings/` prefix are protected too. Dashboard, content-admin API, and Django admin login routes remain reachable anonymously, but staff sessions they create are restricted immediately after login. The existing dashboard logout control remains available; the MFA screen returns staff to sign-in when no authorized staff session exists.

Every enforced staff request re-reads the user's current staff roles and MFA state/version and verifies the confirmed device ciphertext against the configured keyring. Missing or invalid encryption configuration, a missing referenced key, invalid ciphertext, or unavailable MFA storage returns a fail-closed error. Increment `security_version` to invalidate all prior assurance sessions after a security event.

## Safe activation prerequisites

Do not set the flag until all of these are complete and reviewed:

1. The verified migration chain through 0069 (0064–0069, including dependencies) is applied to the intended database after a verified backup and restore rehearsal. Migration 0068 adds independent devices and device names; migration 0069 adds secret-free emergency recovery audit events. Neither was applied as part of Step 4G.
2. The runtime installs the pinned `cryptography` and `qrcode` dependencies from the reviewed lock file. In Step 4H.9, the pinned packages were installed only into a disposable temporary package target; real AES-GCM encryption/decryption and QR generation were exercised there. Physical authenticator scanning and code confirmation remain pending until the manual browser handoff is completed.
3. Strong AES-256 key versions are provisioned in `STAFF_MFA_ENCRYPTION_KEYS` and `STAFF_MFA_ENCRYPTION_KEY_VERSION`; all referenced historical versions are retained in a separate protected vault. Set `FRONTEND_SITE_URL` to the actual frontend origin so Django admin can redirect to the MFA screen.
4. Enrollment, TOTP challenge, replay prevention, rate limiting, recovery-code issuance/consumption, MFA-management actions, and the local emergency recovery procedure are verified end to end. Step 4H.8 PostgreSQL test-only schema CI passed 59 tests; this is not proof of PostgreSQL migration compatibility. Step 4H.9 SQLite checks verified at-most-once TOTP and recovery-code use with independent connections, lock errors failing closed, rollback, shared throttling, and isolated emergency reset. Manual physical authenticator scan and browser code confirmation are still required.
5. Every staff and superuser account has an enabled MFA state and confirmed device, and staff have completed an end-to-end login/challenge on each supported login route.
6. Admin, Operations, content administration, API, logout, role-change, session invalidation, key rotation, multi-worker behavior, and a disable/rollback procedure have been tested against isolated data. The Step 4H.9 combined SQLite suite reported 54 tests: 50 passed, 2 PostgreSQL-only skipped, and 2 failed because existing local registration tests still assert HTTP 201 while the current verification-pending flow returns HTTP 202. The failing assertions are not MFA failures and were not changed in this step.
7. Operations has an auditable method to rotate security versions and recover access if an encryption key is unavailable. Step 4G provides the reviewed reset command; its disposable-account rehearsal succeeded and did not change another account or create a session.

Enable only by setting `STAFF_MFA_ENFORCEMENT_ENABLED=true` in the intended environment after these prerequisites. Invalid boolean values prevent startup; absent/invalid keys deny staff access while enforcement is active. Leave the flag unset or `false` until the enrollment and recovery steps are complete.

## Testing boundary

`tests_staff_mfa_enforcement.py`, `tests_staff_mfa_flows.py`, and `tests_staff_mfa_recovery.py` use Django's disposable test database. They do not connect to the populated development database or change staff accounts. QR encoding and secret encryption are mocked in flow tests; the missing local dependencies prevent end-to-end cryptographic verification. No migration was applied to the populated development database in Step 4H.9. The local isolated SQLite rehearsal applied 0064–0069 only to a disposable database. The exact deployment database engine must still be confirmed from approved deployment configuration; repository settings alone cannot establish it.

## Migration 0060–0069 populated-database checklist (do not run until separately approved)

The required application sequence contains unrelated listing/MicroSite work as well as MFA:

- 0060–0063: existing MicroSite defaults, claim-draft, shared throttle, and approval-notification schema/state changes. Review their data operations and prerequisites against the target's recorded migration history before scheduling.
- 0064: creates encrypted staff MFA state, TOTP device, and hashed recovery-code storage.
- 0065: adds MicroSite default heading/body color settings (not MFA).
- 0066: merge migration joining the 0064 and 0065 branches; no schema operation itself.
- 0067: creates global MicroSite page-order settings (not MFA).
- 0068: extends staff MFA device relationships/names for multiple authenticators.
- 0069: creates secret-free staff MFA recovery audit events.

Before a separately approved rollout: identify the exact target database engine and URL from deployment configuration without exposing credentials; compare `showmigrations listings` with the expected target state; verify backups and a restore rehearsal; rehearse the complete dependency chain 0060–0069 on a production-shaped disposable copy; inspect resulting table/index/constraint state and preserved row counts/settings; schedule a maintenance window and monitor migration logs. Do not infer deployment-engine support from the SQLite rehearsal or the PostgreSQL test-only sync schema. PostgreSQL migration compatibility remains unverified because historical migration 0054 intentionally rejects PostgreSQL.

Rollback planning must be reviewed before applying anything. Reversing 0069–0064 after MFA enrollment destroys audit/factor/recovery material and can lock out staff; reversing 0065/0067 can discard MicroSite appearance/page-order values. Prefer forward repair. If rollback is required, stop MFA enrollment, take and verify a fresh backup, document exact reverse operations and data-loss consequences, restore-test on a disposable copy, and obtain separate approval. Keep encryption key versions backed up separately and available for all ciphertext retained by the database. No rollback or populated-database migration was performed for Step 4H.9.