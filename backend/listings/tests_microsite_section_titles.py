import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from listings.claim_flow import _normalize_microsite_labels
from listings.models import Business, BusinessClaimRequest, Category, Country
from listings.services.business_translation import apply_overlay, digest, extract_source


class MicroSiteLabelNormalizationTests(SimpleTestCase):
    def test_title_and_menu_maps_keep_only_known_ids_and_enforce_lengths(self):
        self.assertEqual(
            _normalize_microsite_labels({"about": "  About   our team  ", "invented": "No", "products": "x" * 140}, limit=120),
            {"about": "About our team", "products": "x" * 120},
        )

    def test_custom_headings_and_menu_labels_are_translatable_by_stable_section_id(self):
        snapshot = {
            "name": "Label fixture",
            "source_content_language": "en",
            "microsite_section_titles": {"about": "About our studio", "products": "Our products"},
            "microsite_menu_labels": {"about": "Our story", "products": "Shop"},
        }
        source = extract_source(snapshot, "en")
        fields = source["fields"]
        about_title = json.dumps(["about", "title"], separators=(",", ":"))
        product_title = json.dumps(["products", "title"], separators=(",", ":"))
        about_menu = json.dumps(["about", "menu_label"], separators=(",", ":"))
        product_menu = json.dumps(["products", "menu_label"], separators=(",", ":"))
        self.assertEqual(fields[about_title], "About our studio")
        self.assertEqual(fields[product_title], "Our products")
        self.assertEqual(fields[about_menu], "Our story")
        self.assertEqual(fields[product_menu], "Shop")

        translations = {
            key: {"value": f"NL {value}", "status": "generated", "source": digest(value)}
            for key, value in fields.items()
        }
        translated = apply_overlay(
            snapshot,
            {"channels": {"draft": {"source_language": "en", "hash": source["hash"], "targets": {"nl": translations}}}},
            "nl",
            channel="draft",
            source_language="en",
        )
        self.assertEqual(translated["microsite_section_titles"], {"about": "NL About our studio", "products": "NL Our products"})
        self.assertEqual(translated["microsite_menu_labels"], {"about": "NL Our story", "products": "NL Shop"})


class MicroSiteLabelDraftAndPublishTests(TestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user("microsite-label-owner", email="microsite-label-owner@example.test")
        self.country = Country.objects.create(name="Label test country", code="LT", slug="label-test-country")
        self.category = Category.objects.create(name="Label test services", slug="label-test-services", is_public=True)
        self.business = Business.objects.create(
            name="Label test business", slug="label-test-business", country=self.country,
            category=self.category, tier="claimed", is_published=False,
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, owner=self.owner, name="Owner", email=self.owner.email,
            business_name=self.business.name, business_address="Test address", business_post_code="1000",
            status="verified",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.owner)
        self.url = f"/api/dashboard/businesses/{self.business.pk}/claimed-listing/draft/"

    def test_labels_survive_draft_reload_publish_and_public_serialization(self):
        titles = {"business": "A custom home", "about": "Our story", "products": "Things we make"}
        menus = {"business": "Home", "about": "Story", "products": "Shop"}
        response = self.client.put(self.url, {
            "name": self.business.name,
            "description": "A description long enough for the existing publication rule.",
            "category_id": self.category.pk,
            "microsite_section_titles": titles,
            "microsite_menu_labels": menus,
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        reloaded = self.client.get(self.url)
        self.assertEqual(reloaded.data["microsite_section_titles"], titles)
        self.assertEqual(reloaded.data["microsite_menu_labels"], menus)

        with patch("listings.services.business_translation.enqueue"):
            published = self.client.post(f"/api/dashboard/businesses/{self.business.pk}/claimed-listing/publish/", {}, format="json")
        self.assertEqual(published.status_code, 200, published.data)
        self.business.refresh_from_db()
        saved = self.business.premium_sidebar["_claimed_listing"]["published"]
        self.assertEqual(saved["microsite_section_titles"], titles)
        self.assertEqual(saved["microsite_menu_labels"], menus)

        from listings.api.serializers import BusinessSerializer
        public = BusinessSerializer(self.business, context={}).data
        self.assertEqual(public["microsite_section_titles"], titles)
        self.assertEqual(public["microsite_menu_labels"], menus)
