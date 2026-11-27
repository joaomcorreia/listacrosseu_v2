"""Staff MFA authorization tests use Django's disposable test database."""
import base64
import json
import os
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import StaffMFAState, StaffTOTPDevice
from listacrosseu_backend.staff_mfa import mark_staff_mfa_assured


def _key_environment():
    key = base64.urlsafe_b64encode(b"m" * 32).decode("ascii")
    return {
        "STAFF_MFA_ENCRYPTION_KEYS": json.dumps({"1": key}),
        "STAFF_MFA_ENCRYPTION_KEY_VERSION": "1",
    }


@override_settings(STAFF_MFA_ENFORCEMENT_ENABLED=True)
class StaffMFAEnforcementTests(TestCase):
    def setUp(self):
        self.keyring_patch = patch.dict(os.environ, _key_environment())
        self.keyring_patch.start()
        self.secret_validation_patch = patch(
            "listacrosseu_backend.staff_mfa.load_totp_secret",
            return_value=b"isolated-test-secret",
        )
        self.secret_validation_patch.start()
        self.staff = get_user_model().objects.create_user(
            username="step4e-staff", email="step4e@example.test",
            password="test-password-123", is_staff=True,
        )
        self.client = APIClient()

    def tearDown(self):
        self.secret_validation_patch.stop()
        self.keyring_patch.stop()
        super().tearDown()

    def test_session_cannot_bypass_operations_api_or_django_admin(self):
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)
        self.assertEqual(self.client.get("/admin/").status_code, 403)

    def test_pre_mfa_session_can_reach_only_reserved_bootstrap_and_logout_paths(self):
        self.client.force_login(self.staff)
        # Enrollment is available before first MFA setup; the challenge API
        # remains the only way into an account which already has MFA enabled.
        enrollment = self.client.get("/api/security/mfa/enroll/")
        self.assertEqual(enrollment.status_code, 200)
        self.assertFalse(enrollment.data["enabled"])
        self.assertEqual(self.client.get("/api/dashboard/auth/").status_code, 403)
        self.assertEqual(self.client.post("/api/dashboard/logout/", {}, format="json").status_code, 200)

    def test_enrollment_cannot_replace_an_existing_authenticator_without_challenge(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(
            state=state, confirmed=True,
            secret_ciphertext=b"isolated-test-ciphertext", encryption_key_version=1,
        )
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get("/api/security/mfa/enroll/").status_code, 403)
        challenge = self.client.get("/api/security/mfa/challenge/")
        self.assertEqual(challenge.status_code, 200)
        self.assertTrue(challenge.data["challenge_required"])

    def test_basic_auth_cannot_bypass_staff_mfa(self):
        credentials = base64.b64encode(b"step4e-staff:test-password-123").decode("ascii")
        response = self.client.get(
            "/api/operations/overview/",
            HTTP_AUTHORIZATION=f"Basic {credentials}",
        )
        self.assertIn(response.status_code, (401, 403))

    def test_dashboard_and_alternate_admin_login_create_restricted_sessions(self):
        response = self.client.post("/api/dashboard/auth/", {
            "email": self.staff.email, "password": "test-password-123",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

        self.client.post("/api/dashboard/logout/", {}, format="json")
        response = self.client.post("/api/admin/auth/", {
            "username": self.staff.username, "password": "test-password-123",
        }, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

        self.client.post("/api/dashboard/logout/", {}, format="json")
        self.client.post("/admin/login/", {
            "username": self.staff.username,
            "password": "test-password-123",
            "next": "/admin/",
        })
        self.assertEqual(self.client.get("/admin/").status_code, 403)

    def test_dashboard_login_reaches_mfa_challenge_while_protected_routes_stay_blocked(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(
            state=state,
            confirmed=True,
            secret_ciphertext=b"isolated-test-ciphertext",
            encryption_key_version=1,
        )

        login_response = self.client.post("/api/dashboard/auth/", {
            "email": self.staff.email,
            "password": "test-password-123",
        }, format="json")
        self.assertEqual(login_response.status_code, 200)
        self.assertTrue(login_response.data["staff_mfa_required"])

        challenge = self.client.get("/api/security/mfa/challenge/")
        self.assertEqual(challenge.status_code, 200)
        self.assertTrue(challenge.data["challenge_required"])
        self.assertTrue(challenge.data["management_verification_required"])

        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)
        self.assertEqual(self.client.get("/admin/").status_code, 403)

    def _assured_staff_session(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(
            state=state, confirmed=True,
            secret_ciphertext=b"isolated-test-ciphertext", encryption_key_version=1,
        )
        with patch.dict(os.environ, _key_environment()):
            self.client.force_login(self.staff)
            request = self.client.get("/api/operations/overview/").wsgi_request
            # Reuse the authenticated session built by the test client; only
            # the challenge handler in production should call this helper.
            request.session = self.client.session
            mark_staff_mfa_assured(request, self.staff, state)
            request.session.save()
            self.client.cookies["sessionid"] = request.session.session_key
        return state

    def test_current_assurance_allows_staff_and_security_version_invalidates_it(self):
        with patch.dict(os.environ, _key_environment()):
            state = self._assured_staff_session()
            self.assertEqual(self.client.get("/api/operations/overview/").status_code, 200)
            state.security_version += 1
            state.save(update_fields=["security_version"])
            self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

    def test_old_session_assurance_expires(self):
        with patch.dict(os.environ, _key_environment()):
            self._assured_staff_session()
            session = self.client.session
            session["staff_mfa_assurance_at"] = (timezone.now() - timedelta(hours=13)).timestamp()
            session.save()
            self.client.cookies["sessionid"] = session.session_key
            self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

    def test_role_change_invalidates_assurance_and_repromotion_requires_mfa(self):
        with patch.dict(os.environ, _key_environment()):
            self._assured_staff_session()
            self.staff.is_staff = False
            self.staff.save(update_fields=["is_staff"])
            self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)
            self.staff.is_staff = True
            self.staff.save(update_fields=["is_staff"])
            self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

    def test_role_changes_invalidate_even_if_no_request_occurs_during_demotion(self):
        with patch.dict(os.environ, _key_environment()):
            self._assured_staff_session()
            self.staff.is_staff = False
            self.staff.save(update_fields=["is_staff"])
            self.staff.is_staff = True
            self.staff.save(update_fields=["is_staff"])
            self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

    def test_invalid_key_configuration_fails_closed(self):
        self.client.force_login(self.staff)
        invalid_configs = (
            {"STAFF_MFA_ENCRYPTION_KEYS": "", "STAFF_MFA_ENCRYPTION_KEY_VERSION": ""},
            {"STAFF_MFA_ENCRYPTION_KEYS": "not-json", "STAFF_MFA_ENCRYPTION_KEY_VERSION": "1"},
            {"STAFF_MFA_ENCRYPTION_KEYS": json.dumps({"1": "eA=="}), "STAFF_MFA_ENCRYPTION_KEY_VERSION": "2"},
        )
        for invalid_config in invalid_configs:
            with patch.dict(os.environ, invalid_config):
                with self.subTest(invalid_config=invalid_config):
                    self.assertEqual(self.client.get("/api/operations/overview/").status_code, 503)


@override_settings(STAFF_MFA_ENFORCEMENT_ENABLED=False)
class StaffMFADisabledCompatibilityTests(TestCase):
    def test_existing_staff_session_path_is_unchanged_without_enforcement(self):
        staff = get_user_model().objects.create_user(username="step4e-disabled", is_staff=True)
        client = APIClient()
        client.force_login(staff)
        self.assertEqual(client.get("/api/operations/overview/").status_code, 200)
        self.assertEqual(client.get("/admin/").status_code, 200)

