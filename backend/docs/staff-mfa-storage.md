# Staff MFA Storage Foundation (Step 4D)

Step 4D introduced storage primitives only. Step 4E adds opt-in authentication enforcement; the feature flag remains off by default and `StaffMFAState.enabled` still defaults to false. See [staff-mfa-enforcement.md](staff-mfa-enforcement.md) for current enforcement behavior and activation prerequisites.

## Schema and migration

Migration `0064_staff_mfa_storage` adds a per-user state/version row, a custom TOTP device row containing ciphertext/key version/confirmation/replay counter, and one-way recovery-code hash rows. It does not use django-otp's default `TOTPDevice.key` field. The counter helper is an atomic compare-and-set and must only be called after a future authentication layer validates the TOTP value.

Apply 0064 only after taking a database backup and rehearsing on a restored disposable database. Rollback requires first disabling MFA enforcement, securely retaining/recovering the keyring, and exporting encrypted device/recovery state if it must be preserved. Reversing 0064 deletes all MFA state; it cannot recover plaintext secrets or codes. Do not reverse it as a routine application rollback after enrollment. Check the target database's migration state independently before any migration operation.

## Runtime key contract

Provide two server-side environment variables:

- `STAFF_MFA_ENCRYPTION_KEYS`: JSON object mapping positive integer key versions to Base64-encoded 32-byte AES keys.
- `STAFF_MFA_ENCRYPTION_KEY_VERSION`: positive integer identifying the current write key, which must exist in the keyring.

For example, the format is `{"1":"<base64-encoded-key>"}`; the placeholder is not a key. Generate keys with an approved cryptographic random generator outside the application, provision them through a protected service credential mechanism, and never place them in source control, database rows, logs, or `DJANGO_SECRET_KEY`. Missing, malformed, unavailable-version, and authentication-tag failures raise errors and do not fall back to plaintext.

Keep an offline recovery copy of each required key version in an encrypted, access-controlled vault separate from database and media backups. Record the version and custody/restore procedure, not the key in ordinary backup inventory. Test restoration of both database backup and matching key version in an isolated environment.

## Rotation

For dual-read rotation, add the new version to the keyring while retaining old versions and set the new current version. New writes use the current key; reads select by each row's version. Re-encrypt rows in bounded transactions with `rotate_totp_secret`, verify every row decrypts under the new version, then remove an old key only after a separately backed-up inventory confirms no ciphertext references it. Do not rotate by replacing the key value while reusing its version number.

## Recovery codes and sessions

Recovery codes use Django's salted password-hash mechanism. The service returns newly issued plaintext codes once; callers must show them only during a future approved enrollment/regeneration flow and must not log or persist those returned strings. Consumption is a conditional database update so only one concurrent request can mark a matching code used. `security_version` is checked against staff session assurance on every enforced request and must be incremented to invalidate prior sessions.

## Concurrency validation

SQLite functional tests exercise counter replay rejection and recovery-code single use. `tests_staff_mfa_storage.py` includes PostgreSQL-only two-connection race tests; they are skipped on SQLite. Before enabling MFA in a multi-worker deployment, run those tests against an isolated PostgreSQL database and test rollback/restore of ciphertext plus the matching keyring. This phase did not connect to PostgreSQL or any production service.
