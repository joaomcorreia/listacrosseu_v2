from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

from django.db import DatabaseError, OperationalError, close_old_connections
from django.test import TransactionTestCase, override_settings
from rest_framework.test import APIClient, APIRequestFactory

from listings.models import Business, Category, City, Country, RegistrationGuard
from listings.verification_funnel import allow_generated_website_contact


@override_settings(
    GENERATED_WEBSITES_ENABLED=True,
    DEFAULT_FROM_EMAIL="noreply@example.test",
)
class GeneratedWebsiteContactRateLimitTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        self.country = Country.objects.create(name="Contact test country", code="TC", slug="contact-test-country")
        self.city = City.objects.create(country=self.country, name="Contact test city", slug="contact-test-city")
        self.category = Category.objects.create(name="Contact test category", slug="contact-test-category")

    def make_site(self, index=0, recipient=None, enabled=True):
        slug = f"contact-test-site-{index}"
        recipient = recipient or f"destination-{index}@example.test"
        website = {
            "published": True,
            "website_slug": slug,
            "published_snapshot": {
                "website_slug": slug,
                "contact_form": {"enabled": enabled, "recipient_email": recipient},
            },
        }
        return Business.objects.create(
            name=f"Contact Test Site {index}",
            slug=f"contact-test-business-{index}",
            tier="claimed",
            country=self.country,
            city=self.city,
            category=self.category,
            premium_sidebar={"_website": website},
        ), recipient

    @staticmethod
    def submit(slug, remote_addr="192.0.2.10", **headers):
        return APIClient().post(
            f"/api/generated-websites/{slug}/contact/",
            {"name": "Test sender", "email": "sender@example.test", "message": "Hello"},
            format="json",
            REMOTE_ADDR=remote_addr,
            **headers,
        )

    def test_legitimate_submission_sends_to_published_recipient(self):
        business, recipient = self.make_site()
        with patch("listings.api.website_editor.EmailMessage") as email_message:
            email_message.return_value.send.return_value = 1
            response = self.submit(business.premium_sidebar["_website"]["website_slug"])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["detail"], "Your message has been sent.")
        email_message.assert_called_once()
        self.assertEqual(email_message.call_args.args[3], [recipient])
        throttle_keys = list(RegistrationGuard.objects.values_list("email_key", flat=True))
        self.assertEqual(len(throttle_keys), 3)
        self.assertTrue(all(len(key) == 64 for key in throttle_keys))
        self.assertNotIn(recipient, throttle_keys)
        self.assertNotIn("192.0.2.10", throttle_keys)

    def test_client_limit_applies_across_many_destinations(self):
        sites = [self.make_site(index) for index in range(11)]
        with patch("listings.api.website_editor.EmailMessage.send", return_value=1):
            responses = [
                self.submit(business.premium_sidebar["_website"]["website_slug"], remote_addr="192.0.2.20")
                for business, _recipient in sites
            ]
        self.assertEqual([response.status_code for response in responses], [200] * 10 + [429])
        self.assertEqual(responses[-1].data, {"detail": "Unable to send your message right now. Please try later."})

    def test_destination_limit_applies_across_clients(self):
        business, _recipient = self.make_site(20, "shared-destination@example.test")
        slug = business.premium_sidebar["_website"]["website_slug"]
        with patch("listings.api.website_editor.EmailMessage.send", return_value=1):
            responses = [self.submit(slug, remote_addr=f"198.51.100.{index}") for index in range(1, 32)]
        self.assertEqual(sum(response.status_code == 200 for response in responses), 30)
        self.assertEqual(responses[-1].status_code, 429)
        self.assertEqual(responses[-1].data, {"detail": "Unable to send your message right now. Please try later."})

    def test_pair_limit_is_generic_and_does_not_disclose_recipient(self):
        business, recipient = self.make_site(30)
        slug = business.premium_sidebar["_website"]["website_slug"]
        with patch("listings.api.website_editor.EmailMessage.send", return_value=1):
            responses = [self.submit(slug) for _ in range(4)]
        self.assertEqual([response.status_code for response in responses], [200, 200, 200, 429])
        self.assertNotIn(recipient, str(responses[-1].data))
        self.assertNotIn(slug, str(responses[-1].data))

    def test_unavailable_site_and_disabled_form_have_identical_not_found_body(self):
        business, _recipient = self.make_site(35, enabled=False)
        slug = business.premium_sidebar["_website"]["website_slug"]
        disabled = self.submit(slug)
        missing = self.submit("not-a-real-contact-site")
        self.assertEqual(disabled.status_code, 404)
        self.assertEqual(disabled.status_code, missing.status_code)
        self.assertEqual(disabled.data, missing.data)

    def test_arbitrary_forwarded_headers_cannot_bypass_client_limit(self):
        sites = [self.make_site(40 + index) for index in range(11)]
        with patch("listings.api.website_editor.EmailMessage.send", return_value=1):
            responses = [
                self.submit(
                    business.premium_sidebar["_website"]["website_slug"],
                    remote_addr="192.0.2.40",
                    HTTP_X_FORWARDED_FOR=f"203.0.113.{index}",
                )
                for index, (business, _recipient) in enumerate(sites, start=1)
            ]
        self.assertEqual([response.status_code for response in responses], [200] * 10 + [429])

    @override_settings(REST_FRAMEWORK={"NUM_PROXIES": 1})
    def test_trusted_proxy_uses_sanitized_rightmost_address(self):
        business, _recipient = self.make_site(60)
        slug = business.premium_sidebar["_website"]["website_slug"]
        with patch("listings.api.website_editor.EmailMessage.send", return_value=1):
            responses = [
                self.submit(
                    slug,
                    remote_addr="10.0.0.2",
                    HTTP_X_FORWARDED_FOR=f"203.0.113.{index}, 198.51.100.60",
                )
                for index in range(1, 5)
            ]
        self.assertEqual([response.status_code for response in responses], [200, 200, 200, 429])

    def test_shared_storage_failure_returns_generic_error_without_sending(self):
        business, _recipient = self.make_site(70)
        slug = business.premium_sidebar["_website"]["website_slug"]
        with (
            patch("listings.verification_funnel.RegistrationGuard.objects.get_or_create", side_effect=OperationalError("unavailable")),
            patch("listings.api.website_editor.EmailMessage.send") as send,
        ):
            response = self.submit(slug)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data, {"detail": "Unable to send your message right now. Please try later."})
        send.assert_not_called()

    def test_concurrent_worker_instances_share_the_pair_budget(self):
        factory = APIRequestFactory()

        def consume_from_worker(_index):
            close_old_connections()
            request = factory.post("/", REMOTE_ADDR="192.0.2.88")
            try:
                return allow_generated_website_contact(request, "concurrent@example.test")
            except DatabaseError:
                # SQLite may reject a contending writer; the API maps that to 503.
                return None
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=8) as pool:
            outcomes = list(pool.map(consume_from_worker, range(8)))
        accepted = sum(outcome is True for outcome in outcomes)
        self.assertGreater(accepted, 0)
        self.assertLessEqual(accepted, 3)
        self.assertTrue(all(outcome in {True, False, None} for outcome in outcomes))
