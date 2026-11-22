from copy import deepcopy
from django.test import TestCase,override_settings
from listings import tests_generated_engine_drafts as drafts
from listings.services.generated_engine import validate_document
from listings.services.generated_engine_motion import REGISTRY

@override_settings(DEBUG=True,GENERATED_ENGINE_DRAFTS_ENABLED=True)
class MotionContractTests(TestCase):
    get_draft=drafts.BusinessWebsiteDraftTests.get_draft
    def setUp(self):
        drafts.BusinessWebsiteDraftTests.setUp(self)
        self.document=self.get_draft()['document']

    def test_old_documents_and_all_effects_are_supported(self):
        self.assertEqual(validate_document(self.document),self.document)
        for preset in REGISTRY['templates']:
            for entrance in REGISTRY['entrances']:
                doc=deepcopy(self.document);doc['preset']=preset
                doc['sections'][1]['motion']={**REGISTRY['base'],'entrance':entrance,'stagger':150}
                doc['sections'][1]['appearance'].update(align='center',spacing='compact')
                self.assertEqual(validate_document(doc),doc)

    def test_invalid_motion_is_rejected_without_writes(self):
        for motion in [{'entrance':'spin'},{'duration':True},{'duration':99},{'delay':-1},{'stagger':201},{'easing':'linear(0,1)'},{'parallax':'yes'},{'customCss':'anything'}]:
            with self.subTest(motion=motion):
                doc=deepcopy(self.document);doc['sections'][1]['motion']=motion
                response=self.client.put(self.url,doc,format='json',HTTP_IF_MATCH=self.get_draft()['revision'])
                self.assertEqual(response.status_code,400)
                self.assertEqual(self.get_draft()['document'],self.document)

    def test_motion_is_shared_and_cannot_be_stored_in_translations(self):
        doc=deepcopy(self.document);doc['localized']['en']['hero']['motion']={'entrance':'fade'}
        with self.assertRaises(ValueError):validate_document(doc)
        doc=deepcopy(self.document);doc['sections'][1]['motion']={'entrance':'fade'}
        response=self.client.put(self.url,doc,format='json',HTTP_IF_MATCH=self.get_draft()['revision'])
        self.assertEqual(response.status_code,200)
        self.assertEqual(self.get_draft()['document']['sections'][1]['motion'],{'entrance':'fade'})
