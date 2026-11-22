from django.test import TestCase
from rest_framework.test import APIClient

from listings.models import City, Country


class CanonicalLocationSelectorTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Selector Country", code="SC", slug="selector-country")
        self.cities = [
            City.objects.create(country=self.country, name=f"Canonical City {index:02d}", slug=f"canonical-city-{index:02d}")
            for index in range(1, 9)
        ]

    def test_all_cities_returns_every_canonical_city_not_only_popular_cities(self):
        response = self.client.get(f"/api/listings/all-cities/?country={self.country.id}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual({item["id"] for item in response.json()}, {city.id for city in self.cities})
