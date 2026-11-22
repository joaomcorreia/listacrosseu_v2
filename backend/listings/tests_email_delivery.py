from listings.testing_email_transactions import CommittedEmailTestCase
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.exceptions import ImproperlyConfigured
from django.db import transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from listings.api.dashboard import _send_account_verification, _send_password_reset, _verified_account
from listings.email_delivery import EmailCooldown, email_url, notify_after_commit, send_mail
from listings.claim_flow import send_claim_approval_notification, send_category_approval_notification, send_claim_received_notification
from listings.models import AccountVerificationToken, PasswordResetToken, Business, BusinessClaimRequest, CategorySuggestion, Category, City, Country


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                   FRONTEND_SITE_URL="https://staging.listacross.eu", DEBUG=False,
                   ACCOUNT_FROM_EMAIL="staging@listacross.eu", LISTING_FROM_EMAIL="staging@listacross.eu",
                   TRANSACTIONAL_REPLY_TO_EMAIL="support@listacross.eu")
class EmailDeliveryTests(CommittedEmailTestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = get_user_model().objects.create_user("mail-audit@example.test", "mail-audit@example.test", "safe-password-123")

    def old_token(self, model=AccountVerificationToken):
        token = model.objects.create(user=self.user, expires_at=timezone.now() + timedelta(hours=1))
        model.objects.filter(pk=token.pk).update(created_at=timezone.now() - timedelta(minutes=2))
        return token

    def test_resend_never_counts_as_verification(self):
        old = self.old_token()
        token = _send_account_verification(self.user)
        old.refresh_from_db()
        self.assertIsNone(old.used_at)
        self.assertGreater(old.expires_at, timezone.now())
        self.assertFalse(_verified_account(self.user))
        self.assertEqual(self.client.get(f"/api/account/verify/?token={old.token}").status_code, 200)
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        self.assertTrue(_verified_account(self.user))
        self.assertIsNone(_send_account_verification(self.user))
        self.assertEqual(len(mail.outbox), 1)

    def test_cooldown_preserves_pending_link_and_does_not_send(self):
        token = _send_account_verification(self.user)
        response = self.client.post('/api/account/resend-verification/', {'email': self.user.email})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['retry_after'], 60)
        self.assertEqual(AccountVerificationToken.objects.filter(user=self.user).count(), 1)
        token.refresh_from_db()
        self.assertGreater(token.expires_at, timezone.now())
        self.assertEqual(len(mail.outbox), 1)

    def test_registration_email_link_and_single_use(self):
        response = self.client.put('/api/dashboard/auth/', {'email': 'new@example.test', 'password': 'safe-password-123'}, format='json')
        self.assertEqual(response.status_code, 201)
        message = mail.outbox[-1]
        self.assertEqual(message.from_email, 'ListAcross EU <staging@listacross.eu>')
        self.assertEqual(message.reply_to, ['support@listacross.eu'])
        self.assertIn('https://staging.listacross.eu/en/verify-account?token=', message.body)
        token = AccountVerificationToken.objects.get(user__email='new@example.test')
        self.assertEqual(self.client.get(f'/api/account/verify/?token={token.token}').status_code, 200)
        self.assertEqual(self.client.get(f'/api/account/verify/?token={token.token}').status_code, 200)

    def test_registration_delivery_failure_preserves_pending_account(self):
        with patch('listings.api.dashboard.send_mail', side_effect=OSError('SMTP unavailable')):
            response = self.client.put('/api/dashboard/auth/', {'email': 'failed@example.test', 'password': 'safe-password-123'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertTrue(get_user_model().objects.filter(email='failed@example.test').exists())
        self.assertEqual(AccountVerificationToken.objects.get(user__email='failed@example.test').delivery_error_type, 'OSError')

    def test_reset_failure_preserves_previous_link(self):
        old = self.old_token(PasswordResetToken)
        with patch('listings.api.dashboard.send_mail', side_effect=OSError('unavailable')):
            with self.assertRaises(OSError):
                _send_password_reset(self.user)
        old.refresh_from_db()
        self.assertIsNone(old.used_at)
        self.assertGreater(old.expires_at, timezone.now())
        self.assertEqual(PasswordResetToken.objects.filter(user=self.user).count(), 1)

    def test_reset_cooldown_and_staging_link(self):
        token = _send_password_reset(self.user)
        with self.assertRaises(EmailCooldown):
            _send_password_reset(self.user)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(f'https://staging.listacross.eu/en/reset-password?token={token.token}', mail.outbox[0].body)

    def test_malformed_expired_and_unverified_reset_fail_cleanly(self):
        expired = self.old_token(PasswordResetToken)
        PasswordResetToken.objects.filter(pk=expired.pk).update(expires_at=timezone.now()-timedelta(seconds=1))
        unverified = PasswordResetToken.objects.create(user=self.user, expires_at=timezone.now()+timedelta(hours=1))
        for token in ('', 'invalid', str(expired.token), str(unverified.token)):
            with self.subTest(token=token):
                response = self.client.post('/api/account/password-reset/confirm/', {'token': token, 'new_password': 'different-password-123', 'confirm_password': 'different-password-123'})
                self.assertEqual(response.status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('safe-password-123'))

    def test_invalid_origin_never_falls_back_to_production(self):
        for origin in ('', 'http://localhost:3004', 'https://example.test/path', 'https://user:pass@example.test', 'http://staging.listacross.eu'):
            with self.subTest(origin=origin), override_settings(FRONTEND_SITE_URL=origin, PUBLIC_SITE_URL='', ALLOWED_HOSTS=['listacross.eu']):
                with self.assertRaises(ImproperlyConfigured):
                    email_url('/en/verify-account')

    def test_zero_delivery_is_failure(self):
        with patch('listings.email_delivery.EmailMessage.send', return_value=0), self.assertRaises(RuntimeError):
            send_mail('subject', 'body', 'staging@listacross.eu', [self.user.email])

    def listing(self):
        country = Country.objects.create(name='Email Country', slug='email-country', code='EC')
        city = City.objects.create(country=country, name='Email City', slug='email-city')
        category = Category.objects.create(name='Email Category', slug='email-category')
        return Business.objects.create(name='Email Listing', country=country, city=city, category=category, is_published=True)

    def test_existing_notifications_have_correct_recipient_and_approval_link(self):
        business = self.listing()
        claim = BusinessClaimRequest.objects.create(listing=business, owner=self.user, email=self.user.email, business_name=business.name, status="verified")
        suggestion = CategorySuggestion.objects.create(listing=business, category=business.category, proposed_name=business.category.name, status='approved', submitter_email=self.user.email)
        send_claim_received_notification(claim)
        send_claim_approval_notification(claim)
        send_category_approval_notification(suggestion)
        self.assertEqual(len(mail.outbox), 3)
        for message in mail.outbox:
            self.assertEqual(message.to, [self.user.email])
            self.assertEqual(message.from_email, 'ListAcross EU <staging@listacross.eu>')
        for message in mail.outbox[1:]:
            self.assertIn(email_url(business.get_canonical_path('en')), message.body)
        self.assertIn('applied to your listing', mail.outbox[-1].body)

    def test_failed_notification_does_not_rollback_listing(self):
        business = self.listing()
        with self.assertLogs('listings.email_delivery', level='ERROR') as logs, self.captureOnCommitCallbacks(execute=True):
            with transaction.atomic():
                business.name = 'Saved despite SMTP failure'
                business.save(update_fields=['name'])
                notify_after_commit(lambda record: (_ for _ in ()).throw(OSError('secret-value')), business)
        business.refresh_from_db()
        self.assertEqual(business.name, 'Saved despite SMTP failure')
        self.assertNotIn('secret-value', str(logs.output))

    def test_rollback_never_sends_notification(self):
        with self.captureOnCommitCallbacks(execute=True):
            try:
                with transaction.atomic():
                    notify_after_commit(lambda record: send_mail('test', 'body', 'staging@listacross.eu', [record.email]), self.user)
                    raise ValueError('roll back')
            except ValueError:
                pass
        self.assertEqual(len(mail.outbox), 0)

    def test_listing_verification_failure_preserves_business_and_account(self):
        business = self.listing()
        count = Business.objects.count()
        with patch('listings.api.dashboard.send_mail', side_effect=OSError('SMTP unavailable')):
            response = self.client.post('/api/dashboard/create-business/', {
                'name': 'Failed Email Submission', 'primary_language': 'en',
                'description': 'A test submission', 'email': 'failed-listing@example.test',
                'country_id': business.country_id, 'city_id': business.city_id, 'category_id': business.category_id,
            }, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Business.objects.count(), count + 1)
        self.assertTrue(get_user_model().objects.filter(email='failed-listing@example.test').exists())

    def test_authenticated_submission_survives_notification_failure(self):
        AccountVerificationToken.objects.create(user=self.user, used_at=timezone.now(), expires_at=timezone.now()+timedelta(hours=1))
        business = self.listing()
        self.client.force_authenticate(self.user)
        with patch('listings.claim_flow.send_mail', side_effect=OSError('SMTP unavailable')):
            with self.assertLogs('listings.email_delivery', level='ERROR'), self.captureOnCommitCallbacks(execute=True):
                response = self.client.post('/api/dashboard/create-business/', {
                    'name': 'Saved Email Submission', 'primary_language': 'en',
                    'description': 'A test submission', 'email': self.user.email,
                    'country_id': business.country_id, 'city_id': business.city_id, 'category_id': business.category_id,
                }, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertTrue(Business.objects.filter(pk=response.data['id']).exists())

    def test_resend_verification_csrf_for_authenticated_unverified_user(self):
        self.old_token()
        client = APIClient(enforce_csrf_checks=True)
        client.get('/api/dashboard/auth/')
        csrf = client.cookies['csrftoken'].value
        client.force_login(self.user)
        self.assertEqual(client.post('/api/account/resend-verification/', {'email': self.user.email}).status_code, 403)
        self.assertEqual(client.post('/api/account/resend-verification/', {'email': self.user.email}, HTTP_X_CSRFTOKEN=csrf).status_code, 200)

    def test_category_retry_only_sends_approved_and_never_reapplies_categories(self):
        from django.contrib import admin
        from listings.admin import CategorySuggestionAdmin
        business = self.listing()
        approved = CategorySuggestion.objects.create(listing=business, category=business.category, proposed_name='Approved', status='approved', submitter_email=self.user.email)
        CategorySuggestion.objects.create(listing=business, proposed_name='Pending', status='pending', submitter_email=self.user.email)
        original_category = business.category_id
        with self.captureOnCommitCallbacks(execute=True):
            CategorySuggestionAdmin(CategorySuggestion, admin.site).resend_approval_notifications(None, CategorySuggestion.objects.all())
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(approved.proposed_name, mail.outbox[0].body)
        business.refresh_from_db()
        self.assertEqual(business.category_id, original_category)
