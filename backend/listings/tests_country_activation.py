from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import Business, Category, City, Country


class CountryActivationTests(TestCase):
    options_url = "/api/listings/countries/available-for-activation/"
    activate_url = "/api/listings/countries/activate/"

    def setUp(self):
        self.client = APIClient()
        self.belgium = Country.objects.create(name="Belgium", code="BE", slug="belgium")

    def test_options_are_iso_catalogue_entries_not_already_available(self):
        response = self.client.get(self.options_url)
        self.assertEqual(response.status_code, 200)
        options = response.json()
        self.assertTrue(any(item == {"code": "US", "name": "United States"} for item in options))
        self.assertFalse(any(item["code"] == "BE" for item in options))
        self.assertFalse(Country.objects.filter(code="US").exists())

    def test_activation_uses_standard_iso_identity_and_is_idempotent(self):
        created = self.client.post(self.activate_url, {"code": "US"}, format="json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["country"]["name"], "United States")
        self.assertEqual(created.data["country"]["code"], "US")
        self.assertEqual(created.data["country"]["slug"], "united-states")
        country_id = created.data["country"]["id"]

        repeated = self.client.post(self.activate_url, {"code": "us"}, format="json")
        self.assertEqual(repeated.status_code, 200)
        self.assertEqual(repeated.data["country"]["id"], country_id)
        self.assertEqual(Country.objects.filter(code="US").count(), 1)

    def test_activation_rejects_non_catalogue_codes_and_free_text(self):
        for payload in ({"code": "ZZ"}, {"code": "US", "name": "My country"}, {"name": "My country"}):
            with self.subTest(payload=payload):
                response = self.client.post(self.activate_url, payload, format="json")
                self.assertEqual(response.status_code, 400)
        self.assertFalse(Country.objects.filter(name="My country").exists())

    def test_existing_standardized_alias_is_reused_and_code_is_filled(self):
        legacy = Country.objects.create(name="United States of America", slug="united-states-of-america")
        response = self.client.post(self.activate_url, {"code": "US"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["country"]["id"], legacy.id)
        legacy.refresh_from_db()
        self.assertEqual(legacy.code, "US")
        self.assertEqual(Country.objects.count(), 2)

    def test_international_markets_only_adds_country_after_eligible_public_business(self):
        activated = self.client.post(self.activate_url, {"code": "US"}, format="json")
        country = Country.objects.get(pk=activated.data["country"]["id"])
        markets_url = "/api/listings/businesses/homepage-discovery/"

        before = self.client.get(markets_url).json()
        self.assertNotIn(country.slug, {group["country"]["slug"] for group in before["groups"]})

        category = Category.objects.create(name="Synthetic category", slug="synthetic-category", is_public=True)
        Business.objects.create(
            name="Synthetic public listing", slug="synthetic-public-listing", country=country,
            category=category, is_published=True,
        )
        after = self.client.get(markets_url).json()
        self.assertIn(country.slug, {group["country"]["slug"] for group in after["groups"]})

    def test_registration_duplicate_check_accepts_typed_city_for_new_country(self):
        activated = self.client.post(self.activate_url, {"code": "US"}, format="json")
        country = Country.objects.get(pk=activated.data["country"]["id"])
        city = City.objects.create(country=country, name="New York", slug="new-york")
        category = Category.objects.create(name="Synthetic category", slug="synthetic-category", is_public=True)
        business = Business.objects.create(
            name="Synthetic duplicate candidate", slug="synthetic-duplicate-candidate",
            country=country, city=city, category=category,
        )

        response = self.client.get("/api/listings/dashboard/business-duplicate-check/", {
            "name": business.name, "country_id": country.id, "city_name": "  NEW YORK  ",
        })

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["duplicates"][0]["id"], business.id)

    def test_owner_draft_creates_typed_city_for_activated_country(self):
        activated = self.client.post(self.activate_url, {"code": "US"}, format="json")
        country = Country.objects.get(pk=activated.data["country"]["id"])
        category = Category.objects.create(name="Synthetic category", slug="synthetic-category", is_public=True)
        business = Business.objects.create(
            name="Synthetic owner listing", slug="synthetic-owner-listing", country=self.belgium,
            category=category, is_published=True,
        )
        owner = get_user_model().objects.create_user(
            username="synthetic-owner@example.test", email="synthetic-owner@example.test",
        )
        from listings.models import BusinessClaimRequest
        BusinessClaimRequest.objects.create(
            listing=business, owner=owner, name="Synthetic Owner", email=owner.email,
            business_name=business.name, business_address="1 Example Street", business_post_code="1000",
            status="verified", verified_at=timezone.now(),
        )
        self.client.force_authenticate(owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{business.id}/claimed-listing/draft/",
            {"name": business.name, "category_id": category.id, "country_id": country.id, "city_id": None, "city_name": "Northwood Preview City"},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        city = City.objects.get(country=country, name="Northwood Preview City")
        self.assertEqual(response.data["claimed_listing_draft"]["city_id"], city.id)
        self.assertEqual(response.data["claimed_listing_draft"]["city_name"], city.name)