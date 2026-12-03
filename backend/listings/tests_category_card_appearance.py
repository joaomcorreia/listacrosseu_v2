from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from listings.category_card_appearance import normalize_category_card_appearance, normalize_directory_card_layouts
from listings.models import Category, CategoryCardDefaults


class CategoryCardAppearanceTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.category = Category.objects.create(name="Synthetic category", slug="synthetic-category")

    def test_appearance_accepts_supported_values_and_rejects_unsafe_values(self):
        appearance = normalize_category_card_appearance({
            "mode": "gradient", "background_color": "#AABBCC", "border_width": 2,
            "overlay_opacity": 0.4,
        })
        self.assertEqual(appearance["background_color"], "#aabbcc")
        with self.assertRaises(ValueError):
            normalize_category_card_appearance({"background_color": "url(https://invalid)"})
        with self.assertRaises(ValueError):
            normalize_category_card_appearance({"overlay_opacity": 1})

    def test_operations_defaults_require_staff_and_are_saved_additively(self):
        url = "/api/operations/category-card-appearance/"
        self.assertIn(self.client.get(url).status_code, (401, 403))
        staff = get_user_model().objects.create_user(username="category-editor", password="synthetic-only", is_staff=True)
        self.client.force_authenticate(staff)
        response = self.client.put(url, {"appearance": {"mode": "solid", "background_color": "#ffffff"}}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(CategoryCardDefaults.objects.get().appearance["mode"], "solid")

    def test_category_override_can_be_reset_to_inherited_defaults(self):
        staff = get_user_model().objects.create_user(username="category-reset-editor", password="synthetic-only", is_staff=True)
        self.client.force_authenticate(staff)
        url = f"/api/operations/categories/{self.category.pk}/card-appearance/"
        response = self.client.put(url, {"appearance": {"text_color": "#ffffff"}}, format="json")
        self.assertEqual(response.status_code, 200)
        self.category.refresh_from_db()
        self.assertEqual(self.category.card_appearance["text_color"], "#ffffff")
        response = self.client.delete(url)
        self.assertEqual(response.status_code, 200)
        self.category.refresh_from_db()
        self.assertEqual(self.category.card_appearance, {})

    def test_directory_layout_values_are_bounded_integers(self):
        value = normalize_directory_card_layouts({"country_cities": {"min_width": 280, "gap": 24}})
        self.assertEqual(value["country_cities"], {"min_width": 280, "gap": 24})
        for invalid in (0, 1000, True, 220.5):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                normalize_directory_card_layouts({"country_cities": {"min_width": invalid}})
        with self.assertRaises(ValueError):
            normalize_directory_card_layouts({"unknown": {"min_width": 220}})

    def test_directory_layouts_are_publicly_readable_and_staff_only_writable(self):
        public_url = "/api/listings/directory-card-layouts/"
        operations_url = "/api/operations/directory-card-layouts/"
        self.assertEqual(self.client.get(public_url).status_code, 200)
        self.assertIn(self.client.put(operations_url, {"layouts": {}}, format="json").status_code, (401, 403))
        staff = get_user_model().objects.create_user(username="layout-editor", password="synthetic-only", is_staff=True)
        self.client.force_authenticate(staff)
        response = self.client.put(operations_url, {"layouts": {"country_cities": {"min_width": 280}}}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get(public_url).json()["layouts"]["country_cities"]["min_width"], 280)
        self.assertEqual(self.client.delete(operations_url).status_code, 200)
        self.assertEqual(self.client.get(public_url).json()["layouts"]["country_cities"]["min_width"], 250)
