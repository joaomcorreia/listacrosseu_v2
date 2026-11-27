"""MFA protocol endpoint tests run exclusively on Django's disposable DB."""
import base64
import json
import os
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import DatabaseError
from django.test import SimpleTestCase, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIRequestFactory, APIClient

from listings.api.staff_mfa import (
    StaffMFAChallengeThrottle,
    StaffMFAEnrollmentThrottle,
    StaffMFARecoveryThrottle,
)
from listings.models import RegistrationGuard, StaffMFARecoveryCode, StaffMFAState, StaffTOTPDevice
from listings.services.staff_mfa import MFAQRConfigurationError, _totp_at, match_totp_counter, provisioning_uri
from listings.services.staff_mfa_storage import MFAEncryptionConfigurationError, issue_recovery_codes


def key_environment():
    return {
        "STAFF_MFA_ENCRYPTION_KEYS": json.dumps({"1": base64.b64encode(b"f" * 32).decode("ascii")}),
        "STAFF_MFA_ENCRYPTION_KEY_VERSION": "1",
    }


class TOTPKnownVectorTests(SimpleTestCase):
    def test_rfc_6238_sha1_vector_and_expiry_window(self):
        secret = b"12345678901234567890"
        self.assertEqual(_totp_at(secret, 1), "287082")
        self.assertEqual(match_totp_counter(secret, "287082", timestamp=59), 1)
        self.assertIsNone(match_totp_counter(secret, "287082", timestamp=120))

    def test_authenticator_uri_uses_the_shared_key_uri_format(self):
        uri = provisioning_uri(b"\x01" * 20, issuer="ListAcrossEU", account="staff@example.test", device_name="Work phone")
        self.assertTrue(uri.startswith("otpauth://totp/ListAcrossEU:staff%40example.test%20%28Work%20phone%29?"))
        self.assertIn("algorithm=SHA1", uri)
        self.assertIn("digits=6", uri)
        self.assertIn("period=30", uri)


