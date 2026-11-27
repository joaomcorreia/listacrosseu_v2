# Staff MFA Login Challenge Verification Checkpoint

Date: 2026-11-27

## Verified workflow

- The staff login endpoint can return the explicit `Staff MFA verification is required.` response after creating a restricted, unverified staff session.
- The login client now routes that exact HTTP 403 response to the localized `/staff-mfa` challenge. Ordinary invalid-credential responses and unrelated 403 responses remain on the login form.
- Manual verification in a fresh Chrome Incognito session succeeded: the challenge screen appeared, the authenticator code was accepted, and the owner dashboard opened.
- Backend enforcement remains enabled for the local test environment. Before MFA assurance, Operations API and Django Admin requests remain forbidden; the frontend routing change grants no permissions.
- No authenticator, encryption key, recovery-code record, or production configuration was changed during this fix.

## Automated verification

- `frontend/tests/staff-mfa-routing.test.mjs`: 2 passed.
- Frontend TypeScript check: passed.
- Focused backend tests: challenge/session enforcement test and the existing dashboard/alternate-admin restricted-session test passed. Django emitted the expected forbidden responses for the Operations API and Django Admin while the session lacked MFA assurance.
- ESLint: no errors; one existing `window.location.href` warning remains on the pre-existing successful-login redirect line.

## Remaining controlled tests

1. Start with a fresh browser session and authenticate the Joao staff account using its normal credentials.
2. Use the recovery-code option on the MFA challenge. A valid recovery code is one-time and will be consumed; do not expose it in screenshots, logs, chat, or checkpoints. Perform this test only when the account owner is ready to consume one code.
3. Confirm the session reaches the dashboard after recovery-code verification.
4. In that assured staff session, open the local Django Admin at `http://localhost:9052/admin/` and confirm access.
5. Verify an unverified session still receives a denial from Django Admin and protected Operations endpoints.
6. Confirm ordinary business-owner authentication remains unaffected and local development settings only are active. Keep production MFA activation disabled.

The recovery-code login and Django Admin checks are prepared but have not been executed as part of this checkpoint. No recovery code was consumed.
