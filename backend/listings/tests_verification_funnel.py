from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from PIL import Image
from io import BytesIO

from listings.models import AccountVerificationToken, Business, BusinessClaimRequest, Category, City, Country, ClaimWelcomeDelivery, RegistrationGuard
from listings.claim_flow import send_claim_received_notification


@override_settings(DEBUG=False, EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend', FRONTEND_SITE_URL='https://staging.listacross.eu')
class VerificationFunnelTests(TransactionTestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.country = Country.objects.create(name='Funnel country', code='FC', slug='fc')
        self.city = City.objects.create(country=self.country, name='Funnel city', slug='fcity')
        self.category = Category.objects.create(name='Funnel services', slug='fservices')
        self.payload = dict(name='Funnel business', email='funnel@example.test', description='Owner text', primary_language='en', country_id=self.country.pk, city_id=self.city.pk, category_id=self.category.pk)

    def create(self, **extra):
        return self.client.post('/api/dashboard/create-business/', {**self.payload, **extra}, format='json')

    def test_unverified_new_listing_upload_is_rejected_before_storage(self):
        png = BytesIO()
        Image.new('RGB', (8, 8), 'blue').save(png, format='PNG')
        with patch('listings.api.dashboard.send_mail') as send, patch('listings.api.dashboard.default_storage.save') as save:
            response = self.client.post('/api/dashboard/create-business/', {**self.payload, 'gallery': SimpleUploadedFile('test.png', png.getvalue(), content_type='image/png')}, format='multipart')
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn('verify your account', response.data['detail'].lower())
        send.assert_not_called()
        save.assert_not_called()
        self.assertFalse(Business.objects.exists())
        self.assertFalse(get_user_model().objects.exists())

    def test_repeat_listing_reuses_pending_data_and_one_email(self):
        self.assertEqual(self.create().status_code, 202)
        self.assertEqual(self.create(name='Retry changed name').status_code, 202)
        self.assertEqual(Business.objects.count(), 1)
        self.assertEqual(get_user_model().objects.count(), 1)
        self.assertEqual(len(mail.outbox), 1)

    def test_repeat_signup_recovers_without_password_change(self):
        data = dict(email=self.payload['email'], password='attacker-chosen-password')
        self.assertEqual(self.client.put('/api/dashboard/auth/', data).status_code, 202)
        self.assertEqual(self.client.put('/api/dashboard/auth/', {**data, 'password': 'attacker-password'}).status_code, 202)
        self.assertEqual(get_user_model().objects.count(), 1)
        self.assertFalse(get_user_model().objects.get().has_usable_password())
        self.assertEqual(len(mail.outbox), 1)

    def test_signup_does_not_require_or_store_a_preverification_password(self):
        response = self.client.put('/api/dashboard/auth/', {'email': self.payload['email']})
        self.assertEqual(response.status_code, 202)
        self.assertFalse(get_user_model().objects.get().has_usable_password())

    def test_signup_requests_share_the_ip_limit(self):
        statuses = [
            self.client.put(
                '/api/dashboard/auth/',
                {'email': f'signup-{index}@example.test'},
                REMOTE_ADDR='198.51.100.88',
            ).status_code
            for index in range(13)
        ]
        self.assertEqual(statuses, [202] * 12 + [429])

    def test_signup_then_listing_reuses_recent_link(self):
        self.client.put('/api/dashboard/auth/', dict(email=self.payload['email'], password='safe-password-123'))
        self.assertEqual(self.create().status_code, 202)
        token = AccountVerificationToken.objects.get()
        self.assertIsNotNone(token.claim_id)
        self.assertEqual(len(mail.outbox), 1)

    def test_verification_publishes_and_welcome_once_with_two_links(self):
        self.create()
        token = AccountVerificationToken.objects.get()
        other = AccountVerificationToken.objects.create(user=token.user, claim=token.claim, expires_at=timezone.now()+timedelta(hours=1))
        for link in (token, token, other):
            self.assertEqual(self.client.get(f'/api/account/verify/?token={link.token}').status_code, 200)
        self.assertTrue(Business.objects.get().is_published)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(ClaimWelcomeDelivery.objects.count(), 1)
        send_claim_received_notification(token.claim)
        self.assertEqual(len(mail.outbox), 2)

    def test_resend_cooldown_no_duplicates_and_no_early_publication(self):
        self.create()
        AccountVerificationToken.objects.update(created_at=timezone.now()-timedelta(minutes=2))
        endpoint = '/api/account/resend-verification/'
        self.assertEqual(self.client.post(endpoint, {'email': self.payload['email']}).status_code, 200)
        self.assertEqual(len(mail.outbox), 2)
        self.assertEqual(self.client.post(endpoint, {'email': self.payload['email']}).status_code, 429)
        self.assertEqual(Business.objects.count(), 1)
        self.assertFalse(Business.objects.get().is_published)

    def test_unknown_and_pending_resend_have_same_response(self):
        self.create()
        first = self.client.post('/api/account/resend-verification/', {'email': self.payload['email']})
        other = self.client.post('/api/account/resend-verification/', {'email': 'unknown@example.test'})
        self.assertEqual(first.data, other.data)

    def test_provider_failure_preserves_account_and_listing(self):
        with patch('listings.api.dashboard.send_mail', side_effect=OSError):
            self.assertEqual(self.create().status_code, 202)
        self.assertEqual(self.create().status_code, 202)
        self.assertFalse(Business.objects.get().is_published)
        self.assertEqual(AccountVerificationToken.objects.get().delivery_error_type, 'OSError')

    def test_verified_authenticated_listing_publishes_immediately(self):
        user = get_user_model().objects.create_user(self.payload['email'], self.payload['email'], 'safe-password-123')
        AccountVerificationToken.objects.create(user=user, used_at=timezone.now(), expires_at=timezone.now()+timedelta(hours=1))
        self.client.force_authenticate(user=user)
        self.assertEqual(self.create().status_code, 201)
        self.assertTrue(Business.objects.get().is_published)
        self.assertEqual(len(mail.outbox), 1)

    def claim(self, email):
        business = Business.objects.create(name='Imported listing', country=self.country, city=self.city, category=self.category, is_published=True)
        response = self.client.post('/api/claims', dict(business_id=business.pk, name='Claimant', email=email, password='safe-password-123', business_name=business.name, business_address='Street', business_post_code='1000'), format='json')
        self.assertEqual(response.status_code, 202, response.data)
        return BusinessClaimRequest.objects.get(listing=business)

    def test_anonymous_verified_email_cannot_activate_claim(self):
        user = get_user_model().objects.create_user('verified@example.test', 'verified@example.test', 'safe-password-123')
        AccountVerificationToken.objects.create(user=user, used_at=timezone.now(), expires_at=timezone.now()+timedelta(hours=1))
        claim = self.claim(user.email)
        self.assertEqual(claim.status, 'pending')
        self.assertTrue(claim.listing.is_published)
        self.assertEqual(ClaimWelcomeDelivery.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 1)

    def test_authenticated_unverified_retries_keep_one_pending_listing(self):
        user = get_user_model().objects.create_user(self.payload['email'], self.payload['email'], 'safe-password-123')
        self.client.force_authenticate(user=user)
        self.assertEqual(self.create().status_code, 201)
        self.assertEqual(self.create(name='Changed retry').status_code, 202)
        self.assertEqual(Business.objects.count(), 1)
        self.assertFalse(Business.objects.get().is_published)
        self.assertEqual(BusinessClaimRequest.objects.get().owner_id, user.pk)

    def test_imported_claim_stays_public_and_verifies_once(self):
        claim = self.claim('claim@example.test')
        self.assertTrue(claim.listing.is_published)
        token = AccountVerificationToken.objects.get(claim=claim)
        for _ in range(2):
            self.assertEqual(self.client.get(f'/api/account/verify/?token={token.token}').status_code, 200)
        claim.refresh_from_db()
        self.assertEqual(claim.status, 'verified')
        self.assertTrue(claim.listing.is_published)
        self.assertEqual(len(mail.outbox), 2)

    def test_unverified_claim_upload_is_rejected_before_email_or_storage(self):
        business = Business.objects.create(name='Imported media claim', country=self.country, city=self.city, category=self.category, is_published=True)
        payload = dict(business_id=business.pk, name='Claimant', email='claim-media@example.test', password='safe-password-123', business_name=business.name, business_address='Street', business_post_code='1000', logo=SimpleUploadedFile('logo.png', b'fixture', content_type='image/png'))
        with patch('listings.api.dashboard.send_mail') as send, patch('listings.api.views.default_storage.save') as save:
            response = self.client.post('/api/claims', payload, format='multipart')
        self.assertEqual(response.status_code, 403, response.data)
        send.assert_not_called()
        save.assert_not_called()
        self.assertFalse(BusinessClaimRequest.objects.filter(listing=business).exists())
