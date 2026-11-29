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
from listacrosseu_backend.staff_mfa import (
    _is_public_api_request,
    mark_staff_mfa_assured,
)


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
        self.customer = get_user_model().objects.create_user(
            username="step4e-customer", email="customer-step4e@example.test",
            password="test-password-123",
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

    def test_public_directory_and_blog_reads_work_with_any_session_assurance(self):
        public_paths = (
            "/api/geo/cities/",
            "/api/listings/cities/top/",
            "/api/listings/countries/",
            "/api/listings/categories/",
            "/api/listings/all-countries/",
            "/api/listings/all-categories/",
            "/api/blog/posts/",
            "/api/operations/social-networks/",
            "/api/dashboard/auth/",
        )
        clients = (("anonymous", APIClient()),)
        customer_client = APIClient()
        customer_client.force_login(self.customer)
        staff_client = APIClient()
        staff_client.force_login(self.staff)
        clients += (("customer", customer_client), ("unassured staff", staff_client))

        for identity, client in clients:
            for path in public_paths:
                with self.subTest(identity=identity, path=path):
                    self.assertEqual(client.get(path).status_code, 200)

        self.assertEqual(staff_client.get("/api/operations/overview/").status_code, 403)
        self.assertEqual(staff_client.get("/admin/").status_code, 403)
        self.assertTrue(staff_client.get("/api/dashboard/auth/").data["staff_mfa_required"])
        self.assertEqual(
            staff_client.patch("/api/operations/social-networks/", {"networks": []}, format="json").status_code,
            403,
        )
        # This AllowAny write is intentionally public; the empty payload is
        # rejected before any claim or account data can be changed.
        self.assertEqual(staff_client.post("/api/claims", {}, format="json").status_code, 400)

    def test_public_mfa_exemption_follows_resolved_method_permissions(self):
        from django.test import RequestFactory

        factory = RequestFactory()
        self.assertTrue(_is_public_api_request(factory.get("/api/listings/cities/top/")))
        self.assertTrue(_is_public_api_request(factory.get("/api/blog/posts/")))
        self.assertTrue(_is_public_api_request(factory.get("/api/operations/social-networks/")))
        self.assertTrue(_is_public_api_request(factory.post("/api/claims")))
        self.assertFalse(_is_public_api_request(factory.patch("/api/operations/social-networks/")))
        self.assertFalse(_is_public_api_request(factory.post("/api/listings/cities/top/")))
        self.assertFalse(_is_public_api_request(factory.get("/api/operations/overview/")))

    @override_settings(FRONTEND_SITE_URL="http://localhost:3012")
    def test_unassured_admin_session_redirects_to_local_frontend_mfa(self):
        self.client.force_login(self.staff)
        response = self.client.get("/admin/", HTTP_ACCEPT="text/html")
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], "http://localhost:3012/en/staff-mfa?next=%2Fadmin%2F")
        self.assertEqual(response["Cache-Control"], "no-store")

    def test_pre_mfa_session_can_reach_only_reserved_bootstrap_and_logout_paths(self):
        self.client.force_login(self.staff)
        # Enrollment is available before first MFA setup; the challenge API
        # remains the only way into an account which already has MFA enabled.
        enrollment = self.client.get("/api/security/mfa/enroll/")
        self.assertEqual(enrollment.status_code, 200)
        self.assertFalse(enrollment.data["enabled"])
        challenge = self.client.get("/api/security/mfa/challenge/")
        self.assertTrue(challenge.data["enrollment_required"])
        auth_state = self.client.get("/api/dashboard/auth/")
        self.assertEqual(auth_state.status_code, 200)
        self.assertTrue(auth_state.data["staff_mfa_required"])
        self.assertEqual(self.client.post("/api/dashboard/logout/", {}, format="json").status_code, 200)

    def test_superuser_and_direct_admin_urls_require_mfa_assurance(self):
        self.staff.is_superuser = True
        self.staff.save(update_fields=["is_superuser"])
        self.client.force_login(self.staff)

        for path in ("/admin/", "/admin/auth/user/"):
            with self.subTest(path=path):
                response = self.client.get(path, HTTP_ACCEPT="text/html")
                self.assertEqual(response.status_code, 302)
                self.assertTrue(response["Location"].startswith("http://localhost:3012/en/staff-mfa?next="))

        self.assertEqual(self.client.get("/api/operations/overview/").status_code, 403)

    def test_staff_mfa_assurance_does_not_transfer_to_an_independent_session(self):
        state = StaffMFAState.objects.create(user=self.staff, enabled=True)
        StaffTOTPDevice.objects.create(
            state=state,
            confirmed=True,
            secret_ciphertext=b"isolated-test-ciphertext",
            encryption_key_version=1,
        )
        assured_client = APIClient()
        fresh_client = APIClient()
        assured_client.force_login(self.staff)
        fresh_client.force_login(self.staff)

        request = assured_client.get("/api/security/mfa/challenge/").wsgi_request
        request.session = assured_client.session
        mark_staff_mfa_assured(request, self.staff, state)
        request.session.save()
        assured_client.cookies["sessionid"] = request.session.session_key

        self.assertEqual(assured_client.get("/api/operations/overview/").status_code, 200)
        fresh_admin = fresh_client.get("/admin/", HTTP_ACCEPT="text/html")
        self.assertEqual(fresh_admin.status_code, 302)
        self.assertEqual(fresh_admin["Location"], "http://localhost:3012/en/staff-mfa?next=%2Fadmin%2F")
        self.assertEqual(fresh_client.get("/api/operations/overview/").status_code, 403)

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
        public_response = self.client.get(
            "/api/blog/posts/",
            HTTP_AUTHORIZATION=f"Basic {credentials}",
        )
        self.assertEqual(public_response.status_code, 200)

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

