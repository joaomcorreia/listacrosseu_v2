from contextlib import nullcontext
from copy import deepcopy
from datetime import timedelta
from urllib.error import HTTPError, URLError
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.models import (
    Business,
    BusinessAdditionalLanguagePolicy,
    BusinessClaimRequest,
    BusinessTranslation,
    BusinessTranslationCreditAccount,
    BusinessTranslationCreditReservation,
    BusinessTranslationRefresh,
    Country,
    Category,
)
from listings.services.business_translation import (
    PUBLIC_TARGETS, apply_overlay, digest, enqueue, extract_source, process_one,
    reconcile_translation_job, saved_snapshot,
    sync_micro_site_translations_after_save,
)
from listings.services.translation_refresh import reserve_refresh, refresh_usage
from listings.services.translation_provider_budget import BudgetError


@override_settings(
    STAGING_NOINDEX=True,
    MICROSITE_TRANSLATION_GENERATION_ENABLED=True,
    MICROSITE_TRANSLATION_WORKER_ENABLED=True,
    MICROSITE_TRANSLATION_CREDITS_ENABLED=False,
)
class PerFieldTranslationGenerationTests(TestCase):
    def setUp(self):
        throttle = patch(
            "listings.api.business_translations.TranslationMutationThrottle.allow_request",
            return_value=True,
        )
        throttle.start()
        self.addCleanup(throttle.stop)
        self.owner = get_user_model().objects.create_user("field-translation-owner")
        self.source = {
            "name": "Translation Fixture",
            "source_content_language": "en",
            "business_type": "Furniture removals",
            "description": "We move homes safely across the region.",
            "about_rich": "<p>We move <strong>homes</strong> safely across the region.</p>",
            "section_1_title": "About our team",
            "section_2_title": "What we do",
            "description_2": "Careful local and international removals.",
            "section_3_title": "Why choose us",
            "description_3": "Experienced, careful and responsive.",
            "services": [
                {"id": "packing", "name": "Packing", "description": "Careful packing service."},
            ],
            "why_choose_items": [
                {"id": "careful", "title": "Careful work", "description": "We protect every item."},
            ],
            "faq_items": [
                {"id": "coverage", "question": "Where do you work?", "answer": "Across Belgium."},
            ],
        }
        self.business = Business.objects.create(
            name=self.source["name"],
            country=Country.objects.create(name="Belgium"),
            tier="claimed",
            is_published=True,
            premium_sidebar={
                "_claimed_listing": {
                    "draft": deepcopy(self.source),
                    "published": deepcopy(self.source),
                    "site_languages": {"primary": "en", "enabled": ["en", "nl"]},
                },
            },
        )
        BusinessClaimRequest.objects.create(
            listing=self.business,
            owner=self.owner,
            name="Owner",
            email="owner@example.invalid",
            business_name=self.business.name,
            business_address="Test address",
            business_post_code="1000",
            status="verified",
        )
        self.client = APIClient()
        self.client.force_authenticate(self.owner)
        self.url = f"/api/dashboard/businesses/{self.business.pk}/content-translations/"

    def _review(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def _fields(self, review, language="nl"):
        return {
            field["key"]: field
            for row in review["languages"]
            if row["language"] == language
            for field in row["fields"]
        }

    def _post(self, action, review, keys, operation=None):
        return self.client.post(
            self.url,
            {
                "action": action,
                "language": "nl",
                "field_keys": keys,
                "operation_id": str(operation or uuid4()),
                "revision": review["revision"],
            },
            format="json",
        )

    def _run_worker(self, provider):
        with (
            patch(
                "listings.services.translation_provider_budget.platform_budget",
                side_effect=lambda: nullcontext(),
            ),
            patch(
                "listings.services.business_translation.generate_website_translation",
                side_effect=provider,
            ) as mocked,
        ):
            self.assertTrue(process_one(self.business.pk, v1_only=True))
        return mocked

    def _run_worker_until_complete(self, provider):
        with (
            patch(
                "listings.services.translation_provider_budget.platform_budget",
                side_effect=lambda: nullcontext(),
            ),
            patch(
                "listings.services.business_translation.generate_website_translation",
                side_effect=provider,
            ) as mocked,
        ):
            for _ in range(120):
                job = BusinessTranslation.objects.get(business=self.business)
                row = job.state.get('channels', {}).get('draft', {})
                if job.status == 'done' and row.get('status') == 'done':
                    break
                self.assertTrue(process_one(self.business.pk, v1_only=True))
            else:
                self.fail('The selected-language translation did not finish within the worker batch limit.')
        return mocked

    def test_completed_partial_batch_is_incomplete_until_required_fields_are_ready(self):
        about_key = '["about","body"]'
        video_body_key = '["videos","items","optional-clip","body"]'
        blank_source_key = '["faq","items","blank-source","answer"]'
        snapshot = deepcopy(self.source)
        snapshot['faq_items'] = [{'id': 'blank-source', 'question': 'Empty answer?', 'answer': '   '}]
        snapshot['microsite_videos'] = [{
            'id': 'optional-clip', 'title': 'A video title', 'description': 'Optional video details.',
        }]
        self.business.premium_sidebar['_claimed_listing'].update({
            'draft': deepcopy(snapshot), 'published': deepcopy(snapshot),
            'site_languages': {'primary': 'en', 'enabled': ['en', 'pt'], 'locked': True},
        })
        self.business.save(update_fields=['premium_sidebar'])
        source = extract_source(snapshot, 'en')
        self.assertNotIn(blank_source_key, source['fields'])
        cells = {
            key: {
                'value': f'Tradução portuguesa {index}',
                'source': digest(value), 'source_language': 'en', 'status': 'generated',
            }
            for index, (key, value) in enumerate(source['fields'].items(), start=1)
        }
        cells[about_key].update(value='', status='missing')
        cells[video_body_key].update(value='', status='missing')
        BusinessTranslation.objects.create(
            business=self.business, status='done', state={'channels': {
                channel: {
                    **source, 'status': 'done', 'active_targets': ['pt'],
                    # The batch completed without covering remaining fields.
                    'active_field_scope': [], 'targets': {'pt': deepcopy(cells)},
                }
                for channel in ('draft', 'published')
            }},
        )

        owner_review = self._review()
        self.assertEqual(owner_review['status'], 'needs_update')
        self.assertNotIn('pt', owner_review['site_languages']['ready'])
        owner_fields = self._fields(owner_review, 'pt')
        self.assertEqual(owner_fields[about_key]['status'], 'missing')
        self.assertEqual(owner_fields[video_body_key]['status'], 'missing')

        public_url = f'/api/listings/businesses/{self.business.slug}/?lang=pt&include_localized_paths=1'
        public_response = self.client.get(public_url)
        self.assertEqual(public_response.status_code, 200)
        self.assertNotIn('pt', public_response.data['site_languages']['ready'])
        self.assertNotIn('pt', public_response.data['localized_paths'])
        self.assertEqual(public_response.data['content_translation']['language'], 'en')
        self.assertEqual(public_response.data['content_translation']['status'], 'needs_update')

        # Once the required source field is complete, the remaining optional
        # video description does not block the draft or published language.
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        for channel in ('draft', 'published'):
            state['channels'][channel]['targets']['pt'][about_key].update(
                value='Uma equipa de mudanças cuidadosa.', status='generated',
            )
        job.state = state
        job.save(update_fields=['state', 'updated_at'])
        owner_review = self._review()
        self.assertIn('pt', owner_review['site_languages']['ready'])
        public_response = self.client.get(public_url)
        self.assertIn('pt', public_response.data['site_languages']['ready'])
        self.assertIn('pt', public_response.data['localized_paths'])
        self.assertEqual(public_response.data['content_translation']['language'], 'pt')

    def test_generate_publish_and_public_language_switch_use_the_same_readiness(self):
        category = Category.objects.create(name='Synthetic Services', is_public=True)
        snapshot = deepcopy(self.source)
        snapshot['category_id'] = category.pk
        snapshot['faq_items'] = [
            {'id': f'bulk-{index}', 'question': f'Question {index}: describe the service details.',
             'answer': f'Answer {index}: our synthetic team provides detailed support across Europe.'}
            for index in range(60)
        ]
        self.business.category = category
        self.business.premium_sidebar['_claimed_listing'].update({
            'draft': deepcopy(snapshot), 'published': deepcopy(snapshot),
            'site_languages': {'primary': 'en', 'enabled': ['en', 'pt'], 'locked': True},
        })
        self.business.save(update_fields=['category', 'premium_sidebar'])
        source_fields = extract_source(snapshot, 'en')['fields']
        self.assertGreater(len(source_fields), 100)
        manually_edited_key = next(
            key for key in source_fields
            if 'bulk-0' in key and key.endswith(',"body"]')
        )
        enqueue(
            self.business, channel='draft', targets=('pt',), target_scope=('pt',),
            owner_targets={'pt': {manually_edited_key: 'Resposta editada pelo proprietário.'}},
            charge_credits=False, queue_work=False,
        )
        review = self._review()
        generation = self.client.post(self.url, {
            'action': 'generate_missing', 'language': 'pt',
            'operation_id': str(uuid4()), 'revision': review['revision'],
        }, format='json')
        self.assertEqual(generation.status_code, 200, generation.data)
        worker = self._run_worker_until_complete(lambda payload: {
            key: f'PT: {value}' for key, value in payload['fields'].items()
        })
        attempted_keys = {
            key for call in worker.call_args_list for key in call.args[0]['fields']
        }
        self.assertEqual(attempted_keys, set(source_fields) - {manually_edited_key})
        self.assertGreater(worker.call_count, 1)
        generated = self._review()
        self.assertEqual(generated['status'], 'done')
        self.assertIn('pt', generated['site_languages']['ready'])
        self.assertEqual(self._fields(generated, 'pt')[manually_edited_key]['value'],
                         'Resposta editada pelo proprietário.')

        publish = self.client.post(
            f'/api/dashboard/businesses/{self.business.pk}/claimed-listing/publish/'
        )
        self.assertEqual(publish.status_code, 200, publish.data)
        portuguese = self.client.get(
            f'/api/listings/businesses/{self.business.slug}/?lang=pt&include_localized_paths=1'
        )
        self.assertEqual(portuguese.status_code, 200)
        self.assertIn('pt', portuguese.data['site_languages']['ready'])
        self.assertIn('pt', portuguese.data['localized_paths'])
        self.assertEqual(portuguese.data['content_translation']['language'], 'pt')
        self.assertTrue(portuguese.data['business_type'].startswith('PT:'))

        english = self.client.get(
            f'/api/listings/businesses/{self.business.slug}/?lang=en&include_localized_paths=1'
        )
        self.assertEqual(english.status_code, 200)
        self.assertEqual(english.data['content_translation']['language'], 'en')
        self.assertEqual(english.data['business_type'], self.source['business_type'])

    def test_bulk_generation_covers_supported_fields_and_keeps_results_private(self):
        review = self._review()
        fields = self._fields(review)
        expected = {
            '["business","type"]',
            '["about","body"]',
            '["about","rich"]',
            '["about","title"]',
            '["services","title"]',
            '["services","body"]',
            '["services","items","packing","title"]',
            '["services","items","packing","body"]',
            '["highlights","title"]',
            '["highlights","body"]',
            '["highlights","items","careful","title"]',
            '["highlights","items","careful","body"]',
            '["faq","items","coverage","title"]',
            '["faq","items","coverage","body"]',
        }
        self.assertTrue(expected <= set(fields))
        response = self._post("generate_missing", review, sorted(expected))
        self.assertEqual(response.status_code, 200, response.data)

        def provider(payload):
            translated = {}
            for key, value in payload["fields"].items():
                translated[key] = (
                    "<p><strong>NL</strong> Veilige inhoud</p><script>bad()</script>"
                    if key == '["about","rich"]'
                    else f"NL: {value}"
                )
            return translated

        mocked = self._run_worker(provider)
        self.assertEqual(set(mocked.call_args.args[0]["fields"]), expected)
        completed = self._fields(self._review())
        for key in expected:
            self.assertEqual(completed[key]["status"], "generated")
            self.assertTrue(completed[key]["value"])
        self.assertNotIn("<script", completed['["about","rich"]']["value"])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

        job = BusinessTranslation.objects.get(business=self.business)
        published = saved_snapshot(self.business, "published")
        public_result = apply_overlay(published, job.state, "nl", channel="published")
        self.assertEqual(public_result["description"], self.source["description"])
        self.assertNotIn("published", job.state.get("channels", {}))

    def test_owner_edits_are_never_bulk_generated_or_regenerated(self):
        review = self._review()
        key = '["about","body"]'
        saved = self.client.post(
            self.url,
            {
                "action": "edit",
                "language": "nl",
                "key": key,
                "value": "Handmatige vertaling",
                "revision": review["revision"],
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 200, saved.data)
        edited = self._review()
        self.assertEqual(self._fields(edited)[key]["status"], "owner-edited")
        rejected = self._post("regenerate", edited, [key])
        self.assertEqual(rejected.status_code, 409)
        self.assertEqual(self._fields(self._review())[key]["value"], "Handmatige vertaling")

    def test_video_title_protection_manual_override_and_source_change(self):
        key = '["videos","items","clip-1","title"]'
        sidebar = deepcopy(self.business.premium_sidebar)
        for channel in ('draft', 'published'):
            sidebar['_claimed_listing'][channel]['microsite_videos'] = [
                {'id': 'clip-1', 'title': 'English title'},
            ]
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=['premium_sidebar'])

        initial = self._review()
        title = self._fields(initial)[key]
        self.assertEqual(title['status'], 'original-preserved')
        self.assertEqual(title['value'], 'English title')
        self.assertTrue(title['keep_original'])

        preference = self.client.post(self.url, {
            'action': 'keep_original', 'language': 'nl', 'key': key,
            'keep_original': False, 'revision': initial['revision'],
        }, format='json')
        self.assertEqual(preference.status_code, 200, preference.data)
        opted_in = self._review()
        self.assertEqual(self._fields(opted_in)[key]['status'], 'missing')
        self.assertFalse(self._fields(opted_in)[key]['keep_original'])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)

        queued = self._post('generate_missing', opted_in, [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        queued_review = self._review()
        self.assertEqual(self._fields(queued_review)[key]['queue_status'], 'queued')
        mocked = self._run_worker(lambda payload: {key: 'Nederlandse titel'})
        self.assertEqual(set(mocked.call_args.args[0]['fields']), {key})
        generated = self._review()
        self.assertEqual(self._fields(generated)[key]['status'], 'generated')
        self.assertEqual(self._fields(generated)[key]['value'], 'Nederlandse titel')
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

        preserve = self.client.post(self.url, {
            'action': 'keep_original', 'language': 'nl', 'key': key,
            'keep_original': True, 'revision': generated['revision'],
        }, format='json')
        self.assertEqual(preserve.status_code, 200, preserve.data)
        preserved = self._review()
        self.assertEqual(self._fields(preserved)[key]['status'], 'original-preserved')
        self.assertEqual(self._fields(preserved)[key]['value'], 'English title')
        self.business.refresh_from_db()
        saved_value = self.business.businesstranslation.state['channels']['draft']['targets']['nl'][key]['value']
        self.assertEqual(saved_value, 'Nederlandse titel')

        restore_localized = self.client.post(self.url, {
            'action': 'keep_original', 'language': 'nl', 'key': key,
            'keep_original': False, 'revision': preserved['revision'],
        }, format='json')
        self.assertEqual(restore_localized.status_code, 200, restore_localized.data)
        localized_again = self._review()
        self.assertEqual(self._fields(localized_again)[key]['status'], 'generated')
        self.assertEqual(self._fields(localized_again)[key]['value'], 'Nederlandse titel')

        self.business.refresh_from_db()
        updated = deepcopy(self.business.premium_sidebar)
        updated['_claimed_listing']['draft']['microsite_videos'][0]['title'] = 'Changed source title'
        self.business.premium_sidebar = updated
        self.business.save(update_fields=['premium_sidebar'])
        self.assertEqual(self._fields(self._review())[key]['status'], 'stale')

        edit = self.client.post(self.url, {
            'action': 'edit', 'language': 'nl', 'key': key,
            'value': 'Aangepaste videotitel', 'revision': self._review()['revision'],
        }, format='json')
        self.assertEqual(edit.status_code, 200, edit.data)
        self.assertEqual(self._fields(self._review())[key]['status'], 'owner-edited')

    def test_default_protected_titles_are_excluded_from_worker_payload(self):
        key = '["videos","items","clip-2","title"]'
        about_key = '["about","body"]'
        sidebar = deepcopy(self.business.premium_sidebar)
        for channel in ('draft', 'published'):
            sidebar['_claimed_listing'][channel]['microsite_videos'] = [
                {'id': 'clip-2', 'title': 'Original title'},
            ]
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=['premium_sidebar'])

        enqueue(
            self.business, channel='draft', targets=('nl',), target_scope=('nl',),
            field_scope=[key, about_key], charge_credits=False,
        )
        provider = self._run_worker(lambda payload: {about_key: 'Vertaalde About-tekst'})
        self.assertEqual(set(provider.call_args.args[0]['fields']), {about_key})
        fields = self._fields(self._review())
        self.assertEqual(fields[key]['status'], 'original-preserved')
        self.assertEqual(fields[about_key]['status'], 'generated')

    def test_owner_and_public_readiness_share_original_preserved_field_resolution(self):
        title_key = '["videos","items","public-clip","title"]'
        snapshot = deepcopy(self.source)
        snapshot['microsite_videos'] = [{
            'id': 'public-clip',
            'title': 'Original public video title',
            'description': 'A source video description.',
        }]
        sidebar = deepcopy(self.business.premium_sidebar)
        for channel in ('draft', 'published'):
            sidebar['_claimed_listing'][channel] = deepcopy(snapshot)
        sidebar['_claimed_listing']['site_languages'] = {
            'primary': 'en', 'enabled': ['en', 'nl'], 'locked': True,
        }
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=['premium_sidebar'])

        source = extract_source(snapshot, 'en')
        cells = {
            key: {
                'value': '' if key == title_key else f'Nederlandse vertaling {index}',
                'source': digest(value),
                'source_language': 'en',
                'status': 'missing' if key == title_key else 'generated',
            }
            for index, (key, value) in enumerate(source['fields'].items(), start=1)
        }
        self.assertIn(title_key, cells)
        BusinessTranslation.objects.create(
            business=self.business,
            status='done',
            state={'channels': {
                channel: {
                    **source,
                    'status': 'done',
                    'active_targets': ['nl'],
                    'active_field_scope': [],
                    'targets': {'nl': deepcopy(cells)},
                }
                for channel in ('draft', 'published')
            }},
        )

        owner_review = self._review()
        self.assertIn('nl', owner_review['site_languages']['ready'])
        owner_title = self._fields(owner_review, 'nl')[title_key]
        self.assertEqual(owner_title['status'], 'original-preserved')
        self.assertEqual(owner_title['value'], 'Original public video title')

        public_url = f'/api/listings/businesses/{self.business.slug}/?lang=nl&include_localized_paths=1'
        public_response = self.client.get(public_url)
        self.assertEqual(public_response.status_code, 200)
        self.assertIn('nl', public_response.data['site_languages']['ready'])
        self.assertIn('nl', public_response.data['localized_paths'])
        self.assertEqual(public_response.data['business_type'], cells['["business","type"]']['value'])
        self.assertEqual(public_response.data['microsite_videos'][0]['title'], 'Original public video title')

        # Draft readiness must not publish a language whose published snapshot
        # still has a required untranslated field.
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        about_key = '["about","body"]'
        state['channels']['published']['targets']['nl'][about_key].update(
            value='', status='missing',
        )
        job.state = state
        job.save(update_fields=['state', 'updated_at'])
        owner_review = self._review()
        self.assertIn('nl', owner_review['site_languages']['ready'])
        public_response = self.client.get(public_url)
        self.assertEqual(public_response.status_code, 200)
        self.assertNotIn('nl', public_response.data['site_languages']['ready'])
        self.assertNotIn('nl', public_response.data['localized_paths'])

    def test_completed_protected_portuguese_reconciles_and_languages_are_business_scoped(self):
        video_key = '["videos","items","clip-pt","title"]'
        sidebar = deepcopy(self.business.premium_sidebar)
        for channel in ('draft', 'published'):
            sidebar['_claimed_listing'][channel]['microsite_videos'] = [
                {'id': 'clip-pt', 'title': 'Original Portuguese source title'},
            ]
        sidebar['_claimed_listing']['site_languages'] = {
            'primary': 'en', 'enabled': ['en', 'pt', 'es'], 'locked': True,
        }
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=['premium_sidebar'])

        source_fields = extract_source(saved_snapshot(self.business, 'draft'))['fields']
        enqueue(self.business, channel='draft', targets=('pt',), target_scope=('pt',),
                field_scope=list(source_fields), charge_credits=False)
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        row = state['channels']['draft']
        for key, cell in row['targets']['pt'].items():
            cell.update(
                value=source_fields[key] if key == video_key else f'PT {key}',
                source=digest(source_fields[key]), source_language='en',
                status='missing' if key == video_key else 'generated',
            )
        row['targets']['pt'][video_key].pop('keep_original', None)
        row['status'] = 'pending'
        job.state = state
        job.status = 'pending'
        job.save(update_fields=['state', 'status', 'updated_at'])

        review = self._review()
        pt_fields = self._fields(review, 'pt')
        self.assertTrue(all(field['status'] in ('generated', 'original-preserved')
                            for field in pt_fields.values()))
        self.assertEqual(pt_fields[video_key]['status'], 'original-preserved')
        spanish_key = '["business","type"]'
        with patch('listings.services.business_translation.generate_website_translation') as provider:
            spanish = self.client.post(self.url, {
                'action': 'generate_missing', 'language': 'es', 'field_keys': [spanish_key],
                'operation_id': str(uuid4()), 'revision': review['revision'],
            }, format='json')
            self.assertEqual(spanish.status_code, 200, spanish.data)
            provider.assert_not_called()

        job.refresh_from_db()
        self.assertEqual(job.state['channels']['draft']['targets']['pt']['["about","body"]']['status'],
                         'generated')
        self.assertEqual(job.state['channels']['draft']['status'], 'pending')
        self.assertEqual(job.state['channels']['draft']['active_targets'], ['es'])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

        second_owner = get_user_model().objects.create_user('second-language-owner')
        second_business = Business.objects.create(
            name='Second Translation Fixture', country=self.business.country,
            tier='claimed', is_published=True,
            premium_sidebar={'_claimed_listing': {
                'draft': deepcopy(self.source), 'published': deepcopy(self.source),
                'site_languages': {'primary': 'en', 'enabled': ['en', 'nl'], 'locked': True},
            }},
        )
        BusinessClaimRequest.objects.create(
            listing=second_business, owner=second_owner, name='Owner',
            email='second-owner@example.invalid', business_name=second_business.name,
            business_address='Test address', business_post_code='1000', status='verified',
        )
        second_client = APIClient()
        second_client.force_authenticate(second_owner)
        second_url = f'/api/dashboard/businesses/{second_business.pk}/content-translations/'
        second_review = second_client.get(second_url)
        dutch = second_client.post(second_url, {
            'action': 'generate_missing', 'language': 'nl',
            'field_keys': ['["business","type"]'], 'operation_id': str(uuid4()),
            'revision': second_review.data['revision'],
        }, format='json')
        self.assertEqual(dutch.status_code, 200, dutch.data)
        self.business.refresh_from_db()
        second_business.refresh_from_db()
        self.assertEqual(self.business.businesstranslation.state['channels']['draft']['active_targets'], ['es'])
        self.assertEqual(second_business.businesstranslation.state['channels']['draft']['active_targets'], ['nl'])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=second_business).count(), 1)

    def test_genuine_portuguese_dispatch_blocks_spanish_without_losing_worker_claim(self):
        sidebar = deepcopy(self.business.premium_sidebar)
        sidebar['_claimed_listing']['site_languages'] = {
            'primary': 'en', 'enabled': ['en', 'pt', 'es'], 'locked': True,
        }
        for channel in ('draft', 'published'):
            sidebar['_claimed_listing'][channel]['microsite_videos'] = [
                {'id': 'clip-active', 'title': 'Original active title'},
            ]
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=['premium_sidebar'])
        key = '["business","type"]'
        enqueue(self.business, channel='draft', targets=('pt',), target_scope=('pt',),
                field_scope=[key], charge_credits=False)
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        token = 'dispatching-test-token'
        state.update(token=token, active_channel='draft', active_language='pt',
                     active_field_keys=[key],
                     active_attempt={'token': token, 'phase': 'dispatching', 'field_keys': [key]})
        job.state = state
        job.status = 'running'
        job.save(update_fields=['state', 'status', 'updated_at'])

        review = self._review()
        with patch('listings.services.business_translation.generate_website_translation') as provider:
            preference = self.client.post(self.url, {
                'action': 'keep_original', 'language': 'pt',
                'key': '["videos","items","clip-active","title"]',
                'keep_original': True, 'revision': review['revision'],
            }, format='json')
            self.assertEqual(preference.status_code, 409, preference.data)
            blocked = self.client.post(self.url, {
                'action': 'generate_missing', 'language': 'es', 'field_keys': [key],
                'operation_id': str(uuid4()), 'revision': review['revision'],
            }, format='json')
            self.assertEqual(blocked.status_code, 409, blocked.data)
            provider.assert_not_called()
        job.refresh_from_db()
        self.assertEqual(job.status, 'running')
        self.assertEqual(job.state['token'], token)
        self.assertEqual(job.state['active_attempt']['phase'], 'dispatching')
        self.assertEqual(job.state['channels']['draft']['active_targets'], ['pt'])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)

    def test_original_text_preference_reconciles_queued_completion(self):
        key = '["videos","items","clip-pref","title"]'
        sidebar = deepcopy(self.business.premium_sidebar)
        for channel in ('draft', 'published'):
            sidebar['_claimed_listing'][channel]['microsite_videos'] = [
                {'id': 'clip-pref', 'title': 'Original title'},
            ]
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=['premium_sidebar'])
        review = self._review()
        unprotect = self.client.post(self.url, {
            'action': 'keep_original', 'language': 'nl', 'key': key,
            'keep_original': False, 'revision': review['revision'],
        }, format='json')
        self.assertEqual(unprotect.status_code, 200, unprotect.data)
        opted_in = self._review()
        queued = self._post('generate_missing', opted_in, [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        before = BusinessTranslationRefresh.objects.filter(business=self.business).count()
        self.assertEqual(before, 1)

        protect = self.client.post(self.url, {
            'action': 'keep_original', 'language': 'nl', 'key': key,
            'keep_original': True, 'revision': self._review()['revision'],
        }, format='json')
        self.assertEqual(protect.status_code, 200, protect.data)
        job = BusinessTranslation.objects.get(business=self.business)
        self.assertEqual(job.status, 'done')
        self.assertEqual(job.state['channels']['draft']['status'], 'done')
        self.assertEqual(self._fields(self._review())[key]['status'], 'original-preserved')
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), before)

        source_fields = extract_source(saved_snapshot(self.business, 'draft'))['fields']
        state = deepcopy(job.state)
        row = state['channels']['draft']
        title_cell = row['targets']['nl'][key]
        title_cell.update(value='', status='failed', keep_original=True)
        row['active_field_scope'] = [key]
        row['status'] = 'failed'
        job.state = state
        job.status = 'failed'
        job.save(update_fields=['state', 'status', 'updated_at'])
        self.assertTrue(reconcile_translation_job(job))
        self.assertEqual(job.state['channels']['draft']['status'], 'done')
        self.assertEqual(job.status, 'done')

        row = deepcopy(job.state['channels']['draft'])
        row['targets']['nl'][key].update(
            value='', status='failed', keep_original=False,
            source=digest(source_fields[key]),
        )
        row['active_field_scope'] = [key]
        row['status'] = 'done'
        state = deepcopy(job.state)
        state['channels']['draft'] = row
        job.state = state
        job.status = 'done'
        job.save(update_fields=['state', 'status', 'updated_at'])
        self.assertTrue(reconcile_translation_job(job))
        self.assertEqual(job.state['channels']['draft']['status'], 'failed')
        self.assertEqual(job.status, 'failed')

    def test_worker_recovers_a_pre_dispatch_crash_without_sending_twice(self):
        key = '["about","body"]'
        queued = self._post('generate_missing', self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        state.update(token='interrupted-claim', active_channel='draft', active_language='nl',
                     active_field_keys=[key], active_attempt={
                         'token': 'interrupted-claim', 'phase': 'claimed', 'field_keys': [key],
                     })
        job.state = state
        job.status = 'running'
        job.save(update_fields=['state', 'status', 'updated_at'])
        BusinessTranslation.objects.filter(pk=job.pk).update(updated_at=timezone.now() - timedelta(minutes=6))

        with patch('listings.services.business_translation.generate_website_translation') as provider:
            self.assertFalse(process_one(self.business.pk, v1_only=True))
            provider.assert_not_called()
        job.refresh_from_db()
        self.assertEqual(job.status, 'pending')
        self.assertNotIn('active_attempt', job.state)
        provider = self._run_worker(lambda payload: {key: 'Vertaalde About-tekst'})
        self.assertEqual(provider.call_count, 1)
        self.assertEqual(self._fields(self._review())[key]['status'], 'generated')

    def test_worker_does_not_replay_a_stale_post_dispatch_claim(self):
        key = '["about","body"]'
        queued = self._post('generate_missing', self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        state.update(token='interrupted-request', active_channel='draft', active_language='nl',
                     active_field_keys=[key], active_attempt={
                         'token': 'interrupted-request', 'phase': 'dispatching', 'field_keys': [key],
                     })
        job.state = state
        job.status = 'running'
        job.save(update_fields=['state', 'status', 'updated_at'])
        BusinessTranslation.objects.filter(pk=job.pk).update(updated_at=timezone.now() - timedelta(minutes=6))

        with patch('listings.services.business_translation.generate_website_translation') as provider:
            self.assertTrue(process_one(self.business.pk, v1_only=True))
            self.assertFalse(process_one(self.business.pk, v1_only=True))
            provider.assert_not_called()
        job.refresh_from_db()
        self.assertEqual(job.status, 'failed')
        self.assertEqual(job.state['channels']['draft']['target_errors']['nl'], 'WorkerInterruptedUncertain')
        self.assertEqual(self._fields(self._review())[key]['status'], 'failed')

    def test_source_change_between_claim_and_dispatch_skips_provider_call(self):
        key = '["about","body"]'
        queued = self._post('generate_missing', self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        from listings.services.business_translation import _mark_translation_dispatching

        def change_source_then_mark(job_id, token, expected_hash):
            self.business.refresh_from_db()
            sidebar = deepcopy(self.business.premium_sidebar)
            sidebar['_claimed_listing']['draft']['description'] = 'Updated source while the worker was claiming.'
            self.business.premium_sidebar = sidebar
            self.business.save(update_fields=['premium_sidebar'])
            enqueue(self.business, channel='draft', targets=('nl',), target_scope=('nl',), charge_credits=False)
            return _mark_translation_dispatching(job_id, token, expected_hash)

        with patch('listings.services.business_translation._mark_translation_dispatching', side_effect=change_source_then_mark), \
             patch('listings.services.business_translation.generate_website_translation') as provider:
            self.assertTrue(process_one(self.business.pk, v1_only=True))
            provider.assert_not_called()
        self.assertEqual(BusinessTranslation.objects.get(business=self.business).status, 'pending')
        self.assertEqual(self.business.premium_sidebar['_claimed_listing']['draft']['description'],
                         'Updated source while the worker was claiming.')

    def test_manual_owner_edit_during_batch_wins_without_a_second_worker_claim(self):
        key = '["about","body"]'
        queued = self._post('generate_missing', self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)

        def provider(payload):
            self.assertEqual(set(payload['fields']), {key})
            current = self._review()
            edited = self.client.post(self.url, {
                'action': 'edit', 'language': 'nl', 'key': key,
                'value': 'Handmatige vertaling tijdens de batch.',
                'revision': current['revision'],
            }, format='json')
            self.assertEqual(edited.status_code, 200, edited.data)
            self.assertEqual(BusinessTranslation.objects.get(business=self.business).status, 'running')
            self.assertFalse(process_one(self.business.pk, v1_only=True))
            return {key: 'Overschrijvende machinevertaling'}

        mocked = self._run_worker(provider)
        self.assertEqual(mocked.call_count, 1)
        completed = self._fields(self._review())[key]
        self.assertEqual(completed['status'], 'owner-edited')
        self.assertEqual(completed['value'], 'Handmatige vertaling tijdens de batch.')

    def test_generated_field_can_be_explicitly_regenerated_and_request_is_idempotent(self):
        key = '["about","body"]'
        first_review = self._review()
        operation = uuid4()
        first = self._post("generate_missing", first_review, [key], operation)
        duplicate = self._post("generate_missing", first_review, [key], operation)
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(duplicate.status_code, 200, duplicate.data)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)
        self._run_worker(lambda payload: {key: "Eerste vertaling"})

        generated = self._review()
        self.assertEqual(self._fields(generated)[key]["status"], "generated")
        regenerated = self._post("regenerate", generated, [key])
        self.assertEqual(regenerated.status_code, 200, regenerated.data)
        self._run_worker(lambda payload: {key: "Nieuwe vertaling"})
        completed = self._fields(self._review())[key]
        self.assertEqual(completed["status"], "generated")
        self.assertEqual(completed["value"], "Nieuwe vertaling")

    def test_individual_queue_reports_queued_then_generating_and_preserves_other_output(self):
        about_key = '["about","body"]'
        type_key = '["business","type"]'
        first = self._post("generate_missing", self._review(), [about_key])
        self.assertEqual(first.status_code, 200, first.data)
        self.assertEqual(self._fields(self._review())[about_key]["queue_status"], "queued")

        def translate_about(payload):
            self.assertEqual(set(payload["fields"]), {about_key})
            self.assertEqual(self._fields(self._review())[about_key]["queue_status"], "generating")
            return {about_key: "About translation"}

        self._run_worker(translate_about)
        about_value = self._fields(self._review())[about_key]["value"]
        self.assertEqual(self._fields(self._review())[about_key]["status"], "generated")

        second = self._post("generate_missing", self._review(), [type_key])
        self.assertEqual(second.status_code, 200, second.data)
        self.assertEqual(self._fields(self._review())[type_key]["queue_status"], "queued")

        def translate_type(payload):
            self.assertEqual(set(payload["fields"]), {type_key})
            self.assertEqual(self._fields(self._review())[type_key]["queue_status"], "generating")
            return {type_key: "Type translation"}

        self._run_worker(translate_type)
        fields = self._fields(self._review())
        self.assertEqual(fields[about_key]["value"], about_value)
        self.assertEqual(fields[type_key]["status"], "generated")
        self.assertIsNone(fields[type_key]["queue_status"])

    def test_deferred_legacy_row_does_not_block_later_v1_work(self):
        BusinessTranslation.objects.create(
            business=self.business,
            status="pending",
            state={
                "channels": {
                    "draft": {"status": "done"},
                    "published": {"status": "pending", "draft_only_deferred": True},
                }
            },
        )
        other = Business.objects.create(
            name="Second fixture",
            country=self.business.country,
            tier="claimed",
            premium_sidebar={"_claimed_listing": {
                "draft": deepcopy(self.source),
                "published": deepcopy(self.source),
                "site_languages": {"primary": "en", "enabled": ["en", "nl"]},
            }},
        )
        key = '["about","body"]'
        with transaction.atomic():
            enqueue(
                other,
                channel="draft",
                targets=("nl",),
                target_scope=("nl",),
                field_scope=[key],
                charge_credits=False,
            )

        with (
            patch("listings.services.translation_provider_budget.platform_budget", side_effect=lambda: nullcontext()),
            patch("listings.services.business_translation.generate_website_translation", return_value={key: "Nederlandse vertaling"}) as mocked,
        ):
            self.assertTrue(process_one(v1_only=True))
        self.assertEqual(mocked.call_args.args[0]["fields"], {key: self.source["description"]})
        self.assertEqual(BusinessTranslation.objects.get(business=other).state["channels"]["draft"]["status"], "done")

    def test_provider_failure_becomes_retryable_and_retry_succeeds(self):
        key = '["faq","items","coverage","body"]'
        queued = self._post("generate_missing", self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        provider = self._run_worker(lambda payload: (_ for _ in ()).throw(URLError("mock failure")))
        self.assertEqual(provider.call_count, 1)
        self.assertFalse(process_one(self.business.pk, v1_only=True))
        failed = self._review()
        cell = self._fields(failed)[key]
        self.assertEqual(cell["status"], "failed")
        self.assertTrue(cell["retryable"])

        retry = self._post("retry", failed, [key])
        self.assertEqual(retry.status_code, 200, retry.data)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)
        self._run_worker(lambda payload: {key: "In heel België."})
        completed = self._fields(self._review())[key]
        self.assertEqual(completed["status"], "generated")
        self.assertEqual(completed["value"], "In heel België.")

    def test_owner_can_explicitly_retry_a_previously_non_retryable_provider_failure(self):
        key = '["faq","items","coverage","body"]'
        missing_key = '["business","type"]'
        queued = self._post("generate_missing", self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        failed_request = self._run_worker(lambda payload: (_ for _ in ()).throw(
            HTTPError("https://provider.invalid", 400, "Bad Request", {}, None)))
        self.assertEqual(failed_request.call_count, 1)
        self.assertFalse(process_one(self.business.pk, v1_only=True))
        failed = self._review()
        self.assertEqual(self._fields(failed)[key]["status"], "failed")
        self.assertFalse(self._fields(failed)[key]["retryable"])

        retry = self._post("retry", failed, [missing_key, key])
        self.assertEqual(retry.status_code, 200, retry.data)
        succeeded = self._run_worker(lambda payload: {
            key: "In heel België.",
            missing_key: "Verhuisdiensten.",
        })
        self.assertEqual(succeeded.call_count, 1)
        self.assertEqual(set(succeeded.call_args.args[0]["fields"]), {key, missing_key})
        completed_fields = self._fields(self._review())
        completed = completed_fields[key]
        self.assertEqual(completed["status"], "generated")
        self.assertEqual(completed["value"], "In heel België.")
        self.assertEqual(completed_fields[missing_key]["status"], "generated")

    def test_cathedral_steel_failed_scope_queues_as_one_mocked_batch(self):
        snapshot = {
            "name": "Cathedral Steel",
            "source_content_language": "en",
            "business_type": "AI music project",
            "description": "Created for fun and inspired by music.",
            "microsite_videos": [
                {"id": video_id, "title": f"Video {index}", "description": f"Description {index} for the music project."}
                for index, video_id in enumerate((
                    "386e0752-e94e-4be6-b32f-b85f5034c77b",
                    "69be958c-02e2-49ba-a019-9a8dc099d7e4",
                    "60e9cfa4-99ce-4489-b8d5-349cc8d4bdb9",
                    "b61243d4-ed5e-49a1-a7e3-63faabf893c8",
                    "c652ff7f-e6a7-4eb6-8d62-aa6779853dca",
                ), start=1)
            ],
            "faq_items": [
                {"id": "legacy-c0119e0fed2e663eb4006fc07adcaf92aceab4309fac2c959e03d2925cb15233",
                 "question": "Where is the music available?", "answer": "It is available online."},
                {"id": "legacy-0e06ade4658283acd5df4362a4d4a366fbc2f4b17ac64899f81a6a72e597f811",
                 "question": "Is the project commercial?", "answer": "No, it is a personal creative project."},
            ],
        }
        self.business.name = "Cathedral Steel"
        self.business.premium_sidebar = {"_claimed_listing": {
            "draft": deepcopy(snapshot),
            "published": deepcopy(snapshot),
            "site_languages": {"primary": "en", "enabled": ["en", "pt", "es"]},
        }}
        self.business.save(update_fields=["name", "premium_sidebar"])
        source_fields = extract_source(snapshot, "en")["fields"]
        self.assertEqual(len(source_fields), 16)
        about_key = '["about","body"]'
        self.assertIn(about_key, source_fields)

        enqueue(self.business, channel="draft", targets=("pt",), target_scope=("pt",), charge_credits=False)
        job = BusinessTranslation.objects.get(business=self.business)
        state = deepcopy(job.state)
        row = state["channels"]["draft"]
        video_title_keys = sorted(
            key for key in source_fields
            if key.startswith('["videos","items",') and key.endswith(',"title"]')
        )
        failed_keys = sorted(key for key in source_fields if key != about_key and key not in video_title_keys)
        self.assertEqual(len(failed_keys), 10)
        row["targets"]["pt"] = {
            key: {
                "value": "",
                "source": digest(value),
                "source_language": "en",
                "status": "failed",
            }
            for key, value in source_fields.items()
        }
        row["targets"]["pt"][about_key] = {
            "value": "Tradução portuguesa guardada.",
            "source": digest(source_fields[about_key]),
            "source_language": "en",
            "status": "generated",
        }
        # Model a failed cell whose saved source fingerprint no longer matches.
        stale_fingerprint_key = failed_keys[-1]
        row["targets"]["pt"][stale_fingerprint_key]["source"] = "0" * 64
        row["target_errors"]["pt"] = "ProviderHTTP400"
        row["attempts_by_language"] = {"pt": 1}
        row["batches"] = 1
        row["active_targets"] = ["pt"]
        row["active_field_scope"] = failed_keys
        row["status"] = "failed"
        state["channels"]["draft"] = row
        job.state = state
        job.status = "failed"
        job.save(update_fields=["state", "status", "updated_at"])

        reserve_refresh(self.business, uuid4(), self.owner.date_joined)
        reserve_refresh(self.business, uuid4(), self.owner.date_joined)
        review = self._review()
        review_fields = self._fields(review, "pt")
        frontend_failed_keys = [
            field["key"] for field in review_fields.values()
            if field["status"] == "failed" and field["source"].strip()
        ]
        self.assertEqual(set(frontend_failed_keys), set(failed_keys))
        self.assertTrue(all(review_fields[key]["status"] == "original-preserved" for key in video_title_keys))
        self.assertTrue(all(not review_fields[key]["retryable"] for key in failed_keys))

        response = self.client.post(self.url, {
            "action": "generate_missing",
            "language": "pt",
            "field_keys": frontend_failed_keys,
            "operation_id": str(uuid4()),
            "revision": review["revision"],
        }, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        queued = BusinessTranslation.objects.get(business=self.business)
        queued_row = queued.state["channels"]["draft"]
        self.assertEqual(queued.status, "pending")
        self.assertEqual(set(queued_row["active_field_scope"]), set(failed_keys))
        self.assertEqual(queued_row["targets"]["pt"][about_key]["value"], "Tradução portuguesa guardada.")
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 3)

        provider = self._run_worker(lambda payload: {
            key: f"Campo português {index}."
            for index, key in enumerate(payload["fields"], start=1)
        })
        self.assertEqual(provider.call_count, 1)
        completed = BusinessTranslation.objects.get(business=self.business)
        completed_row = completed.state["channels"]["draft"]
        self.assertEqual(completed_row["status"], "done")
        self.assertEqual(completed_row["targets"]["pt"][about_key]["value"], "Tradução portuguesa guardada.")
        self.assertTrue(all(completed_row["targets"]["pt"][key]["status"] == "generated" for key in failed_keys))
        completed_review_fields = self._fields(self._review(), "pt")
        self.assertTrue(all(completed_review_fields[key]["status"] == "original-preserved" for key in video_title_keys))

    def test_ineligible_batch_response_identifies_rejected_field_and_reason(self):
        missing_key = '["business","type"]'
        failed_key = '["faq","items","coverage","body"]'
        completed = self._post("generate_missing", self._review(), [failed_key])
        self.assertEqual(completed.status_code, 200, completed.data)
        self._run_worker(lambda _payload: {failed_key: "België-brede service."})
        review = self._review()
        rejected = self.client.post(self.url, {
            "action": "generate_missing",
            "language": "nl",
            "field_keys": [missing_key, failed_key],
            "operation_id": str(uuid4()),
            "revision": review["revision"],
        }, format="json")
        self.assertEqual(rejected.status_code, 409)
        self.assertEqual(rejected.data["ineligible_fields"], [{
            "key": failed_key, "status": "generated", "reason": "status_not_eligible",
        }])

    def test_provider_http_error_log_includes_sanitized_message_code_and_request_id(self):
        key = '["business","type"]'
        queued = self._post("generate_missing", self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        provider_error = HTTPError("https://provider.invalid", 400, "Bad Request", {}, None)
        provider_error.provider_error_code = "invalid_json_schema"
        provider_error.diagnostic_code = "invalid_json_schema"
        provider_error.diagnostic_message = "Invalid response schema; bearer sk-secret-token-123456 is redacted"
        provider_error.provider_request_id = "req_mocked_400"
        with self.assertLogs("listings.services.business_translation", level="WARNING") as captured:
            self._run_worker(lambda _payload: (_ for _ in ()).throw(provider_error))
        log = "\n".join(captured.output)
        self.assertIn("provider_code=invalid_json_schema", log)
        self.assertIn("request_id=req_mocked_400", log)
        self.assertIn("Invalid response schema", log)
        self.assertNotIn("sk-secret-token-123456", log)

    def test_uncertain_provider_failure_refunds_refresh_and_keeps_operation_idempotent(self):
        key = '["business","type"]'
        operation = uuid4()
        queued = self._post("generate_missing", self._review(), [key], operation)
        self.assertEqual(queued.status_code, 200, queued.data)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

        self._run_worker(lambda payload: (_ for _ in ()).throw(URLError("mock connection reset")))

        job = BusinessTranslation.objects.get(business=self.business)
        row = job.state["channels"]["draft"]
        self.assertEqual(row["status"], "failed")
        self.assertEqual(row["target_errors"]["nl"], "ProviderNetworkError")
        self.assertNotIn("refresh_operation_key", row)
        self.assertIn(str(operation), row["operation_keys"])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)

        duplicate = self._post("generate_missing", self._review(), [key], operation)
        self.assertEqual(duplicate.status_code, 200, duplicate.data)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)

    def test_budget_rejection_refunds_refresh_without_calling_provider(self):
        key = '["business","type"]'
        queued = self._post("generate_missing", self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

        with (
            patch("listings.services.translation_provider_budget.platform_budget", side_effect=BudgetError("mock budget stop")),
            patch("listings.services.business_translation.generate_website_translation") as provider,
        ):
            self.assertTrue(process_one(self.business.pk, v1_only=True))
        provider.assert_not_called()
        job = BusinessTranslation.objects.get(business=self.business)
        row = job.state["channels"]["draft"]
        self.assertEqual(row["status"], "held")
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)
        self.assertEqual(len(row["released_refresh_operations"]), 1)

    def test_paid_batch_translation_settles_reservation_after_one_complete_response(self):
        self.business.tier = "premium"
        self.business.save(update_fields=["tier"])
        keys = ['["business","type"]', '["about","body"]']
        with override_settings(MICROSITE_TRANSLATION_CREDITS_ENABLED=True):
            queued = self._post("generate_missing", self._review(), keys)
            self.assertEqual(queued.status_code, 200, queued.data)
            account = BusinessTranslationCreditAccount.objects.get(business=self.business)
            reservation = BusinessTranslationCreditReservation.objects.get(business=self.business)
            reserved = reservation.credits
            self.assertGreater(reserved, 0)

            calls = []

            def translate_batch(payload):
                calls.append(payload)
                return {
                    keys[0]: "Vertaling van het bedrijf",
                    keys[1]: "Vertaling van de beschrijving",
                }

            self._run_worker(translate_batch)

            account.refresh_from_db()
            reservation.refresh_from_db()
            self.assertEqual(len(calls), 1)
            self.assertEqual(set(calls[0]["fields"]), set(keys))
            self.assertEqual(account.reserved, 0)
            self.assertEqual(self._fields(self._review())[keys[0]]["status"], "generated")
            self.assertEqual(self._fields(self._review())[keys[1]]["status"], "generated")
            expected = (sum(len(self.source["business_type" if key == keys[0] else "description"]) for key in keys) + 99) // 100
            self.assertEqual(account.consumed, expected)
            self.assertEqual(reservation.settled_credits, expected)
            self.assertEqual(reservation.status, "settled")

    def test_paid_failed_translation_releases_customer_credit_reservation(self):
        self.business.tier = "premium"
        self.business.save(update_fields=["tier"])
        key = '["business","type"]'
        with override_settings(MICROSITE_TRANSLATION_CREDITS_ENABLED=True):
            queued = self._post("generate_missing", self._review(), [key])
            self.assertEqual(queued.status_code, 200, queued.data)
            account = BusinessTranslationCreditAccount.objects.get(business=self.business)
            reservation = BusinessTranslationCreditReservation.objects.get(business=self.business)
            self.assertGreater(account.reserved, 0)

            provider = self._run_worker(lambda payload: (_ for _ in ()).throw(URLError("mock provider failure")))
            self.assertEqual(provider.call_count, 1)

            account.refresh_from_db()
            reservation.refresh_from_db()
            self.assertEqual(account.reserved, 0)
            self.assertEqual(account.consumed, 0)
            self.assertEqual(reservation.settled_credits, 0)
            self.assertEqual(reservation.status, "released")

            retry = self._post("retry", self._review(), [key])
            self.assertEqual(retry.status_code, 200, retry.data)
            account.refresh_from_db()
            self.assertGreater(account.reserved, 0)
            self._run_worker(lambda payload: {key: "Vertaling van het bedrijf"})
            account.refresh_from_db()
            recovered = BusinessTranslationCreditReservation.objects.filter(
                business=self.business,
            ).order_by("-pk").first()
            self.assertEqual(account.reserved, 0)
            self.assertGreater(account.consumed, 0)
            self.assertEqual(recovered.status, "settled")

    def test_source_change_marks_generated_field_stale_and_targeted_refresh_updates_it(self):
        key = '["about","body"]'
        queued = self._post("generate_missing", self._review(), [key])
        self.assertEqual(queued.status_code, 200, queued.data)
        self._run_worker(lambda payload: {key: "Eerste vertaling"})

        sidebar = deepcopy(self.business.premium_sidebar)
        sidebar["_claimed_listing"]["draft"]["description"] = "Updated source description."
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        stale = self._review()
        stale_field = self._fields(stale)[key]
        self.assertEqual(stale_field["status"], "stale")
        self.assertEqual(stale_field["value"], "Eerste vertaling")

        refreshed = self._post("translate", stale, [key])
        self.assertEqual(refreshed.status_code, 200, refreshed.data)
        self._run_worker(lambda payload: {key: "Bijgewerkte vertaling"})
        completed = self._fields(self._review())[key]
        self.assertEqual(completed["status"], "generated")
        self.assertEqual(completed["value"], "Bijgewerkte vertaling")

    def test_free_microsite_language_and_monthly_refresh_limits_are_enforced(self):
        review = self._review()
        enabled = self.client.post(
            self.url,
            {"action": "enable", "language": "pt", "revision": review["revision"]},
            format="json",
        )
        self.assertEqual(enabled.status_code, 200, enabled.data)
        current = self._review()
        rejected_language = self.client.post(
            self.url,
            {"action": "enable", "language": "fr", "revision": current["revision"]},
            format="json",
        )
        self.assertEqual(rejected_language.status_code, 400, rejected_language.data)

        for _ in range(5):
            reserve_refresh(self.business, str(uuid4()), self.owner.date_joined)
        exhausted = self._post(
            "generate_missing",
            self._review(),
            ['["about","body"]'],
        )
        self.assertEqual(exhausted.status_code, 429, exhausted.data)

    def test_automatic_draft_update_queues_only_changed_fields_and_preserves_owner_edits(self):
        about_key = '["about","body"]'
        changed_key = '["services","items","packing","body"]'
        enqueue(
            self.business, channel="draft", targets=("nl",),
            owner_targets={"nl": {about_key: "Handmatig bewaarde vertaling."}},
            charge_credits=False, queue_work=False,
        )
        previous = saved_snapshot(self.business, "draft")
        listing = deepcopy(self.business.premium_sidebar)
        listing["_claimed_listing"]["draft"]["services"][0]["description"] = "Careful packing and moving service."
        self.business.premium_sidebar = listing
        self.business.save(update_fields=["premium_sidebar"])
        current = saved_snapshot(self.business, "draft")

        with override_settings(MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True), patch(
            "listings.services.ai_suggestions.suggestions_are_available", return_value=True,
        ):
            result = sync_micro_site_translations_after_save(
                self.business, previous, current, registered_at=self.owner.date_joined,
            )

        self.assertTrue(result["queued"])
        self.assertEqual(result["field_keys"], [changed_key])
        job = BusinessTranslation.objects.get(business=self.business)
        row = job.state["channels"]["draft"]
        self.assertEqual(row["status"], "pending")
        self.assertEqual(row["active_targets"], ["nl"])
        self.assertEqual(row["active_field_scope"], [changed_key])
        self.assertEqual(row["targets"]["nl"][about_key]["value"], "Handmatig bewaarde vertaling.")
        self.assertEqual(row["targets"]["nl"][about_key]["status"], "owner-edited")
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

        provider = self._run_worker(lambda payload: {key: "Zorgvuldige inpakservice." for key in payload["fields"]})
        self.assertEqual(provider.call_count, 1)
        sent = provider.call_args.args[0]["fields"]
        self.assertEqual(list(sent), [changed_key])
        completed = BusinessTranslation.objects.get(business=self.business).state["channels"]["draft"]
        self.assertEqual(completed["targets"]["nl"][about_key]["value"], "Handmatig bewaarde vertaling.")
        self.assertEqual(completed["targets"]["nl"][changed_key]["status"], "generated")

    def test_automatic_update_with_exhausted_refresh_allowance_reconciles_without_queuing(self):
        for _ in range(5):
            reserve_refresh(self.business, str(uuid4()), self.owner.date_joined)
        previous = saved_snapshot(self.business, "draft")
        listing = deepcopy(self.business.premium_sidebar)
        listing["_claimed_listing"]["draft"]["description_2"] = "We provide careful removals throughout Europe."
        self.business.premium_sidebar = listing
        self.business.save(update_fields=["premium_sidebar"])
        current = saved_snapshot(self.business, "draft")

        with override_settings(MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True), patch(
            "listings.services.ai_suggestions.suggestions_are_available", return_value=True,
        ):
            result = sync_micro_site_translations_after_save(
                self.business, previous, current, registered_at=self.owner.date_joined,
            )

        self.assertFalse(result["queued"])
        self.assertEqual(result["reason"], "refresh_allowance_exhausted")
        self.assertEqual(result["field_keys"], ['["services","body"]'])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 5)
        job = BusinessTranslation.objects.get(business=self.business)
        row = job.state["channels"]["draft"]
        self.assertEqual(row["hash"], extract_source(current)["hash"])
        self.assertEqual(row["status"], "done")
        self.assertEqual(row["active_field_scope"], [])

    def test_automatic_update_reports_disabled_worker_without_leaving_queued_job(self):
        previous = saved_snapshot(self.business, "draft")
        listing = deepcopy(self.business.premium_sidebar)
        listing["_claimed_listing"]["draft"]["description_2"] = "A changed source description."
        self.business.premium_sidebar = listing
        self.business.save(update_fields=["premium_sidebar"])
        current = saved_snapshot(self.business, "draft")

        with override_settings(MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=False):
            result = sync_micro_site_translations_after_save(
                self.business, previous, current, registered_at=self.owner.date_joined,
            )

        self.assertFalse(result["queued"])
        self.assertEqual(result["reason"], "automatic_worker_disabled")
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 0)
        job = BusinessTranslation.objects.get(business=self.business)
        row = job.state["channels"]["draft"]
        self.assertEqual(row["hash"], extract_source(current)["hash"])
        self.assertEqual(row["status"], "done")
        self.assertEqual(row["active_field_scope"], [])

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        MICROSITE_TRANSLATION_LOCAL_QA_UNLIMITED=True,
    )
    def test_legacy_local_qa_flags_cannot_bypass_monthly_refresh_limit(self):
        for _ in range(5):
            reserve_refresh(self.business, str(uuid4()), self.owner.date_joined)
        review = self._review()
        self.assertEqual(review["refresh_quota"]["remaining"], 0)
        response = self._post("generate_missing", review, ['["about","body"]'])
        self.assertEqual(response.status_code, 429, response.data)
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 5)

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        MICROSITE_TRANSLATION_LOCAL_QA_UNLIMITED=True,
    )
    def test_legacy_local_qa_flags_cannot_bypass_language_slots_or_cooldown(self):
        review = self._review()
        self.assertEqual(review["site_languages"]["limit"], 3)
        enabled = self.client.post(self.url, {
            "action": "enable", "language": "pt", "revision": review["revision"],
        }, format="json")
        self.assertEqual(enabled.status_code, 200, enabled.data)
        current = self._review()
        rejected = self.client.post(self.url, {
            "action": "enable", "language": "fr", "revision": current["revision"],
        }, format="json")
        self.assertEqual(rejected.status_code, 400, rejected.data)

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        MICROSITE_TRANSLATION_LOCAL_QA_UNLIMITED=True,
        MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True,
    )
    def test_legacy_local_qa_flags_cannot_bypass_refresh_allowance_on_saved_content(self):
        for _ in range(5):
            reserve_refresh(self.business, str(uuid4()), self.owner.date_joined)
        previous = saved_snapshot(self.business, "draft")
        current_data = deepcopy(self.business.premium_sidebar)
        current_data["_claimed_listing"]["draft"]["description_2"] = "Updated owner content."
        self.business.premium_sidebar = current_data
        self.business.save(update_fields=["premium_sidebar"])
        current = saved_snapshot(self.business, "draft")
        with patch("listings.services.ai_suggestions.suggestions_are_available", return_value=True):
            result = sync_micro_site_translations_after_save(
                self.business, previous, current, registered_at=self.owner.date_joined,
            )
        self.assertFalse(result["queued"])
        self.assertEqual(result["reason"], "refresh_allowance_exhausted")
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 5)

    def test_owner_draft_save_queues_changed_copy_through_the_existing_workflow(self):
        previous = extract_source(saved_snapshot(self.business, "draft"))["fields"]
        with override_settings(MICROSITE_TRANSLATION_AUTOMATIC_WORKER_ENABLED=True), patch(
            "listings.services.ai_suggestions.suggestions_are_available", return_value=True,
        ):
            response = self.client.put(
                f"/api/dashboard/businesses/{self.business.pk}/claimed-listing/draft/",
                {"description_2": "New owner-authored service content."},
                format="json",
            )

        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["translation_update"]["queued"])
        self.assertEqual(response.data["translation_update"]["reason"], "queued")
        self.business.refresh_from_db()
        job = BusinessTranslation.objects.get(business=self.business)
        row = job.state["channels"]["draft"]
        current = extract_source(saved_snapshot(self.business, "draft"))["fields"]
        expected_changed = [key for key, value in current.items() if previous.get(key) != value]
        self.assertEqual(row["active_targets"], ["nl"])
        self.assertEqual(row["active_field_scope"], expected_changed)
        self.assertEqual(row["active_field_scope"], response.data["translation_update"]["field_keys"])
        self.assertEqual(BusinessTranslationRefresh.objects.filter(business=self.business).count(), 1)

