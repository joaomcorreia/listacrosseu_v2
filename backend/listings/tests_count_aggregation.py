from django.test import TestCase

from listings.models import Business, City, Country, Category, BusinessClaimRequest


class DistinctBusinessCountTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Belgium", slug="belgium")
        self.city = City.objects.create(country=self.country, name="Antwerp", slug="antwerp")
        self.other_city = City.objects.create(country=self.country, name="Brussels", slug="brussels")
        self.parent = Category.objects.create(name="Food", slug="food", is_public=True)
        self.child = Category.objects.create(name="Restaurants", slug="restaurants", parent=self.parent, is_public=True)

    def test_country_stats_and_geo_counts_are_distinct_businesses(self):
        first = Business.objects.create(name="One", slug="one", country=self.country, city=self.city, category=self.child, is_published=True)
        second = Business.objects.create(name="Two", slug="two", country=self.country, city=self.other_city, category=self.child, is_published=True)
        first.additional_categories.add(self.parent)
        BusinessClaimRequest.objects.create(listing=first, name="Owner", email="one@example.com", business_name=first.name, status="pending")
        BusinessClaimRequest.objects.create(listing=first, name="Owner", email="one@example.com", business_name=first.name, status="verified")

        countries = self.client.get("/api/listings/countries/stats/").json()
        country = next(item for item in countries if item["id"] == self.country.id)
        self.assertEqual(country["business_count"], 2)
        self.assertEqual(country["city_count"], 2)

        city_counts = self.client.get("/api/geo/cities/", {"country": self.country.slug}).json()
        self.assertEqual({item["business_count"] for item in city_counts["cities"]}, {1})
