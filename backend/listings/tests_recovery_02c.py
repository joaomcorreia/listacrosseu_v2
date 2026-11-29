import json

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, Category, Country


@override_settings(
    MICROSITE_TRANSLATION_GENERATION_ENABLED=False,
    MICROSITE_TRANSLATION_WORKER_ENABLED=False,
    MICROSITE_TRANSLATION_CREDITS_ENABLED=False,
)
class MicroSiteManualTranslationRecoveryTests(TestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user("translation-owner", email="owner@example.test")
        country = Country.objects.create(name="Test Country", code="TC", slug="test-country")
        category = Category.objects.create(name="Test Services", slug="test-services", is_public=True)
        source = {
            "name": "Translation Test Business", "description": "Original published description.",
            "source_content_language": "en", "business_type": "Repair shop", "category_id": category.pk,
        }
        self.business = Business.objects.create(
            name=source["name"], slug="translation-test-business", country=country,
            category=category, tier="claimed", is_published=True,
            premium_sidebar={"_claimed_listing": {
                "draft": dict(source), "published": dict(source), "status": "published",
                "site_languages": {"primary": "en", "enabled": ["en", "nl"]},
            }},
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, owner=self.owner, email=self.owner.email,
            business_name=self.business.name, status="verified",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.owner)
        self.url = f"/api/dashboard/businesses/{self.business.pk}/content-translations/"

    def test_manual_draft_edit_is_private_until_publish_then_projects_publicly(self):
        review = self.client.get(self.url)
        self.assertEqual(review.status_code, 200, review.data)
        field = next(item for row in review.data["languages"] if row["language"] == "nl"
                     for item in row["fields"] if item["key"] == json.dumps(["about", "body"], separators=(",", ":")))
        saved = self.client.post(self.url, {
            "action": "edit", "language": "nl", "key": field["key"],
            "value": "Handmatig vertaalde tekst.", "revision": review.data["revision"],
        }, format="json")
        self.assertEqual(saved.status_code, 200, saved.data)
        self.assertFalse(saved.data["generation_enabled"])
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["published"]["description"], "Original published description.")
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["draft"]["description"], "Original published description.")
        publish = self.client.post(f"/api/dashboard/businesses/{self.business.pk}/claimed-listing/publish/")
        self.assertEqual(publish.status_code, 200, publish.data)
        self.business.refresh_from_db()
        from rest_framework.test import APIRequestFactory
        from rest_framework.request import Request
        from listings.api.serializers import BusinessSerializer
        request = Request(APIRequestFactory().get("/", {"lang": "nl", "include_localized_paths": "1"}))
        public = BusinessSerializer(self.business, context={"request": request}).data
        self.assertEqual(public["description"], "Handmatig vertaalde tekst.")
        self.assertNotIn("nl", public["site_languages"]["ready"])
        self.assertEqual(
            public["localized_paths"],
            {"en": f"/en/business/{self.business.slug}"},
        )
        self.business.premium_sidebar["_claimed_listing"]["draft"]["description"] = "Changed source sentence."
        self.business.save(update_fields=["premium_sidebar"])
        publish = self.client.post(f"/api/dashboard/businesses/{self.business.pk}/claimed-listing/publish/")
        self.assertEqual(publish.status_code, 200, publish.data)
        self.business.refresh_from_db()
        public_after_source_change = BusinessSerializer(self.business, context={"request": request}).data
        self.assertEqual(public_after_source_change["description"], "Changed source sentence.")

    def test_source_selection_is_business_scoped_and_respects_three_language_cap(self):
        review = self.client.get(self.url)
        response = self.client.post(self.url, {
            "action": "set_source_language", "language": "nl", "revision": review.data["revision"],
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.business.refresh_from_db()
        languages = self.business.premium_sidebar["_claimed_listing"]["site_languages"]
        self.assertEqual(languages["primary"], "nl")
        self.assertLessEqual(len(languages["enabled"]), 3)
        self.assertFalse(response.data["generation_enabled"])

    def test_source_change_preserves_all_existing_language_settings(self):
        original = {"primary": "en", "enabled": ["en", "nl", "fr", "de"]}
        sidebar = dict(self.business.premium_sidebar)
        claimed = dict(sidebar["_claimed_listing"])
        claimed["site_languages"] = original.copy()
        sidebar["_claimed_listing"] = claimed
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        review = self.client.get(self.url)
        response = self.client.post(self.url, {
            "action": "set_source_language", "language": "de", "revision": review.data["revision"],
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.business.refresh_from_db()
        languages = self.business.premium_sidebar["_claimed_listing"]["site_languages"]
        self.assertEqual(languages["enabled"], original["enabled"])
        self.assertEqual(languages["primary"], "de")

    def test_new_source_language_cannot_silently_evict_a_language_at_the_free_limit(self):
        original = {"primary": "en", "enabled": ["en", "nl", "fr"]}
        sidebar = dict(self.business.premium_sidebar)
        claimed = dict(sidebar["_claimed_listing"])
        claimed["site_languages"] = original.copy()
        sidebar["_claimed_listing"] = claimed
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        review = self.client.get(self.url)
        response = self.client.post(self.url, {
            "action": "set_source_language", "language": "de", "revision": review.data["revision"],
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["site_languages"], original)

    def test_automatic_source_selection_preserves_saved_language_settings(self):
        original = {"primary": "en", "enabled": ["en", "nl", "fr"]}
        sidebar = dict(self.business.premium_sidebar)
        claimed = dict(sidebar["_claimed_listing"])
        claimed["site_languages"] = original.copy()
        sidebar["_claimed_listing"] = claimed
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        review = self.client.get(self.url)
        response = self.client.post(self.url, {
            "action": "set_source_language", "language": "auto", "revision": review.data["revision"],
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["site_languages"], original)

    def test_new_source_language_can_be_added_only_when_below_the_free_limit(self):
        original = {"primary": "en", "enabled": ["en", "nl"]}
        sidebar = dict(self.business.premium_sidebar)
        claimed = dict(sidebar["_claimed_listing"])
        claimed["site_languages"] = original.copy()
        sidebar["_claimed_listing"] = claimed
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        review = self.client.get(self.url)
        response = self.client.post(self.url, {
            "action": "set_source_language", "language": "fr", "revision": review.data["revision"],
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.business.refresh_from_db()
        languages = self.business.premium_sidebar["_claimed_listing"]["site_languages"]
        self.assertEqual(languages["primary"], "fr")
        self.assertEqual(languages["enabled"], ["en", "nl", "fr"])

    def test_translation_api_rejects_anonymous_and_non_owner_access(self):
        anonymous = APIClient().get(self.url)
        self.assertEqual(anonymous.status_code, 403)
        other = APIClient()
        other.force_authenticate(get_user_model().objects.create_user("other", email="other@example.test"))
        denied = other.get(self.url)
        self.assertIn(denied.status_code, (403, 404))
