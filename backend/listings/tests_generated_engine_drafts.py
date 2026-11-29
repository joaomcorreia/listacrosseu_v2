from copy import deepcopy
from io import BytesIO
import tempfile

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, GeneratedWebsiteDraft, Country
from listings.api.serializers import BusinessSerializer
from listings.services.generated_engine_registry import LANGUAGES


@override_settings(DEBUG=True, GENERATED_ENGINE_DRAFTS_ENABLED=True, GENERATED_WEBSITES_ENABLED=False)
class BusinessWebsiteDraftTests(TestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user('draft-owner', email='login@example.test', password='local-password')
        self.other = get_user_model().objects.create_user('other-owner', email='other@example.test', password='local-password')
        country = Country.objects.create(name='Test country')
        self.business = Business.objects.create(country=country, name='Real business', business_contact_email='contact@example.test', is_published=False, premium_sidebar={'_website': {'status': 'draft', 'sentinel': 'preserved'}})
        self.other_business = Business.objects.create(country=country, name='Other business', is_published=False)
        for user, business in ((self.owner, self.business), (self.other, self.other_business)):
            BusinessClaimRequest.objects.create(listing=business, owner=user, email=user.email, status='verified')
        self.client = APIClient()
        self.client.force_authenticate(self.owner)
        self.url = f'/api/dashboard/businesses/{self.business.pk}/website/draft-v2/'
        self.other_url = f'/api/dashboard/businesses/{self.other_business.pk}/website/draft-v2/'

    def get_draft(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        return response.data

    def save(self, document, revision=None):
        return self.client.put(self.url, document, format='json', HTTP_IF_MATCH=revision or self.get_draft()['revision'])

    def image(self, name='photo.png'):
        buffer = BytesIO()
        Image.new('RGB', (8, 8), '#b38457').save(buffer, format='PNG')
        return SimpleUploadedFile(name, buffer.getvalue(), content_type='image/png')

    def test_initial_draft_is_real_business_and_get_does_not_write(self):
        payload = self.get_draft()
        self.assertFalse(payload['saved'])
        self.assertEqual(payload['document']['shared']['name'], 'Real business')
        self.assertEqual(payload['document']['shared']['email'], 'contact@example.test')
        self.assertNotIn('Mesa', str(payload))
        self.assertFalse(GeneratedWebsiteDraft.objects.exists())
        self.assertFalse(payload['published'])
        self.assertFalse(payload['can_publish'])

    def test_monday_zero_and_split_hours_remain_shared(self):
        hours = [{'day': 0, 'opens': '17:30', 'closes': '22:30', 'closed': False}, {'day': 'Tuesday', 'hours': '12:00-14:00 / 18:00-22:00'}]
        Business.objects.filter(pk=self.business.pk).update(premium_sidebar={'opening_hours': hours})
        shared = self.get_draft()['document']['shared']
        self.assertEqual(shared['hours'][0], hours[0])
        self.assertEqual(shared['hours'][1]['note'], hours[1]['hours'])

    def test_save_preserves_business_and_stores_only_website_state(self):
        before = deepcopy(self.business.__dict__)
        document = self.get_draft()['document']
        document['localized']['en']['hero']['title'] = 'Unpublished secret copy'
        document['sections'][1]['appearance'] = {'background': '#112233', 'overlay': .2}
        document['sections'][3]['enabled'] = False
        document['sections'][2], document['sections'][3] = document['sections'][3], document['sections'][2]
        response = self.save(document)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.get_draft()['document'], document)
        self.business.refresh_from_db()
        for key in ('name', 'business_contact_email', 'premium_sidebar', 'is_published'):
            self.assertEqual(getattr(self.business, key), before[key])
        state = GeneratedWebsiteDraft.objects.get(business=self.business).document
        self.assertEqual(set(state['shared']), {'offers'})
        self.assertNotIn('Unpublished secret copy', str(BusinessSerializer(self.business).data))
        self.assertEqual(GeneratedWebsiteDraft.objects.count(), 1)

    def test_registry_and_arbitrary_combinations_no_duplicate_site(self):
        self.assertEqual(LANGUAGES, {'en', 'pt', 'nl', 'fr', 'de', 'es', 'it', 'pl'})
        document = self.get_draft()['document']
        for primary, enabled in [('en', ['en']), ('pt', ['pt', 'en', 'de', 'fr']), ('nl', ['nl', 'de']), ('it', ['it', 'pl', 'es'])]:
            document['languages'] = {'primary': primary, 'enabled': enabled}
            document['localized'].setdefault(primary, {})
            document['localized'][primary]['hero'] = {'title': f'{primary} title'}
            response = self.save(document)
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data['document']['shared'], document['shared'])
            self.assertEqual(response.data['document']['sections'], document['sections'])
        self.assertEqual(GeneratedWebsiteDraft.objects.count(), 1)
        document['languages']['enabled'] = ['it', 'pl', 'es', 'en', 'de']
        self.assertEqual(self.save(document).status_code, 400)
        document['languages'] = {'primary': 'xx', 'enabled': ['xx']}
        self.assertEqual(self.save(document).status_code, 400)

    def test_ownership_authentication_feature_gate_and_pending_claim(self):
        self.assertEqual(self.client.get(self.other_url).status_code, 404)
        self.assertEqual(self.client.put(self.other_url, {}, format='json').status_code, 404)
        self.assertEqual(self.client.post(self.other_url + 'media/', {'image': self.image()}, format='multipart').status_code, 404)
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url).status_code, (401, 403))
        self.client.force_authenticate(self.owner)
        with override_settings(GENERATED_ENGINE_DRAFTS_ENABLED=False):
            self.assertEqual(self.client.get(self.url).status_code, 404)
        with override_settings(DEBUG=False):
            self.assertEqual(self.client.get(self.url).status_code, 404)
        BusinessClaimRequest.objects.filter(owner=self.owner).update(status='pending')
        # Pending claimants must not learn whether an owner's website draft exists.
        self.assertEqual(self.client.get(self.url).status_code, 404)

    @override_settings(DEBUG=False, GENERATED_ENGINE_DRAFTS_ENABLED=False, ALLOWED_HOSTS=['staging.listacross.eu'])
    def test_staging_host_allows_authenticated_draft_proof(self):
        response = self.client.get(self.url, HTTP_HOST='staging.listacross.eu')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(response.data['saved'])

    def test_session_logout_login_persistence_and_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        self.assertTrue(client.login(username='draft-owner', password='local-password'))
        response = client.get('/api/dashboard/auth/')
        token = response.cookies['csrftoken'].value
        payload = client.get(self.url).data
        document = payload['document']
        document['localized']['en']['hero']['title'] = 'Survives sign out'
        self.assertEqual(client.put(self.url, document, format='json', HTTP_IF_MATCH=payload['revision']).status_code, 403)
        response = client.put(self.url, document, format='json', HTTP_IF_MATCH=payload['revision'], HTTP_X_CSRFTOKEN=token)
        self.assertEqual(response.status_code, 200, response.data)
        client.logout()
        self.assertIn(client.get(self.url).status_code, (401, 403))
        client.login(username='draft-owner', password='local-password')
        self.assertEqual(client.get(self.url).data['document'], document)

    def test_business_updates_resolve_fresh_and_stale_save_conflicts(self):
        initial = self.get_draft()
        self.assertEqual(self.save(initial['document']).status_code, 200)
        Business.objects.filter(pk=self.business.pk).update(phone='+32 123456', business_contact_email='new@example.test')
        updated = self.get_draft()
        self.assertEqual(updated['document']['shared']['email'], 'new@example.test')
        self.assertEqual(updated['document']['shared']['phone'], '+32 123456')
        self.assertEqual(self.save(initial['document'], initial['revision']).status_code, 409)
        updated['document']['shared']['email'] = self.owner.email
        self.assertEqual(self.save(updated['document']).status_code, 400)

    def test_localized_edits_cannot_duplicate_business_or_change_other_language(self):
        document = self.get_draft()['document']
        english = deepcopy(document['localized']['en'])
        document['languages']['enabled'] = ['en', 'de']
        document['localized']['de'] = {'hero': {'title': 'Willkommen'}}
        self.assertEqual(self.save(document).status_code, 200)
        self.assertEqual(self.get_draft()['document']['localized']['en'], english)
        document['localized']['de']['hero']['email'] = 'wrong@example.test'
        self.assertEqual(self.save(document).status_code, 400)

    def test_media_owned_validated_and_selection_persisted(self):
        with tempfile.TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            before = self.get_draft()
            response = self.client.post(self.url + 'media/', {'image': self.image('untrusted-name.html')}, format='multipart', HTTP_IF_MATCH=before['revision'])
            self.assertEqual(response.status_code, 201, response.data)
            asset_id = response.data['asset_id']
            self.assertTrue(response.data['asset']['src'].endswith('.png'))
            self.assertNotIn('untrusted-name', response.data['asset']['src'])
            document = self.get_draft()['document']
            self.assertFalse(self.get_draft()['saved'])
            document['logoMediaId'] = asset_id
            document['shared']['logo'] = response.data['asset']['src']
            for section in document['sections']:
                if section['type'] in ('hero', 'about', 'gallery'):
                    section['media'] = [asset_id]
            document['sections'][1]['appearance']['image'] = response.data['asset']['src']
            self.assertEqual(self.save(document).status_code, 200)
            self.assertEqual(self.get_draft()['document'], document)
            self.client.force_authenticate(self.other)
            other = self.client.get(self.other_url).data
            self.assertNotIn(asset_id, other['document']['shared']['media'])
            other['document']['sections'][1]['appearance']['image'] = response.data['asset']['src']
            denied = self.client.put(self.other_url, other['document'], format='json', HTTP_IF_MATCH=other['revision'])
            self.assertEqual(denied.status_code, 400)

    def test_media_rejects_corrupt_svg_oversize_and_stale_revision(self):
        revision = self.get_draft()['revision']
        for upload in [SimpleUploadedFile('bad.png', b'not an image', content_type='image/png'), SimpleUploadedFile('bad.svg', b'<svg/>', content_type='image/svg+xml'), SimpleUploadedFile('huge.png', b'0' * (10 * 1024 * 1024 + 1), content_type='image/png')]:
            response = self.client.post(self.url + 'media/', {'image': upload}, format='multipart', HTTP_IF_MATCH=revision)
            self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(self.client.post(self.url + 'media/', {'image': self.image()}, format='multipart', HTTP_IF_MATCH='stale').status_code, 409)

    def test_legacy_publish_stays_disabled(self):
        response = self.client.post(f'/api/dashboard/businesses/{self.business.pk}/website/publish/', {}, format='json')
        self.assertEqual(response.status_code, 404)

