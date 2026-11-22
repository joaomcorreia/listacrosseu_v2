from types import SimpleNamespace
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.cache import cache
from django.db import connection, transaction
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from .defaults import DEFAULTS, sample_context
from .models import EmailTemplate
from .service import email_content, render_content, validate_content


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
                   FRONTEND_SITE_URL='https://staging.listacross.eu',
                   ACCOUNT_FROM_EMAIL='welcome@example.test', LISTING_FROM_EMAIL='info@example.test',
                   TRANSACTIONAL_REPLY_TO_EMAIL='support@example.test')
class EmailTemplateTests(TestCase):
    def live_claim(self, email, name):
        from listings.models import Business, Country, BusinessClaimRequest
        country, _ = Country.objects.get_or_create(code='XC', defaults={'name': 'Mail fixture', 'slug': 'mail-fixture'})
        business = Business.objects.create(name=name, country=country, is_published=True)
        return BusinessClaimRequest.objects.create(listing=business, email=email, business_name=name, status='verified')

    def setUp(self):
        cache.clear()
        self.staff = get_user_model().objects.create_user('template-staff', is_staff=True)
        self.normal = get_user_model().objects.create_user('template-user')
        self.client = APIClient()
        self.client.force_authenticate(self.staff)
        self.base = '/api/operations/email-templates/'
        self.key = 'account_verification'
        self.payload = {'subject': 'Hello {{first_name}}', 'text_body': 'Verify: {{verification_url}}', 'enabled': True}

    def test_seed_retrieval_and_safe_variables(self):
        self.assertEqual(EmailTemplate.objects.count(), 6)
        response = self.client.get(self.base)
        self.assertEqual(response.status_code, 200)
        self.assertIn('no-store', response['Cache-Control'])
        self.assertEqual(len(response.data), 6)
        self.assertEqual(response.data[0]['key'], self.key)
        self.assertEqual(set(response.data[0]['variables']), {'first_name', 'verification_url'})
        for key, default in DEFAULTS.items():
            row = EmailTemplate.objects.get(key=key)
            # Historical migration seeds stay immutable; existing overrides
            # remain data and are updated through the template operations API.
            if key != 'listing_submission':
                self.assertEqual((row.subject, row.text_body), (default['subject'], default['text_body']))
            validate_content(key, row.subject, row.text_body)

    def test_listing_live_reset_preview_test_send_and_real_delivery(self):
        from listings.claim_flow import send_claim_received_notification
        key = 'listing_submission'
        others = list(EmailTemplate.objects.exclude(key=key).values())
        result = self.client.post(self.base+key+'/reset/', {}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['display_name'], 'Listing is live')
        self.assertEqual(result.data['key'], key)
        self.assertEqual(result.data['subject'], 'Your ListAcross EU listing is now live')
        self.assertEqual(set(result.data['variables']), {'business_name'})
        row = EmailTemplate.objects.get(key=key)
        payload = {'subject': row.subject, 'text_body': row.text_body, 'enabled': True}
        preview = self.client.post(self.base+key+'/preview/', payload, format='json')
        self.assertEqual(preview.status_code, 200)
        self.assertIn('Thank you for listing your business, Example Business, on ListAcross EU.', preview.data['text_body'])
        self.assertNotIn('{{', preview.data['text_body'])
        self.assertNotIn('approved', preview.data['text_body'])
        self.assertEqual(self.client.post(self.base+key+'/test/', {**payload, 'recipient': 'info@example.test'}, format='json').status_code, 200)
        self.assertEqual(mail.outbox[-1].subject, '[TEST] Your ListAcross EU listing is now live')
        send_claim_received_notification(self.live_claim('owner@example.test', 'Example & Sons'))
        self.assertEqual(mail.outbox[-1].subject, 'Your ListAcross EU listing is now live')
        self.assertIn('Example & Sons', mail.outbox[-1].body)
        self.assertIn('opening hours, services', mail.outbox[-1].body)
        self.assertEqual(list(EmailTemplate.objects.exclude(key=key).values()), others)

    def test_save_preview_no_write_test_and_reset(self):
        url = self.base+self.key+'/'
        old = EmailTemplate.objects.get(key=self.key).updated_at
        result = self.client.post(url+'preview/', self.payload, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data['subject'], 'Hello Alex')
        self.assertEqual(EmailTemplate.objects.get(key=self.key).updated_at, old)
        result = self.client.post(url+'test/', {**self.payload, 'recipient': 'info@example.test'}, format='json')
        self.assertEqual(result.status_code, 200)
        self.assertEqual(mail.outbox[0].subject, '[TEST] Hello Alex')
        self.assertIn('example.invalid', mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].from_email, 'ListAcross EU <welcome@example.test>')
        self.assertEqual(mail.outbox[0].reply_to, ['support@example.test'])
        self.assertEqual(mail.outbox[0].content_subtype, 'plain')
        self.assertEqual(EmailTemplate.objects.get(key=self.key).updated_at, old)
        self.assertEqual(self.client.post(url+'save/', self.payload, format='json').status_code, 200)
        self.assertEqual(email_content(self.key, sample_context(self.key))[0], 'Hello Alex')
        self.assertEqual(self.client.get(self.base).data[0]['subject'], 'Hello {{first_name}}')
        self.assertEqual(self.client.post(url+'reset/', {}, format='json').status_code, 200)
        self.assertEqual(email_content(self.key, sample_context(self.key))[0], DEFAULTS[self.key]['subject'])

    def test_authenticated_listing_creation_triggers_live_template(self):
        from listings.models import Business, Category, City, Country
        key = 'listing_submission'
        self.client.post(self.base+key+'/reset/', {}, format='json')
        owner = get_user_model().objects.create_user('listing-live-owner', email='owner@example.test')
        from listings.models import AccountVerificationToken
        from django.utils import timezone
        from datetime import timedelta
        AccountVerificationToken.objects.create(user=owner, used_at=timezone.now(), expires_at=timezone.now()+timedelta(hours=1))
        country = Country.objects.create(name='Live Country', code='LX', slug='live-country')
        city = City.objects.create(name='Live City', country=country, slug='live-city')
        category = Category.objects.create(name='Live Services', slug='live-services', is_public=True)
        self.client.force_authenticate(owner)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post('/api/dashboard/create-business/', {
                'name': 'Live Template Business', 'country_id': country.pk, 'city_id': city.pk,
                'category_id': category.pk, 'description': 'A useful local business description.',
                'account_email': owner.email, 'address': '1 Main Street', 'postal_code': '1000',
                'primary_language': 'en',
            }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(Business.objects.filter(pk=response.data['id']).exists())
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].subject, 'Your ListAcross EU listing is now live')
        self.assertIn('Thank you for listing your business, Live Template Business, on ListAcross EU.', mail.outbox[0].body)
        self.assertNotIn('when it is approved', mail.outbox[0].body)

    def test_reject_unknown_expressions_headers_empty_and_other_flow_variables(self):
        for text in ['{{unknown}}', '{{reset_url}}', '{{first_name.upper}}', '{% include "x" %}', '{{first_name|safe}}', '{{first_name', '']:
            with self.subTest(text=text):
                self.assertEqual(self.client.post(self.base+self.key+'/save/', {**self.payload, 'text_body': text}, format='json').status_code, 400)
        self.assertEqual(self.client.post(self.base+self.key+'/save/', {**self.payload, 'subject': 'x\r\nBcc: x'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(self.base+self.key+'/save/', {**self.payload, 'from_email': 'attacker@example.test'}, format='json').status_code, 400)
        self.assertEqual(self.client.post(self.base+'arbitrary/save/', self.payload, format='json').status_code, 404)

    def test_replacement_is_single_pass_and_subject_injection_falls_back(self):
        EmailTemplate.objects.filter(key=self.key).update(**self.payload)
        self.assertEqual(email_content(self.key, {'first_name': '{{reset_url}}', 'verification_url': 'safe'})[0], 'Hello {{reset_url}}')
        self.assertEqual(email_content(self.key, {'first_name': 'x\nBcc: bad', 'verification_url': 'safe'})[0], DEFAULTS[self.key]['subject'])

    def test_fallback_missing_disabled_corrupt_and_missing_context(self):
        expected = render_content(self.key, DEFAULTS[self.key]['subject'], DEFAULTS[self.key]['text_body'], sample_context(self.key))
        for changes in [{'enabled': False}, {'subject': '{{not_allowed}}'}, {'text_body': '{% invalid %}'}]:
            EmailTemplate.objects.filter(key=self.key).update(**changes)
            self.assertEqual(email_content(self.key, sample_context(self.key)), expected)
            EmailTemplate.objects.filter(key=self.key).update(subject=DEFAULTS[self.key]['subject'], text_body=DEFAULTS[self.key]['text_body'], enabled=True)
        EmailTemplate.objects.filter(key=self.key).update(subject='{{first_name}}')
        self.assertEqual(email_content(self.key, {'verification_url': sample_context(self.key)['verification_url']}), expected)
        EmailTemplate.objects.filter(key=self.key).delete()
        self.assertEqual(email_content(self.key, sample_context(self.key)), expected)

    def test_missing_table_fallback_preserves_callers_transaction_real_sql(self):
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute('ALTER TABLE transactional_emails_emailtemplate RENAME TO email_template_temporarily_missing')
            try:
                self.assertEqual(email_content(self.key, sample_context(self.key))[0], DEFAULTS[self.key]['subject'])
                self.assertTrue(get_user_model().objects.filter(pk=self.staff.pk).exists())
            finally:
                with connection.cursor() as cursor:
                    cursor.execute('ALTER TABLE email_template_temporarily_missing RENAME TO transactional_emails_emailtemplate')

    def test_permissions_csrf_and_test_failure(self):
        for user in [None, self.normal]:
            self.client.force_authenticate(user)
            self.assertEqual(self.client.get(self.base).status_code, 403)
            for action in ['save','reset','preview','test']:
                self.assertEqual(self.client.post(self.base+self.key+'/'+action+'/', self.payload, format='json').status_code, 403)
        csrf = APIClient(enforce_csrf_checks=True);csrf.force_login(self.staff)
        self.assertEqual(csrf.post(self.base+self.key+'/save/', self.payload, format='json').status_code, 403)
        self.client.force_authenticate(self.staff)
        with patch('transactional_emails.api.send_mail', side_effect=OSError('secret must not leak')):
            result = self.client.post(self.base+self.key+'/test/', {**self.payload, 'recipient': 'info@example.test'}, format='json')
        self.assertEqual(result.status_code, 503)
        self.assertNotIn('secret', str(result.data))
        self.assertEqual(EmailTemplate.objects.get(key=self.key).subject, DEFAULTS[self.key]['subject'])

    def test_test_recipient_validation_and_rate_limit(self):
        for recipient in ['', 'bad', 'one@example.test,two@example.test', 'x\nBcc: bad@example.test']:
            self.assertEqual(self.client.post(self.base+self.key+'/test/', {**self.payload, 'recipient': recipient}, format='json').status_code, 400)
        cache.clear()
        for i in range(10):
            self.assertEqual(self.client.post(self.base+self.key+'/test/', {**self.payload, 'recipient': 'info@example.test'}, format='json').status_code, 200)
        self.assertEqual(self.client.post(self.base+self.key+'/test/', {**self.payload, 'recipient': 'info@example.test'}, format='json').status_code, 429)

    def test_all_six_real_delivery_functions_use_overrides(self):
        from listings.api.dashboard import _send_account_verification, _send_password_reset
        from listings.claim_flow import send_claim_approval_notification, send_category_approval_notification, send_claim_received_notification
        user = get_user_model().objects.create_user('new-template-account', email='person@example.test', first_name='Alex')
        for key in DEFAULTS: EmailTemplate.objects.filter(key=key).update(subject='Customized '+key)
        with self.captureOnCommitCallbacks(execute=True):
            _send_account_verification(user)
        _send_password_reset(user)
        claim=SimpleNamespace(email=user.email,business_name='Example',listing=None)
        suggestion=SimpleNamespace(submitter_email=user.email,proposed_name='Services',listing=None)
        send_claim_received_notification(self.live_claim(user.email, 'Example'));send_claim_approval_notification(claim);send_category_approval_notification(suggestion)
        from listings.category_suggestions import send_category_received_notification
        suggestion.submitted_by = user
        send_category_received_notification(suggestion)
        self.assertEqual([m.subject for m in mail.outbox], ['Customized '+k for k in DEFAULTS])
        self.assertEqual(mail.outbox[2].body, 'We received your listing for Example. We will notify you when it is approved.')
        self.assertEqual(mail.outbox[3].body, 'Your claim for Example has been approved and is now publicly claimed on ListAcross EU.')
        self.assertEqual(mail.outbox[4].body, 'Your category suggestion "Services" has been approved on ListAcross EU.')

    def test_conditional_default_copy_is_preserved(self):
        from listings.claim_flow import send_category_approval_notification, send_claim_approval_notification
        listing=SimpleNamespace(is_published=True,category_id=3,get_canonical_path=lambda lang: '/en/example')
        send_category_approval_notification(SimpleNamespace(submitter_email='x@example.test',proposed_name='New',listing=listing,category_id=3))
        self.assertEqual(mail.outbox[-1].body, 'Your category suggestion "New" has been approved on ListAcross EU. It has been applied to your listing.\n\nView your listing: https://staging.listacross.eu/en/example')
        send_claim_approval_notification(SimpleNamespace(email='x@example.test',business_name='Example',listing=listing))
        self.assertTrue(mail.outbox[-1].body.endswith('\n\nView your listing: https://staging.listacross.eu/en/example'))
        listing.is_published=False
        send_claim_approval_notification(SimpleNamespace(email='x@example.test',business_name='Example',listing=listing))
        self.assertNotIn('View your listing',mail.outbox[-1].body)

    def test_received_submission_deduplicates_and_failure_preserves_record(self):
        from listings.category_suggestions import ensure_category_suggestion
        from listings.models import CategorySuggestion
        with self.captureOnCommitCallbacks(execute=True):
            row = ensure_category_suggestion(proposed_name='New craft', email='person@example.test')
            duplicate = ensure_category_suggestion(proposed_name='New craft', email='person@example.test')
            self.assertEqual(row.pk, duplicate.pk)
            self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].subject, DEFAULTS['category_suggestion_received']['subject'])
        self.assertIn('New craft', mail.outbox[0].body)
        with patch('listings.category_suggestions.send_mail', side_effect=OSError('SMTP unavailable')):
            with self.assertLogs('listings.email_delivery', level='ERROR'):
                with self.captureOnCommitCallbacks(execute=True):
                    failed = ensure_category_suggestion(proposed_name='Other craft', email='person@example.test')
        self.assertTrue(CategorySuggestion.objects.filter(pk=failed.pk, status='pending').exists())

    def test_received_optional_values_overrides_fallback_and_no_recipient(self):
        from listings.category_suggestions import ensure_category_suggestion, send_category_received_notification
        key = 'category_suggestion_received'
        EmailTemplate.objects.filter(key=key).update(text_body='{{first_name}}|{{category_name}}|{{business_name}}')
        row = SimpleNamespace(submitter_email='person@example.test', submitted_by=None, listing=None, proposed_name='Craft')
        send_category_received_notification(row)
        self.assertEqual(mail.outbox[-1].body, '|Craft|')
        for changes in [{'enabled': False}, {'enabled': True, 'text_body': '{{unsupported}}'}]:
            EmailTemplate.objects.filter(key=key).update(**changes)
            send_category_received_notification(row)
            self.assertEqual(mail.outbox[-1].body, DEFAULTS[key]['text_body'].replace('{{category_name}}', 'Craft'))
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            ensure_category_suggestion(proposed_name='No recipient')
        self.assertEqual(callbacks, [])

    def test_received_seed_preserves_existing_customizations(self):
        from importlib import import_module
        from django.apps import apps
        key = 'category_suggestion_received'
        EmailTemplate.objects.filter(key=key).update(subject='Custom thank you')
        before = list(EmailTemplate.objects.values())
        import_module('transactional_emails.migrations.0002_category_suggestion_received').seed(apps, connection.schema_editor())
        self.assertEqual(list(EmailTemplate.objects.values()), before)
