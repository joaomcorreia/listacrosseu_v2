from types import SimpleNamespace
from unittest.mock import Mock

from django.test import SimpleTestCase

from listings.claim_flow import normalize_claimed_draft, save_claimed_draft
from listings.microsite_defaults import SECTION_KEYS, SYSTEM_PAGE_ORDER, normalize_page_order
from listings.services.business_translation import extract_source


def business_stub(premium_sidebar=None):
    return SimpleNamespace(
        name="Fixture Business", premium_sidebar=premium_sidebar or {},
        claimed_background_file=None, image_url="", spoken_languages=[],
        logo_url="",
        business_contact_email="", phone="", whatsapp_number="", website="",
        address="", address_line1="", postal_code="", accent_color="#2563EB",
        description="", section_1_title="", description_2="", section_2_title="",
        description_3="", section_3_title="", country_id=None, city_id=None,
        category_id=None, additional_categories=SimpleNamespace(values_list=lambda *args, **kwargs: []),
        save=Mock(),
    )


class MicrositeCatalogPageTests(SimpleTestCase):
    def test_catalog_content_and_visibility_round_trip_in_draft(self):
        business = business_stub()
        draft = normalize_claimed_draft(business, {
            "products": [{"id": "product-a", "name": "Coffee", "description": "Roasted locally."}],
            "microsite_services": [{"id": "service-a", "name": "Catering", "description": "Events and offices."}],
            "section_enabled": {"products": False, "services": True},
            "microsite_appearance": {"products": {"heading_color": "#123456", "link_color": "#AABBCC", "link_hover_color": "#DDEEFF"}, "services": {"border_width": 2}},
        })
        self.assertEqual(draft["products"], [{"id": "product-a", "name": "Coffee", "description": "Roasted locally."}])
        self.assertEqual(draft["microsite_services"], [{"id": "service-a", "name": "Catering", "description": "Events and offices."}])
        self.assertEqual(draft["section_enabled"], {"products": False, "services": True})
        self.assertEqual(draft["microsite_appearance"]["products"]["heading_color"], "#123456")
        self.assertEqual(draft["microsite_appearance"]["products"]["link_color"], "#AABBCC")
        self.assertEqual(draft["microsite_appearance"]["products"]["link_hover_color"], "#DDEEFF")

    def test_invalid_link_colors_are_stored_as_safe_body_color_defaults(self):
        draft = normalize_claimed_draft(business_stub(), {
            "microsite_appearance": {"services": {"link_color": "javascript:alert(1)", "link_hover_color": "not-a-color"}},
        })
        self.assertEqual(draft["microsite_appearance"]["services"]["link_color"], "#FFFFFF")
        self.assertEqual(draft["microsite_appearance"]["services"]["link_hover_color"], "#FFFFFF")

    def test_draft_save_does_not_replace_the_published_snapshot(self):
        published = {"name": "Published Fixture", "products": [{"id": "published-1", "name": "Published item"}]}
        business = business_stub({"_claimed_listing": {"status": "published", "published": published, "draft": {}}})
        draft = normalize_claimed_draft(business, {"products": [{"id": "draft-1", "name": "Draft item"}]})
        saved = save_claimed_draft(business, draft)
        self.assertEqual(saved["published"], published)
        self.assertEqual(saved["draft"]["products"][0]["name"], "Draft item")

    def test_catalog_text_uses_existing_business_translation_snapshot(self):
        source = extract_source({
            "name": "Fixture Business", "source_content_language": "en",
            "products": [{"id": "p-1", "name": "Coffee", "description": "Roasted locally."}],
            "microsite_services": [{"id": "s-1", "name": "Catering", "description": "Events and offices."}],
        }, "en")
        keys = list(source["fields"])
        self.assertTrue(any('products' in key and 'p-1' in key for key in keys))
        self.assertTrue(any('services' in key and 's-1' in key for key in keys))

    def test_operations_has_independent_catalog_appearance_sections(self):
        self.assertIn("products", SECTION_KEYS)
        self.assertIn("services", SECTION_KEYS)

    def test_page_order_keeps_home_first_and_appends_new_pages_without_duplicates(self):
        self.assertEqual(normalize_page_order(["services", "products", "services", "future_page", "business"]), ["business", "services", "products", "future_page", *[key for key in SYSTEM_PAGE_ORDER if key not in {"business", "services", "products"}]])

    def test_custom_page_order_is_preserved_and_null_reset_removes_override(self):
        custom = ["business", "products", "about", "services", "what_we_do", "why_choose", "photos", "videos", "hours", "faq", "contact"]
        business = business_stub({"_claimed_listing": {"draft": {"microsite_page_order": custom}}})
        preserved = normalize_claimed_draft(business, {})
        self.assertEqual(preserved["microsite_page_order"], custom)
        reset = normalize_claimed_draft(business, {"microsite_page_order": None})
        self.assertNotIn("microsite_page_order", reset)

    def test_owner_page_order_draft_does_not_change_published_order(self):
        published_order = ["business", "about", "products", "what_we_do", "why_choose", "services", "photos", "videos", "hours", "faq", "contact"]
        business = business_stub({"_claimed_listing": {"status": "published", "published": {"microsite_page_order": published_order}, "draft": {}}})
        draft = normalize_claimed_draft(business, {"microsite_page_order": ["business", "services", "about"]})
        saved = save_claimed_draft(business, draft)
        self.assertEqual(saved["published"]["microsite_page_order"], published_order)

    def test_contact_resource_options_round_trip_without_changing_published_values(self):
        published = {"microsite_contact_map_enabled": True, "microsite_contact_qr_enabled": True}
        business = business_stub({"_claimed_listing": {"status": "published", "published": published, "draft": {}}})
        draft = normalize_claimed_draft(business, {
            "address_line1": "1 Example Street", "city_name": "Amsterdam",
            "microsite_contact_map_enabled": False, "microsite_contact_qr_enabled": True,
        })
        saved = save_claimed_draft(business, draft)
        self.assertFalse(saved["draft"]["microsite_contact_map_enabled"])
        self.assertTrue(saved["draft"]["microsite_contact_qr_enabled"])
        self.assertEqual(saved["published"], published)

    def test_contact_resource_defaults_follow_public_address_availability(self):
        business = business_stub()
        without_public_address = normalize_claimed_draft(business, {})
        self.assertFalse(without_public_address["microsite_contact_map_enabled"])
        self.assertTrue(without_public_address["microsite_contact_qr_enabled"])
        with_public_address = normalize_claimed_draft(business, {
            "address_line1": "1 Example Street", "city_name": "Amsterdam",
        })
        self.assertTrue(with_public_address["microsite_contact_map_enabled"])

    def test_business_timezone_is_validated_and_stays_with_the_private_draft_until_publish(self):
        published = {"microsite_timezone": "Europe/Paris", "opening_hours": [{"day": "Monday", "hours": "09:00–17:00"}]}
        business = business_stub({"_claimed_listing": {"status": "published", "published": published, "draft": {}}})
        draft = normalize_claimed_draft(business, {
            "microsite_timezone": "Europe/Brussels",
            "opening_hours": [{"day": "Monday", "hours": "22:00–02:00"}],
        })
        saved = save_claimed_draft(business, draft)
        self.assertEqual(saved["draft"]["microsite_timezone"], "Europe/Brussels")
        self.assertEqual(saved["draft"]["opening_hours"], [{"day": "Monday", "hours": "22:00–02:00"}])
        self.assertEqual(saved["published"], published)

    def test_invalid_business_timezone_is_not_saved(self):
        draft = normalize_claimed_draft(business_stub(), {"microsite_timezone": "../../etc/passwd"})
        self.assertEqual(draft["microsite_timezone"], "")

