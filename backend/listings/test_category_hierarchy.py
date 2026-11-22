from django.test import TestCase
from rest_framework.test import APIClient

from listings.category_hierarchy import categories_for_page
from listings.models import Business, Category, City, Country


class CategoryHierarchyTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Hierarchy Country", slug="hierarchy-country")
        self.city = City.objects.create(country=self.country, name="Hierarchy City", slug="hierarchy-city")
        self.parent, _ = Category.objects.get_or_create(slug="restaurant", defaults={"name": "Restaurant", "is_public": True})
        self.parent.is_public = True
        self.parent.save(update_fields=["is_public"])
        self.child, _ = Category.objects.get_or_create(slug="indian-restaurant", defaults={"name": "Indian Restaurant", "is_public": True})
        self.child.parent = self.parent
        self.child.is_public = True
        self.child.save(update_fields=["parent", "is_public"])
        self.other, _ = Category.objects.get_or_create(slug="hierarchy-plumber", defaults={"name": "Hierarchy Plumber", "is_public": True})

    def test_parent_resolves_only_to_its_descendants(self):
        self.assertEqual(categories_for_page(self.parent), {self.parent.id, self.child.id})
        self.assertEqual(categories_for_page(self.other), {self.other.id})
        self.assertEqual(categories_for_page(self.other, self.child), set())

    def test_parent_search_includes_child_and_deduplicates_primary_additional_match(self):
        first = Business.objects.create(name="Indian Primary", country=self.country, city=self.city, category=self.child, is_published=True)
        second = Business.objects.create(name="Restaurant Primary", country=self.country, city=self.city, category=self.parent, is_published=True)
        second.additional_categories.add(self.child)
        response = self.client.get("/api/listings/businesses/search/", {"country": self.country.slug, "category": self.parent.slug, "include_children": "1"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], 2)
        self.assertEqual({item["id"] for item in response.data["results"]}, {first.id, second.id})

    def test_child_search_excludes_parent_only_businesses(self):
        Business.objects.create(name="Parent Only", country=self.country, city=self.city, category=self.parent, is_published=True)
        child = Business.objects.create(name="Child Only", country=self.country, city=self.city, category=self.child, is_published=True)
        response = self.client.get("/api/listings/businesses/search/", {"country": self.country.slug, "category": self.child.slug})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], 1)
        self.assertEqual(response.data["results"][0]["id"], child.id)
