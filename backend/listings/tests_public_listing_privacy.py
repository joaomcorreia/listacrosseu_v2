import json

from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.models import Business, Category, City, Country


@override_settings(GENERATED_WEBSITES_ENABLED=True)
class AnonymousPublicListingPrivacyTests(TestCase):
    def setUp(self):
        country = Country.objects.create(name="Test Country", code="TC", slug="test-country")
        city = City.objects.create(country=country, name="Test City", slug="test-city")
        category = Category.objects.create(name="Test Services", slug="test-services", is_public=True)
        self.login_email = "private-login@example.test"
        self.business_contact_email = "private-contact@example.test"
        self.business = Business.objects.create(
            name="Public Test Listing",
            slug="public-test-listing",
            country=country,
            city=city,
            category=category,
            tier="claimed",
            is_published=True,
            premium_sidebar={
                "_dashboard": {
                    "email": self.login_email,
                    "visibility": {"email": False},
                },
                "_claimed_listing": {
                    "draft": {"email": self.login_email},
                    "published": {
                        "name": "Public Test Listing",
                        "description": "Public description.",
                        "contact_email": self.business_contact_email,
                        "visibility": {"email": False},
                    },
                    "status": "published",
                },
                "contact_email": self.business_contact_email,
                "sidebar_highlight": "Public highlight",
                "services": ["Public service"],
            },
        )
        self.client = APIClient()

    def assert_no_private_listing_data(self, payload):
        serialized = json.dumps(payload)
        self.assertNotIn(self.login_email, serialized)
        self.assertNotIn(self.business_contact_email, serialized)
        self.assertNotIn("_dashboard", serialized)
        self.assertNotIn("_claimed_listing", serialized)
        self.assertNotIn("_website", serialized)

    def test_anonymous_detail_list_search_and_homepage_responses_exclude_private_email(self):
        responses = [
            self.client.get(f"/api/listings/businesses/{self.business.slug}/"),
            self.client.get("/api/listings/businesses/", {"page_size": 100}),
            self.client.get("/api/listings/businesses/search/", {"q": "Public Test Listing"}),
            self.client.get("/api/listings/businesses/homepage-claimed/"),
        ]
        for response in responses:
            self.assertEqual(response.status_code, 200)
            self.assert_no_private_listing_data(response.data)

        detail = responses[0].data
        self.assertEqual(detail["premium_sidebar"]["sidebar_highlight"], "Public highlight")
        self.assertEqual(detail["premium_sidebar"]["services"], ["Public service"])
        self.assertFalse(detail["visibility"]["email"])
        self.assertEqual(detail["contact_email"], "")

    def test_explicitly_visible_business_contact_remains_public(self):
        sidebar = dict(self.business.premium_sidebar)
        claimed = dict(sidebar["_claimed_listing"])
        published = dict(claimed["published"])
        published["visibility"] = {"email": True}
        published["contact_email"] = "intentionally-published@example.test"
        sidebar["_claimed_listing"] = {**claimed, "published": published}
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        response = self.client.get(f"/api/listings/businesses/{self.business.slug}/")

        self.assertEqual(response.status_code, 200)
        self.assertNotIn(self.login_email, json.dumps(response.data))
        self.assertNotIn("_dashboard", json.dumps(response.data))
        self.assertEqual(response.data["contact_email"], "intentionally-published@example.test")

    def test_anonymous_generated_website_hides_private_contact_email(self):
        sidebar = dict(self.business.premium_sidebar)
        sidebar["_website"] = {
            "published": True,
            "published_snapshot": {
                "website_slug": "public-test-site",
                "contact": {
                    "email": self.business_contact_email,
                    "visibility": {"email": False},
                },
            },
        }
        self.business.premium_sidebar = sidebar
        self.business.save(update_fields=["premium_sidebar"])

        response = self.client.get("/api/listings/generated-websites/public-test-site/")

        self.assertEqual(response.status_code, 200)
        self.assert_no_private_listing_data(response.data)
        self.assertEqual(response.data["website"]["contact"]["email"], "")
