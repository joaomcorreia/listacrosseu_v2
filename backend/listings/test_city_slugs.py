from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from listings.api.serializers import CitySerializer
from listings.models import Business, Category, City, Country
from listings.url_localization import localized_business_path


class CitySlugRegressionTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Poland", slug="poland", code="PL")

    def test_cyrillic_city_gets_a_transliterated_slug(self):
        city = City.objects.create(country=self.country, name="Новомосковск")
        self.assertEqual(city.slug, "novomoskovsk")

    def test_other_non_latin_names_get_a_nonempty_ascii_slug(self):
        city = City.objects.create(country=self.country, name="中文")
        self.assertEqual(city.slug, "u4e2d-u6587")

    def test_legacy_empty_slug_is_safe_in_api_and_business_url(self):
        city = City.objects.create(country=self.country, name="Новомосковск", slug="temporary")
        City.objects.filter(pk=city.pk).update(slug="")
        city.refresh_from_db()

        data = CitySerializer(city).data
        self.assertEqual(data["slug"], "novomoskovsk")
        self.assertEqual(data["localized_slug"], "novomoskovsk")

        category = Category.objects.create(name="Web Development Regression", slug="web-development-regression")
        business = Business.objects.create(
            name="KW Group",
            slug="kw-group-poland",
            country=self.country,
            city=city,
            category=category,
        )
        path = localized_business_path(business, "en")
        self.assertEqual(path, "/en/poland/novomoskovsk/kw-group")
        self.assertNotIn("//", path)

    def test_city_detail_can_resolve_id_fallback_for_a_legacy_empty_slug(self):
        city = City.objects.create(country=self.country, name="Новомосковск", slug="temporary")
        City.objects.filter(pk=city.pk).update(slug="")
        response = APIClient().get(f"/api/geo/cities/city-{city.pk}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["slug"], "novomoskovsk")

    def test_repair_command_is_dry_run_unless_apply_is_explicit(self):
        city = City.objects.create(country=self.country, name="Новомосковск", slug="temporary")
        City.objects.filter(pk=city.pk).update(slug="")

        call_command("repair_city_slug", city_id=city.pk)
        city.refresh_from_db()
        self.assertEqual(city.slug, "")
        self.assertEqual(city.country_id, self.country.pk)

        call_command("repair_city_slug", city_id=city.pk, apply=True)
        city.refresh_from_db()
        self.assertEqual(city.slug, "novomoskovsk")
        self.assertEqual(city.country_id, self.country.pk)
