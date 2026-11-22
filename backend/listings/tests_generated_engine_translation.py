from copy import deepcopy
import json
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings

from listings.models import Business, GeneratedWebsiteDraft
from listings import tests_generated_engine_drafts as draft_tests
from listings.services.generated_engine_business import normalized_hours
from listings.services.generated_engine_translation import text_fields
from listings.services.ai_suggestions import generate_website_translation


@override_settings(DEBUG=True, GENERATED_ENGINE_DRAFTS_ENABLED=True)
class TranslationTests(TestCase):
    get_draft = draft_tests.BusinessWebsiteDraftTests.get_draft
    save = draft_tests.BusinessWebsiteDraftTests.save

    def setUp(self):
        draft_tests.BusinessWebsiteDraftTests.setUp(self)
        cache.clear()
        self.addCleanup(cache.clear)
        self.document = self.get_draft()['document']
        self.document['languages'] = {'primary': 'en', 'enabled': ['en', 'nl', 'pt', 'fr']}
        self.document['localized']['en']['hero']['body'] = 'We help local businesses describe their services.'
        self.document['localized']['en']['about']['body'] = 'The full owner supplied About paragraph.'
        self.document['localized']['en']['services']['items'] = {f'service-{i}': {'title': f'Service {i}', 'body': f'Full description {i}'} for i in range(6)}
        self.document['localized']['en']['faq']['items'] = {f'faq-{i}': {'title': f'Question {i}?', 'body': f'Answer {i}'} for i in range(6)}
        self.document['shared']['offers'] = {f'service-{i}': {'price': None, 'currency': 'EUR'} for i in range(6)}
        for section in self.document['sections']:
            if section['type'] in ('services', 'faq'):
                section['itemIds'] = list(self.document['localized']['en'][section['id']]['items'])
                section['enabled'] = True
        self.document['seo'] = {'en': {'title': 'Owner SEO title', 'description': 'Owner SEO description'}}
        self.document['localized']['nl'] = {'services': {'items': {'service-0': {'title': 'Eigen titel', 'body': ''}}}}
        self.assertEqual(self.save(self.document).status_code, 200)

    def translate(self, lang='nl', revision=None):
        return self.client.post(self.url+'translate/', {'language': lang}, format='json', HTTP_IF_MATCH=revision or self.get_draft()['revision'])

    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.services.ai_suggestions.generate_website_translation')
    def test_four_languages_independent_persisted_and_owner_text_untouched(self, generate, available):
        before = deepcopy(self.document['localized']['en'])
        generate.side_effect = lambda ctx: {key: f"{ctx['language']} {value}" for key, value in ctx['fields'].items()}
        for language in ('nl', 'pt', 'fr'):
            response = self.translate(language)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['remaining'], 0)
        saved = self.get_draft()['document']
        self.assertEqual(saved['localized']['en'], before)
        self.assertEqual(saved['localized']['nl']['services']['items']['service-0']['title'], 'Eigen titel')
        for language in ('nl', 'pt', 'fr'):
            self.assertEqual(saved['localized'][language]['services']['items']['service-5']['body'], language+' Full description 5')
            self.assertEqual(saved['localized'][language]['faq']['items']['faq-5']['body'], language+' Answer 5')
            self.assertEqual(saved['seo'][language]['description'], language+' Owner SEO description')
        count = generate.call_count
        self.assertEqual(self.translate().status_code, 200)
        self.assertEqual(generate.call_count, count)
        saved['localized']['nl']['services']['items']['service-1']['body'] = 'Owner revised Dutch description'
        self.assertEqual(self.save(saved).status_code, 200)
        self.assertEqual(self.translate().status_code, 200)
        self.assertEqual(self.get_draft()['document']['localized']['nl']['services']['items']['service-1']['body'], 'Owner revised Dutch description')
        self.assertEqual(GeneratedWebsiteDraft.objects.count(), 1)
        self.business.refresh_from_db()
        self.assertFalse(self.business.is_published)
        self.assertNotIn(self.owner.email, json.dumps(generate.call_args.args[0]))

    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.services.ai_suggestions.generate_website_translation')
    def test_provider_failure_stale_revision_source_and_foreign_owner_do_not_write(self, generate, available):
        before = self.get_draft()
        self.assertEqual(self.translate('en').status_code, 400)
        self.assertEqual(self.translate('de').status_code, 400)
        self.assertEqual(self.translate(revision='stale').status_code, 400)
        self.assertEqual(self.client.post(self.other_url+'translate/', {'language': 'nl'}, format='json').status_code, 404)
        # The other business is owned by another account; ownership check is 404.
        generate.side_effect = RuntimeError('private provider response')
        response = self.translate()
        self.assertEqual(response.status_code, 503)
        self.assertNotIn('private provider response', str(response.data))
        self.assertEqual(self.get_draft()['document'], before['document'])

    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.services.ai_suggestions.generate_website_translation')
    def test_concurrent_owner_save_wins(self, generate, available):
        def provider(ctx):
            record = GeneratedWebsiteDraft.objects.get(business=self.business)
            record.document['localized']['en']['about']['body'] = 'Concurrent owner edit'
            record.save(update_fields=['document'])
            return {key: 'Translated '+value for key, value in ctx['fields'].items()}
        generate.side_effect = provider
        self.assertEqual(self.translate().status_code, 409)
        self.assertEqual(self.get_draft()['document']['localized']['en']['about']['body'], 'Concurrent owner edit')
        self.assertEqual(self.get_draft()['document']['localized']['nl'], self.document['localized']['nl'])

    @override_settings(GENERATED_AI_BUSINESS_LIMIT=0)
    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.services.ai_suggestions.generate_website_translation')
    def test_rate_limit_precedes_provider(self, generate, available):
        self.assertEqual(self.translate().status_code, 429)
        generate.assert_not_called()

    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.services.ai_suggestions.generate_website_translation')
    def test_regional_requests_generate_persist_and_return_canonical_keys(self, generate, available):
        source = deepcopy(self.document['localized']['en'])
        generate.side_effect = lambda ctx: {key: ctx['language']+' translated '+value for key,value in ctx['fields'].items()}
        for requested, canonical in [('nl-NL','nl'), ('pt-PT','pt'), ('fr-FR','fr')]:
            before = deepcopy(self.get_draft()['document']['localized'])
            response = self.translate(requested)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(generate.call_args.args[0]['language'], canonical)
            self.assertEqual(response.data['language'], canonical)
            saved = self.get_draft()['document']
            self.assertNotIn(requested, saved['localized'])
            self.assertEqual(saved['localized']['en'], source)
            for lang, content in before.items():
                if lang != canonical: self.assertEqual(saved['localized'][lang], content)
            for key in ('hero','about'):
                self.assertTrue(saved['localized'][canonical][key]['body'].startswith(canonical+' translated '))
            for key, item in [('services','service-5'),('faq','faq-5')]:
                self.assertTrue(saved['localized'][canonical][key]['items'][item]['body'].startswith(canonical+' translated '))
        french = deepcopy(self.get_draft()['document']['localized']['fr'])
        self.assertEqual(self.translate('NL_nl').status_code, 200)
        self.assertEqual(self.get_draft()['document']['localized']['fr'], french)
        self.assertEqual(self.translate('en-US').status_code, 400)
        self.assertEqual(self.translate('zz-ZZ').status_code, 400)

    def test_old_single_language_and_two_language_drafts_roundtrip(self):
        doc = self.document
        doc.pop('seo')
        for enabled in (['en'], ['en', 'pt']):
            doc['languages'] = {'primary': 'en', 'enabled': enabled}
            self.assertEqual(self.save(doc).status_code, 200)
            self.assertEqual(self.get_draft()['document'], doc)
        Business.objects.filter(pk=self.business.pk).update(spoken_languages=['nl','fr'])
        self.assertEqual(self.get_draft()['document']['languages']['enabled'], ['en','pt'])

    def test_day_normalization_preserves_closed_and_split_rows(self):
        rows = normalized_hours([{'day':'Maandag','hours':'09:00-17:00'}, {'day':'Terça-feira','hours':'Fechado'}, {'day':'Mercredi','hours':'09:00-12:00 / 14:00-18:00'}])
        self.assertEqual([row['day'] for row in rows], [0,1,2])
        self.assertTrue(rows[1]['closed'])
        self.assertNotIn('label', rows[0])
        self.assertEqual(rows[2]['note'], '09:00-12:00 / 14:00-18:00')


class TranslationProviderTests(TestCase):
    @patch('listings.services.ai_suggestions._get_api_config', return_value=('fixture', 'https://provider.example', 'fixture-model'))
    @patch('listings.services.ai_suggestions._request_completion')
    def test_strict_keys_nonempty_and_provider_reuse(self, request, config):
        context = {'language':'nl', 'source_language':'en', 'fields':{'service.body':'Owner description'}}
        for invalid in ({}, {'service.body':''}, {'wrong':'Unexpected'}):
            request.return_value = ({}, json.dumps({'translations':invalid}))
            with self.assertRaises(RuntimeError): generate_website_translation(context)
        request.return_value = ({}, json.dumps({'translations':{'service.body':'Beschrijving'}}))
        self.assertEqual(generate_website_translation(context), {'service.body':'Beschrijving'})
        payload = request.call_args.args[2]
        self.assertIn('Do not invent', payload['messages'][0]['content'])
        self.assertEqual(payload['model'], 'fixture-model')

