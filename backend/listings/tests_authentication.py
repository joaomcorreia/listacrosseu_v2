from listings.testing_email_transactions import CommittedEmailTestCase
from datetime import timedelta
import os
from unittest.mock import patch

from django.contrib.auth import authenticate, get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import AccountVerificationToken, Business, BusinessClaimRequest, Category, City, Country, PasswordResetToken
from listings.api.dashboard import _verified_account


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_SITE_URL="https://staging.listacross.eu")
class FreshLoginTests(CommittedEmailTestCase):
    def setUp(self):
        self.client = APIClient()

    def test_dashboard_auth_bootstrap_isolated_to_current_user_and_not_cacheable(self):
        user_a = get_user_model().objects.create_user(
            username="account-a@example.test", email="account-a@example.test", password="safe-password-123",
        )
        user_b = get_user_model().objects.create_user(
            username="account-b@example.test", email="account-b@example.test", password="safe-password-123",
        )

        self.client.force_login(user_a)
        response_a = self.client.get("/api/dashboard/auth/")
        self.assertEqual(response_a.status_code, 200)
        self.assertEqual(response_a.data["user"]["email"], user_a.email)
        self.assertNotIn(user_b.email, response_a.content.decode())
        self.assertIn("no-store", response_a["Cache-Control"])

        self.client.force_login(user_b)
        response_b = self.client.get("/api/dashboard/auth/")
        self.assertEqual(response_b.status_code, 200)
        self.assertEqual(response_b.data["user"]["email"], user_b.email)
        self.assertNotIn(user_a.email, response_b.content.decode())

    def test_logout_then_login_returns_the_new_account_email(self):
        user_a = get_user_model().objects.create_user(
            username="logout-a@example.test", email="logout-a@example.test", password="safe-password-123",
        )
        user_b = get_user_model().objects.create_user(
            username="logout-b@example.test", email="logout-b@example.test", password="safe-password-123",
        )

        self.client.force_login(user_a)
        self.assertEqual(self.client.get("/api/dashboard/auth/").data["user"]["email"], user_a.email)
        self.assertEqual(self.client.post("/api/dashboard/logout/").status_code, 200)
        self.assertIsNone(self.client.get("/api/dashboard/auth/").data["user"])

        self.client.force_login(user_b)
        response = self.client.get("/api/dashboard/auth/")
        self.assertEqual(response.data["user"]["email"], user_b.email)
        self.assertNotEqual(response.data["user"]["email"], user_a.email)

    def test_unauthenticated_dashboard_bootstrap_has_no_account_email(self):
        response = self.client.get("/api/dashboard/auth/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["authenticated"])
        self.assertIsNone(response.data["user"])
        self.assertNotIn("email", response.data["user"] or {})

    def test_pending_email_account_can_login_but_claim_stays_pending(self):
        user = get_user_model().objects.create_user(
            username="pending-login@example.test", email="pending-login@example.test",
            password="safe-password-123", is_active=False,
        )
        country = Country.objects.create(name="Login Country", code="LC", slug="login-country")
        city = City.objects.create(country=country, name="Login City", slug="login-city")
        category = Category.objects.create(name="Login Category", slug="login-category")
        business = Business.objects.create(name="Pending Login Business", slug="pending-login-business", country=country, city=city, category=category)
        claim = BusinessClaimRequest.objects.create(
            listing=business, name="Pending Owner", email=user.email, business_name=business.name,
            business_address="Main Street", business_post_code="1000", status="pending",
        )
        AccountVerificationToken.objects.create(user=user, claim=claim, expires_at=timezone.now() + timedelta(hours=1))

        response = self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123", "pending_token": str(claim.verification_token)}, format="json")
        self.assertEqual(response.status_code, 200)
        claim.refresh_from_db()
        self.assertEqual(claim.status, "pending")
        self.assertEqual(self.client.get("/api/dashboard/businesses/").status_code, 200)

    def test_wrong_password_and_disabled_account_are_denied(self):
        user = get_user_model().objects.create_user(username="login-denied@example.test", email="login-denied@example.test", password="safe-password-123", is_active=True)
        wrong = self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "wrong-password"}, format="json")
        self.assertEqual(wrong.status_code, 401)
        user.is_active = False
        user.save(update_fields=["is_active"])
        disabled = self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json")
        self.assertEqual(disabled.status_code, 401)

    def test_passwordless_verified_owner_can_recover_and_login(self):
        country = Country.objects.create(name="Recovery Country", code="RC", slug="recovery-country")
        city = City.objects.create(country=country, name="Recovery City", slug="recovery-city")
        business = Business.objects.create(name="Recovery Business", country=country, city=city)
        user = get_user_model().objects.create_user(username="recovery@example.test", email="recovery@example.test", password=None, is_active=True)
        claim = BusinessClaimRequest.objects.create(
            listing=business, name="Recovery Owner", email=user.email, business_name=business.name,
            business_address="Main Street", business_post_code="1000", status="verified",
        )
        AccountVerificationToken.objects.create(user=user, claim=claim, expires_at=timezone.now() + timedelta(hours=1), used_at=timezone.now())
        requested = self.client.post("/api/account/password-reset/", {"email": user.email}, format="json")
        self.assertEqual(requested.status_code, 200)
        self.assertEqual(requested.data["detail"], "If an account exists for this email, we have sent instructions.")
        token = PasswordResetToken.objects.get(user=user)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(str(token.token), mail.outbox[0].body)
        self.assertEqual(get_user_model().objects.filter(email=user.email).count(), 1)
        reset = self.client.post("/api/account/password-reset/confirm/", {"token": str(token.token), "new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json")
        self.assertEqual(reset.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.has_usable_password())
        self.assertTrue(user.check_password("safe-password-123"))
        self.assertIsNotNone(authenticate(username=user.email, password="safe-password-123"))
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json").status_code, 200)
        self.assertEqual(self.client.get("/api/dashboard/businesses/").status_code, 200)
        self.assertEqual(self.client.post("/api/account/password-reset/confirm/", {"token": str(token.token), "new_password": "another-password-123", "confirm_password": "another-password-123"}, format="json").status_code, 400)
        claim.refresh_from_db()
        self.assertEqual(claim.status, "verified")

    def test_password_reset_does_not_reveal_unverified_account(self):
        user = get_user_model().objects.create_user(username="unverified-recovery@example.test", email="unverified-recovery@example.test", password=None, is_active=True)
        AccountVerificationToken.objects.create(user=user, expires_at=timezone.now() + timedelta(hours=1))
        response = self.client.post("/api/account/password-reset/", {"email": user.email}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(PasswordResetToken.objects.filter(user=user).exists())

    def test_passworded_verified_account_can_use_recovery(self):
        user = get_user_model().objects.create_user(username="normal-recovery@example.test", email="normal-recovery@example.test", password="old-password-123", is_active=True)
        AccountVerificationToken.objects.create(user=user, expires_at=timezone.now() + timedelta(hours=1), used_at=timezone.now())
        self.assertEqual(self.client.post("/api/account/password-reset/", {"email": user.email}, format="json").status_code, 200)
        token = PasswordResetToken.objects.get(user=user)
        response = self.client.post("/api/account/password-reset/confirm/", {"token": str(token.token), "new_password": "new-password-123", "confirm_password": "new-password-123"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "new-password-123"}, format="json").status_code, 200)

    def test_authenticated_account_email_change_does_not_change_public_listing_email(self):
        user = get_user_model().objects.create_user(
            username="account-email@example.test", email="account-email@example.test", password="old-password-123",
        )
        country = Country.objects.create(name="Email Country", code="EC", slug="email-country")
        city = City.objects.create(country=country, name="Email City", slug="email-city")
        business = Business.objects.create(
            name="Email Listing", country=country, city=city, business_contact_email="public@example.test",
        )
        self.client.force_authenticate(user)

        response = self.client.post(
            "/api/dashboard/email/",
            {"email": "new-account-email@example.test", "current_password": "old-password-123"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        user.refresh_from_db()
        business.refresh_from_db()
        self.assertEqual(user.email, "new-account-email@example.test")
        self.assertEqual(user.username, "new-account-email@example.test")
        self.assertEqual(business.business_contact_email, "public@example.test")
        self.assertTrue(user.check_password("old-password-123"))
        self.assertEqual(self.client.get("/api/dashboard/businesses/").status_code, 200)

    def test_authenticated_account_email_change_rejects_wrong_password_and_duplicate(self):
        user = get_user_model().objects.create_user(
            username="email-owner@example.test", email="email-owner@example.test", password="old-password-123",
        )
        get_user_model().objects.create_user(
            username="email-taken@example.test", email="email-taken@example.test", password="old-password-123",
        )
        self.client.force_authenticate(user)
        wrong = self.client.post("/api/dashboard/email/", {"email": "new@example.test", "current_password": "wrong"}, format="json")
        duplicate = self.client.post("/api/dashboard/email/", {"email": "email-taken@example.test", "current_password": "old-password-123"}, format="json")
        self.assertEqual(wrong.status_code, 400)
        self.assertEqual(duplicate.status_code, 409)
        user.refresh_from_db()
        self.assertEqual(user.email, "email-owner@example.test")

    def test_password_recovery_requires_and_accepts_csrf_token(self):
        user = get_user_model().objects.create_user(
            username="csrf-recovery@example.test", email="csrf-recovery@example.test", password="old-password-123", is_active=True,
        )
        AccountVerificationToken.objects.create(user=user, expires_at=timezone.now() + timedelta(hours=1), used_at=timezone.now())
        client = APIClient(enforce_csrf_checks=True)

        bootstrap = client.get("/api/dashboard/auth/")
        self.assertEqual(bootstrap.status_code, 200)
        csrf_token = client.cookies["csrftoken"].value
        client.force_login(user)
        missing = client.post("/api/account/password-reset/", {"email": user.email}, format="json")
        self.assertEqual(missing.status_code, 403)
        requested = client.post(
            "/api/account/password-reset/", {"email": user.email}, format="json", HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(requested.status_code, 200)
        self.assertTrue(PasswordResetToken.objects.filter(user=user).exists())

    def test_resend_verification_does_not_revoke_verified_account_state(self):
        user = get_user_model().objects.create_user(
            username="verified-resend@example.test", email="verified-resend@example.test",
            password="safe-password-123", is_active=True,
        )
        AccountVerificationToken.objects.create(
            user=user, expires_at=timezone.now() + timedelta(hours=1), used_at=timezone.now(),
        )

        response = self.client.post(
            "/api/account/resend-verification/", {"email": user.email}, format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(AccountVerificationToken.objects.filter(user=user, used_at__isnull=True).count(), 0)
        self.assertFalse(PasswordResetToken.objects.filter(user=user).exists())
        self.assertEqual(self.client.post("/api/account/password-reset/", {"email": user.email}, format="json").status_code, 200)
        self.assertTrue(PasswordResetToken.objects.filter(user=user).exists())

    def test_resend_reports_provider_failure_and_keeps_previous_pending_token(self):
        user = get_user_model().objects.create_user(
            username="provider-failure@example.test", email="provider-failure@example.test",
            password=None, is_active=True,
        )
        existing = AccountVerificationToken.objects.create(
            user=user, expires_at=timezone.now() + timedelta(hours=1),
        )
        AccountVerificationToken.objects.filter(pk=existing.pk).update(created_at=timezone.now() - timedelta(minutes=2))
        with patch("listings.api.dashboard.send_mail", side_effect=RuntimeError("provider rejected")):
            response = self.client.post("/api/account/resend-verification/", {"email": user.email}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("verified", response.data)
        self.assertEqual(AccountVerificationToken.objects.filter(user=user, used_at__isnull=True).count(), 2)
        self.assertTrue(AccountVerificationToken.objects.filter(user=user, delivery_error_type="RuntimeError").exists())
        existing.refresh_from_db()
        self.assertIsNone(existing.used_at)

    def test_verified_account_with_stale_pending_token_cannot_receive_another_token(self):
        user = get_user_model().objects.create_user(
            username="verified-with-stale-pending@example.test", email="verified-with-stale-pending@example.test",
            password="safe-password-123", is_active=True,
        )
        AccountVerificationToken.objects.create(
            user=user, expires_at=timezone.now() + timedelta(hours=1), used_at=timezone.now(),
        )
        AccountVerificationToken.objects.create(
            user=user, expires_at=timezone.now() + timedelta(hours=1),
        )
        self.assertTrue(_verified_account(user))
        with patch("listings.api.dashboard.send_mail"):
            response = self.client.post("/api/account/resend-verification/", {"email": user.email}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(AccountVerificationToken.objects.filter(user=user).count(), 2)
        self.assertEqual(AccountVerificationToken.objects.filter(user=user, used_at__isnull=True).count(), 1)

    def test_authenticated_listing_rejects_a_different_submitted_account_email(self):
        user = get_user_model().objects.create_user(
            username="session-owner@example.test", email="session-owner@example.test", password="safe-password-123",
        )
        country = Country.objects.create(name="Session Country", code="SC", slug="session-country")
        city = City.objects.create(country=country, name="Session City", slug="session-city")
        category = Category.objects.create(name="Session Category", slug="session-category")
        self.client.force_authenticate(user)
        payload = {
            "name": "Stale Session Listing", "primary_language": "en", "category_id": category.id,
            "city_id": city.id, "country_id": country.id, "description": "A mismatch regression listing.",
            "email": "joaocorreiawebdev@gmail.com",
        }
        response = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "ACCOUNT_EMAIL_MISMATCH")
        self.assertFalse(Business.objects.filter(name=payload["name"]).exists())

    def test_new_listing_verification_uses_the_submitted_account_email_and_returns_pending(self):
        country = Country.objects.create(name="Recipient Country", code="RC", slug="recipient-country")
        city = City.objects.create(country=country, name="Recipient City", slug="recipient-city")
        category = Category.objects.create(name="Recipient Category", slug="recipient-category")
        payload = {
            "name": "Exact Recipient Listing", "primary_language": "en", "category_id": category.id,
            "city_id": city.id, "country_id": country.id, "description": "An exact recipient regression listing.",
            "email": "recipient-owner@example.test",
        }
        with patch("listings.api.dashboard.send_mail") as send_mail:
            response = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(response.status_code, 202, response.data)
        self.assertEqual(response.data["account_state"], "verification_pending")
        self.assertEqual(response.data["email"], payload["email"])
        self.assertEqual(send_mail.call_args.args[3], [payload["email"]])
        user = get_user_model().objects.get(email=payload["email"])
        self.assertEqual(AccountVerificationToken.objects.get(user=user).claim.listing.name, payload["name"])

    def test_signup_requires_email_verification_before_password_or_login(self):
        with patch("listings.api.dashboard.send_mail"):
            created = self.client.put("/api/dashboard/auth/", {"email": "fresh-login@example.test", "password": "safe-password-123"}, format="json")
        self.assertEqual(created.status_code, 202)
        user = get_user_model().objects.get(email="fresh-login@example.test")
        self.assertTrue(user.is_active)
        self.assertFalse(user.has_usable_password())
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json").status_code, 401)
        token = AccountVerificationToken.objects.get(user=user)
        verified = self.client.get(f"/api/account/verify/?token={token.token}")
        self.assertEqual(verified.status_code, 200)
        self.assertTrue(verified.data["password_setup_required"])
        self.assertEqual(self.client.post("/api/dashboard/password/", {"new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json").status_code, 200)
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json").status_code, 200)
        self.assertEqual(self.client.post("/api/dashboard/logout/").status_code, 200)
        self.assertIn(self.client.get("/api/dashboard/businesses/").status_code, (401, 403))
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json").status_code, 200)

    def test_ai_capability_is_disabled_without_server_key(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}, clear=False):
            response = self.client.get("/api/dashboard/ai-capabilities/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["suggestions"])