@override_settings(STAFF_MFA_ENFORCEMENT_ENABLED=True)
class StaffMFAFlowTests(TestCase):
    def setUp(self):
        self.environment_patch = patch.dict(os.environ, key_environment())
        self.environment_patch.start()
        self.secret_validation_patch = patch("listacrosseu_backend.staff_mfa.load_totp_secret", return_value=b"isolated-encrypted-seed")
        self.secret_validation_patch.start()
        self.api_secret_validation_patch = patch("listings.api.staff_mfa.load_totp_secret", return_value=b"isolated-encrypted-seed")
        self.api_secret_validation_patch.start()
        self.store_patch = patch("listings.api.staff_mfa.store_totp_secret")
        self.store_patch.start()
        self.match_patch = patch("listings.api.staff_mfa.match_device_totp_counter", return_value=700)
        self.match_patch.start()
        self.qr_patch = patch("listings.api.staff_mfa.provisioning_qr_matrix", return_value=[[True, False], [False, True]])
        self.qr_patch.start()
        self.generated_secrets = [b"a" * 20, b"b" * 20, b"c" * 20]
        self.generate_patch = patch("listings.api.staff_mfa.generate_totp_secret", side_effect=self.generated_secrets)
        self.generate_patch.start()
        self.staff = get_user_model().objects.create_user(
            username="mfa-flow-staff", email="mfa-flow@example.test", password="test-password-123", is_staff=True,
        )
        self.client = APIClient()
        self.client.force_login(self.staff)

    def tearDown(self):
        for mocked in (self.generate_patch, self.qr_patch, self.match_patch, self.store_patch, self.api_secret_validation_patch, self.secret_validation_patch):
            if mocked is not None:
                mocked.stop()
        self.environment_patch.stop()
        super().tearDown()

    def start_device(self, name="Office phone"):
        return self.client.post("/api/security/mfa/enroll/", {"action": "start", "device_name": name}, format="json")

    def confirm_device(self, device_id, code="123456"):
        return self.client.post("/api/security/mfa/enroll/", {"action": "confirm", "device_id": device_id, "code": code}, format="json")

    def test_enrollment_confirms_a_device_and_shows_ten_hashed_recovery_codes_once(self):
        started = self.start_device()
        self.assertEqual(started.status_code, 201)
        self.assertIn("no-store", started["Cache-Control"])
        self.assertIn("no-cache", started["Cache-Control"])
        self.assertEqual(started.data["qr_matrix"], [[True, False], [False, True]])
        self.assertNotIn("otpauth", started.data)
        self.assertNotIn(started.data["secret"], started.wsgi_request.path)

        confirmed = self.confirm_device(started.data["device_id"])
        self.assertEqual(confirmed.status_code, 200)
        self.assertEqual(len(confirmed.data["recovery_codes"]), 10)
        self.assertTrue(confirmed.data["recovery_codes_display_once"])
        state = StaffMFAState.objects.get(user=self.staff)
        self.assertTrue(state.enabled)
        device = state.devices.get(pk=started.data["device_id"])
        self.assertTrue(device.confirmed)
        self.assertEqual(StaffMFARecoveryCode.objects.filter(state=state, used_at__isnull=True).count(), 10)
        self.assertTrue(all(record.code_hash.startswith("pbkdf2_sha256$") for record in StaffMFARecoveryCode.objects.filter(state=state)))
        for recovery in confirmed.data["recovery_codes"]:
            self.assertFalse(StaffMFARecoveryCode.objects.filter(code_hash=recovery).exists())

        repeated = self.confirm_device(started.data["device_id"])
        self.assertEqual(repeated.status_code, 400)
        self.assertNotIn("recovery_codes", repeated.data)

    def test_enrollment_failures_log_safe_category_operation_and_request_id(self):
        cases = (
            (
                "MFAEncryptionConfigurationError",
                "listings.api.staff_mfa.validate_encryption_configuration",
                MFAEncryptionConfigurationError("do-not-log-encryption-detail"),
                "start.validate_encryption_configuration",
                "MFAEncryptionConfigurationError",
                "MFAEncryptionConfigurationError",
            ),
            (
                "MFAQRConfigurationError",
                "listings.api.staff_mfa.provisioning_qr_matrix",
                MFAQRConfigurationError("do-not-log-qr-detail"),
                "start.generate_provisioning_qr",
                "MFAQRConfigurationError",
                "MFAQRConfigurationError",
            ),
            (
                "DatabaseError",
                "listings.api.staff_mfa._get_state",
                DatabaseError("do-not-log-database-detail"),
                "start.load_mfa_state",
                "DatabaseError",
                "DatabaseError",
            ),
            (
                "unexpected exception",
                "listings.api.staff_mfa.validate_encryption_configuration",
                RuntimeError("do-not-log-runtime-detail"),
                "start.validate_encryption_configuration",
                "other",
                "RuntimeError",
            ),
        )

        for name, patch_target, error, operation, category, exception_type in cases:
            with self.subTest(name=name), patch(patch_target, side_effect=error):
                with self.assertLogs("listings.api.staff_mfa", level="ERROR") as captured:
                    response = self.start_device()
                self.assertEqual(response.status_code, 503)
                self.assertEqual(
                    response.data["detail"],
                    "Staff security setup is temporarily unavailable. Contact your administrator.",
                )
                request_id = response["X-Request-ID"]
                self.assertRegex(request_id, r"^[0-9a-f]{32}$")
                joined_log = "\n".join(captured.output)
                self.assertIn(f"request_id={request_id}", joined_log)
                self.assertIn(f"operation={operation}", joined_log)
                self.assertIn(f"exception_category={category}", joined_log)
                self.assertIn(f"exception_type={exception_type}", joined_log)
                self.assertNotIn("do-not-log-", joined_log)

        self.assertEqual(StaffTOTPDevice.objects.filter(state__user=self.staff, confirmed=False).count(), 0)

    def test_enrollment_diagnostic_records_the_specific_failing_operation(self):
        error = DatabaseError("do-not-log-operation-detail")
        with patch("listings.api.staff_mfa.StaffMFAEnrollmentView._confirm", side_effect=error):
            with self.assertLogs("listings.api.staff_mfa", level="ERROR") as captured:
                response = self.client.post(
                    "/api/security/mfa/enroll/",
                    {"action": "confirm", "device_id": 999, "code": "123456"},
                    format="json",
                )
        self.assertEqual(response.status_code, 503)
        self.assertIn("operation=confirm", captured.output[0])
        self.assertIn("exception_category=DatabaseError", captured.output[0])
        self.assertNotIn("do-not-log-operation-detail", captured.output[0])

    def test_second_independent_device_does_not_replace_the_first_or_regenerate_codes(self):
        first = self.start_device("Laptop phone")
        first_confirmed = self.confirm_device(first.data["device_id"])
        self.assertEqual(len(first_confirmed.data["recovery_codes"]), 10)
        initial_version = StaffMFAState.objects.get(user=self.staff).security_version
        second = self.start_device("Backup phone")
        second_confirmed = self.confirm_device(second.data["device_id"], code="654321")
        self.assertEqual(second_confirmed.status_code, 200)
        self.assertNotIn("recovery_codes", second_confirmed.data)
        state = StaffMFAState.objects.get(user=self.staff)
        devices = list(state.devices.filter(confirmed=True).order_by("pk"))
        self.assertEqual([device.device_name for device in devices], ["Laptop phone", "Backup phone"])
        self.assertNotEqual(self.generated_secrets[0], self.generated_secrets[1])
        self.assertEqual(StaffMFARecoveryCode.objects.filter(state=state).count(), 10)
        self.assertEqual(state.security_version, initial_version + 1)

    def test_challenge_accepts_a_fresh_code_once_and_rejects_replay(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(state=state, confirmed=True)
        response = self.client.post("/api/security/mfa/challenge/", {"code": "123456"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["authenticated"])
        device = state.devices.get()
        self.assertEqual(device.last_accepted_counter, 700)
        replay = self.client.post("/api/security/mfa/challenge/", {"code": "123456"}, format="json")
        self.assertEqual(replay.status_code, 400)

    def test_expired_pending_device_and_invalid_totp_are_rejected(self):
        started = self.start_device()
        StaffTOTPDevice.objects.filter(pk=started.data["device_id"]).update(
            created_at=timezone.now() - timedelta(minutes=16),
        )
        expired = self.confirm_device(started.data["device_id"])
        self.assertEqual(expired.status_code, 400)

        state = StaffMFAState.objects.get(user=self.staff)
        state.enabled = True
        state.save(update_fields=["enabled"])
        device = StaffTOTPDevice.objects.create(state=state, confirmed=True)
        self.match_patch.stop()
        self.match_patch = None
        with patch("listings.api.staff_mfa.match_device_totp_counter", return_value=None):
            invalid = self.client.post("/api/security/mfa/challenge/", {"code": "000000"}, format="json")
        self.assertEqual(invalid.status_code, 400)
        self.assertIn("invalid or expired", invalid.data["detail"])
        device.refresh_from_db()
        self.assertIsNone(device.last_accepted_counter)

    def test_recovery_code_is_single_use_and_grants_session_assurance(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(state=state, confirmed=True)
        code = issue_recovery_codes(state, count=10)[0]
        response = self.client.post("/api/security/mfa/recovery/verify/", {"recovery_code": code}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["recovery_code_used"])
        record = StaffMFARecoveryCode.objects.filter(state=state, code_hash__startswith="pbkdf2_sha256$").first()
        self.assertIsNotNone(record.used_at)
        reused = self.client.post("/api/security/mfa/recovery/verify/", {"recovery_code": code}, format="json")
        self.assertEqual(reused.status_code, 400)

    def test_non_staff_and_anonymous_users_cannot_enroll_or_challenge(self):
        self.client.logout()
        self.assertEqual(self.client.get("/api/security/mfa/enroll/").status_code, 403)
        owner = get_user_model().objects.create_user(username="mfa-flow-owner", password="test-password-123")
        self.client.force_login(owner)
        self.assertEqual(self.client.get("/api/security/mfa/enroll/").status_code, 403)
        self.assertEqual(self.client.post("/api/security/mfa/challenge/", {"code": "123456"}, format="json").status_code, 403)

    def test_challenge_status_reads_do_not_consume_the_otp_throttle(self):
        before = RegistrationGuard.objects.count()
        first = self.client.get("/api/security/mfa/challenge/")
        second = self.client.get("/api/security/mfa/challenge/")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(RegistrationGuard.objects.count(), before)


class StaffMFASharedThrottleTests(TestCase):
    def test_all_mfa_rate_limits_are_shared_across_throttle_instances(self):
        user = get_user_model().objects.create_user(username="mfa-throttle-staff", is_staff=True)
        request = APIRequestFactory().post("/api/security/mfa/challenge/")
        request.user = user
        for throttle_class, limit in (
            (StaffMFAEnrollmentThrottle, 8),
            (StaffMFAChallengeThrottle, 10),
            (StaffMFARecoveryThrottle, 10),
        ):
            for _ in range(limit):
                self.assertTrue(throttle_class().allow_request(request, None))
            self.assertFalse(throttle_class().allow_request(request, None))
