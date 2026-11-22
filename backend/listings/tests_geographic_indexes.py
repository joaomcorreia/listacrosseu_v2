from django.test import TestCase

from listings.models import Business, Category, City, Country, Town
from listings.sitemaps import StaticPageSitemap


class GeographicIndexApiTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Portugal", code="PT", slug="portugal", localized_names={"pt": "Portugal"}, localized_slugs={"pt": "portugal"})
        self.city = City.objects.create(country=self.country, name="Porto", slug="porto", localized_names={"pt": "Porto"}, localized_slugs={"pt": "porto"})
        self.town = Town.objects.create(city=self.city, name="Arcozelo", slug="arcozelo")
        self.other_country = Country.objects.create(name="Belgium", code="BE", slug="belgium")
        self.other_city = City.objects.create(country=self.other_country, name="Porto", slug="porto")
        self.category = Category.objects.create(name="Restaurant", slug="restaurant", is_public=True)

    def test_indexes_count_only_public_businesses_and_use_canonical_fks(self):
        public = Business.objects.create(name="Public", slug="public", country=self.country, city=self.city, town=self.town, category=self.category, is_published=True)
        Business.objects.create(name="Public without town", slug="public-without-town", country=self.country, city=self.city, category=self.category, is_published=True)
        Business.objects.create(name="Private", slug="private", country=self.country, city=self.city, town=self.town, category=self.category, is_published=False)
        Business.objects.create(name="Other Porto", slug="other-porto", country=self.other_country, city=self.other_city, category=self.category, is_published=True)

        countries = self.client.get("/api/listings/countries/stats/", {"lang": "pt"})
        self.assertEqual(countries.status_code, 200)
        portugal = next(item for item in countries.json() if item["id"] == self.country.id)
        self.assertEqual(portugal["business_count"], 2)
        self.assertNotIn("claimed_count", countries.content.decode())

        cities = self.client.get("/api/listings/cities/", {"country": "portugal", "lang": "pt"})
        self.assertEqual(cities.status_code, 200)
        porto = next(item for item in cities.json() if item["id"] == self.city.id)
        self.assertEqual(porto["business_count"], 2)
        self.assertEqual(len(cities.json()), 1)

        towns = self.client.get("/api/listings/towns/", {"country": "portugal", "lang": "pt"})
        self.assertEqual(towns.status_code, 200)
        self.assertEqual([(item["id"], item["business_count"]) for item in towns.json()], [(self.town.id, 1)])
        self.assertNotIn("claimed_count", towns.content.decode())
        self.assertEqual(towns.json()[0]["city"]["id"], self.city.id)
        self.assertEqual(towns.json()[0]["id"], self.town.id)

    def test_empty_city_and_town_are_excluded(self):
        empty_city = City.objects.create(country=self.country, name="Empty", slug="empty")
        Town.objects.create(city=empty_city, name="Empty Town", slug="empty-town")

        cities = self.client.get("/api/listings/cities/", {"lang": "en"})
        self.assertNotIn(empty_city.id, {item["id"] for item in cities.json()})
        towns = self.client.get("/api/listings/towns/", {"lang": "en"})
        self.assertEqual(towns.json(), [])

    def test_static_sitemap_includes_localized_index_routes(self):
        items = StaticPageSitemap().items()
        locations = {StaticPageSitemap().location(item) for item in items if item[0] == "locations"}
        self.assertEqual(locations, {
            "/en/locations/", "/pt/localizacoes/", "/nl/locaties/",
            "/fr/lieux/", "/de/orte/", "/es/localidades/",
        })

    def test_country_stats_expose_objective_major_cities_not_directory_ranking(self):
        self.city.population = 200000
        self.city.save(update_fields=["population"])
        smaller = City.objects.create(country=self.country, name="Braga", slug="braga", population=100000)
        largest = City.objects.create(country=self.country, name="Lisbon", slug="lisbon", population=500000)
        Business.objects.create(name="Porto listing", slug="porto-listing", country=self.country, city=self.city, category=self.category, is_published=True)
        payload = next(item for item in self.client.get("/api/listings/countries/stats/", {"lang": "en"}).json() if item["id"] == self.country.id)
        self.assertEqual(payload["city_count"], 3)
        self.assertEqual([item["id"] for item in payload["major_cities"]], [largest.id, self.city.id, smaller.id])
        self.assertEqual(payload["industries"], [])
