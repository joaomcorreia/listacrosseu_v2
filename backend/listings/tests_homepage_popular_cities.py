from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from listings.models import Business, City, Country


class HomepagePopularCityTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Testland", code="TL", slug="testland")
        self.first = City.objects.create(
            name="Alpha City", slug="alpha-city", country=self.country,
            localized_names={"nl": "Alfastad"}, homepage_popular_order=2,
        )
        self.second = City.objects.create(name="Beta City", slug="beta-city", country=self.country, homepage_popular_order=1)
        Business.objects.create(name="Visible Test Listing", country=self.country, city=self.first, is_published=True)
        Business.objects.create(name="Visible Test Listing Two", country=self.country, city=self.second, is_published=True)

    def test_staff_only_operations_selection_saves_canonical_cities_in_order(self):
        endpoint = "/api/operations/homepage-popular-cities/"
        self.assertEqual(self.client.get(endpoint).status_code, 403)
        staff = get_user_model().objects.create_user(username="ops-city-test", password="test-only", is_staff=True)
        self.client.force_authenticate(staff)

        response = self.client.put(endpoint, {"city_ids": [self.first.pk, self.second.pk]}, format="json")
        self.assertEqual(response.status_code, 200)
        self.first.refresh_from_db()
        self.second.refresh_from_db()
        self.assertEqual(self.first.homepage_popular_order, 1)
        self.assertEqual(self.second.homepage_popular_order, 2)

    def test_selection_rejects_duplicate_and_unknown_ids(self):
        endpoint = "/api/operations/homepage-popular-cities/"
        staff = get_user_model().objects.create_user(username="ops-city-validation", password="test-only", is_staff=True)
        self.client.force_authenticate(staff)
        self.assertEqual(self.client.put(endpoint, {"city_ids": [self.first.pk, self.first.pk]}, format="json").status_code, 400)
        self.assertEqual(self.client.put(endpoint, {"city_ids": [999999]}, format="json").status_code, 400)

    def test_public_feed_exposes_only_configured_canonical_city_paths(self):
        response = self.client.get("/api/listings/homepage-popular-cities/?lang=nl")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [self.second.pk, self.first.pk])
        self.assertEqual(response.data[1]["localized_name"], "Alfastad")
        self.assertEqual(response.data[1]["localized_slug"], "alpha-city")
        self.assertEqual(response.data[1]["business_count"], 1)
