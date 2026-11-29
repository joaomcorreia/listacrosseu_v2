from copy import deepcopy
import tempfile
from unittest.mock import patch

from django.core.files.storage import default_storage
from django.db import IntegrityError
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings import tests_generated_engine_drafts as drafts
from listings.models import Business, GeneratedWebsiteDraft, GeneratedWebsiteRevision, GeneratedWebsitePublicationEvent
from listings.services.generated_engine_entitlements import set_website_entitlement
from listings.services.generated_engine_entitlements import website_entitlement
from listings.services.generated_engine_publication import RESERVED, public_document


@override_settings(DEBUG=True, GENERATED_ENGINE_DRAFTS_ENABLED=True, GENERATED_ENGINE_PUBLICATION_LOCAL=True, ALLOWED_HOSTS=['localhost', 'testserver', 'example.test'])
class WebsitePublicationTests(TestCase):
    get_draft = drafts.BusinessWebsiteDraftTests.get_draft
    save = drafts.BusinessWebsiteDraftTests.save
    image = drafts.BusinessWebsiteDraftTests.image

    def setUp(self):
        drafts.BusinessWebsiteDraftTests.setUp(self)
        self.client.defaults['HTTP_HOST'] = 'localhost'
        self.temp = tempfile.TemporaryDirectory()
        self.media_settings = override_settings(MEDIA_ROOT=self.temp.name)
        self.media_settings.enable()
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.media_settings.disable)
        self.public = APIClient(HTTP_HOST='localhost')
        self.endpoint = self.url + 'publication/'
        self.assertEqual(self.save(self.get_draft()['document']).status_code, 200)
        self.website = GeneratedWebsiteDraft.objects.get(business=self.business)
        self.entitle()

    def entitle(self, plan='generated_single', state='active'):
        set_website_entitlement(self.website, plan, state)

    def publish(self, expected=200, revision=None):
        response = self.client.post(self.endpoint, {'action': 'publish'}, format='json', HTTP_IF_MATCH=revision or self.get_draft()['revision'])
        self.assertEqual(response.status_code, expected, response.data)
        return response

    def live(self, expected=200):
        self.website.refresh_from_db()
        response = self.public.get(f'/api/local-generated-engine/published/{self.website.site_slug or "absent"}/')
        self.assertEqual(response.status_code, expected)
        return response.data

    def test_section_motion_is_frozen_until_publish_changes(self):
        doc=self.get_draft()['document'];doc['sections'][1]['motion']={'entrance':'fade','duration':600}
        self.assertEqual(self.save(doc).status_code,200);self.publish()
        first=self.live();self.assertEqual(first['document']['sections'][1]['motion']['entrance'],'fade')
        doc['sections'][1]['motion']={'entrance':'zoom','duration':400}
        self.assertEqual(self.save(doc).status_code,200)
        self.assertEqual(self.live(),first)
        self.publish();self.assertEqual(self.live()['document']['sections'][1]['motion']['entrance'],'zoom')

    def test_full_lifecycle_and_immutable_business_snapshot(self):
        self.live(404)
        self.publish()
        first = self.live()
        doc = self.get_draft()['document']
        doc['localized']['en']['hero']['title'] = 'Private change'
        self.assertEqual(self.save(doc).status_code, 200)
        Business.objects.filter(pk=self.business.pk).update(name='Changed name', business_contact_email='new@example.test', phone='12345')
        self.assertEqual(self.live(), first)
        self.assertTrue(self.get_draft()['publication']['has_draft_changes'])
        self.publish()
        second = self.live()
        self.assertEqual(second['document']['shared']['email'], 'new@example.test')
        self.assertEqual(second['document']['localized']['en']['hero']['title'], 'Private change')
        self.assertEqual(self.client.post(self.endpoint, {'action': 'unpublish'}, format='json').status_code, 200)
        self.live(404)
        self.website.refresh_from_db()
        self.assertIsNotNone(self.website.unpublished_at)
        self.assertEqual(self.website.current_publication_id, second['revision'])
        self.publish()
        self.live()
        self.assertEqual(GeneratedWebsiteDraft.objects.count(), 1)
        self.assertEqual(GeneratedWebsiteRevision.objects.count(), 3)
        self.assertEqual(list(GeneratedWebsitePublicationEvent.objects.values_list('action', flat=True)), ['publish', 'publish_changes', 'unpublish', 'publish_changes'])
        audit = self.client.get(self.endpoint)
        self.assertEqual(audit.status_code, 200)
        self.assertEqual(audit.data['events'][0]['actor_id'], self.owner.pk)
        self.assertEqual(len(audit.data['events']), 4)
        self.business.refresh_from_db()
        self.assertFalse(self.business.is_published)

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        STAGING_NOINDEX=True,
    )
    def test_legacy_local_qa_flags_cannot_bypass_generated_website_entitlement(self):
        self.entitle(plan='none', state='expired')
        before = (self.website.entitlement_plan, self.website.entitlement_state)
        access = website_entitlement(self.website)
        self.assertFalse(access['can_publish'])
        self.assertFalse(access['can_serve'])
        self.assertEqual(access['max_languages'], 0)
        self.website.refresh_from_db()
        self.assertEqual((self.website.entitlement_plan, self.website.entitlement_state), before)

    def test_entitlements_and_languages_do_not_corrupt_live_revision(self):
        self.publish()
        original = self.live()
        doc = self.get_draft()['document']
        doc['languages']['enabled'] = ['en', 'de']
        self.assertEqual(self.save(doc).status_code, 200)
        self.assertIn('plan allows 1', self.publish(400).data['detail'])
        self.assertEqual(self.live(), original)
        self.entitle('generated_multilingual')
        doc['languages'] = {'primary': 'pt', 'enabled': ['pt', 'en', 'de', 'fr']}
        for lang in doc['languages']['enabled']:
            doc['localized'][lang] = {'hero': {'title': lang + ' original'}}
        self.assertEqual(self.save(doc).status_code, 200)
        self.publish()
        previous = self.live()
        doc['localized']['pt']['hero']['title'] = 'Portuguese changed'
        self.save(doc)
        self.assertEqual(self.live(), previous)
        self.publish()
        for lang in ['en', 'de', 'fr']:
            self.assertEqual(self.live()['document']['localized'][lang], previous['document']['localized'][lang])
        self.entitle('generated_single')
        self.live(404)
        self.entitle('generated_multilingual')
        self.live()
        doc['languages']['enabled'].append('nl')
        self.assertEqual(self.save(doc).status_code, 400)

    def test_inactive_entitlements_suspend_without_deleting_or_changing_listing(self):
        self.publish()
        original = self.live()
        record = deepcopy(self.website.document)
        for state in ['past_due', 'cancelled', 'expired']:
            self.entitle(state=state)
            self.live(404)
            self.publish(400)
            self.website.refresh_from_db()
            self.assertEqual(self.website.document, record)
            self.entitle()
            self.assertEqual(self.live(), original)
        self.entitle('none')
        self.live(404)
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar['_website']['sentinel'], 'preserved')

    def test_template_and_ai_content_only_change_on_publish(self):
        self.publish()
        for preset in ['studio-business-v2', 'professional-focus-v2', 'atelier-boutique-v2', 'garage-works-v2', 'restaurant-editorial-v2']:
            before = self.live()
            doc = self.get_draft()['document']
            doc['preset'] = preset
            doc['localized']['en']['hero']['title'] = 'Accepted AI proposal ' + preset
            self.save(doc)
            self.assertEqual(self.live(), before)
            self.publish()
            self.assertEqual(self.live()['document'], public_document(doc))

    def test_failed_preparation_and_transaction_leave_old_revision(self):
        self.publish()
        before = self.live()
        with patch('listings.services.generated_engine_publication.frozen_media', side_effect=ValueError('Replace missing media')):
            self.publish(400)
        self.assertEqual(self.live(), before)
        with patch('listings.services.generated_engine_publication.GeneratedWebsitePublicationEvent.objects.create', side_effect=IntegrityError('test failure')):
            self.publish(409)
        self.assertEqual(self.live(), before)
        self.assertEqual(GeneratedWebsiteRevision.objects.count(), 1)
        self.publish(400, revision='outdated')
        self.assertEqual(self.live(), before)

    def test_invalid_draft_and_identity_cannot_publish(self):
        self.publish()
        original = self.live()
        document = deepcopy(self.website.document)
        for update in [{'preset': 'invalid'}, {'languages': {'primary': 'de', 'enabled': ['en']}}]:
            GeneratedWebsiteDraft.objects.filter(pk=self.website.pk).update(document={**document, **update})
            self.publish(400)
            self.assertEqual(self.live(), original)
        GeneratedWebsiteDraft.objects.filter(pk=self.website.pk).update(document=document)
        Business.objects.filter(pk=self.business.pk).update(name='')
        self.publish(400)

    def test_media_frozen_bytes_missing_media_rejected(self):
        upload = self.client.post(self.url + 'media/', {'image': self.image()}, format='multipart', HTTP_IF_MATCH=self.get_draft()['revision'])
        self.assertEqual(upload.status_code, 201)
        doc = self.get_draft()['document']
        doc['sections'][1]['media'] = [upload.data['asset_id']]
        self.save(doc)
        self.publish()
        live = self.live()
        source = upload.data['asset']['src'].removeprefix('/media/')
        frozen = live['document']['shared']['media'][upload.data['asset_id']]['src'].removeprefix('/media/')
        self.assertNotEqual(source, frozen)
        default_storage.delete(source)
        self.assertTrue(default_storage.exists(frozen))
        self.publish(400)
        self.assertEqual(self.live(), live)

    def test_slug_reserved_collision_and_post_publication_lock(self):
        for slug in [*RESERVED, 'Upper', '-start', 'end-', 'a' * 64, '../bad']:
            self.assertEqual(self.client.patch(self.endpoint, {'slug': slug}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(self.endpoint, {'slug': 'my-site'}, format='json').status_code, 200)
        self.publish()
        self.assertEqual(self.client.patch(self.endpoint, {'slug': 'new-site'}, format='json').status_code, 400)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.patch(self.other_url + 'publication/', {'slug': 'my-site'}, format='json').status_code, 400)
        Business.objects.filter(pk=self.other_business.pk).update(name=self.business.name)
        from listings.services.generated_engine_publication import suggested_slug
        self.website.site_slug = 'real-business'
        self.website.save(update_fields=['site_slug'])
        self.other_business.refresh_from_db()
        self.assertEqual(suggested_slug(self.other_business), 'real-business-2')

    def test_ownership_and_local_feature_gates(self):
        self.publish()
        for action in ['publish', 'unpublish']:
            self.assertEqual(self.client.post(self.other_url + 'publication/', {'action': action}, format='json').status_code, 404)
        self.assertEqual(self.client.patch(self.other_url + 'publication/', {'slug': 'stolen'}, format='json').status_code, 404)
        self.assertEqual(self.client.get(self.other_url).status_code, 404)
        self.assertEqual(self.client.get(self.other_url + 'publication/').status_code, 404)
        self.assertIn(self.public.post(self.endpoint, {'action': 'unpublish'}, format='json').status_code, [401, 403])
        with override_settings(DEBUG=False):
            self.live(404)
            self.assertEqual(self.client.post(self.endpoint, {'action': 'publish'}, format='json').status_code, 404)
        with override_settings(GENERATED_ENGINE_PUBLICATION_LOCAL=False):
            self.live(404)
        self.assertEqual(self.public.get(f'/api/local-generated-engine/published/{self.website.site_slug}/', HTTP_HOST='example.test').status_code, 404)
        csrf = APIClient(enforce_csrf_checks=True, HTTP_HOST='localhost')
        csrf.force_login(self.owner)
        self.assertEqual(csrf.post(self.endpoint, {'action': 'unpublish'}, format='json').status_code, 403)

    def test_public_payload_only_contains_published_render_contract(self):
        self.publish()
        revision = GeneratedWebsiteRevision.objects.first()
        with self.assertRaisesMessage(ValueError, 'immutable'):
            revision.save()
        response = self.public.get(f'/api/local-generated-engine/published/{self.get_draft()["publication"]["slug"]}/')
        self.assertEqual(set(response.data), {'document', 'revision', 'published_at'})
        self.assertEqual(response['X-Robots-Tag'], 'noindex, nofollow')
        self.assertIn('no-store', response['Cache-Control'])
        self.assertNotIn(self.owner.email, str(response.data))
        self.assertNotIn('entitlement', str(response.data))

    def test_hidden_and_disabled_language_content_is_not_exposed(self):
        doc = self.get_draft()['document']
        doc['localized']['de'] = {'hero': {'title': 'Private German draft'}}
        doc['localized']['en']['about'] = {'body': 'Hidden about text'}
        next(section for section in doc['sections'] if section['type'] == 'about')['enabled'] = False
        self.save(doc)
        self.publish()
        live = self.live()['document']
        self.assertNotIn('Private German draft', str(live))
        self.assertNotIn('Hidden about text', str(live))
        self.assertEqual(self.get_draft()['document'], doc)
