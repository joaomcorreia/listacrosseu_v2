from django.test import TestCase

from listings.category_directory import public_categories_with_counts
from listings.models import Business, Category, City, Country


class PublicCategoryDirectoryTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Portugal", slug="portugal")
        self.city = City.objects.create(country=self.country, name="Porto", slug="porto")
        self.parent = Category.objects.create(name="Food", slug="food", is_public=True)
        self.child = Category.objects.create(name="Restaurants", slug="restaurants", parent=self.parent, is_public=True)
        self.empty = Category.objects.create(name="Empty", slug="empty", is_public=True)

    def test_parent_count_aggregates_descendants_without_duplicate_businesses(self):
        business = Business.objects.create(
            name="One business", slug="one-business", country=self.country, city=self.city,
            category=self.child, is_published=True,
        )
        business.additional_categories.add(self.parent)
        counts = {item.id: item.business_count for item in public_categories_with_counts()}
        self.assertEqual(counts[self.parent.id], 1)
        self.assertEqual(counts[self.child.id], 1)
        self.assertNotIn(self.empty.id, counts)

    def test_unpublished_businesses_do_not_make_categories_discoverable(self):
        Business.objects.create(
            name="Draft", slug="draft", country=self.country, city=self.city,
            category=self.child, is_published=False,
        )
        self.assertEqual(public_categories_with_counts(), [])

    def test_scope_uses_canonical_city_relationship(self):
        other_country = Country.objects.create(name="Belgium", slug="belgium")
        other_city = City.objects.create(country=other_country, name="Antwerp", slug="antwerp")
        Business.objects.create(
            name="Porto business", slug="porto-business", country=self.country, city=self.city,
            category=self.child, is_published=True,
        )
        Business.objects.create(
            name="Antwerp business", slug="antwerp-business", country=other_country, city=other_city,
            category=self.child, is_published=True,
        )
        counts = {item.id: item.business_count for item in public_categories_with_counts(city=self.city)}
        self.assertEqual(counts[self.parent.id], 1)
        self.assertEqual(counts[self.child.id], 1)

    def test_public_category_endpoint_orders_by_deduplicated_popularity(self):
        popular = Category.objects.create(name="Popular", slug="popular", is_public=True)
        first = Business.objects.create(name="One", slug="one", country=self.country, city=self.city, category=popular, is_published=True)
        Business.objects.create(name="Two", slug="two", country=self.country, city=self.city, category=popular, is_published=True)
        first.additional_categories.add(popular)
        Business.objects.create(name="Restaurant", slug="restaurant", country=self.country, city=self.city, category=self.child, is_published=True)

        response = self.client.get("/api/listings/categories/", {"lang": "en"})
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual([item["slug"] for item in payload], ["popular", "food", "restaurants"])
        self.assertEqual(payload[0]["business_count"], 2)
        self.assertEqual(payload[1]["business_count"], 1)

    def test_category_link_eligibility_requires_visible_unique_populated_route(self):
        visible = Category.objects.create(name="Visible", slug="visible", is_public=True)
        duplicate = Category.objects.create(name="Duplicate", slug="duplicate", is_public=True, localized_slugs={"pt": "visivel"})
        visible.localized_slugs = {"pt": "visivel"}
        visible.save(update_fields=["localized_slugs"])
        Business.objects.create(name="Visible business", slug="visible-business", country=self.country, city=self.city, category=visible, is_published=True)
        Business.objects.create(name="Duplicate business", slug="duplicate-business", country=self.country, city=self.city, category=duplicate, is_published=True)

        payload = self.client.get("/api/listings/categories/", {"lang": "pt"}).json()
        rows = {row["id"]: row for row in payload}
        self.assertFalse(rows[visible.id]["directory_link_eligible"])
        self.assertFalse(rows[duplicate.id]["directory_link_eligible"])
        self.assertNotIn(self.empty.id, rows)

        visible.localized_slugs = {"pt": "visivel"}
        duplicate.localized_slugs = {"pt": "duplicado"}
        visible.save(update_fields=["localized_slugs"])
        duplicate.save(update_fields=["localized_slugs"])
        payload = self.client.get("/api/listings/categories/", {"lang": "pt"}).json()
        rows = {row["id"]: row for row in payload}
        self.assertTrue(rows[visible.id]["directory_link_eligible"])
        self.assertEqual(rows[visible.id]["localized_slug"], "visivel")

    def test_restricted_and_unpublished_categories_are_not_link_eligible(self):
        hidden = Category.objects.create(name="Hidden", slug="hidden", is_public=False)
        search_only = Category.objects.create(name="Search only", slug="search-only", is_public=True, visibility_mode="search_only")
        Business.objects.create(name="Visible child", slug="visible-child", country=self.country, city=self.city, category=self.child, is_published=True)
        Business.objects.create(name="Search business", slug="search-business", country=self.country, city=self.city, category=search_only, is_published=True)
        response = self.client.get("/api/listings/categories/", {"lang": "en"})
        rows = {row["id"]: row for row in response.json()}
        self.assertTrue(rows[self.child.id]["directory_link_eligible"])
        self.assertNotIn(hidden.id, rows)
        self.assertNotIn(search_only.id, rows)

    def test_country_and_city_scopes_return_only_their_public_category_counts(self):
        other_city = City.objects.create(country=self.country, name="Braga", slug="braga")
        Business.objects.create(name="Porto restaurant", slug="porto-restaurant", country=self.country, city=self.city, category=self.child, is_published=True)
        Business.objects.create(name="Braga restaurant", slug="braga-restaurant", country=self.country, city=other_city, category=self.child, is_published=True)
        Business.objects.create(name="Draft restaurant", slug="draft-restaurant", country=self.country, city=self.city, category=self.child, is_published=False)

        country_payload = self.client.get("/api/listings/categories/", {"country": self.country.slug, "lang": "en"}).json()
        city_payload = self.client.get("/api/listings/categories/", {"country": self.country.slug, "city": self.city.slug, "lang": "en"}).json()
        self.assertEqual(next(item["business_count"] for item in country_payload if item["id"] == self.child.id), 2)
        self.assertEqual(next(item["business_count"] for item in city_payload if item["id"] == self.child.id), 1)
