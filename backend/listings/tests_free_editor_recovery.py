from types import SimpleNamespace
from unittest.mock import Mock

from django.test import SimpleTestCase

from listings.claim_flow import normalize_claimed_draft, public_claimed_presentation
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

    def test_library_scopes_asset_paths(self):
        business = SimpleNamespace(id=17, logo_file=None, claimed_background_file=None)
        self.assertTrue(_owned_url(business, "/media/media_library/17/photo.webp"))
        self.assertFalse(_owned_url(business, "/media/media_library/18/photo.webp"))
        self.assertFalse(_owned_url(business, "/media/private/file"))

