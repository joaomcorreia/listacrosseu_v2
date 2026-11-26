"""End-to-end staff MFA API tests using real AES-GCM and QR generation."""
import base64
import json
import os
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import StaffMFARecoveryCode, StaffMFAState, StaffTOTPDevice
from listings.services.staff_mfa import _totp_at
from listings.services.staff_mfa_storage import load_totp_secret


TEST_KEY = base64.b64encode(b"m" * 32).decode("ascii")


@override_settings(STAFF_MFA_ENFORCEMENT_ENABLED=True)
class StaffMFARealIntegrationTests(TestCase):
    def setUp(self):
        self.key_environment = patch.dict(os.environ, {
            "STAFF_MFA_ENCRYPTION_KEYS": json.dumps({"1": TEST_KEY}),
            "STAFF_MFA_ENCRYPTION_KEY_VERSION": "1",
        })
        self.key_environment.start()
        self.addCleanup(self.key_environment.stop)
        self.staff = get_user_model().objects.create_user(
            username="step4h-disposable-staff", email="step4h-disposable@example.test",
            password="isolated-test-password-123", is_staff=True,
        )
        self.client = APIClient()
        self.client.force_login(self.staff)

    def _counter_time(self, counter):
        return patch("listings.services.staff_mfa.time.time", return_value=(counter * 30) + 1)

    def test_real_enrollment_qr_challenge_replay_recovery_and_management(self):
        current_counter = int(timezone.now().timestamp() // 30)
        started = self.client.post("/api/security/mfa/enroll/", {"action": "start", "device_name": "Primary test phone"}, format="json")
        self.assertEqual(started.status_code, 201)
        self.assertGreater(len(started.data["qr_matrix"]), 21)
        self.assertTrue(all(len(row) == len(started.data["qr_matrix"]) for row in started.data["qr_matrix"]))
        self.assertNotIn("otpauth://", str(started.data))
        self.assertNotIn(started.data["secret"], started.wsgi_request.path)

        encoded = started.data["secret"]
        seed = base64.b32decode(encoded + "=" * ((8 - len(encoded) % 8) % 8))
        device = StaffTOTPDevice.objects.get(pk=started.data["device_id"])
        self.assertEqual(load_totp_secret(device), seed)
        self.assertNotIn(seed, bytes(device.secret_ciphertext))
        with self._counter_time(current_counter):
            confirmed = self.client.post("/api/security/mfa/enroll/", {
                "action": "confirm", "device_id": device.pk, "code": _totp_at(seed, current_counter),
            }, format="json")
        self.assertEqual(confirmed.status_code, 200)
        recovery_codes = confirmed.data["recovery_codes"]
        self.assertEqual(len(recovery_codes), 10)
        self.assertEqual(StaffMFARecoveryCode.objects.filter(state=device.state, used_at__isnull=True).count(), 10)
        self.assertTrue(all(record.code_hash.startswith("pbkdf2_sha256$") for record in StaffMFARecoveryCode.objects.filter(state=device.state)))

        with self._counter_time(current_counter):
            replay = self.client.post("/api/security/mfa/challenge/", {"code": _totp_at(seed, current_counter)}, format="json")
        self.assertEqual(replay.status_code, 400)

        second_started = self.client.post("/api/security/mfa/enroll/", {"action": "start", "device_name": "Backup test phone"}, format="json")
        second_seed_text = second_started.data["secret"]
        second_seed = base64.b32decode(second_seed_text + "=" * ((8 - len(second_seed_text) % 8) % 8))
        with self._counter_time(current_counter):
            second_confirmed = self.client.post("/api/security/mfa/enroll/", {
                "action": "confirm", "device_id": second_started.data["device_id"],
                "code": _totp_at(second_seed, current_counter),
            }, format="json")
        self.assertEqual(second_confirmed.status_code, 200)
        self.assertNotIn("recovery_codes", second_confirmed.data)
        state = StaffMFAState.objects.get(user=self.staff)
        self.assertEqual(state.security_version, 3)
        self.assertEqual(state.devices.filter(confirmed=True).count(), 2)
        self.assertEqual(state.recovery_codes.count(), 10)

        next_counter = current_counter + 1
        self.client.logout()
        self.client.force_login(self.staff)
        with self._counter_time(next_counter):
            challenge = self.client.post("/api/security/mfa/challenge/", {"code": _totp_at(second_seed, next_counter)}, format="json")
        self.assertEqual(challenge.status_code, 200)

        self.client.logout()
        self.client.force_login(self.staff)
        recovery = self.client.post("/api/security/mfa/recovery/verify/", {"recovery_code": recovery_codes[0]}, format="json")
        self.assertEqual(recovery.status_code, 200)
        reused = self.client.post("/api/security/mfa/recovery/verify/", {"recovery_code": recovery_codes[0]}, format="json")
        self.assertEqual(reused.status_code, 400)

        second_device = state.devices.get(pk=second_started.data["device_id"])
        removed = self.client.post("/api/security/mfa/enroll/", {"action": "remove_device", "device_id": second_device.pk}, format="json")
        self.assertEqual(removed.status_code, 200)
        state.refresh_from_db()
        self.assertEqual(state.security_version, 4)
        self.assertTrue(self.client.get("/api/security/mfa/challenge/").data["management_verification_required"])

