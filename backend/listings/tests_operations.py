from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from listings.models import Business, Category, CategorySuggestion


class OperationsUncategorizedTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.staff = get_user_model().objects.create_user(username="ops", password="pw", is_staff=True)
        self.category = Category.objects.create(name="Translation Services", slug="translation-services")
        self.business = Business.objects.create(name="Shan Translation", slug="shan-translation", description="Translation", category=None, is_published=True, moderation_visibility="search_only")
        CategorySuggestion.objects.create(listing=self.business, proposed_name="Translation Services")

    def test_requires_staff_and_lists_suggestion(self):
        self.assertEqual(self.client.get("/api/operations/uncategorized/").status_code, 403)
        self.client.force_authenticate(self.staff)
        response = self.client.get("/api/operations/uncategorized/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"][0]["confidence"], "high")

    def test_approval_preserves_publication_and_moderation(self):
        self.client.force_authenticate(self.staff)
        response = self.client.post("/api/operations/uncategorized/", {"action": "approve", "ids": [self.business.id], "category_id": self.category.id}, format="json")
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.category_id, self.category.id)
        self.assertTrue(self.business.is_published)
        self.assertEqual(self.business.moderation_visibility, "search_only")


class OperationsWebsiteInventoryTests(TestCase):
    def test_empty_filtered_result_does_not_fall_back_to_all_businesses(self):
        staff = get_user_model().objects.create_user(username="website-ops", password="pw", is_staff=True)
        client = APIClient()
        client.force_authenticate(staff)
        business = Business.objects.create(name="Website Fixture", slug="website-fixture",
                                           website="https://example.test/", is_published=True)

        missing = client.get("/api/operations/overview/", {
            "scope": "without-website", "q": "Website Fixture", "page_size": 50,
        })
        self.assertEqual(missing.status_code, 200)
        self.assertEqual(missing.data["count"], 0)
        self.assertEqual(missing.data["results"], [])

        present = client.get("/api/operations/overview/", {
            "scope": "with-website", "q": "Website Fixture", "page_size": 50,
        })
        self.assertEqual(present.status_code, 200)
        self.assertEqual(present.data["count"], 1)
        self.assertEqual([row["business_id"] for row in present.data["results"]], [business.pk])
