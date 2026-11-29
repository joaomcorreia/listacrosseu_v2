from django.test import TestCase
from rest_framework.test import APIRequestFactory

from listings.api.serializers import CitySerializer
from listings.models import City, Country
from listings.sitemaps import CitySitemap
from listings.url_localization import localized_city_path, resolve_city_param


class CityLocalizationTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Belgium", code="BE", slug="be")
        self.city = City.objects.create(
            country=self.country,
            name="Antwerp",
            slug="antwerp",
            localized_names={"en": "Antwerp", "pt": "Antuérpia", "nl": "Antwerpen", "fr": "Anvers", "de": "Antwerpen", "es": "Amberes"},
            localized_slugs={"en": "antwerp", "pt": "antuerpia", "nl": "antwerpen", "fr": "anvers", "de": "antwerpen", "es": "amberes"},
        )

    def test_localized_slugs_resolve_to_one_city(self):
        for slug in ("antwerp", "antuerpia", "antwerpen", "anvers", "amberes"):
            self.assertEqual(resolve_city_param(slug), self.city)

    def test_serializer_and_paths_use_requested_language(self):
        request = APIRequestFactory().get("/api/listings/cities/?lang=pt")
        data = CitySerializer(self.city, context={"request": request}).data
        self.assertEqual(data["localized_name"], "Antuérpia")
        self.assertEqual(data["localized_slug"], "antuerpia")
        self.assertEqual(localized_city_path(self.city, "pt"), "/pt/be/antuerpia")

    def test_untranslated_city_falls_back_to_canonical(self):
        city = City.objects.create(country=self.country, name="Breda", slug="breda")
        self.assertEqual(resolve_city_param("breda"), city)
        self.assertEqual(localized_city_path(city, "pt"), "/pt/be/breda")

    def test_city_sitemap_uses_localized_slug(self):
        self.city.businesses.create(name="Test", slug="test", country=self.country, is_published=True)
        self.assertIn("/pt/be/antuerpia", [CitySitemap().location((self.city, "pt", None))])
