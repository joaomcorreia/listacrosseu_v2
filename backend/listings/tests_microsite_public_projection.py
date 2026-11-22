from types import SimpleNamespace

from django.test import SimpleTestCase

from listings.api.business_translations import site_language_config
from listings.services.business_translation import apply_overlay, digest, saved_snapshot


class MicroSitePublicProjectionTests(SimpleTestCase):
    def test_published_translation_falls_back_by_field_when_source_changed(self):
        snapshot = {
            "name": "Projection Test Business",
            "source_content_language": "en",
            "description": "Changed source About text",
            "description_2": "Unchanged source Services text",
        }
        state = {
            "channels": {
                "published": {
                    "source_language": "en",
                    "targets": {
                        "nl": {
                            '["about","body"]': {
                                "status": "owner-edited",
                                "source": digest("Original source About text"),
                                "value": "Verouderde About-vertaling",
                            },
                            '["services","body"]': {
                                "status": "owner-edited",
                                "source": digest("Unchanged source Services text"),
                                "value": "Vertaald Services-tekst",
                            },
                        }
                    },
                }
            }
        }

        public = apply_overlay(snapshot, state, "nl", channel="published")

        self.assertEqual(public["description"], "Changed source About text")
        self.assertEqual(public["description_2"], "Vertaald Services-tekst")

    def test_unpublished_draft_does_not_replace_public_snapshot(self):
        business = SimpleNamespace(
            is_published=True,
            onboarding_source_data={},
            premium_sidebar={"_claimed_listing": {
                "draft": {"name": "Private draft name", "description": "Private draft text"},
                "published": {"name": "Public business name", "description": "Public text"},
            }},
        )

        public = saved_snapshot(business, "published")

        self.assertEqual(public["name"], "Public business name")
        self.assertEqual(public["description"], "Public text")

    def test_unready_language_is_not_returned_as_publicly_ready(self):
        business = SimpleNamespace(
            is_published=True,
            tier="claimed",
            premium_sidebar={"_claimed_listing": {"site_languages": {"primary": "en", "enabled": ["en", "nl"]}}},
        )
        review = {"languages": [{"language": "nl", "fields": [{"key": "[\"about\",\"body\"]", "status": "stale", "value": "Private unready translation"}]}]}

        config = site_language_config(business, "en", channel="published", review=review)

        self.assertEqual(config["ready"], ["en"])
