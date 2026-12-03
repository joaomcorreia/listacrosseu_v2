from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from listings.models import Category


class HomepagePopularCategoryTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.first = Category.objects.create(
            name="Food and Dining",
            slug="food-and-dining",
            localized_names={"nl": "Eten en drinken"},
            localized_slugs={"nl": "eten-en-drinken"},
            homepage_popular_order=2,
        )
        self.second = Category.objects.create(name="Retail", slug="retail", homepage_popular_order=1)
        self.hidden = Category.objects.create(name="Hidden", slug="hidden", is_public=False)

    def test_public_feed_contains_only_configured_public_categories_in_saved_order(self):
        response = self.client.get("/api/listings/homepage-popular-categories/?lang=nl")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data], [self.second.pk, self.first.pk])
        self.assertEqual(response.data[1]["localized_name"], "Eten en drinken")
        self.assertEqual(response.data[1]["localized_slug"], "eten-en-drinken")
        self.assertNotIn(self.hidden.pk, [row["id"] for row in response.data])

    def test_operations_feed_requires_staff_and_saves_only_public_categories(self):
        endpoint = "/api/operations/homepage-popular-categories/"
        self.assertEqual(self.client.get(endpoint).status_code, 403)
        user = get_user_model().objects.create_user(username="ops-category-test", password="test-only", is_staff=True)
        self.client.force_authenticate(user)

        response = self.client.put(endpoint, {"category_ids": [self.first.pk, self.second.pk]}, format="json")
        self.assertEqual(response.status_code, 200)
        self.first.refresh_from_db()
        self.second.refresh_from_db()
        self.assertEqual(self.first.homepage_popular_order, 1)
        self.assertEqual(self.second.homepage_popular_order, 2)

        rejected = self.client.put(endpoint, {"category_ids": [self.hidden.pk]}, format="json")
        self.assertEqual(rejected.status_code, 400)
        self.first.refresh_from_db()
        self.assertEqual(self.first.homepage_popular_order, 1)

    def test_operations_feed_rejects_duplicate_or_excessive_ids(self):
        endpoint = "/api/operations/homepage-popular-categories/"
        user = get_user_model().objects.create_user(username="ops-category-validation", password="test-only", is_staff=True)
        self.client.force_authenticate(user)
        self.assertEqual(self.client.put(endpoint, {"category_ids": [self.first.pk, self.first.pk]}, format="json").status_code, 400)
        self.assertEqual(self.client.put(endpoint, {"category_ids": [self.first.pk] * 25}, format="json").status_code, 400)
