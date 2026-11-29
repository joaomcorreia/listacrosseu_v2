from copy import deepcopy
import tempfile
from unittest.mock import patch
from django.db import IntegrityError, OperationalError, transaction
from django.test import TestCase, override_settings
from django.test import TransactionTestCase
from rest_framework.test import APIClient
from listings import tests_generated_engine_drafts as drafts
from listings.models import Business, GeneratedWebsiteDraft, Category
from listings.services.generated_engine_creation import PRESETS

@override_settings(DEBUG=True,GENERATED_ENGINE_DRAFTS_ENABLED=True)
class WebsiteCreationTests(TestCase):
    get_draft=drafts.BusinessWebsiteDraftTests.get_draft
    save=drafts.BusinessWebsiteDraftTests.save
    image=drafts.BusinessWebsiteDraftTests.image

    def setUp(self):
        drafts.BusinessWebsiteDraftTests.setUp(self)
        self.endpoint=self.url.replace('draft-v2/','create-v2/')
        self.payload={'preset':'professional-focus-v2','primary':'en','enabled':['en','pt','de','fr']}
        self.source={'description':'Owner supplied consulting description','section_1_title':'About our practice','services':[{'name':'Consulting','description':'Owner supplied service'}],'section_2_title':'Our services','description_3':'Clear documentation.\nPractical support.','faq_items':[{'question':'Where?','answer':'At our business address.'}], 'content_language':'en','opening_hours':[{'day':'Monday','hours':'09:00-17:00'}]}
        self.business.premium_sidebar={'_claimed_listing':{'draft':self.source}}
        self.business.save(update_fields=['premium_sidebar'])

    def test_unmatched_category_recommends_classic_without_creating_draft(self):
        from listings.services.generated_engine_creation import business_source, creation_options
        source = business_source(self.business)
        source.update(category='', additional_categories=[], business_type='')
        self.business.category = None
        with patch('listings.services.generated_engine_creation.business_source', return_value=source):
            options = creation_options(self.business)
        self.assertEqual(options['recommended_preset'], 'local-business-classic-v2')
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())

    def create(self,payload=None):
        return self.client.post(self.endpoint,payload or self.payload,format='json')

    def test_missing_identity_and_unverified_claim_do_not_create(self):
        Business.objects.filter(pk=self.business.pk).update(name='')
        self.assertEqual(self.create().status_code,400)
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())
        Business.objects.filter(pk=self.business.pk).update(name='Restored business')
        from listings.models import BusinessClaimRequest
        BusinessClaimRequest.objects.filter(listing=self.business).update(status='pending')
        # Unverified owners get the same concealed response as any requester
        # who cannot access this business.
        self.assertEqual(self.create().status_code,404)
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())

    def test_session_switch_staff_and_private_cache_headers(self):
        response=self.client.get(self.endpoint)
        self.assertEqual(response.status_code,200)
        self.assertIn('no-store',response['Cache-Control'])
        self.other.is_staff=True;self.other.save()
        self.client.force_authenticate(self.other)
        self.assertIn(self.client.get(self.endpoint).status_code,[403,404])
        self.assertIn(self.create().status_code,[403,404])
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())
        self.client.force_authenticate(self.owner)
        response=self.create()
        self.assertEqual(response.status_code,201)
        self.assertEqual(response.data['document']['shared']['email'],'contact@example.test')
        self.assertNotEqual(response.data['document']['shared']['email'],self.owner.email)

    def test_complete_owner_content_import_save_reload_all_presets(self):
        self.source['services'] = [{'name':f'Service {i}', 'description':f'Full owner description {i}'} for i in range(6)] + [{'name':'Title only', 'description':''}]
        self.source['faq_items'] = [{'question':f'Question {i}', 'answer':f'Full answer {i}'} for i in range(6)]
        self.source['description_3'] = '\n'.join(f'Owner reason {i}' for i in range(8))
        self.business.save(update_fields=['premium_sidebar'])
        for preset in PRESETS:
            with self.subTest(preset=preset['id']):
                self.payload['preset'] = preset['id']
                response = self.create()
                self.assertEqual(response.status_code, 201, response.data)
                document = self.get_draft()['document']
                for i in range(6):
                    self.assertEqual(document['localized']['en']['services']['items'][f'services-{i}']['body'], f'Full owner description {i}')
                    self.assertEqual(document['localized']['en']['faq']['items'][f'faq-{i}']['body'], f'Full answer {i}')
                self.assertEqual(document['localized']['en']['services']['items']['services-6']['body'], '')
                self.assertEqual(len(document['localized']['en']['highlights']['items']), 8)
                self.assertEqual(self.save(document).status_code, 200)
                self.assertEqual(self.get_draft()['document'], document)
                self.assertNotIn(self.owner.email, str(document))
                GeneratedWebsiteDraft.objects.filter(business=self.business).delete()

    def test_rich_import_language_mapping_and_no_publish(self):
        response=self.create()
        self.assertEqual(response.status_code,201,response.data)
        doc=response.data['document']
        self.assertEqual(doc['localized']['en']['about']['body'],self.source['description'])
        self.assertEqual(doc['localized']['en']['services']['items']['services-0']['title'],'Consulting')
        self.assertEqual(doc['localized']['en']['faq']['items']['faq-0']['title'],'Where?')
        self.assertEqual(len(doc['localized']['en']['highlights']['items']),2)
        for lang in ['pt','de','fr']:
            self.assertEqual(doc['localized'][lang], {})
        self.assertFalse(response.data['published'])
        self.assertEqual(GeneratedWebsiteDraft.objects.count(),1)
        self.assertEqual(Business.objects.count(),2)
        self.assertIsNone(GeneratedWebsiteDraft.objects.get().current_publication_id)

    def test_import_once_and_current_shared_business_rules(self):
        first=self.create().data
        doc=first['document'];doc['localized']['en']['about']['body']='Website owner rewrite'
        self.assertEqual(self.save(doc).status_code,200)
        changed=deepcopy(self.source);changed['description']='Changed claimed copy';changed['phone']='123456'
        Business.objects.filter(pk=self.business.pk).update(premium_sidebar={'_claimed_listing':{'draft':changed}})
        duplicate=self.create({'preset':'not-valid'})
        self.assertEqual(duplicate.status_code,200)
        self.assertFalse(duplicate.data['created'])
        self.assertEqual(duplicate.data['document']['localized']['en']['about']['body'],'Website owner rewrite')
        self.assertEqual(duplicate.data['document']['shared']['phone'],'123456')
        self.assertEqual(self.get_draft()['document']['localized']['en']['about']['body'],'Website owner rewrite')

    def test_thin_source_hides_unsupported_sections(self):
        Business.objects.filter(pk=self.business.pk).update(premium_sidebar={},description='')
        response=self.create()
        self.assertEqual(response.status_code,201,response.data)
        enabled={s['type'] for s in response.data['document']['sections'] if s['enabled']}
        self.assertTrue({'about','gallery','services','highlights','faq','opening_hours'}.isdisjoint(enabled))

    def test_recommendation_primary_confirmation_and_limit(self):
        cat=Category.objects.create(name='Automotive garage',slug='test-auto',recommended_template_family='garage-works-v2')
        Business.objects.filter(pk=self.business.pk).update(category=cat)
        metadata=self.client.get(self.endpoint).data
        self.assertEqual(metadata['recommended_preset'],'garage-works-v2')
        self.assertEqual(len(metadata['templates']),20)
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())
        self.assertEqual(self.create({**self.payload,'primary':'pt'}).status_code,400)
        self.assertEqual(self.create({**self.payload,'enabled':['en','pt','de','fr','nl']}).status_code,400)
        result=self.create({**self.payload,'primary':'pt','confirm_content_language':True})
        self.assertEqual(result.status_code,201)
        self.assertEqual(result.data['document']['localized']['pt']['about']['body'],self.source['description'])

    def test_all_presets_share_import_contract(self):
        for preset in PRESETS:
            with self.subTest(preset=preset['id']):
                response=self.create({**self.payload,'preset':preset['id']})
                self.assertEqual(response.status_code,201,response.data)
                doc=response.data['document']
                self.assertEqual([s['type'] for s in doc['sections']],[s['type'] for s in preset['sections']])
                self.assertEqual(doc['localized']['en']['about']['body'],self.source['description'])
                GeneratedWebsiteDraft.objects.filter(business=self.business).delete()

    def test_media_references_reused_without_new_bytes_and_foreign_rejected(self):
        from django.core.files.storage import default_storage
        with tempfile.TemporaryDirectory() as folder,override_settings(MEDIA_ROOT=folder):
            file=default_storage.save(f'generated_website_media/{self.business.pk}/owned.png',self.image())
            other=default_storage.save(f'generated_website_media/{self.other_business.pk}/other.png',self.image())
            source={**self.source,'gallery_images':['/media/'+file,'/media/'+other],'background_image':'/media/'+file,'about_image':'/media/'+file}
            Business.objects.filter(pk=self.business.pk).update(premium_sidebar={'_claimed_listing':{'draft':source}})
            with patch.object(default_storage,'save',side_effect=AssertionError('Import must not copy files')):
                response=self.create()
            self.assertEqual(response.status_code,201,response.data)
            doc=response.data['document'];hero=next(s for s in doc['sections'] if s['type']=='hero')
            self.assertEqual(doc['shared']['media'][hero['media'][0]]['src'],'/media/'+file)
            self.assertNotIn('/media/'+other,str(doc))
            source['gallery_images']=[];source['background_image']='';source['about_image']=''
            Business.objects.filter(pk=self.business.pk).update(premium_sidebar={'_claimed_listing':{'draft':source}})
            self.assertEqual(self.get_draft()['document']['shared']['media'][hero['media'][0]]['src'],'/media/'+file)

    def test_ownership_duplicate_constraint_and_conflict(self):
        self.assertEqual(self.client.post(self.other_url.replace('draft-v2/','create-v2/'),self.payload,format='json').status_code,404)
        self.assertEqual(APIClient().post(self.endpoint,self.payload,format='json').status_code,403)
        with patch('listings.api.generated_engine_creation.create_website',side_effect=OperationalError('locked')):
            self.assertEqual(self.create().status_code,409)
        self.assertEqual(self.create().status_code,201)
        with self.assertRaises(IntegrityError),transaction.atomic():
            GeneratedWebsiteDraft.objects.create(business=self.business)
        self.assertEqual(self.create().status_code,200)
        with override_settings(DEBUG=False):
            self.assertEqual(self.create().status_code,404)


@override_settings(DEBUG=True,GENERATED_ENGINE_DRAFTS_ENABLED=True)
class WebsiteCreationRaceTests(TransactionTestCase):
    def test_two_connections_cannot_create_two_websites(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        from django.db import close_old_connections
        drafts.BusinessWebsiteDraftTests.setUp(self)
        endpoint=self.url.replace('draft-v2/','create-v2/')
        barrier=Barrier(2)
        payload={'preset':'studio-business-v2','primary':'en','enabled':['en']}
        def attempt():
            close_old_connections()
            client=APIClient();client.force_authenticate(self.owner)
            barrier.wait(timeout=10)
            try:
                return client.post(endpoint,payload,format='json').status_code
            finally:
                close_old_connections()
        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _:attempt(),range(2)))
        self.assertTrue(set(results)<={200,201,409},results)
        self.assertIn(self.client.post(endpoint,payload,format='json').status_code,[200,201])
        self.assertEqual(GeneratedWebsiteDraft.objects.filter(business=self.business).count(),1)
