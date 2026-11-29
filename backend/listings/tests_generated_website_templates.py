from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, Category, City, Country
from listings.sitemaps import GeneratedWebsiteSitemap
from listings.services.generated_website_templates import generated_website_template_family


@override_settings(GENERATED_WEBSITES_ENABLED=True)
class GeneratedWebsiteTemplatePersistenceTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Template Country", code="TP", slug="template-country")
        self.city = City.objects.create(country=self.country, name="Template City", slug="template-city")
        self.category = Category.objects.create(name="Template Category", slug="template-category")
        self.owner = get_user_model().objects.create_user(username="template-owner", password="safe-password-123")
        self.business = Business.objects.create(
            name="Template Business", slug="template-business", country=self.country,
            city=self.city, category=self.category, tier="claimed",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Owner", email=self.owner.email,
            business_name=self.business.name, business_address="1 Template Way",
            business_post_code="1000", status="verified",
        )
        self.client.force_authenticate(self.owner)

    def create_draft(self):
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(response.status_code, 201)
        return response

    def test_canonical_template_ids_round_trip_through_the_website_api(self):
        created = self.create_draft()
        hero_before = created.data["website"]["sections"]["hero"]
        about_before = created.data["website"]["sections"]["about"]
        services_before = created.data["website"]["sections"]["services"]
        gallery_before = created.data["website"]["sections"]["gallery"]
        contact_before = created.data["website"]["contact"]
        for template_id in ("classic-business", "service-pro", "restaurant-editorial", "restaurant-modern", "restaurant-bistro", "restaurant-fine-dining", "astrology-cosmic"):
            with self.subTest(template_id=template_id):
                response = self.client.patch(
                    f"/api/dashboard/businesses/{self.business.id}/website/",
                    {"template_id": template_id}, format="json",
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["website"]["template_id"], template_id)
                self.assertEqual(response.data["website"]["sections"]["hero"], hero_before)
                self.assertEqual(response.data["website"]["sections"]["about"], about_before)
                self.assertEqual(response.data["website"]["sections"]["services"], services_before)
                self.assertEqual(response.data["website"]["sections"]["gallery"], gallery_before)
                self.assertEqual(response.data["website"]["contact"], contact_before)
                self.business.refresh_from_db()
                self.assertEqual(self.business.premium_sidebar["_website"]["template_id"], template_id)
                reloaded = self.client.get(f"/api/dashboard/businesses/{self.business.id}/website/")
                self.assertEqual(reloaded.status_code, 200)
                self.assertEqual(reloaded.data["website"]["template_id"], template_id)

    def test_website_get_provides_csrf_for_template_save(self):
        self.create_draft()
        strict_client = APIClient(enforce_csrf_checks=True)
        strict_client.force_authenticate(self.owner)
        get_response = strict_client.get(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(get_response.status_code, 200)
        csrf_token = strict_client.cookies.get("csrftoken").value
        patch_response = strict_client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"template_id": "restaurant-editorial"}, format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(patch_response.status_code, 200)
        self.assertEqual(patch_response.data["website"]["template_id"], "restaurant-editorial")

    def test_legacy_values_stay_readable_without_rewriting_stored_json(self):
        for template_id, family in (("editorial-v1", "classic-business"), ("barber", "classic-business")):
            with self.subTest(template_id=template_id):
                self.business.premium_sidebar = {"_website": {"template_id": template_id, "status": "draft", "website_slug": self.business.slug}}
                self.business.save(update_fields=["premium_sidebar"])
                response = self.client.get(f"/api/dashboard/businesses/{self.business.id}/website/")
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["website"]["template_id"], template_id)
                self.business.refresh_from_db()
                self.assertEqual(self.business.premium_sidebar["_website"]["template_id"], template_id)
                self.assertEqual(generated_website_template_family(template_id), family)

    def test_unknown_template_id_is_rejected_without_changing_the_draft(self):
        self.create_draft()
        before = self.client.get(f"/api/dashboard/businesses/{self.business.id}/website/").data["website"]["template_id"]
        response = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"template_id": "not-a-template"}, format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("template", response.data["detail"].lower())
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar["_website"]["template_id"], before)

    def test_appearance_overrides_are_sparse_and_resettable_without_content_loss(self):
        created = self.create_draft()
        content_before = created.data["website"]["content"]
        response = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"appearance": {"homepage": {"about": {"color": "#112233", "image": "/media/about.jpg"}}, "inner_page": {"hero": {"color": "#abcdef"}, "body": {"color": "#f8fafc"}}}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["website"]["appearance"]["homepage"]["about"], {"color": "#112233", "image": "/media/about.jpg"})
        self.assertEqual(response.data["website"]["content"]["tagline"], content_before["tagline"])
        self.assertEqual(response.data["website"]["content"]["description"], content_before["description"])
        self.assertEqual(response.data["website"]["content"]["category"], content_before["category"])

        reset = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"appearance": {"homepage": {}, "inner_page": {}}}, format="json",
        )
        self.assertEqual(reset.status_code, 200)
        self.assertEqual(reset.data["website"].get("appearance", {}), {})
        self.business.refresh_from_db()
        self.assertNotIn("appearance", self.business.premium_sidebar["_website"])

    def test_appearance_rejects_invalid_colors_and_keeps_valid_overrides(self):
        self.create_draft()
        response = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"appearance": {"homepage": {"hero": {"color": "red"}, "services": {"color": "#AABBCC"}, "unknown": {"color": "#000000"}}}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["website"]["appearance"], {"homepage": {"services": {"color": "#aabbcc"}}})

    def grant_paid_entitlement(self):
        self.business.refresh_from_db()
        self.business.premium_sidebar["_website"]["billing"] = {
            "paid_entitlement": {
                "status": "active",
                "provider": "test-provider",
                "reference": "test-template-publication",
            }
        }
        self.business.save(update_fields=["premium_sidebar"])

    def test_publish_copies_new_template_ids_into_public_snapshots(self):
        self.create_draft()
        self.grant_paid_entitlement()
        for template_id in ("restaurant-editorial", "astrology-cosmic"):
            with self.subTest(template_id=template_id):
                changed = self.client.patch(
                    f"/api/dashboard/businesses/{self.business.id}/website/",
                    {"template_id": template_id}, format="json",
                )
                self.assertEqual(changed.status_code, 200)
                published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
                self.assertEqual(published.status_code, 200)
                self.business.refresh_from_db()
                snapshot = self.business.premium_sidebar["_website"]["published_snapshot"]
                self.assertEqual(snapshot["template_id"], template_id)
                public = self.client.get(f"/api/listings/generated-websites/{snapshot['website_slug']}/")
                self.assertEqual(public.status_code, 200)
                self.assertEqual(public.data["website"]["template_id"], template_id)

    def test_legacy_published_snapshot_keeps_its_original_template_id(self):
        self.create_draft()
        changed = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"template_id": "editorial-v1"}, format="json",
        )
        self.assertEqual(changed.status_code, 200)
        self.grant_paid_entitlement()
        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
        self.assertEqual(published.status_code, 200)
        self.business.refresh_from_db()
        snapshot = self.business.premium_sidebar["_website"]["published_snapshot"]
        self.assertEqual(snapshot["template_id"], "editorial-v1")
        public = self.client.get(f"/api/listings/generated-websites/{snapshot['website_slug']}/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["website"]["template_id"], "editorial-v1")


    def test_sitemap_does_not_publish_snapshot_without_explicit_published_state(self):
        self.business.premium_sidebar = {"_website": {
            "website_slug": "private-template-draft",
            "published_snapshot": {"website_slug": "private-template-draft"},
            "status": "draft",
        }}
        self.business.is_published = True
        self.business.save(update_fields=["premium_sidebar", "is_published"])
        with patch(
            "listings.sitemaps.public_businesses",
            return_value=Business.objects.filter(pk=self.business.pk),
        ):
            self.assertEqual(GeneratedWebsiteSitemap().items(), [])
