from io import BytesIO
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from listings.models import (
    Business, Category, City, Country, HomepageCategoryGroup, HomepageCategoryGroupItem,
)


class HomepageCategoryGroupsTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Netherlands", slug="netherlands", code="NL")
        self.city = City.objects.create(name="Leiden", slug="leiden", country=self.country)
        self.food = Category.objects.create(name="Food & Beverage", slug="food-beverage",
                                            localized_names={"en": "Food & Beverage", "nl": "Eten en drinken", "pt": "Comida e bebidas", "fr": "Alimentation et boissons", "de": "Essen und Trinken", "es": "Comida y bebida"},
                                            localized_slugs={"nl": "eten-en-drinken"})
        self.restaurant = Category.objects.create(name="Restaurants", slug="restaurants", parent=self.food,
                                                   localized_names={"en": "Restaurants", "nl": "Restaurants NL", "pt": "Restaurantes", "fr": "Restaurants", "de": "Restaurants", "es": "Restaurantes"},
                                                   localized_slugs={"nl": "restaurants-nl"})
        self.cafe = Category.objects.create(name="Cafes", slug="cafes", parent=self.food)
        self.bakery = Category.objects.create(name="Bakeries", slug="bakeries", parent=self.restaurant)
        self.home = Category.objects.create(name="Home & Construction", slug="home-construction")
        self.plumber = Category.objects.create(name="Plumbers", slug="plumbers", parent=self.home)
        self.business = Business.objects.create(name="Leiden Cafe", slug="leiden-cafe", country=self.country,
                                                city=self.city, category=self.restaurant, is_published=True)
        self.staff = get_user_model().objects.create_user(username="category-groups-staff", is_staff=True)
        self.client = APIClient()
        self.client.force_authenticate(self.staff)
        self.ops_url = "/api/operations/homepage-category-groups/"
        self.home_url = "/api/listings/homepage-category-groups/"

    def test_operations_lists_canonical_categories_and_counts_without_creating_duplicates(self):
        before = Category.objects.count()
        response = self.client.get(f"{self.ops_url}?q=Food")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data["parent_matches"]], [self.food.pk])
        self.assertEqual(response.data["parent_matches"][0]["business_count"], 1)
        self.assertEqual(Category.objects.count(), before)

    def test_parent_selection_duplicate_parent_and_only_descendants_are_allowed(self):
        response = self.client.put(self.ops_url, {"groups": [
            {"parent_category_id": self.food.pk, "category_ids": [self.restaurant.pk, self.cafe.pk], "active": True},
            {"parent_category_id": self.home.pk, "category_ids": [self.plumber.pk], "active": True},
        ]}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([group["parent"]["id"] for group in response.data["groups"]], [self.food.pk, self.home.pk])

        duplicate = self.client.put(self.ops_url, {"groups": [
            {"parent_category_id": self.food.pk, "category_ids": [], "active": True},
            {"parent_category_id": self.food.pk, "category_ids": [], "active": True},
        ]}, format="json")
        self.assertEqual(duplicate.status_code, 400)

        invalid_child = self.client.put(self.ops_url, {"groups": [
            {"parent_category_id": self.food.pk, "category_ids": [self.plumber.pk], "active": True},
        ]}, format="json")
        self.assertEqual(invalid_child.status_code, 400)

    def test_group_and_subcategory_order_persist_and_inactive_groups_are_hidden(self):
        self.client.put(self.ops_url, {"groups": [
            {"parent_category_id": self.food.pk, "category_ids": [self.restaurant.pk, self.cafe.pk], "active": True},
            {"parent_category_id": self.home.pk, "category_ids": [self.plumber.pk], "active": True},
        ]}, format="json")
        reordered = self.client.put(self.ops_url, {"groups": [
            {"parent_category_id": self.home.pk, "category_ids": [self.plumber.pk], "active": False},
            {"parent_category_id": self.food.pk, "category_ids": [self.cafe.pk, self.restaurant.pk], "active": True},
        ]}, format="json")
        self.assertEqual([row["parent"]["id"] for row in reordered.data["groups"]], [self.home.pk, self.food.pk])
        self.assertEqual([row["id"] for row in reordered.data["groups"][1]["children"]], [self.cafe.pk, self.restaurant.pk])

        self.assertEqual([row["parent"]["id"] for row in self.client.get(self.home_url).data["groups"]], [self.food.pk])
        self.assertEqual(HomepageCategoryGroup.objects.get(parent_category=self.home).position, 1)
        self.assertEqual(list(HomepageCategoryGroupItem.objects.filter(group__parent_category=self.food).order_by("position").values_list("category_id", flat=True)), [self.cafe.pk, self.restaurant.pk])

    def test_public_api_uses_localized_canonical_slugs_counts_and_parent_image_fallback(self):
        group = HomepageCategoryGroup.objects.create(parent_category=self.food, position=1)
        HomepageCategoryGroupItem.objects.create(group=group, category=self.restaurant, position=1)
        response = self.client.get(f"{self.home_url}?lang=nl")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["groups"]), 1)
        parent = response.data["groups"][0]["parent"]
        child = response.data["groups"][0]["children"][0]
        self.assertEqual(parent["localized_name"], "Eten en drinken")
        self.assertEqual(parent["localized_slug"], "eten-en-drinken")
        self.assertEqual(child["localized_name"], "Restaurants NL")
        self.assertEqual(child["localized_slug"], "restaurants-nl")
        self.assertEqual(child["business_count"], 1)
        self.assertIsNone(parent["image_url"])

        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            output = BytesIO()
            Image.new("RGB", (32, 24), "purple").save(output, format="JPEG")
            self.food.card_image.save("food.jpg", ContentFile(output.getvalue()), save=True)
            image_response = self.client.get(self.home_url)
            self.assertIn("/media/category_cards/", image_response.data["groups"][0]["parent"]["image_url"])

    def test_public_group_labels_resolve_in_all_six_supported_languages(self):
        group = HomepageCategoryGroup.objects.create(parent_category=self.food, position=1)
        HomepageCategoryGroupItem.objects.create(group=group, category=self.restaurant, position=1)
        expected = {
            "en": ("Food & Beverage", "Restaurants"),
            "pt": ("Comida e bebidas", "Restaurantes"),
            "nl": ("Eten en drinken", "Restaurants NL"),
            "fr": ("Alimentation et boissons", "Restaurants"),
            "de": ("Essen und Trinken", "Restaurants"),
            "es": ("Comida y bebida", "Restaurantes"),
        }
        for language, labels in expected.items():
            with self.subTest(language=language):
                payload = self.client.get(f"{self.home_url}?lang={language}").data["groups"][0]
                self.assertEqual((payload["parent"]["localized_name"], payload["children"][0]["localized_name"]), labels)

    def test_staff_permission_and_unconfigured_groups_are_enforced(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.ops_url).status_code, {401, 403})
        self.assertEqual(self.client.get(self.home_url).data, {"groups": []})
        self.client.force_authenticate(get_user_model().objects.create_user(username="regular-user"))
        self.assertEqual(self.client.put(self.ops_url, {"groups": []}, format="json").status_code, 403)

    def test_existing_popular_category_fields_and_selection_remain_independent(self):
        self.food.homepage_popular_order = 1
        self.food.save(update_fields=["homepage_popular_order"])
        response = self.client.put(self.ops_url, {"groups": [
            {"parent_category_id": self.food.pk, "category_ids": [self.restaurant.pk], "active": True},
        ]}, format="json")
        self.assertEqual(response.status_code, 200)
        self.food.refresh_from_db()
        self.assertEqual(self.food.homepage_popular_order, 1)

    def test_operations_write_requires_a_valid_session_csrf_token(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.staff)
        payload = {"groups": [
            {"parent_category_id": self.food.pk, "category_ids": [self.restaurant.pk], "active": True},
        ]}

        missing = client.put(self.ops_url, payload, format="json")
        self.assertEqual(missing.status_code, 403)

        csrf_response = client.get("/api/admin/auth/")
        self.assertEqual(csrf_response.status_code, 200)
        csrf_token = csrf_response.data["csrfToken"]
        invalid = client.put(self.ops_url, payload, format="json", HTTP_X_CSRFTOKEN="invalid-token")
        self.assertEqual(invalid.status_code, 403)

        valid = client.put(self.ops_url, payload, format="json", HTTP_X_CSRFTOKEN=csrf_token)
        self.assertEqual(valid.status_code, 200, valid.data)
        self.assertEqual([group["parent"]["id"] for group in valid.data["groups"]], [self.food.pk])
