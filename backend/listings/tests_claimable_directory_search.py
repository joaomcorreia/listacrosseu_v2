from django.test import TestCase
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, Category, City, Country


class ClaimableDirectorySearchTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Synthetic Country", slug="synthetic-country")
        self.city = City.objects.create(name="Synthetic City", slug="synthetic-city", country=self.country)
        self.category = Category.objects.create(name="Synthetic Category", slug="synthetic-category")
        self.eligible = Business.objects.create(name="Eligible Listing", slug="eligible-listing", tier="free", country=self.country, city=self.city, category=self.category, is_published=True)
        self.pending = Business.objects.create(name="Pending Claim Listing", slug="pending-claim-listing", tier="free", country=self.country, city=self.city, category=self.category, is_published=True)
        Business.objects.create(name="Claimed Listing", slug="claimed-listing", tier="claimed", country=self.country, city=self.city, category=self.category, is_published=True)
        BusinessClaimRequest.objects.create(listing=self.pending, name="Synthetic owner", email="owner@example.invalid", business_name=self.pending.name, business_address="Synthetic only", business_post_code="0000", status="pending")

    def test_claim_search_contains_only_eligible_unclaimed_public_records(self):
        response = self.client.get("/api/listings/businesses/search/?claimable_only=1&limit=20")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], 1)
        self.assertEqual([row["id"] for row in response.data["results"]], [self.eligible.pk])
