from django.utils import timezone
from datetime import timedelta
from listings.testing_email_transactions import CommittedEmailTestCase
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.models import AccountVerificationToken, Business, BusinessClaimRequest, Category, City, Country


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_SITE_URL="https://staging.listacross.eu")
class ClaimAccountInvariantTests(CommittedEmailTestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Invariant Country", code="IC", slug="invariant-country")
        self.city = City.objects.create(country=self.country, name="Invariant City", slug="invariant-city")
        self.category = Category.objects.create(name="Invariant Services", slug="invariant-services", is_public=True)

    def business(self, name):
        return Business.objects.create(
            name=name, country=self.country, city=self.city, category=self.category,
            address_line1="1 Main Street", postal_code="1000", is_published=True,
        )

    def payload(self, business, email, **extra):
        data = {
            "business_id": business.id,
            "name": "Test claimant",
            "email": email,
            "password": "safe-password-123",
            "business_name": business.name,
            "business_address": business.address_line1,
            "business_post_code": business.postal_code,
            "draft": {"description": "Claimed description"},
        }
        data.update(extra)
        return data

    def test_anonymous_claim_creates_account_before_verification_and_links_owner(self):
        business = self.business("Anonymous invariant business")
        response = self.client.post("/api/claims", self.payload(business, "claim-owner@example.test"), format="json")
        self.assertEqual(response.status_code, 202)
        user = get_user_model().objects.get(email="claim-owner@example.test")
        claim = BusinessClaimRequest.objects.get(listing=business, email=user.email)
        self.assertEqual(claim.status, "pending")
        self.assertEqual(claim.owner_id, user.id)
        token = AccountVerificationToken.objects.get(user=user, claim=claim)
        with self.captureOnCommitCallbacks(execute=True):
            verified = self.client.get(f"/api/account/verify/?token={token.token}")
        self.assertEqual(verified.status_code, 200)
        claim.refresh_from_db()
        self.assertEqual(claim.status, "verified")
        self.assertEqual(claim.owner_id, user.id)
        self.assertEqual(len(mail.outbox), 2)

    def test_authenticated_claim_links_the_session_user_before_verifying(self):
        user = get_user_model().objects.create_user(
            username="authenticated-owner@example.test",
            email="authenticated-owner@example.test",
            password="safe-password-123",
            is_active=True,
        )
        business = self.business("Authenticated invariant business")
        AccountVerificationToken.objects.create(user=user, used_at=timezone.now(), expires_at=timezone.now()+timedelta(hours=1))
        self.client.force_authenticate(user=user)
        response = self.client.post("/api/claims", self.payload(business, user.email), format="json")
        self.assertEqual(response.status_code, 201)
        claim = BusinessClaimRequest.objects.get(listing=business, email=user.email)
        self.assertEqual(claim.status, "verified")
        self.assertEqual(claim.owner_id, user.id)
