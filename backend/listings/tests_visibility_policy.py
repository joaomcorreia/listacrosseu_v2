from django.test import TestCase
from rest_framework.test import APIClient

from .models import Business, Category, City, Country
from .public_querysets import public_businesses, public_businesses_for_search, public_categories


class CategoryVisibilityPolicyTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Policyland", slug="policyland")
        self.city = City.objects.create(country=self.country, name="Policy City", slug="policy-city")
        self.normal = Category.objects.create(name="Accountants", slug="accountants")
        self.search_only = Category.objects.create(name="Sensitive Services", slug="sensitive-services", visibility_mode="search_only")
        self.prohibited = Category.objects.create(name="Prohibited Services", slug="prohibited-services", visibility_mode="prohibited")
        self.normal_business = Business.objects.create(name="Normal Accountants", country=self.country, city=self.city, category=self.normal, is_published=True)
        self.restricted_business = Business.objects.create(name="Sensitive Services Example", country=self.country, city=self.city, category=self.search_only, is_published=True)
        self.prohibited_business = Business.objects.create(name="Prohibited Example", country=self.country, city=self.city, category=self.prohibited, is_published=True)

    def test_passive_querysets_exclude_search_only_and_prohibited(self):
        ids = set(public_businesses().values_list("id", flat=True))
        self.assertIn(self.normal_business.id, ids)
        self.assertNotIn(self.restricted_business.id, ids)
        self.assertNotIn(self.prohibited_business.id, ids)
        self.assertEqual(list(public_categories().filter(id__in=[self.search_only.id, self.prohibited.id])), [])

    def test_explicit_relevant_search_allows_search_only_but_not_broad_location(self):
        base = public_businesses(include_search_only=True)
        self.assertIn(self.restricted_business.id, public_businesses_for_search(base, "sensitive").values_list("id", flat=True))
        self.assertNotIn(self.restricted_business.id, public_businesses_for_search(base, "Policyland").values_list("id", flat=True))
        self.assertNotIn(self.restricted_business.id, public_businesses_for_search(base, "").values_list("id", flat=True))

    def test_direct_business_detail_remains_available(self):
        response = APIClient().get(f"/api/listings/businesses/{self.restricted_business.slug}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], self.restricted_business.id)

    def test_cbd_keyword_does_not_block_public_business_with_normal_category(self):
        business = Business.objects.create(
            name="FastCBD Services",
            slug="fastcbd-services",
            country=self.country,
            city=self.city,
            category=self.normal,
            is_published=True,
        )

        self.assertIn(business.pk, public_businesses().values_list("id", flat=True))
        response = APIClient().get(f"/api/listings/businesses/{business.slug}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], business.pk)

    def test_search_endpoint_returns_restricted_only_for_relevant_query(self):
        client = APIClient()
        broad = client.get("/api/listings/businesses/search/", {"q": "Policyland"})
        explicit = client.get("/api/listings/businesses/search/", {"q": "Sensitive Services"})
        broad_ids = {item["id"] for item in broad.data["results"]}
        explicit_ids = {item["id"] for item in explicit.data["results"]}
        self.assertNotIn(self.restricted_business.id, broad_ids)
        self.assertIn(self.restricted_business.id, explicit_ids)

    def test_business_override_is_restrictive_without_changing_category(self):
        self.normal_business.moderation_visibility = "search_only"
        self.normal_business.save(update_fields=["moderation_visibility"])
        passive_ids = set(public_businesses().values_list("id", flat=True))
        searchable = public_businesses_for_search(public_businesses(include_search_only=True), "Normal Accountants")
        self.assertNotIn(self.normal_business.id, passive_ids)
        self.assertIn(self.normal_business.id, searchable.values_list("id", flat=True))
        self.assertEqual(self.normal_business.category_id, self.normal.id)
