from django.test import TestCase

from listings.claim_flow import is_public_claimed_listing
from listings.models import Business, Category, City, Country


class ClaimedEligibilityTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Belgium", code="BE", slug="belgium")
        self.city = City.objects.create(country=self.country, name="Antwerp", slug="antwerp")
        self.category = Category.objects.create(name="Restaurant", slug="restaurant", is_public=True)

    def create_business(self, *, tier="claimed", is_published=True):
        return Business.objects.create(
            name="Eligibility Demo",
            slug=f"eligibility-demo-{tier}-{is_published}",
            country=self.country,
            city=self.city,
            category=self.category,
            tier=tier,
            is_published=is_published,
            premium_sidebar={"_claimed_listing": {"published": {"name": "Eligibility Demo"}}},
        )

    def test_current_claimed_state_is_required_for_claimed_placement(self):
        business = self.create_business()
        self.assertTrue(is_public_claimed_listing(business))

        business.tier = "free"
        business.save(update_fields=["tier"])
        self.assertFalse(is_public_claimed_listing(business))

    def test_claimed_public_business_without_specialized_presentation_is_eligible(self):
        business = Business.objects.create(
            name="Fallback Eligibility Demo",
            slug="fallback-eligibility-demo",
            country=self.country,
            city=self.city,
            category=self.category,
            tier="claimed",
            is_published=True,
            premium_sidebar={"_claimed_listing": {"draft": {"name": "Draft only"}}},
        )
        self.assertTrue(is_public_claimed_listing(business))
        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "belgium", "category": "restaurant", "limit": 10},
        )
        result = next(item for item in response.json()["results"] if item["id"] == business.id)
        self.assertTrue(result["claimed_listing_published"])
        self.assertEqual(result["name"], business.name)

        business.tier = "claimed"
        business.is_published = False
        business.save(update_fields=["tier", "is_published"])
        self.assertFalse(is_public_claimed_listing(business))

    def test_free_business_with_historical_snapshot_returns_to_ordinary_results(self):
        business = self.create_business(tier="free")
        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "belgium", "category": "restaurant", "limit": 10},
        )
        self.assertEqual(response.status_code, 200)
        result = next(item for item in response.json()["results"] if item["id"] == business.id)
        self.assertFalse(result["claimed_listing_published"])

    def test_claimed_group_uses_current_state_and_free_group_does_not_duplicate(self):
        business = self.create_business()
        response = self.client.get(
            "/api/listings/businesses/country-category-groups/",
            {"country": "belgium", "category": "restaurant", "preview_limit": 6},
        )
        self.assertEqual(response.status_code, 200)
        city_group = response.json()["cities"][0]
        self.assertIn(business.id, [item["id"] for item in city_group["claimed_results"]])
        self.assertNotIn(business.id, [item["id"] for item in city_group["ordinary_results"]])

        business.tier = "free"
        business.save(update_fields=["tier"])
        response = self.client.get(
            "/api/listings/businesses/country-category-groups/",
            {"country": "belgium", "category": "restaurant", "preview_limit": 6},
        )
        city_group = response.json()["cities"][0]
        self.assertNotIn(business.id, [item["id"] for item in city_group["claimed_results"]])
        self.assertIn(business.id, [item["id"] for item in city_group["ordinary_results"]])

    def test_scoped_claimed_and_ordinary_results_do_not_duplicate_businesses(self):
        business = self.create_business()
        business.additional_categories.add(self.category)
        response = self.client.get(
            "/api/listings/businesses/country-category-groups/",
            {"country": "belgium", "category": "restaurant", "preview_limit": 20},
        )
        city_group = response.json()["cities"][0]
        ids = [item["id"] for item in city_group["claimed_results"] + city_group["ordinary_results"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(ids.count(business.id), 1)

    def test_search_prioritizes_public_claimed_businesses_only(self):
        valid = self.create_business()
        draft_only = Business.objects.create(
            name="Draft only eligibility demo",
            slug="eligibility-draft-only",
            country=self.country,
            city=self.city,
            category=self.category,
            tier="claimed",
            is_published=True,
            premium_sidebar={"_claimed_listing": {"draft": {"name": "Draft only"}}},
        )
        response = self.client.get(
            "/api/listings/businesses/search/",
            {"country": "belgium", "category": "restaurant", "limit": 20},
        )
        self.assertEqual(response.status_code, 200)
        results = response.json()["results"]
        self.assertEqual({item["id"] for item in results}, {valid.id, draft_only.id})
        draft_result = next(item for item in results if item["id"] == draft_only.id)
        self.assertTrue(draft_result["claimed_listing_published"])
