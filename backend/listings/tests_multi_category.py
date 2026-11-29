from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.db import connection
from rest_framework.test import APIClient

from listings.api.dashboard import _website_content_from_draft
from listings.category_suggestions import add_category_alias, rename_canonical_category, resolve_category_term
from listings.services.category_classification import classify_category
from listings.models import Business, BusinessClaimRequest, Category, City, Country


class MultiCategoryTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Test Country", code="TC", slug="test-country")
        self.city = City.objects.create(country=self.country, name="Test City", slug="test-city")
        self.primary = Category.objects.create(name="Café", slug="test-cafe")
        self.pastry = Category.objects.create(name="Pastry Shop", slug="pastry-shop")
        self.coffee = Category.objects.create(name="Coffee Roaster", slug="coffee-roaster")
        self.bakery = Category.objects.create(name="Bakery", slug="test-bakery")
        self.business = Business.objects.create(
            name="Café Ribeira", slug="cafe-ribeira", country=self.country, city=self.city,
            category=self.primary, is_published=True,
        )
        self.owner = get_user_model().objects.create_user(
            username="multi-category-owner@example.test",
            email="multi-category-owner@example.test",
            password="safe-password-123",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Owner", email=self.owner.email,
            business_name=self.business.name, business_address="1 Main Street",
            business_post_code="1000", status="verified",
        )
        self.client.force_authenticate(self.owner)

    def test_category_rename_preserves_id_relationships_and_old_route_alias(self):
        category_id = self.primary.id
        rename_canonical_category(category=self.primary, name="Translation Services", slug="translation-services")
        self.business.refresh_from_db()
        self.assertEqual(self.business.category_id, category_id)
        self.assertEqual(resolve_category_term("translations-services", public_only=False).id, category_id)
        self.assertEqual(resolve_category_term("translations", public_only=False), None)
        add_category_alias(category=self.primary, term="translations")
        self.assertEqual(resolve_category_term("translations", public_only=False).id, category_id)

    def test_classifier_uses_approved_mapping_and_leaves_unknown_for_review(self):
        add_category_alias(category=self.primary, term="moving companies")
        mapped = classify_category("moving companies")
        self.assertEqual(mapped.category.id if mapped.category else None, self.primary.id)
        self.assertEqual(mapped.confidence, "high")
        unknown = classify_category("Unlisted Import Label")
        self.assertIsNone(unknown.category)
        self.assertEqual(unknown.confidence, "needs_review")

    def test_two_additional_categories_persist_and_serialize(self):
        response = self.client.patch(
            f"/api/listings/dashboard/businesses/{self.business.id}/",
            {"additional_category_ids": [self.pastry.id, self.coffee.id]}, format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(set(self.business.additional_categories.values_list("id", flat=True)), {self.pastry.id, self.coffee.id})
        reread = self.client.get(f"/api/listings/dashboard/businesses/{self.business.id}/")
        self.assertEqual(set(reread.data["additional_category_ids"]), {self.pastry.id, self.coffee.id})
        self.assertEqual({item["id"] for item in reread.data["additional_categories"]}, {self.pastry.id, self.coffee.id})

    def test_claimed_draft_save_persists_unicode_name_and_category_ids(self):
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "name": "Café Ribeira",
                "category_id": self.primary.id,
                "additional_category_ids": [self.pastry.id],
                "description": "A Portuguese café in Antwerp.",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.name, "Café Ribeira")
        self.assertEqual(self.business.category_id, self.primary.id)
        self.assertEqual(list(self.business.additional_categories.values_list("id", flat=True)), [self.pastry.id])

        reread = self.client.get(f"/api/dashboard/businesses/{self.business.id}/")
        self.assertEqual(reread.status_code, 200)
        self.assertEqual(reread.data["name"], "Café Ribeira")
        self.assertEqual(reread.data["category_id"], self.primary.id)
        self.assertEqual(reread.data["additional_category_ids"], [self.pastry.id])

    def test_claimed_draft_preserves_unicode_business_names(self):
        for name in ("Café Ribeira", "Restaurante São João", "João & Filhos", "Bäckerei Müller", "Peña Española"):
            response = self.client.put(
                f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
                {"name": name, "category_id": self.primary.id, "description": "Unicode test listing."},
                format="json",
            )
            self.assertEqual(response.status_code, 200)
            self.business.refresh_from_db()
            self.assertEqual(self.business.name, name)

    def test_claimed_draft_save_can_clear_additional_categories(self):
        self.business.additional_categories.add(self.pastry)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"category_id": self.primary.id, "additional_category_ids": []},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(list(self.business.additional_categories.values_list("id", flat=True)), [])
        self.assertEqual(response.data["additional_category_ids"], [])

    def test_additional_category_validation_is_server_side(self):
        additional = [self.pastry.id, self.coffee.id, self.bakery.id]
        for index in range(3):
            additional.append(Category.objects.create(name=f"Extra category {index}", slug=f"extra-category-{index}").id)
        for value, message in (
            (additional, "Select no more than 5"),
            ([self.pastry.id, self.pastry.id], "same additional category"),
            ([self.primary.id], "primary category"),
        ):
            response = self.client.patch(
                f"/api/listings/dashboard/businesses/{self.business.id}/",
                {"additional_category_ids": value}, format="json",
            )
            self.assertEqual(response.status_code, 400)
            self.assertIn(message.lower(), str(response.data).lower())

    def test_configured_default_allows_six_categories_including_primary(self):
        from listings.category_assignments import max_additional_categories
        self.assertEqual(max_additional_categories(has_primary=True), 5)
        self.assertEqual(max_additional_categories(has_primary=False), 6)

    def test_five_additional_categories_can_be_assigned_and_restricted_ones_are_rejected(self):
        extras = [Category.objects.create(name=f"Allowed {index}", slug=f"allowed-{index}") for index in range(5)]
        allowed = self.client.patch(
            f"/api/listings/dashboard/businesses/{self.business.id}/",
            {"additional_category_ids": [item.id for item in extras]}, format="json",
        )
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(set(allowed.data["additional_category_ids"]), {item.id for item in extras})

        prohibited = Category.objects.create(name="Restricted", slug="restricted", visibility_mode="prohibited")
        unpublished = Category.objects.create(name="Unpublished", slug="unpublished", is_public=False)
        for category in (prohibited, unpublished):
            response = self.client.patch(
                f"/api/listings/dashboard/businesses/{self.business.id}/",
                {"additional_category_ids": [category.id]}, format="json",
            )
            self.assertEqual(response.status_code, 400)

    def test_category_assignment_policy_api_reports_configured_limit(self):
        with override_settings(CATEGORY_ASSIGNMENT_LIMIT=4):
            response = self.client.get("/api/listings/category-assignment-policy/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["max_categories"], 4)

    def test_secondary_category_search_returns_business_once(self):
        self.business.additional_categories.add(self.pastry)
        response = self.client.get("/api/listings/businesses/search/?category=pastry-shop&limit=10")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], 1)
        self.assertEqual(response.data["results"][0]["name"], "Café Ribeira")

    def test_category_discovery_includes_secondary_category(self):
        self.business.additional_categories.add(self.pastry)
        response = self.client.get(f"/api/listings/categories/?country={self.country.slug}")
        self.assertEqual(response.status_code, 200)
        pastry = next(item for item in response.data if item["slug"] == self.pastry.slug)
        self.assertEqual(pastry["business_count"], 1)

    def test_generated_website_and_ai_context_keep_primary_category(self):
        self.business.additional_categories.add(self.pastry)
        content = _website_content_from_draft(self.business, {"sections": {}})
        self.assertEqual(content["category"], "Café")
        self.assertEqual(content["additional_categories"], ["Pastry Shop"])

    def test_multilingual_aliases_resolve_to_one_canonical_category(self):
        for term in ("cafe", "café", "koffiebar", "koffiehuis", "cafetaria"):
            add_category_alias(category=self.primary, term=term)

        self.assertTrue(all(
            resolve_category_term(term) == self.primary
            for term in ("CAFE", "café", "koffiebar", "koffiehuis", "cafetaria")
        ))

    def test_category_api_exposes_localized_label_without_changing_identity(self):
        names = {
            "en": "Café", "pt": "Café", "nl": "Koffiebar",
            "fr": "Café", "de": "Kaffeebar", "es": "Cafetería",
        }
        slugs = {
            "en": "coffee-shop", "pt": "cafeterias", "nl": "koffiehuizen",
            "fr": "maisons-du-cafe", "de": "kaffeehaus", "es": "casas-de-cafe",
        }
        self.primary.localized_names = names
        self.primary.localized_slugs = slugs
        self.primary.save(update_fields=["localized_names", "localized_slugs"])

        queries = {
            "en": ("Café", "coffee-shop"), "pt": ("Café", "cafeterias"),
            "nl": ("Koffiebar", "koffiehuizen"), "fr": ("Café", "maisons-du-cafe"),
            "de": ("Kaffeebar", "kaffeehaus"), "es": ("Cafetería", "casas-de-cafe"),
        }
        for language, search_terms in queries.items():
            for query in search_terms:
                with self.subTest(language=language, query=query):
                    response = self.client.get("/api/listings/all-categories/", {"q": query, "lang": language})
                    self.assertEqual(response.status_code, 200)
                    item = next(item for item in response.data if item["id"] == self.primary.id)
                    self.assertEqual(item["slug"], self.primary.slug)
                    self.assertEqual(item["default_name"], self.primary.name)
                    self.assertEqual(item["localized_name"], names[language])

    def test_category_search_prefetches_aliases_instead_of_querying_per_category(self):
        for index in range(8):
            category = Category.objects.create(name=f"Coffee category {index}", slug=f"coffee-category-{index}", is_public=True)
            add_category_alias(category=category, term=f"brew {index}")

        with CaptureQueriesContext(connection) as captured:
            response = self.client.get("/api/listings/all-categories/", {"q": "brew"})

        self.assertEqual(response.status_code, 200)
        alias_selects = [
            query["sql"] for query in captured.captured_queries
            if "listings_categoryalias" in query["sql"].lower() and query["sql"].lstrip().lower().startswith("select")
        ]
        # DRF evaluates the list queryset more than once in this endpoint,
        # but each evaluation must issue a single prefetch query, not one
        # query for every category result.
        self.assertLessEqual(len(alias_selects), 3, alias_selects)
