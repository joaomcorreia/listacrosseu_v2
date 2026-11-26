from io import BytesIO
from datetime import timedelta
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.cache import cache
from django.contrib.auth import get_user_model
from django.db import OperationalError, connections
from django.test import SimpleTestCase, TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient, APIRequestFactory

from listings.models import AccountVerificationToken, Business, BusinessClaimRequest, Category, City, Country
from listings.services.website_media import validate_website_image
from listings.verification_funnel import ClaimCreationAccountThrottle, ClaimCreationIPThrottle


class WebsiteImageValidationTests(SimpleTestCase):
    @staticmethod
    def png_bytes(size=(16, 12)):
        image = BytesIO()
        Image.new("RGB", size, "blue").save(image, format="PNG")
        return image.getvalue()

    def test_valid_image_is_decoded_and_given_a_safe_filename(self):
        upload = SimpleUploadedFile("logo.png", self.png_bytes(), content_type="image/png")
        self.assertIsNone(validate_website_image(upload))
        self.assertEqual(upload.name, "validated.png")
        upload.seek(0)
        with Image.open(upload) as decoded:
            decoded.load()
            self.assertEqual(decoded.format, "PNG")

    def test_malformed_and_mime_disguised_images_are_rejected(self):
        malformed = SimpleUploadedFile("fake.png", b"not an image", content_type="image/png")
        disguised = SimpleUploadedFile("fake.jpg", self.png_bytes(), content_type="image/jpeg")
        self.assertIsNotNone(validate_website_image(malformed))
        self.assertIsNotNone(validate_website_image(disguised))

    def test_oversized_dimensions_are_rejected(self):
        upload = SimpleUploadedFile("wide.png", self.png_bytes((8001, 1)), content_type="image/png")
        self.assertIn("dimensions", validate_website_image(upload).lower())


class ClaimCreationThrottleTests(TransactionTestCase):
    def setUp(self):
        cache.clear()

    def test_anonymous_claim_creation_is_throttled_by_ip(self):
        client = APIClient()
        results = [client.post("/api/claims", {}, format="json", REMOTE_ADDR="192.0.2.45") for _ in range(13)]
        self.assertEqual([response.status_code for response in results[:12]], [400] * 12)
        self.assertEqual(results[-1].status_code, 429)

    def test_authenticated_claim_creation_is_throttled_by_account(self):
        user = get_user_model().objects.create_user(
            username="claim-throttle@example.test", email="claim-throttle@example.test",
            password="safe-password-123",
        )
        client = APIClient()
        client.force_authenticate(user)
        results = [client.post("/api/claims", {}, format="json", REMOTE_ADDR="192.0.2.46") for _ in range(6)]
        self.assertEqual([response.status_code for response in results[:5]], [400] * 5)
        self.assertEqual(results[-1].status_code, 429)

    def test_separate_throttle_instances_share_ip_limit_through_database(self):
        factory = APIRequestFactory()
        request = factory.post("/api/claims", REMOTE_ADDR="192.0.2.90")
        allowed = []
        for _ in range(13):
            connections.close_all()
            allowed.append(ClaimCreationIPThrottle().allow_request(request, None))
        self.assertEqual(allowed, [True] * 12 + [False])

    def test_separate_throttle_instances_share_account_limit_through_database(self):
        request = APIRequestFactory().post("/api/claims", REMOTE_ADDR="192.0.2.93")
        request.user = type("AuthenticatedUser", (), {"is_authenticated": True, "pk": 773})()
        allowed = []
        for _ in range(6):
            connections.close_all()
            allowed.append(ClaimCreationAccountThrottle().allow_request(request, None))
        self.assertEqual(allowed, [True] * 5 + [False])

    def test_database_failure_does_not_allow_claim_through(self):
        request = APIRequestFactory().post("/api/claims", REMOTE_ADDR="192.0.2.91")
        throttle = ClaimCreationIPThrottle()
        with patch("listings.verification_funnel.RegistrationGuard.objects.get_or_create", side_effect=OperationalError("db unavailable")):
            with self.assertRaises(OperationalError):
                throttle.allow_request(request, None)

    def test_forwarded_header_does_not_override_remote_ip_without_proxy_trust(self):
        factory = APIRequestFactory()
        decisions = []
        for spoofed in range(13):
            request = factory.post(
                "/api/claims", REMOTE_ADDR="192.0.2.92",
                HTTP_X_FORWARDED_FOR=f"198.51.100.{spoofed + 1}",
            )
            decisions.append(ClaimCreationIPThrottle().allow_request(request, None))
        self.assertEqual(decisions, [True] * 12 + [False])

    def test_single_sanitized_proxy_hop_selects_the_client_address(self):
        factory = APIRequestFactory()
        decisions = []
        with override_settings(REST_FRAMEWORK={"NUM_PROXIES": 1}):
            for spoofed in range(13):
                request = factory.post(
                    "/api/claims", REMOTE_ADDR="10.0.0.2",
                    HTTP_X_FORWARDED_FOR=f"198.51.100.{spoofed + 1}, 203.0.113.40",
                )
                decisions.append(ClaimCreationIPThrottle().allow_request(request, None))
        self.assertEqual(decisions, [True] * 12 + [False])


class PendingClaimIsolationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        country = Country.objects.create(name="Claim test country", code="CT", slug="claim-test-country")
        city = City.objects.create(country=country, name="Claim test city", slug="claim-test-city")
        category = Category.objects.create(name="Claim test category", slug="claim-test-category")
        self.business = Business.objects.create(
            name="Claim isolation listing", slug="claim-isolation-listing",
            country=country, city=city, category=category, is_published=True,
        )

    def test_pending_claim_has_no_shared_public_draft(self):
        response = self.client.post("/api/claims", {
            "listing_id": self.business.pk,
            "name": "Pending claimant",
            "email": "pending-claimant@example.test",
            "password": "safe-password-123",
            "business_name": self.business.name,
            "business_address": "Private submitted address",
            "business_post_code": "1000",
            "draft": {"description": "Private draft description"},
        }, format="json")
        self.assertEqual(response.status_code, 202)
        self.business.refresh_from_db()
        claim = BusinessClaimRequest.objects.get(listing=self.business)
        self.assertEqual(claim.private_draft["description"], "Private draft description")
        self.assertNotIn("_claimed_listing", self.business.premium_sidebar)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertNotEqual(public.data["description"], "Private draft description")

    def test_anonymous_repeat_cannot_replace_an_existing_claim_draft(self):
        first = self.client.post("/api/claims", {
            "listing_id": self.business.pk,
            "name": "Pending claimant",
            "email": "pending-repeat@example.test",
            "business_name": self.business.name,
            "business_address": "Private address",
            "business_post_code": "1000",
            "draft": {"description": "First private draft"},
        }, format="json")
        self.assertEqual(first.status_code, 202)
        claim = BusinessClaimRequest.objects.get(listing=self.business)
        second = self.client.post("/api/claims", {
            "listing_id": self.business.pk,
            "name": "Attacker",
            "email": "pending-repeat@example.test",
            "business_name": self.business.name,
            "business_address": "Attacker address",
            "business_post_code": "1000",
            "draft": {"description": "Overwritten draft"},
        }, format="json")
        self.assertEqual(second.status_code, 202)
        claim.refresh_from_db()
        self.assertEqual(claim.private_draft["description"], "First private draft")
        self.assertEqual(claim.name, "Pending claimant")

    def test_unverified_claim_password_is_never_usable_after_email_verification(self):
        response = self.client.post("/api/claims", {
            "listing_id": self.business.pk,
            "name": "Pending claimant",
            "email": "password-claim@example.test",
            "password": "attacker-chosen-password",
            "business_name": self.business.name,
            "business_address": "Private address",
            "business_post_code": "1000",
        }, format="json")
        self.assertEqual(response.status_code, 202)
        claim = BusinessClaimRequest.objects.get(listing=self.business)
        owner = claim.owner
        self.assertFalse(owner.has_usable_password())
        token = AccountVerificationToken.objects.get(user=owner, claim=claim)
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        owner.refresh_from_db()
        self.assertFalse(owner.has_usable_password())
        login_response = self.client.post("/api/dashboard/auth/", {
            "email": owner.email,
            "password": "attacker-chosen-password",
        }, format="json")
        self.assertEqual(login_response.status_code, 401)

    def test_first_verification_revokes_legacy_preverification_password(self):
        user = get_user_model().objects.create_user(
            username="legacy-pending@example.test",
            email="legacy-pending@example.test",
            password="legacy-attacker-selected-password",
        )
        claim = BusinessClaimRequest.objects.create(
            listing=self.business,
            owner=user,
            name="Legacy claimant",
            email=user.email,
            business_name=self.business.name,
            business_address="Private address",
            business_post_code="1000",
        )
        token = AccountVerificationToken.objects.create(
            user=user,
            claim=claim,
            expires_at=timezone.now() + timedelta(hours=1),
        )
        response = self.client.get(f"/api/account/verify/?token={token.token}")
        self.assertEqual(response.status_code, 200)
        user.refresh_from_db()
        self.assertFalse(user.has_usable_password())
        self.assertTrue(response.data["password_setup_required"])
