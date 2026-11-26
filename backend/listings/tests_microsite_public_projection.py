from types import SimpleNamespace

from django.test import SimpleTestCase

from listings.api.business_translations import site_language_config
from listings.services.business_translation import (
    apply_overlay, digest, saved_snapshot, translation_status,
)


class MicroSitePublicProjectionTests(SimpleTestCase):
    def test_video_titles_default_to_original_for_english_and_non_english_sources(self):
        for source_language, source_title, target_language, localized_title in (
            ('en', 'English video title', 'pt', 'Título localizado'),
            ('pt', 'Título original', 'nl', 'Gelokaliseerde titel'),
        ):
            key = '["videos","items","video-1","title"]'
            snapshot = {
                'source_content_language': source_language,
                'microsite_videos': [{'id': 'video-1', 'title': source_title}],
            }
            state = {'channels': {'published': {
                'source_language': source_language,
                'targets': {target_language: {key: {
                    'status': 'generated', 'value': source_title,
                    'source': digest(source_title),
                }}}}}}

            status = translation_status(snapshot, state, 'published')
            public = apply_overlay(snapshot, state, target_language, channel='published')

            self.assertEqual(status['targets'][target_language][key], 'original-preserved')
            self.assertEqual(public['microsite_videos'][0]['title'], source_title)

    def test_explicit_localization_renders_and_source_change_marks_it_stale(self):
        key = '["videos","items","video-1","title"]'
        old_title = 'Original video title'
        snapshot = {
            'source_content_language': 'en',
            'microsite_videos': [{'id': 'video-1', 'title': old_title}],
        }
        state = {'channels': {'published': {
            'source_language': 'en',
            'targets': {'nl': {key: {
                'status': 'owner-edited', 'value': 'Gelokaliseerde videotitel',
                'source': digest(old_title), 'keep_original': False,
            }}}}}}
        localized = apply_overlay(snapshot, state, 'nl', channel='published')
        self.assertEqual(localized['microsite_videos'][0]['title'], 'Gelokaliseerde videotitel')

        changed = {
            **snapshot,
            'microsite_videos': [{'id': 'video-1', 'title': 'Changed source title'}],
        }
        status = translation_status(changed, state, 'published')
        public = apply_overlay(changed, state, 'nl', channel='published')
        self.assertEqual(status['targets']['nl'][key], 'stale')
        self.assertEqual(public['microsite_videos'][0]['title'], 'Changed source title')

    def test_original_preserved_title_satisfies_publication_readiness(self):
        business = SimpleNamespace(
            is_published=True, tier='claimed',
            premium_sidebar={'_claimed_listing': {
                'site_languages': {'primary': 'en', 'enabled': ['en', 'nl']},
            }},
        )
        key = '["videos","items","video-1","title"]'
        config = site_language_config(business, 'en', review={
            'languages': [{'language': 'nl', 'fields': [{
                'key': key, 'status': 'original-preserved', 'value': 'Original title',
            }]}],
        })
        self.assertEqual(config['ready'], ['en', 'nl'])

    def test_unchanged_provider_output_is_not_a_translation_for_regular_fields(self):
        snapshot = {
            'source_content_language': 'en',
            'description': 'The same source wording.',
        }
        state = {'channels': {'draft': {
            'source_language': 'en',
            'targets': {'nl': {'["about","body"]': {
                'status': 'generated', 'value': 'The same source wording.',
                'source': digest('The same source wording.'),
            }}},
        }}}
        self.assertEqual(
            translation_status(snapshot, state, 'draft')['targets']['nl']['["about","body"]'],
            'missing',
        )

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
