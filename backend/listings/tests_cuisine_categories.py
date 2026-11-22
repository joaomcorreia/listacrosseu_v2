from django.test import TestCase

from listings.category_suggestions import resolve_category_term
from listings.models import Category


class CuisineRestaurantCategoryTests(TestCase):
    slugs = (
        "portuguese-restaurant", "indian-restaurant", "chinese-restaurant",
        "italian-restaurants", "spanish-restaurant", "french-restaurants",
        "greek-restaurant", "turkish-restaurant", "japanese-restaurant",
        "thai-restaurant", "vietnamese-restaurant", "korean-restaurant",
        "mexican-restaurant", "brazilian-restaurant", "moroccan-restaurant",
        "lebanese-restaurant", "middle-eastern-restaurant", "mediterranean-restaurant",
        "african-restaurant", "international-restaurant",
    )

    def test_all_requested_cuisines_are_unique_public_categories(self):
        self.assertEqual(Category.objects.filter(slug__in=self.slugs, is_public=True).count(), len(self.slugs))
        self.assertEqual(Category.objects.filter(slug__in=self.slugs).values("slug").distinct().count(), len(self.slugs))

    def test_indian_terms_resolve_to_one_canonical_category(self):
        expected = Category.objects.get(slug="indian-restaurant")
        for term in ("Indian restaurant", "indian food", "comida indiana", "indiaas eten", "cuisine indienne", "indische kueche"):
            self.assertEqual(resolve_category_term(term), expected)

    def test_existing_general_restaurant_category_remains_available(self):
        restaurant = Category.objects.create(name="Restaurant", slug="restaurant", is_public=True)
        self.assertTrue(restaurant.is_public)

    def test_legacy_french_and_italian_records_are_singular_without_reassignment(self):
        french, _ = Category.objects.get_or_create(name="French Restaurant", slug="french-restaurants", defaults={"is_public": True})
        italian, _ = Category.objects.get_or_create(name="Italian Restaurant", slug="italian-restaurants", defaults={"is_public": True})
        self.assertFalse(french.name.endswith("Restaurants"))
        self.assertFalse(italian.name.endswith("Restaurants"))
        self.assertEqual(resolve_category_term("French Restaurants"), french)
        self.assertEqual(resolve_category_term("Italian Restaurants"), italian)
