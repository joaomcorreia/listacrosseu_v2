from copy import deepcopy
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings

from listings import tests_generated_engine_drafts as draft_tests
from listings.models import GeneratedWebsiteDraft


@override_settings(DEBUG=True, GENERATED_ENGINE_DRAFTS_ENABLED=True)
class GeneratedPresetPortabilityTests(TestCase):
    get_draft = draft_tests.BusinessWebsiteDraftTests.get_draft
    save = draft_tests.BusinessWebsiteDraftTests.save

    def setUp(self):
        draft_tests.BusinessWebsiteDraftTests.setUp(self)
        cache.clear()
        self.addCleanup(cache.clear)

    def test_same_record_preserves_all_content_and_language_combinations(self):
        doc = self.get_draft()['document']
        doc['localized']['en']['about']['body'] = 'The same owner text'
        doc['localized']['de'] = {'about': {'body': 'Derselbe Text'}}
        doc['localized']['pt'] = {'about': {'body': 'O mesmo texto'}}
        hero = next(row for row in doc['sections'] if row['type'] == 'hero')
        hero['slides'] = [{'id': 'primary'}, {'id': 'slide-a', 'target': '#contact'}, {'id': 'slide-b'}, {'id': 'slide-c'}]
        doc['localized']['en']['hero']['items'] = {'slide-a': {'title': 'Owner slide', 'body': 'Owner description', 'action': 'Contact'}}
        doc['localized']['de']['hero'] = {'items': {'slide-a': {'title': 'Eigener Text'}}}
        original_shared = deepcopy(doc['shared'])
        original_text = deepcopy(doc['localized'])
        for primary, enabled in [('en', ['en']), ('pt', ['pt', 'en', 'de', 'fr'])]:
            doc['languages'] = {'primary': primary, 'enabled': enabled}
            for preset in ['restaurant-editorial-v2', 'studio-business-v2', 'professional-focus-v2', 'atelier-boutique-v2', 'garage-works-v2', 'home-services-v2', 'contractor-construction-v2', 'premium-home-service-v2', 'beauty-wellness-v2', 'cafe-bakery-v2', 'modern-restaurant-v2', 'takeaway-street-food-v2', 'legal-consulting-v2', 'creative-studio-v2', 'modern-retail-v2', 'hotel-guesthouse-v2', 'fitness-training-v2', 'barber-grooming-v2', 'local-business-classic-v2', 'modern-local-business-v2', 'restaurant-editorial-v2']:
                doc['preset'] = preset
                response = self.save(doc)
                self.assertEqual(response.status_code, 200, response.data)
                loaded = self.get_draft()['document']
                self.assertEqual(loaded, doc)
                self.assertEqual(loaded['shared'], original_shared)
                self.assertEqual(loaded['localized'], original_text)
                self.assertEqual(GeneratedWebsiteDraft.objects.filter(business=self.business).count(), 1)
        doc['preset'] = 'unknown-preset'
        self.assertEqual(self.save(doc).status_code, 400)

    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Suggested owner copy')
    def test_second_preset_uses_same_ai_and_ownership_boundaries(self, generate, available):
        doc = self.get_draft()['document']
        doc['preset'] = 'home-services-v2'
        services = next(row for row in doc['sections'] if row['type'] == 'services')
        services['itemIds'] = ['consulting']
        services['variant'] = 'service-grid'
        doc['shared']['offers']['consulting'] = {'price': None, 'currency': 'EUR'}
        doc['localized']['en']['services']['items'] = {'consulting': {'title': 'Consulting', 'body': 'Owner supplied service'}}
        self.assertEqual(self.save(doc).status_code, 200)
        before = self.get_draft()
        for section, field, item in [('hero', 'title', None), ('about', 'body', None), ('services', 'body', 'consulting'), ('cta', 'title', None)]:
            target = {'sectionId': section, 'field': field, **({'itemId': item} if item else {})}
            response = self.client.post(self.url + 'suggest/', {'document': doc, 'language': 'en', 'target': target}, format='json')
            self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(generate.call_count, 4)
        self.assertEqual(self.get_draft(), before)
        self.assertEqual(self.client.put(self.other_url, doc, format='json').status_code, 404)
        self.assertEqual(self.client.post(self.other_url + 'suggest/', {'document': doc}, format='json').status_code, 404)

    def test_slide_validation_and_legacy_static_drafts(self):
        from listings.services.generated_engine import validate_document
        doc = self.get_draft()['document']
        self.assertEqual(validate_document(doc), doc)
        hero = next(row for row in doc['sections'] if row['type'] == 'hero')
        for slides in [[], [{'id':'other'}], [{'id':'primary'}]*2,
                       [{'id':'primary'}]+[{'id':f'slide-{i}'} for i in range(4)],
                       [{'id':'primary','mediaId':'missing'}],
                       [{'id':'primary','target':'javascript:alert(1)'}],
                       [{'id':'primary','target':'//example.com'}]]:
            with self.subTest(slides=slides):
                hero['slides']=slides
                self.assertEqual(self.save(doc).status_code,400)
        hero['slides']=[{'id':'primary'},{'id':'slide-a','target':'https://example.com/enquiry'}]
        self.assertEqual(self.save(doc).status_code,200)
        self.assertEqual(self.get_draft()['document'],doc)

    @patch('listings.api.generated_engine_ai.suggestions_are_available', return_value=True)
    @patch('listings.api.generated_engine_ai.generate_field_suggestion', return_value='Proposed slide heading')
    def test_slide_ai_proposes_without_writing(self, generate, available):
        doc=self.get_draft()['document']
        hero=next(row for row in doc['sections'] if row['type']=='hero')
        hero['slides']=[{'id':'primary'},{'id':'slide-a'}]
        doc['localized']['en']['hero']['items']={'slide-a':{'title':'Owner heading','body':'Owner body'}}
        self.assertEqual(self.save(doc).status_code,200)
        before=self.get_draft()
        response=self.client.post(self.url+'suggest/',{'document':doc,'language':'en','target':{'sectionId':'hero','itemId':'slide-a','field':'title'}},format='json')
        self.assertEqual(response.status_code,200,response.data)
        self.assertEqual(self.get_draft(),before)
        self.assertEqual(generate.call_count,1)

    def test_social_values_use_existing_business_data(self):
        from listings.services.generated_engine_business import normalize_social_url
        self.assertEqual(normalize_social_url('instagram.com/owner'),'https://instagram.com/owner')
        self.assertEqual(normalize_social_url('http://facebook.com/owner'),'http://facebook.com/owner')
        for value in ['',None,'@owner','javascript:alert(1)','//example.com','https://name:password@example.com']:
            self.assertEqual(normalize_social_url(value),'')

    def test_derived_page_layout_registry_needs_no_page_records_or_document_copy(self):
        from listings.services.generated_engine_creation import PRESETS
        self.assertEqual(len(PRESETS), 20)
        for preset in PRESETS:
            self.assertEqual(set(preset['pageVariants']), {'home', 'about', 'services', 'service', 'gallery', 'contact'})
            self.assertTrue(set(preset['pageVariants'].values()) <= {'ledger', 'panels', 'feature', 'minimal', 'editorial'})
        doc = self.get_draft()['document']
        self.assertNotIn('pages', doc)
        about = next(s for s in doc['sections'] if s['type'] == 'about')
        doc['localized']['en'][about['id']]['body'] = 'Shared inner-page edit'
        response = self.save(doc)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.get_draft()['document'], doc)
        self.assertEqual(GeneratedWebsiteDraft.objects.filter(business=self.business).count(), 1)
