# Staff MFA Final Local Verification Checkpoint

Date: 2026-11-27

## Local verification completed

- Joao completed recovery-code login in the local browser. The dashboard opened after the code was accepted.
- Joao then opened Django Admin in the same assured staff session. The owner reported both checks succeeded.
- A read-only check of the local staging database selected by `backend/run_local_backend.ps1` confirmed the staff MFA state is enabled, one authenticator device is confirmed, and one of ten stored recovery-code hashes is marked consumed (nine remain unused). The query did not read or display any code values.
- Automated disposable-database tests passed for recovery-code single use, restricted sessions from staff login routes, access denial to Operations and Django Admin before assurance, and challenge admission. The tests do not alter the local account.
- Commit `e9ba5dc` contains the frontend challenge routing fix and its regression tests. No additional MFA source changes were pending at this checkpoint.
- Production was not accessed or changed. No production enforcement flag was set.

## Production activation requirements

Production MFA must remain unset/false until all of these gates are satisfied and separately authorized:

1. Confirm the production release lineage, supported database engine, and migration state from approved deployment configuration. The repository alone does not prove the deployed engine or schema state.
2. Rehearse the complete required migration chain, including 0060–0069 and dependencies, on a production-shaped disposable copy using the actual target engine/version. Resolve known migration compatibility risks before scheduling any production migration.
3. Take and restore-test a database backup. Separately provision an encrypted, access-controlled backup of every MFA encryption key version referenced by stored ciphertext; test key recovery without exposing key material.
4. Install and verify pinned `cryptography` and `qrcode` runtime dependencies in the production backend image/environment. Set the actual frontend origin for staff login/challenge redirects.
5. Provision strong versioned AES-256 key material through the protected secret channel. Retain old key versions during rotation and verify that every enrolled device decrypts with its recorded version.
6. Inventory every staff and superuser account. Confirm each has an enabled MFA state, a confirmed device, available recovery codes, and a successful challenge on every supported login path before enforcement is enabled.
7. Run production-engine integration tests for TOTP and recovery-code single use, replay protection, rate limiting, session assurance expiry/version/role invalidation, Django Admin, Operations APIs, content APIs, logout, and multiple workers. Verify business-owner login remains unchanged.
8. Rehearse monitoring, incident response, key recovery, and the audited per-account emergency reset on isolated data. Define an enforcement rollback that preserves key and recovery state; do not reverse MFA migrations after enrollment as routine rollback.
9. Obtain a reviewed maintenance and rollout plan, monitor the first staff logins, and enable `STAFF_MFA_ENFORCEMENT_ENABLED=true` only after all prior gates pass. Keep it unset or false otherwise.

No production readiness is inferred from the local browser test or SQLite tests. No production migration, key provisioning, deployment, or enforcement change was performed.
