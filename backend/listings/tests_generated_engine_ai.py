from copy import deepcopy
import json
import os
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings

from listings.models import Business, GeneratedWebsiteDraft
from listings import tests_generated_engine_drafts as draft_tests
from listings.services.ai_suggestions import generate_field_suggestion, _build_payload


@override_settings(DEBUG=True, GENERATED_ENGINE_DRAFTS_ENABLED=True)
class EngineSuggestionTests(TestCase):
    get_draft = draft_tests.BusinessWebsiteDraftTests.get_draft
    save = draft_tests.BusinessWebsiteDraftTests.save

    def setUp(self):
        draft_tests.BusinessWebsiteDraftTests.setUp(self)
        cache.clear()
        self.addCleanup(cache.clear)
        self.available = patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
        self.available.start()
        self.addCleanup(self.available.stop)
        self.endpoint = self.url + 'suggest/'
        self.payload = {'document': self.get_draft()['document'], 'language': 'en', 'target': {'sectionId': 'hero', 'field': 'title'}}

    def suggest(self, payload=None):
        return self.client.post(self.endpoint, payload or self.payload, format='json')

    @patch('listings.api.generated_engine_ai.generate_field_suggestion')
    def test_all_registry_languages_grounded_without_any_draft_write(self, generate):
        before = deepcopy(self.business.premium_sidebar)
        for lang in ('en', 'pt', 'de', 'nl', 'fr', 'es', 'it', 'pl'):
            self.payload['language'] = lang
            self.payload['document']['languages'] = {'primary': lang, 'enabled': [lang]}
            self.payload['document']['localized'].setdefault(lang, {})
            generate.return_value = f'{lang} proposed text'
            response = self.suggest()
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['language'], lang)
            context = generate.call_args.args[0]
            self.assertEqual(context['language'], lang)
            self.assertEqual(context['known_business_facts']['name'], 'Real business')
            self.assertNotIn(self.owner.email, str(context))
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar, before)

    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Proposed')
    def test_ownership_csrf_and_disabled_gate_before_provider(self, generate):
        self.assertEqual(self.client.post(self.other_url + 'suggest/', self.payload, format='json').status_code, 404)
        foreign = deepcopy(self.payload)
        foreign['document']['id'] = f'business-{self.other_business.pk}'
        self.assertEqual(self.suggest(foreign).status_code, 400)
        self.client.force_authenticate(None)
        self.assertIn(self.suggest().status_code, (401, 403))
        self.client.force_authenticate(self.owner)
        with override_settings(GENERATED_ENGINE_DRAFTS_ENABLED=False):
            self.assertEqual(self.suggest().status_code, 404)
        from rest_framework.test import APIClient
        client = APIClient(enforce_csrf_checks=True)
        client.login(username='draft-owner', password='local-password')
        self.assertEqual(client.post(self.endpoint, self.payload, format='json').status_code, 403)
        generate.assert_not_called()

    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Proposed')
    def test_bad_language_target_and_oversized_input(self, generate):
        for key, value in [('language', 'de'), ('target', {'sectionId': 'contact', 'field': 'email'}), ('target', {'sectionId': 'hero', 'field': 'action'}), ('target', {'sectionId': 'footer', 'field': 'title'})]:
            payload = {**self.payload, key: value}
            self.assertEqual(self.suggest(payload).status_code, 400)
        self.payload['document']['localized']['en']['hero']['title'] = 'x' * 4001
        self.assertEqual(self.suggest().status_code, 400)
        response = self.client.post(self.endpoint, '{"too_large":"' + 'x' * 131072 + '"}', content_type='application/json')
        self.assertEqual(response.status_code, 413)
        generate.assert_not_called()

    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Proposal')
    def test_required_section_targets(self, generate):
        for section, fields in [('hero', ['eyebrow', 'title', 'body']), ('about', ['title', 'body']), ('services', ['body']), ('highlights', ['title', 'body']), ('faq', ['title']), ('cta', ['title', 'body']), ('contact', ['body'])]:
            for field in fields:
                cache.clear()
                self.payload['target'] = {'sectionId': section, 'field': field}
                self.assertEqual(self.suggest().status_code, 200, (section, field))
        for kind in ('services', 'highlights', 'faq'):
            row = next(row for row in self.payload['document']['sections'] if row['type'] == kind)
            row['itemIds'] = ['known']
            self.payload['document']['localized']['en'][kind]['items'] = {'known': {'title': 'Known offer', 'body': 'Owner text'}}
            if kind == 'services':
                self.payload['document']['shared']['offers']['known'] = {'price': None, 'currency': 'EUR'}
            for field in ('title', 'body'):
                cache.clear()
                self.payload['target'] = {'sectionId': kind, 'itemId': 'known', 'field': field}
                self.assertEqual(self.suggest().status_code, 200, (kind, field))

    @patch('listings.api.generated_engine_ai.generate_field_suggestion')
    def test_regenerate_is_nonpersistent_then_explicit_save_language_isolated(self, generate):
        self.payload['document']['languages']['enabled'] = ['en', 'pt']
        self.payload['language'] = 'pt'
        english = deepcopy(self.payload['document']['localized']['en'])
        generate.side_effect = ['Primeira proposta', 'Segunda proposta']
        first, second = self.suggest(), self.suggest()
        self.assertNotEqual(first.data['suggestion'], second.data['suggestion'])
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())
        accepted = deepcopy(self.payload['document'])
        accepted['localized']['pt'] = {'hero': {'title': second.data['suggestion']}}
        self.assertEqual(self.save(accepted).status_code, 200)
        self.assertEqual(self.get_draft()['document']['localized']['en'], english)
        self.assertEqual(self.get_draft()['document']['localized']['pt']['hero']['title'], 'Segunda proposta')

    @patch('listings.api.generated_engine_ai.generate_field_suggestion', side_effect=RuntimeError('secret-key private provider response'))
    def test_failure_is_sanitized_releases_lock_and_preserves_draft(self, generate):
        self.save(self.payload['document'])
        before = self.get_draft()
        for _ in range(2):
            response = self.suggest()
            self.assertEqual(response.status_code, 503)
            self.assertNotIn('secret-key', str(response.data))
        self.assertEqual(self.get_draft(), before)
        self.assertEqual(generate.call_count, 2)

    @override_settings(GENERATED_AI_BUSINESS_LIMIT=1)
    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Proposal')
    def test_rate_limit_charges_attempts_without_saved_allowance(self, generate):
        self.assertEqual(self.suggest().status_code, 200)
        response = self.suggest()
        self.assertEqual(response.status_code, 429)
        self.assertIn('Retry-After', response)
        self.assertEqual(generate.call_count, 1)
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        GENERATED_AI_USER_LIMIT=1,
        GENERATED_AI_BUSINESS_LIMIT=1,
    )
    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Bounded proposal')
    def test_legacy_local_qa_flags_cannot_bypass_commercial_suggestion_limits(self, generate):
        responses = [self.suggest() for _ in range(3)]
        self.assertEqual([response.status_code for response in responses], [200, 429, 429])
        self.assertEqual(generate.call_count, 1)

    @patch('listings.api.generated_engine_ai.generate_field_suggestion')
    def test_parallel_calls_blocked_for_user_and_business(self, generate):
        for scope in (f'user:{self.owner.pk}', f'business:{self.business.pk}'):
            key = f'website-ai:active:{scope}'
            cache.set(key, 'other-request', 90)
            self.assertEqual(self.suggest().status_code, 429)
            self.assertEqual(cache.get(key), 'other-request')
            cache.delete(key)
        generate.assert_not_called()

    @override_settings(GENERATED_AI_USER_LIMIT=1, GENERATED_AI_BUSINESS_LIMIT=99)
    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Proposal')
    def test_user_budget_and_missing_configuration(self, generate):
        self.assertEqual(self.suggest().status_code, 200)
        self.assertEqual(self.suggest().status_code, 429)
        self.assertEqual(generate.call_count, 1)
        cache.clear()
        with patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=False):
            self.assertEqual(self.suggest().status_code, 503)
        self.assertEqual(generate.call_count, 1)

    @patch.dict(os.environ, {'OPENAI_API_KEY': 'mock-only', 'AI_SUGGESTIONS_ENABLED': '1'})
    @patch('listings.services.ai_suggestions.urllib.request.urlopen')
    def test_existing_provider_round_trip_and_bounded_output(self, urlopen):
        response = urlopen.return_value.__enter__.return_value
        for lang, text in [('en', 'A welcoming table'), ('pt', 'Uma mesa acolhedora'), ('de', 'Ein einladender Tisch'), ('nl', 'Een gastvrije tafel'), ('fr', 'Une table accueillante')]:
            response.read.return_value = json.dumps({'choices': [{'message': {'content': json.dumps({'suggestion': text})}}], 'usage': {'prompt_tokens': 100, 'completion_tokens': 20}}).encode()
            self.assertEqual(generate_field_suggestion({'language': lang, 'max_characters': 180}), text)
            payload = json.loads(urlopen.call_args.args[0].data)
            self.assertEqual(payload['max_tokens'], 600)
            self.assertEqual(json.loads(payload['messages'][1]['content'])['language'], lang)
        response.read.return_value = json.dumps({'choices': [{'message': {'content': json.dumps({'suggestion': 'x' * 181})}}]}).encode()
        with self.assertRaises(RuntimeError):
            generate_field_suggestion({'language': 'en', 'max_characters': 180})
        for body in ({'choices': []}, {'choices': [{'message': {'content': 'not JSON'}}]}, {'choices': [{'message': {'content': '{"suggestion":7}'}}]}, {'choices': [{'message': {'content': '{"suggestion":"Same"}'}, 'finish_reason': 'length'}]}):
            response.read.return_value = json.dumps(body).encode()
            with self.assertRaises(RuntimeError):
                generate_field_suggestion({'language': 'en'})
        response.read.return_value = json.dumps({'choices': [{'message': {'content': '{"suggestion":"Same"}'}}]}).encode()
        with self.assertRaises(RuntimeError):
            generate_field_suggestion({'language': 'en', 'previous_suggestion': 'Same'})
        prompt = _build_payload({}, 'test')['messages'][0]['content']
        for prohibition in ('Never invent', 'awards', 'prices', 'addresses', 'certifications', 'requested language'):
            self.assertIn(prohibition, prompt)
