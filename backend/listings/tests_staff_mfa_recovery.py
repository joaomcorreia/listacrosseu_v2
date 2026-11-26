"""Emergency reset and security-version invalidation tests use disposable DBs."""
import base64
import json
import os
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command, CommandError
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import (
    AccountVerificationToken,
    PasswordResetToken,
    StaffMFARecoveryCode,
    StaffMFARecoveryEvent,
    StaffMFAState,
    StaffTOTPDevice,
)
from listings.services.staff_mfa_storage import issue_recovery_codes


def _key_environment():
    return {
        "STAFF_MFA_ENCRYPTION_KEYS": json.dumps({"1": base64.b64encode(b"r" * 32).decode("ascii")}),
        "STAFF_MFA_ENCRYPTION_KEY_VERSION": "1",
    }


@override_settings(STAFF_MFA_ENFORCEMENT_ENABLED=True)
class StaffMFAEmergencyRecoveryTests(TestCase):
    def setUp(self):
        self.key_patch = patch.dict(os.environ, _key_environment())
        self.key_patch.start()
        self.secret_patch = patch("listacrosseu_backend.staff_mfa.load_totp_secret", return_value=b"isolated-secret")
        self.secret_patch.start()
        self.api_secret_patch = patch("listings.api.staff_mfa.load_totp_secret", return_value=b"isolated-secret")
        self.api_secret_patch.start()
        self.store_patch = patch("listings.api.staff_mfa.store_totp_secret")
        self.store_patch.start()
        self.match_patch = patch("listings.api.staff_mfa.match_device_totp_counter", side_effect=[900, 901, 902, 903])
        self.match_patch.start()
        self.qr_patch = patch("listings.api.staff_mfa.provisioning_qr_matrix", return_value=[[True]])
        self.qr_patch.start()
        self.generate_patch = patch("listings.api.staff_mfa.generate_totp_secret", return_value=b"n" * 20)
        self.generate_patch.start()
        User = get_user_model()
        self.staff = User.objects.create_user(username="reset-target", email="target@example.test", password="old-password-123", is_staff=True)
        self.other_staff = User.objects.create_user(username="other-staff", password="other-password-123", is_staff=True)
        self.owner = User.objects.create_user(username="ordinary-owner", password="owner-password-123")
        self.client = APIClient()
        self.client.force_login(self.staff)

    def tearDown(self):
        for mocked in (self.generate_patch, self.qr_patch, self.match_patch, self.store_patch, self.api_secret_patch, self.secret_patch):
            mocked.stop()
        self.key_patch.stop()
        super().tearDown()

    def _assured_state_with_two_devices(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(state=state, device_name="Primary", confirmed=True, secret_ciphertext=b"isolated", encryption_key_version=1)
        second = StaffTOTPDevice.objects.create(state=state, device_name="Backup", confirmed=True, secret_ciphertext=b"isolated", encryption_key_version=1)
        response = self.client.post("/api/security/mfa/challenge/", {"code": "123456"}, format="json")
        self.assertEqual(response.status_code, 200)
        return state, second

    def test_emergency_reset_is_exactly_confirmed_audited_and_account_scoped(self):
        target_state = StaffMFAState.objects.create(user=self.staff, enabled=True, security_version=4)
        StaffTOTPDevice.objects.create(state=target_state, confirmed=True, secret_ciphertext=b"target-secret", encryption_key_version=1)
        old_codes = issue_recovery_codes(target_state, count=2)
        other_state = StaffMFAState.objects.create(user=self.other_staff, enabled=True, security_version=9)
        other_device = StaffTOTPDevice.objects.create(state=other_state, confirmed=True, secret_ciphertext=b"other-secret", encryption_key_version=1)

        output = StringIO()
        call_command("reset_staff_mfa", username=self.staff.username, reason="lost_devices", confirm_username=self.staff.username, stdout=output)
        target_state.refresh_from_db()
        other_state.refresh_from_db()
        self.assertFalse(target_state.enabled)
        self.assertEqual(target_state.security_version, 5)
        self.assertEqual(target_state.devices.count(), 0)
        self.assertEqual(target_state.recovery_codes.count(), 0)
        self.assertTrue(StaffMFARecoveryEvent.objects.filter(
            target_user=self.staff, target_username=self.staff.username,
            security_version_before=4, security_version_after=5,
            reason_code="lost_devices",
        ).exists())
        self.assertTrue(other_state.enabled)
        self.assertEqual(other_state.security_version, 9)
        self.assertTrue(other_state.devices.filter(pk=other_device.pk).exists())
        self.assertTrue(self.staff.check_password("old-password-123"))
        self.assertFalse(any(code in output.getvalue() for code in old_codes))

    def test_command_requires_exact_confirmation_and_refuses_owner_accounts(self):
        with self.assertRaises(CommandError):
            call_command("reset_staff_mfa", username=self.staff.username, reason="lost_devices", confirm_username="other-staff")
        self.assertFalse(StaffMFAState.objects.filter(user=self.staff).exists())
        with self.assertRaises(CommandError):
            call_command("reset_staff_mfa", username=self.owner.username, reason="lost_devices", confirm_username=self.owner.username)
        self.assertFalse(StaffMFAState.objects.filter(user=self.owner).exists())
        self.assertEqual(StaffMFARecoveryEvent.objects.count(), 0)

    def test_reset_revokes_old_assurance_and_requires_new_enrollment_without_password_login(self):
        state, _ = self._assured_state_with_two_devices()
        call_command("reset_staff_mfa", username=self.staff.username, reason="suspected_compromise", confirm_username=self.staff.username, stdout=StringIO())
        state.refresh_from_db()
        self.assertGreater(state.security_version, 1)
        self.assertFalse(state.enabled)
        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)
        challenge = self.client.get("/api/security/mfa/challenge/")
        self.assertEqual(challenge.status_code, 200)
        self.assertTrue(challenge.data["enrollment_required"])
        self.assertFalse(challenge.data["challenge_required"])

    def test_device_addition_removal_and_recovery_regeneration_invalidate_prior_sessions(self):
        state, second = self._assured_state_with_two_devices()
        version = state.security_version
        removed = self.client.post("/api/security/mfa/enroll/", {"action": "remove_device", "device_id": second.pk}, format="json")
        self.assertEqual(removed.status_code, 200)
        state.refresh_from_db()
        self.assertEqual(state.security_version, version + 1)
        self.assertEqual(state.devices.filter(confirmed=True).count(), 1)
        self.assertTrue(self.client.get("/api/security/mfa/challenge/").data["management_verification_required"])

        verified = self.client.post("/api/security/mfa/challenge/", {"code": "123456"}, format="json")
        self.assertEqual(verified.status_code, 200)
        old_codes = issue_recovery_codes(state, count=2)
        before_regen = state.security_version
        regenerated = self.client.post("/api/security/mfa/enroll/", {"action": "regenerate_recovery_codes"}, format="json")
        self.assertEqual(regenerated.status_code, 200)
        self.assertEqual(len(regenerated.data["recovery_codes"]), 10)
        self.assertTrue(regenerated.data["recovery_codes_display_once"])
        state.refresh_from_db()
        self.assertEqual(state.security_version, before_regen + 1)
        self.assertEqual(state.recovery_codes.filter(used_at__isnull=True).count(), 10)
        self.assertTrue(self.client.get("/api/security/mfa/challenge/").data["management_verification_required"])
        from listings.services.staff_mfa_storage import consume_recovery_code
        for old_code in old_codes:
            self.assertFalse(consume_recovery_code(state.pk, old_code))

    def test_management_actions_require_recent_mfa_and_cannot_remove_last_device(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        device = StaffTOTPDevice.objects.create(state=state, confirmed=True, secret_ciphertext=b"isolated", encryption_key_version=1)
        response = self.client.post("/api/security/mfa/enroll/", {"action": "remove_device", "device_id": device.pk}, format="json")
        self.assertEqual(response.status_code, 403)
        challenge = self.client.post("/api/security/mfa/challenge/", {"code": "123456"}, format="json")
        self.assertEqual(challenge.status_code, 200)
        response = self.client.post("/api/security/mfa/enroll/", {"action": "remove_device", "device_id": device.pk}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertTrue(state.devices.filter(pk=device.pk).exists())

    def test_password_reset_invalidates_old_sessions_and_new_password_still_requires_mfa(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(state=state, confirmed=True, secret_ciphertext=b"isolated", encryption_key_version=1)
        AccountVerificationToken.objects.create(user=self.staff, used_at=timezone.now(), expires_at=timezone.now() + timedelta(days=1))
        reset = PasswordResetToken.objects.create(user=self.staff, expires_at=timezone.now() + timedelta(hours=1))
        anon = APIClient()
        response = anon.post("/api/account/password-reset/confirm/", {
            "token": str(reset.token), "new_password": "new-password-456", "confirm_password": "new-password-456",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)
        login_response = self.client.post("/api/dashboard/auth/", {"email": self.staff.email, "password": "new-password-456"}, format="json")
        self.assertEqual(login_response.status_code, 200)
        self.assertTrue(login_response.data["staff_mfa_required"])
        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

