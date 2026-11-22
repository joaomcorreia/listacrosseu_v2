from django.test import TestCase

from listings.models import Category, City, Country
from listings.url_localization import localized_city_category_path


LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")


class PublicCategoryLocalizedSlugTests(TestCase):
    def test_every_public_category_has_all_enabled_localized_slugs(self):
        missing = []
        for category in Category.objects.filter(is_public=True):
            values = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
            missing.extend((category.slug, language) for language in LANGUAGES if not values.get(language))
        self.assertEqual(missing, [])

    def test_public_localized_category_slugs_are_unique_per_language(self):
        for language in LANGUAGES:
            values = [
                (category.localized_slugs or {}).get(language)
                for category in Category.objects.filter(is_public=True)
            ]
            values = [value for value in values if value]
            self.assertEqual(len(values), len(set(values)), language)

    def test_restaurants_paths_use_localized_food_parent(self):
        country = Country.objects.create(
            name="Belgium",
            slug="belgium",
            localized_slugs={
                "en": "belgium", "pt": "belgica", "nl": "belgie",
                "fr": "belgique", "de": "belgien", "es": "belgica",
            },
        )
        city = City.objects.create(
            country=country,
            name="Antwerp",
            slug="antwerp",
            localized_slugs={
                "en": "antwerp", "pt": "antuerpia", "nl": "antwerpen",
                "fr": "anvers", "de": "antwerpen", "es": "amberes",
            },
        )
        parent = Category.objects.create(
            name="Food & Hospitality",
            slug="food-hospitality",
            localized_slugs={
                "en": "food-hospitality", "pt": "alimentacao-e-hotelaria",
                "nl": "voeding-en-horeca", "fr": "alimentation-et-hotellerie",
                "de": "gastronomie-und-hotellerie", "es": "alimentacion-y-hosteleria",
            },
        )
        restaurant = Category.objects.create(
            name="Restaurant",
            slug="restaurant",
            parent=parent,
            localized_slugs={
                "en": "restaurants", "pt": "restaurantes", "nl": "restaurants",
                "fr": "restaurants", "de": "restaurants", "es": "restaurantes",
            },
        )
        expected = {
            "en": "/en/belgium/antwerp/categories/food-hospitality/restaurants",
            "pt": "/pt/belgica/antuerpia/categorias/alimentacao-e-hotelaria/restaurantes",
            "nl": "/nl/belgie/antwerpen/categorieen/voeding-en-horeca/restaurants",
            "fr": "/fr/belgique/anvers/categories/alimentation-et-hotellerie/restaurants",
            "de": "/de/belgien/antwerpen/kategorien/gastronomie-und-hotellerie/restaurants",
            "es": "/es/belgica/amberes/categorias/alimentacion-y-hosteleria/restaurantes",
        }
        for language, path in expected.items():
            self.assertEqual(localized_city_category_path(city, restaurant.parent, language, restaurant), path)
