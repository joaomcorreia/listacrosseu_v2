from types import SimpleNamespace
from copy import deepcopy
from unittest.mock import Mock, patch

from django.test import SimpleTestCase

from listings.api.serializers import BusinessSerializer
from listings.claim_flow import normalize_claimed_draft, public_claimed_presentation, save_claimed_draft
from listings.models import Business
from listings.services.business_media_library import _owned_url


class FreeEditorRecoveryTests(SimpleTestCase):
    def business(self):
        business = Mock(spec=Business)
        for name in ("description", "business_contact_email", "phone", "address", "address_line1",
                     "postal_code", "website", "logo_url", "image_url", "whatsapp_number", "accent_color"):
            setattr(business, name, "")
        business.id = 17
        business.name = "Fixture"
        business.spoken_languages = []
        business.logo_file = business.claimed_background_file = None
        business.additional_categories.values_list.return_value = []
        business.premium_sidebar = {"_claimed_listing": {"published": {"description": "Original"}}}
        return business

    def test_advanced_draft_does_not_replace_public_content(self):
        business = self.business()
        draft = normalize_claimed_draft(business, {
            "description": "About", "about_rich": "<strong>About</strong><script>ignored</script>",
            "microsite_appearance": {"about": {"background_mode": "gradient", "gradient_direction": "to right"}},
            "microsite_videos": [{"id": "v1", "url": "https://youtu.be/abcdefghijk"}],
        })
        self.assertEqual(draft["about_rich"], "<strong>About</strong>")
        self.assertEqual(draft["microsite_appearance"]["about"]["gradient_direction"], "to right")
        self.assertEqual(draft["microsite_featured_video_id"], "v1")
        self.assertEqual(public_claimed_presentation(business), {"description": "Original"})

    def test_invalid_video_rejected(self):
        with self.assertRaises(ValueError):
            normalize_claimed_draft(self.business(), {"microsite_videos": [{"id": "v1", "url": "https://example.invalid/watch?v=abcdefghijk"}]})

    def test_owner_draft_round_trip_and_public_serializer_boundary(self):
        business = self.business()
        business.tier = "claimed"
        business.is_published = True
        business.claimed_published_at = None
        business.keywords = []
        business.description_3 = "Public legacy benefit"
        business.premium_sidebar["_website"] = {
            "published": True, "published_snapshot": {"website_slug": "existing-site"},
            "draft": {"name": "Private website"},
        }
        draft = normalize_claimed_draft(business, {
            "description": "Private About", "about_rich": "<b>Private About</b>",
            "description_3": "Private benefit", "why_choose_reasons": ["fast_response"],
            "why_choose_items": [{"id": "fast_response", "title": "Speed", "description": "Same day"}],
            "microsite_videos": [{"id": "intro", "url": "https://youtu.be/abcdefghijk", "title": "Private video"}],
        })
        save_claimed_draft(business, draft)
        self.assertEqual(business.description_3, "Public legacy benefit")
        business.save.assert_called_once_with(update_fields=["premium_sidebar"])
        reopened = normalize_claimed_draft(business, {})
        for field in ("about_rich", "why_choose_items", "microsite_videos", "microsite_featured_video_id"):
            self.assertEqual(reopened[field], draft[field])

        def public_response():
            with patch("rest_framework.serializers.ModelSerializer.to_representation",
                       return_value={"premium_sidebar": deepcopy(business.premium_sidebar)}), patch(
                    "listings.api.serializers.platform_defaults", return_value={}):
                return BusinessSerializer().to_representation(business)

        public = public_response()
        self.assertEqual(public["description"], "Original")
        self.assertNotIn("Private", str(public))
        self.assertNotIn("_claimed_listing", public["premium_sidebar"])
        self.assertEqual(public["premium_sidebar"]["_website"], {
            "published": True, "published_snapshot": {"website_slug": "existing-site"},
        })
        business.premium_sidebar["_claimed_listing"]["published"] = deepcopy(draft)
        public = public_response()
        self.assertEqual(public["about_rich"], "<b>Private About</b>")
        self.assertEqual(public["why_choose_items"][0]["description"], "Same day")
        self.assertEqual(public["microsite_videos"][0]["youtube_id"], "abcdefghijk")

    def test_library_scopes_asset_paths(self):
        business = SimpleNamespace(id=17, logo_file=None, claimed_background_file=None)
        self.assertTrue(_owned_url(business, "/media/media_library/17/photo.webp"))
        self.assertFalse(_owned_url(business, "/media/media_library/18/photo.webp"))
        self.assertFalse(_owned_url(business, "/media/private/file"))

