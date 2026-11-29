from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.api.website_editor import make_preview_token
from listings.models import Business, BusinessClaimRequest, Category, Country
from listings.sitemaps import GeneratedWebsiteSitemap
from unittest.mock import patch


@override_settings(GENERATED_WEBSITES_ENABLED=True)
class GeneratedWebsitePreviewSecurityTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user("preview-owner", email="owner@example.test")
        self.other = user_model.objects.create_user("preview-other", email="other@example.test")
        self.staff = user_model.objects.create_user("preview-staff", email="staff@example.test", is_staff=True)
        country = Country.objects.create(name="Preview Country", code="PV", slug="preview-country")
        category = Category.objects.create(name="Preview Category", slug="preview-category")
        self.business = Business.objects.create(
            name="Private Preview Fixture", slug="private-preview-fixture", country=country,
            category=category, tier="claimed", is_published=True,
            premium_sidebar={"_website": {
                "website_slug": "private-preview-fixture",
                "status": "draft",
                "published": False,
                "page_title": "Private fixture draft",
                "contact_form": {"enabled": True, "recipient_email": "owner@example.test"},
                "published_snapshot": {"website_slug": "private-preview-fixture", "page_title": "Old snapshot"},
            }},
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, owner=self.owner, email=self.owner.email,
            business_name=self.business.name, status="verified",
        )
        token = make_preview_token(self.business)
        self.preview_url = f"/api/listings/generated-websites/private-preview-fixture/?preview_token={token}"
        self.public_url = "/api/listings/generated-websites/private-preview-fixture/"

    def test_preview_api_requires_verified_owner_or_staff_and_is_not_cacheable(self):
        self.assertEqual(APIClient().get(self.preview_url).status_code, 404)

        other = APIClient()
        other.force_authenticate(self.other)
        self.assertEqual(other.get(self.preview_url).status_code, 404)

        owner = APIClient()
        owner.force_authenticate(self.owner)
        owner_response = owner.get(self.preview_url)
        self.assertEqual(owner_response.status_code, 200)
        self.assertEqual(owner_response.data["website"]["page_title"], "Private fixture draft")
        self.assertEqual(owner_response["Cache-Control"], "private, no-store")
        self.assertEqual(owner_response["X-Robots-Tag"], "noindex, nofollow")

        staff = APIClient()
        staff.force_authenticate(self.staff)
        self.assertEqual(staff.get(self.preview_url).status_code, 200)

    def test_unpublished_or_legacy_implicit_snapshots_are_not_public_or_sitemapped(self):
        self.assertEqual(APIClient().get(self.public_url).status_code, 404)
        with patch(
            "listings.sitemaps.public_businesses",
            return_value=Business.objects.filter(pk=self.business.pk),
        ):
            self.assertEqual(GeneratedWebsiteSitemap().items(), [])

        self.business.premium_sidebar["_website"].pop("published", None)
        self.business.save(update_fields=["premium_sidebar"])
        self.assertEqual(APIClient().get(self.public_url).status_code, 404)
        with patch(
            "listings.sitemaps.public_businesses",
            return_value=Business.objects.filter(pk=self.business.pk),
        ):
            self.assertEqual(GeneratedWebsiteSitemap().items(), [])

    def test_explicit_legacy_published_status_keeps_its_public_url(self):
        website = self.business.premium_sidebar["_website"]
        website.pop("published", None)
        website["status"] = "published"
        self.business.premium_sidebar["_website"] = website
        self.business.save(update_fields=["premium_sidebar"])

        public = APIClient().get(self.public_url)
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["website"]["page_title"], "Old snapshot")
        with patch(
            "listings.sitemaps.public_businesses",
            return_value=Business.objects.filter(pk=self.business.pk),
        ):
            self.assertEqual(GeneratedWebsiteSitemap().items(), [self.business])

    def test_private_preview_contact_form_cannot_send_email(self):
        client = APIClient()
        client.force_authenticate(self.owner)
        response = client.post(
            self.public_url + "contact/?preview_token=invalid",
            {"name": "Fixture Visitor", "email": "visitor@example.test", "message": "Not sent"},
            format="json",
        )
        self.assertEqual(response.status_code, 404)


