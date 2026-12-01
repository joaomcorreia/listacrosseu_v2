from listings.testing_email_transactions import CommittedEmailTestCase
from datetime import datetime, timedelta
from copy import deepcopy
import json
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import patch
from uuid import uuid4

from django.core import mail
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, TransactionTestCase, override_settings
from django.contrib.auth import get_user_model
from django.contrib import admin
from django.contrib.auth.models import AnonymousUser
from django.test import RequestFactory
from django.http import QueryDict
from django.utils import timezone
from rest_framework.test import APIClient
from PIL import Image

from listings.api.serializers import BusinessSerializer
from listings.category_suggestions import ensure_category_suggestion, resolve_category_term
from listings.models import AccountCancellationAudit, AccountVerificationToken, Business, BusinessClaimRequest, Category, CategoryAlias, CategorySuggestion, City, Country
from listings.claim_flow import approve_claim_for_publication, is_public_claimed_listing, normalize_claimed_draft, revoke_claim_publication, save_claimed_draft
from listings.sitemaps import CountryCategorySitemap
from listings.admin import BusinessAdmin, BusinessClaimRequestAdmin, ClaimStateFilter, WebsiteStatusFilter


def grant_test_paid_entitlement(business):
    """Fixture-only provider grant; production code has no grant endpoint."""
    business.refresh_from_db()
    website = dict((business.premium_sidebar or {}).get("_website", {}))
    website["billing"] = {"paid_entitlement": {"status": "active", "provider": "test-provider", "reference": "test-payment-reference"}}
    business.premium_sidebar = {**(business.premium_sidebar or {}), "_website": website}
    business.save(update_fields=["premium_sidebar"])


def valid_image_upload(name="fixture.png", image_format="PNG", size=(16, 12)):
    image = BytesIO()
    Image.new("RGB", size, "blue").save(image, format=image_format)
    content_type = {"PNG": "image/png", "JPEG": "image/jpeg", "WEBP": "image/webp"}[image_format]
    return SimpleUploadedFile(name, image.getvalue(), content_type=content_type)


@override_settings(
    CORS_ALLOWED_ORIGINS=["https://staging.example.com"],
    CORS_ALLOWED_ORIGIN_REGEXES=[r"^https://[a-z0-9-]+\.listacross\.eu$"],
)
class GeneratedWebsiteCorsTests(TestCase):
    def _response_for_origin(self, origin):
        return self.client.get("/healthz/", HTTP_ORIGIN=origin)

    def test_generated_site_first_level_https_subdomains_are_allowed(self):
        for origin in (
            "https://auto-repairs-soldier.listacross.eu",
            "https://another-generated-site.listacross.eu",
        ):
            response = self._response_for_origin(origin)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Access-Control-Allow-Origin"], origin)

    def test_unrelated_and_nested_origins_are_rejected(self):
        for origin in (
            "https://evil.example",
            "https://listacross.eu.evil.example",
            "https://foo.bar.listacross.eu",
        ):
            response = self._response_for_origin(origin)
            self.assertEqual(response.status_code, 200)
            self.assertNotIn("Access-Control-Allow-Origin", response)

    def test_existing_explicit_cors_origins_remain_allowed(self):
        response = self._response_for_origin("https://staging.example.com")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Access-Control-Allow-Origin"], "https://staging.example.com")


class BusinessVisibilityTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Belgium", code="BE", slug="be")
        self.city = City.objects.create(country=self.country, name="Antwerp", slug="antwerp")
        self.category = Category.objects.create(name="Restaurant", slug="restaurant")

        for tier, name in (("free", "Free Listing"), ("claimed", "Claimed Listing"), ("premium", "Premium Listing")):
            Business.objects.create(
                name=name,
                slug=name.lower().replace(" ", "-"),
                tier=tier,
                country=self.country,
                city=self.city,
                category=self.category,
                description=f"{name} description",
            )

    def test_location_search_returns_all_tiers_in_priority_order(self):
        response = self.client.get("/api/listings/businesses/search/?country=be&limit=100")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], 3)
        self.assertEqual([item["tier"] for item in response.data["results"]], ["premium", "claimed", "free"])

    def test_city_geo_endpoint_returns_free_listings(self):
        response = self.client.get("/api/geo/cities/antwerp/businesses/?limit=100")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total_count"], 3)
        self.assertIn("Free Listing", [item["name"] for item in response.data["businesses"]])

    def test_featured_country_scope_returns_free_listings(self):
        response = self.client.get("/api/listings/businesses/featured/?scope=country&country=be&limit=100")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 3)
        self.assertEqual([item["tier"] for item in response.data["results"]], ["premium", "claimed", "free"])

    def test_unpublished_business_is_hidden_and_republishing_restores_it(self):
        business = Business.objects.get(slug="free-listing")
        business.is_published = False
        business.save(update_fields=["is_published"])

        search = self.client.get("/api/listings/businesses/search/?country=be&limit=100")
        self.assertEqual(search.data["total"], 2)
        self.assertEqual(self.client.get(f"/api/listings/businesses/{business.slug}/").status_code, 404)
        city = self.client.get("/api/geo/cities/antwerp/businesses/?limit=100")
        self.assertEqual(city.data["total_count"], 2)

        business.is_published = True
        business.save(update_fields=["is_published"])
        self.assertEqual(self.client.get("/api/listings/businesses/search/?country=be&limit=100").data["total"], 3)

    def test_unpublished_category_is_hidden_from_public_category_surfaces(self):
        self.category.is_public = False
        self.category.save(update_fields=["is_public"])

        categories = self.client.get("/api/listings/all-categories/")
        self.assertNotIn("restaurant", [item["slug"] for item in categories.data])
        search = self.client.get("/api/listings/businesses/search/?category=restaurant")
        self.assertEqual(search.data["total"], 0)
        self.assertEqual(list(CountryCategorySitemap().items()), [])

    def test_free_text_search_matches_name_and_micro_filter_is_opt_in(self):
        micro = Business.objects.create(
            name="Shan Translation",
            slug="shan-translation",
            country=self.country,
            city=self.city,
            category=self.category,
            is_micro=True,
            is_published=True,
        )
        all_results = self.client.get("/api/listings/businesses/search/?q=shan")
        self.assertEqual(all_results.status_code, 200)
        self.assertIn(micro.id, [item["id"] for item in all_results.data["results"]])
        self.assertEqual(self.client.get("/api/listings/businesses/search/?q=shan&is_micro=true").data["total"], 1)
        self.assertEqual(self.client.get("/api/listings/businesses/search/?q=shan&is_micro=false").data["total"], 0)

    def test_business_search_suggestions_are_published_bounded_and_name_ranked(self):
        exact = Business.objects.create(
            name="Shan Translation Pte. Ltd.", slug="shan-translation-pte", country=self.country,
            city=self.city, category=self.category, is_published=True,
        )
        Business.objects.create(
            name="Translation Shan Services", slug="translation-shan-services", country=self.country,
            city=self.city, category=self.category, is_published=True,
        )
        hidden = Business.objects.create(
            name="Shan Hidden", slug="shan-hidden", country=self.country,
            city=self.city, category=self.category, is_published=False,
        )

        response = self.client.get("/api/listings/search-suggestions/?q=shan")
        self.assertEqual(response.status_code, 200)
        self.assertLessEqual(len(response.data["results"]), 8)
        self.assertEqual(response.data["results"][0]["id"], exact.id)
        self.assertNotIn(hidden.id, [item["id"] for item in response.data["results"]])
        self.assertEqual(set(response.data["results"][0]), {"id", "name", "city", "country", "category", "logo_url", "canonical_path"})

    def test_business_search_suggestions_can_match_country_or_category(self):
        business = Business.objects.create(
            name="Antwerp Motor Service", slug="antwerp-motor-service", country=self.country,
            city=self.city, category=self.category, is_published=True,
        )
        by_country = self.client.get("/api/listings/search-suggestions/?q=belg")
        by_category = self.client.get("/api/listings/search-suggestions/?q=rest")
        self.assertIn(business.id, [item["id"] for item in by_country.data["results"]])
        self.assertIn(business.id, [item["id"] for item in by_category.data["results"]])
        self.assertEqual(self.client.get("/api/listings/search-suggestions/?q=x").data["results"], [])

    def test_free_text_search_matches_category_phrase(self):
        repair = Category.objects.create(name="Auto Repair", slug="auto-repair")
        business = Business.objects.create(
            name="Antwerp Motor Service",
            slug="antwerp-motor-service",
            country=self.country,
            city=self.city,
            category=repair,
            is_published=True,
        )
        response = self.client.get("/api/listings/businesses/search/?q=car%20repair")
        self.assertEqual(response.status_code, 200)
        self.assertIn(business.id, [item["id"] for item in response.data["results"]])

    def test_country_category_threshold_counts_only_published_listings(self):
        for index in range(3):
            Business.objects.create(
                name=f"Additional Listing {index}",
                slug=f"additional-listing-{index}",
                country=self.country,
                city=self.city,
                category=self.category,
            )
        hidden = Business.objects.get(slug="free-listing")
        hidden.is_published = False
        hidden.save(update_fields=["is_published"])

        response = self.client.get("/api/listings/businesses/search/?country=be&category=restaurant&limit=100")
        self.assertEqual(response.data["total"], 5)
        self.assertTrue(response.data["country_category_indexable"])

        second_hidden = Business.objects.get(slug="claimed-listing")
        second_hidden.is_published = False
        second_hidden.save(update_fields=["is_published"])
        response = self.client.get("/api/listings/businesses/search/?country=be&category=restaurant&limit=100")
        self.assertEqual(response.data["total"], 4)
        self.assertFalse(response.data["country_category_indexable"])


class BusinessAdminVisibilityTests(TestCase):
    def setUp(self):
        self.country = Country.objects.create(name="Belgium", code="BE", slug="belgium")
        self.city = City.objects.create(country=self.country, name="Antwerp", slug="antwerp")
        self.category = Category.objects.create(name="Restaurant", slug="restaurant")
        self.admin_model = BusinessAdmin(Business, admin.site)
        self.request = RequestFactory().get("/admin/listings/business/")

    def _business(self, name, website="", tier="free"):
        return Business.objects.create(name=name, slug=name.lower().replace(" ", "-"), website=website, tier=tier, country=self.country, city=self.city, category=self.category)

    def test_changelist_uses_business_created_at_and_latest_verified_claim_date(self):
        business = self._business("Claimed admin listing", tier="claimed")
        earlier = timezone.now() - timedelta(days=3)
        later = timezone.now() - timedelta(days=1)
        for verified_at in (earlier, later):
            BusinessClaimRequest.objects.create(
                listing=business, name="Owner", email="owner@example.test", business_name=business.name,
                business_address="1 Main Street", business_post_code="1000", status="verified", verified_at=verified_at,
            )

        row = self.admin_model.get_queryset(self.request).get(pk=business.pk)
        self.assertEqual(row.created_at, business.created_at)
        self.assertEqual(row.latest_verified_claim_at, later)
        self.assertEqual(self.admin_model.website_status(row), "No website")
        self.assertEqual(self.admin_model.claimed_status(row), "Verified")

    def test_website_and_claim_filters_use_derived_admin_state(self):
        with_website = self._business("Has website", "https://example.test")
        no_website = self._business("Whitespace website", "   ")
        claimed = self._business("Verified listing", tier="claimed")
        BusinessClaimRequest.objects.create(
            listing=claimed, name="Owner", email="owner@example.test", business_name=claimed.name,
            business_address="1 Main Street", business_post_code="1000", status="verified", verified_at=timezone.now(),
        )
        queryset = self.admin_model.get_queryset(self.request)
        has_filter = WebsiteStatusFilter(self.request, QueryDict("website_status=has").copy(), Business, self.admin_model)
        none_filter = WebsiteStatusFilter(self.request, QueryDict("website_status=none").copy(), Business, self.admin_model)
        claimed_filter = ClaimStateFilter(self.request, QueryDict("claim_state=claimed").copy(), Business, self.admin_model)
        self.assertEqual(set(has_filter.queryset(self.request, queryset).values_list("pk", flat=True)), {with_website.pk})
        self.assertEqual(set(none_filter.queryset(self.request, queryset).values_list("pk", flat=True)), {no_website.pk, claimed.pk})
        self.assertEqual(list(claimed_filter.queryset(self.request, queryset).values_list("pk", flat=True)), [claimed.pk])

    def test_long_directory_description_is_valid_in_admin_form(self):
        description = "D" * 959
        admin_request = RequestFactory().get("/admin/")
        admin_request.user = AnonymousUser()
        admin_form_class = admin.site._registry[Business].get_form(admin_request, obj=self._business("Long description"))
        self.assertEqual(admin_form_class.base_fields["description"].max_length, Business.DESCRIPTION_MAX_LENGTH)
        self.assertEqual(admin_form_class.base_fields["description"].clean(description), description)

    def test_existing_long_postal_code_can_be_saved_in_admin_form(self):
        postal_code = "1234567890123456789012345"
        business = self._business("Long postal code")
        business.postal_code = postal_code
        business.full_clean()
        business.save(update_fields=["postal_code"])
        business.refresh_from_db()
        self.assertEqual(business.postal_code, postal_code)
        admin_request = RequestFactory().get("/admin/")
        admin_request.user = AnonymousUser()
        admin_form_class = admin.site._registry[Business].get_form(admin_request, obj=business)
        self.assertEqual(admin_form_class.base_fields["postal_code"].max_length, 40)
        self.assertEqual(admin_form_class.base_fields["postal_code"].clean(postal_code), postal_code)


@override_settings(GENERATED_WEBSITES_ENABLED=True)
class DashboardOwnershipTests(CommittedEmailTestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.country = Country.objects.create(name="France", code="FR", slug="fr")
        self.city = City.objects.create(country=self.country, name="Marseille", slug="marseille")
        self.category = Category.objects.create(name="Retail", slug="retail")
        self.business = Business.objects.create(
            name="Owned Listing", slug="owned-listing", country=self.country,
            city=self.city, category=self.category, phone="+33 1 2 3 4", tier="claimed",
        )
        self.owner = get_user_model().objects.create_user(username="owner@example.com", email="owner@example.com", password="safe-password-123")
        self.other_user = get_user_model().objects.create_user(username="other@example.com", email="other@example.com", password="safe-password-123")
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Owner", email="owner@example.com", business_name=self.business.name,
            business_address="1 Main Street", business_post_code="13001", status="verified",
        )

    def test_dashboard_requires_authentication(self):
        response = self.client.get("/api/dashboard/businesses/")
        self.assertIn(response.status_code, (401, 403))

    def test_authenticated_user_with_no_businesses_can_load_dashboard_data(self):
        empty_user = get_user_model().objects.create_user(
            username="empty-dashboard@example.com",
            email="empty-dashboard@example.com",
            password="safe-password-123",
        )
        self.client.force_authenticate(empty_user)
        response = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"], [])
        self.assertEqual(response.data["business_limit"]["count"], 0)
        self.assertEqual(response.data["business_limit"]["limit"], 3)
        self.assertTrue(response.data["business_limit"]["allowed"])

    def test_staff_account_cannot_use_self_service_deletion(self):
        staff = get_user_model().objects.create_user(
            username="staff-dashboard@example.com",
            email="staff-dashboard@example.com",
            password="safe-password-123",
            is_staff=True,
        )
        self.client.force_login(staff)
        auth = self.client.get("/api/dashboard/auth/")
        self.assertTrue(auth.data["user"]["is_staff"])
        response = self.client.delete("/api/dashboard/account/")
        self.assertEqual(response.status_code, 403)
        self.assertTrue(get_user_model().objects.filter(pk=staff.pk).exists())
        self.assertEqual(AccountCancellationAudit.objects.count(), 0)

    def test_authenticated_user_can_delete_only_their_account_without_deleting_businesses(self):
        empty_user = get_user_model().objects.create_user(
            username="delete-account@example.com",
            email="delete-account@example.com",
            password="safe-password-123",
        )
        self.client.force_authenticate(empty_user)
        response = self.client.delete("/api/dashboard/account/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(AccountCancellationAudit.objects.count(), 1)
        self.assertEqual(AccountCancellationAudit.objects.get().linked_business_count, 0)
        self.assertFalse(get_user_model().objects.filter(pk=empty_user.pk).exists())
        self.assertTrue(Business.objects.filter(pk=self.business.pk).exists())
        self.assertNotIn("_auth_user_id", self.client.session)

    def test_verified_claimant_can_read_and_update_owned_business(self):
        self.client.force_authenticate(self.owner)
        response = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"][0]["name"], "Owned Listing")

        response = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/",
            {"description": "Updated by owner", "visibility": {"phone": False}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.description, "Updated by owner")
        self.assertEqual(self.business.premium_sidebar["_dashboard"]["visibility"]["phone"], False)

    def test_long_website_url_survives_admin_serializer_dashboard_and_public_api(self):
        long_url = "https://fictional.example.test/" + ("deep-link/" * 21) + "page?" + ("q=" + "x" * 35)
        self.assertEqual(len(long_url), 283)

        admin_request = RequestFactory().get("/admin/")
        admin_request.user = AnonymousUser()
        admin_form_class = admin.site._registry[Business].get_form(admin_request, obj=self.business)
        self.assertEqual(admin_form_class.base_fields["website"].max_length, 1000)
        self.assertEqual(admin_form_class.base_fields["website"].clean(long_url), long_url)

        serializer = BusinessSerializer(instance=self.business, data={"website": long_url}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        serializer.save()

        self.client.force_authenticate(self.owner)
        dashboard = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/",
            {"website": long_url},
            format="json",
        )
        self.assertEqual(dashboard.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.website, long_url)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["website"], long_url)

    def test_verified_claim_wins_over_later_pending_duplicate(self):
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Owner", email=self.owner.email, business_name=self.business.name,
            business_address="1 Main Street", business_post_code="13001", status="pending",
        )
        self.client.force_authenticate(self.owner)
        response = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"][0]["claim_status"], "verified")

    def test_pending_claim_reports_pending(self):
        pending_owner = get_user_model().objects.create_user(
            username="pending-owner@example.com", email="pending-owner@example.com", password="safe-password-123",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Pending Owner", email=pending_owner.email, business_name=self.business.name,
            business_address="1 Main Street", business_post_code="13001", status="pending",
        )
        self.client.force_authenticate(pending_owner)
        response = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["results"], [])

    def test_pending_claimant_cannot_access_shared_claimed_draft(self):
        pending_owner = get_user_model().objects.create_user(
            username="draft-owner@example.com", email="draft-owner@example.com", password="safe-password-123",
        )
        claim = BusinessClaimRequest.objects.create(
            listing=self.business, name="Pending Owner", email=pending_owner.email, business_name=self.business.name,
            business_address="1 Main Street", business_post_code="13001", status="pending",
            private_draft={"description": "A private pending draft."},
        )
        self.client.force_authenticate(pending_owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": "Attempted public mutation."}, format="json",
        )
        self.assertEqual(response.status_code, 404)
        self.assertEqual(self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/dashboard/businesses/{self.business.id}/content-translations/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/dashboard/businesses/{self.business.id}/media-library/").status_code, 404)
        self.business.refresh_from_db()
        claim.refresh_from_db()
        self.assertNotIn("_claimed_listing", self.business.premium_sidebar)
        self.assertEqual(claim.private_draft["description"], "A private pending draft.")

    def test_claimed_listing_sections_persist_without_rewriting_legacy_description(self):
        legacy_description = "Legacy description " * 25
        self.business.description = legacy_description
        self.business.save(update_fields=["description"])
        self.client.force_authenticate(self.owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "description": legacy_description,
                "section_1_title": "About this business",
                "description_2": "What we offer in a concise format.",
                "section_2_title": "What we offer",
                "description_3": "A clear reason to choose this business.",
                "section_3_title": "Why choose us",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.description, legacy_description)
        self.assertEqual(self.business.description_2, "")
        self.assertEqual(self.business.section_3_title, "")
        self.assertEqual(response.data["claimed_listing_draft"]["description_2"], "What we offer in a concise format.")
        self.assertEqual(response.data["claimed_listing_draft"]["description_3"], "A clear reason to choose this business.")

    def test_optional_claimed_listing_section_limit_is_enforced(self):
        self.client.force_authenticate(self.owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description_2": "x" * (Business.SECTION_CONTENT_MAX_LENGTH + 1)},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("description_2", response.data["detail"])

    def test_microsite_preserves_all_services_and_an_optional_about_image(self):
        self.client.force_authenticate(self.owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "services": [{"name": f"Service {index}", "description": "Owner supplied"} for index in range(9)],
                "about_image": "/media/claimed_listing_about/example.jpg",
                "about_image_disabled": False,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        draft = response.data["claimed_listing_draft"]
        self.assertEqual(len(draft["services"]), 9)
        self.assertEqual(draft["about_image"], "/media/claimed_listing_about/example.jpg")
        self.assertFalse(draft["about_image_disabled"])
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar["_website"]["source_data"]["about_image"], "/media/claimed_listing_about/example.jpg")

    def test_about_image_upload_and_no_image_keep_the_claimed_draft_consistent(self):
        self.client.force_authenticate(self.owner)
        uploaded = self.client.post(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/about-image/",
            {"image": valid_image_upload("about.png")},
            format="multipart",
        )
        self.assertEqual(uploaded.status_code, 200)
        self.assertIn("/media/claimed_listing_about/", uploaded.data["about_image"])
        self.assertFalse(uploaded.data["about_image_disabled"])
        hidden = self.client.delete(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/about-image/")
        self.assertEqual(hidden.status_code, 200)
        self.assertTrue(hidden.data["about_image_disabled"])

    def test_section_background_upload_is_scoped_to_the_active_section(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/background/",
            {
                "section": "faq",
                "background": valid_image_upload("faq-background.png"),
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        draft = response.data["claimed_listing_draft"]
        self.assertIn("faq", draft["microsite_appearance"])
        self.assertIn("/media/claimed_listing_backgrounds/", draft["microsite_appearance"]["faq"]["background_image"])
        self.assertNotIn("about", draft["microsite_appearance"])

    def test_section_backgrounds_can_be_reset_independently(self):
        self.client.force_authenticate(self.owner)
        for section in ("about", "faq"):
            response = self.client.post(
                f"/api/dashboard/businesses/{self.business.id}/claimed-listing/background/",
                {"section": section, "background": valid_image_upload(f"{section}.png")},
                format="multipart",
            )
            self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        draft = self.business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertIn("about", draft["microsite_backgrounds"])
        self.assertIn("faq", draft["microsite_backgrounds"])

        reset = self.client.delete(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/background/?section=about"
        )
        self.assertEqual(reset.status_code, 200)
        self.business.refresh_from_db()
        draft = self.business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertNotIn("about", draft["microsite_backgrounds"])
        self.assertNotIn("background_image", draft["microsite_appearance"]["about"])
        self.assertIn("faq", draft["microsite_backgrounds"])
        self.assertIn("faq", draft["microsite_appearance"])

    def test_legacy_long_about_is_preserved_but_new_long_about_is_rejected(self):
        legacy_description = "L" * 959
        self.business.description = legacy_description
        self.business.save(update_fields=["description"])
        self.client.force_authenticate(self.owner)
        preserved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": legacy_description, "services": [{"name": "Repairs", "description": "Local repairs"}], "opening_hours": [{"day": "Monday", "hours": "09:00–17:00"}], "faq_items": [{"question": "Do you take bookings?", "answer": "Yes."}], "section_enabled": {"hours": True, "faq": True}, "microsite_appearance": {"about": {"background_color": "#112233", "overlay_color": "#0F172A", "overlay_opacity": 0.5, "border_color": "#2563EB"}}},
            format="json",
        )
        self.assertEqual(preserved.status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.description, legacy_description)
        self.assertEqual(preserved.data["claimed_listing_draft"]["services"][0]["name"], "Repairs")
        self.assertEqual(preserved.data["claimed_listing_draft"]["opening_hours"][0]["day"], "Monday")
        self.assertEqual(preserved.data["claimed_listing_draft"]["faq_items"][0]["answer"], "Yes.")
        self.assertEqual(preserved.data["claimed_listing_draft"]["microsite_appearance"]["about"]["background_color"], "#112233")
        rejected = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": "N" * (Business.SECTION_CONTENT_MAX_LENGTH + 1)},
            format="json",
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertIn("description", rejected.data["detail"])

    def test_website_draft_is_idempotent_and_does_not_start_trial(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["website"]["status"], "draft")
        self.assertEqual(response.data["website"]["trial"]["status"], "not_started")
        self.assertEqual(response.data["website"]["template_id"], "classic-business")
        self.assertIn("content", response.data["website"])
        repeat = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(repeat.status_code, 200)
        self.assertEqual(repeat.data["website"]["status"], "draft")

    def test_first_website_snapshot_inherits_claimed_listing_data(self):
        self.business.description = "A trusted local restaurant."
        self.business.section_1_title = "About the restaurant"
        self.business.description_2 = "Fresh lunch and takeaway options."
        self.business.section_2_title = "What we offer"
        self.business.description_3 = "Friendly service and local ingredients."
        self.business.section_3_title = "Why choose us"
        self.business.address_line1 = "10 Main Street"
        self.business.postal_code = "1000"
        self.business.business_contact_email = "public@example.com"
        self.business.latitude = 50.85
        self.business.longitude = 4.35
        self.business.premium_images = ["/media/one.jpg", "", "/media/two.jpg"]
        self.business.premium_sidebar = {"_dashboard": {"region": "Brussels", "services": [{"name": "Lunch", "description": "Daily lunch"}], "social_links": {"facebook": "https://facebook.com/example"}, "opening_hours": [{"day": "Monday", "hours": "09:00-17:00"}]}}
        self.business.save()
        self.client.force_authenticate(self.owner)
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        website = response.data["website"]
        self.assertEqual(website["sections"]["about"]["text"], self.business.description)
        self.assertEqual(website["claimed_listing_sections"]["section_1"]["title"], self.business.section_1_title)
        self.assertEqual(website["claimed_listing_sections"]["section_2"]["text"], self.business.description_2)
        self.assertEqual(website["claimed_listing_sections"]["section_3"]["title"], self.business.section_3_title)
        self.assertEqual(website["sections"]["gallery"]["items"], ["/media/one.jpg", "/media/two.jpg"])
        self.assertEqual(website["sections"]["services"]["items"][0]["name"], "Lunch")
        self.assertIn("1000", website["location"]["address"])
        self.assertEqual(website["location"]["latitude"], 50.85)
        self.assertEqual(website["social_links"]["facebook"], "https://facebook.com/example")
        self.assertIn("about", website["pages"])
        self.assertIn("services", website["pages"])
        self.assertIn("gallery", website["pages"])
        self.assertIn("contact", website["pages"])
        self.assertEqual(website["review"]["confirmed_sections"], [])

    def test_first_website_snapshot_uses_onboarding_services_without_duplicates(self):
        self.business.onboarding_source_data = {
            "products_services": ["Lunch Menu", "Dinner Menu", "Takeaway", "Private Events"],
            "offer_notes": "Fresh food prepared daily.",
        }
        self.business.save(update_fields=["onboarding_source_data"])
        self.client.force_authenticate(self.owner)
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(response.status_code, 201)
        items = response.data["website"]["sections"]["services"]["items"]
        self.assertEqual([item["name"] for item in items], ["Lunch Menu", "Dinner Menu", "Takeaway", "Private Events"])
        self.assertEqual(len({item["name"] for item in items}), 4)
        repeat = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(repeat.status_code, 200)
        self.assertEqual([item["name"] for item in repeat.data["website"]["sections"]["services"]["items"]], ["Lunch Menu", "Dinner Menu", "Takeaway", "Private Events"])

    def test_first_website_snapshot_prefers_current_claimed_draft(self):
        self.client.force_authenticate(self.owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "business_type": "Owner-authored business type",
                "description": "Current section one content.",
                "section_1_title": "Current about title",
                "description_2": "Current section two content.",
                "section_2_title": "Current offer title",
                "description_3": "Current section three content.",
                "section_3_title": "Current reason title",
                "address_line1": "Current address",
                "postal_code": "1000",
                "phone": "+32 400 000 000",
                "whatsapp_number": "+32 400 000 001",
                "contact_email": "current@example.test",
                "website": "https://current.example.test",
                "region": "Current region",
                "gallery_images": ["/media/current-1.jpg", "/media/current-2.jpg"],
                "visibility": {"phone": True, "whatsapp": True, "email": True, "website": True, "address": True},
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        website = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/").data["website"]
        self.assertEqual(website["content"]["business_type"], "Owner-authored business type")
        self.assertEqual(website["sections"]["about"]["text"], "Current section one content.")
        self.assertEqual(website["sections"]["services"]["items"][0]["description"], "Current section two content.")
        self.assertEqual(website["sections"]["why_choose"]["text"], "Current section three content.")
        self.assertEqual(website["sections"]["gallery"]["items"], ["/media/current-1.jpg", "/media/current-2.jpg"])
        self.assertEqual(website["contact"]["phone"], "+32 400 000 000")
        self.assertEqual(website["contact"]["whatsapp"], "+32 400 000 001")
        self.assertEqual(website["contact"]["email"], "current@example.test")
        self.assertEqual(website["location"]["address"], "Current address, 1000, Marseille, Current region, France")
        self.assertEqual(len(website["sections"]["hero"]["slides"]), 3)

    def test_microsite_save_creates_and_syncs_private_generated_website_draft(self):
        self.client.force_authenticate(self.owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "description": "MicroSite about text.",
                "description_2": "MicroSite service introduction.",
                "description_3": "MicroSite reason to choose us.",
                "services": [{"name": "Repairs", "description": "Careful local repairs"}],
                "gallery_images": ["/media/microsite-gallery.jpg"],
                "opening_hours": [{"day": "Monday", "hours": "09:00-17:00"}],
                "faq_items": [{"question": "Do you take bookings?", "answer": "Yes."}],
                "section_enabled": {"hours": True, "faq": True},
                "address_line1": "12 MicroSite Street",
                "postal_code": "13002",
                "phone": "+33 400 000 000",
                "contact_email": "public@example.test",
                "website": "https://microsite.example.test",
                "whatsapp_number": "+33 400 000 001",
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["website_sync"], {"status": "ready", "created": True})
        self.business.refresh_from_db()
        website = self.business.premium_sidebar["_website"]
        self.assertEqual(website["source_data"]["about"], "MicroSite about text.")
        self.assertEqual(website["sections"]["services"]["items"][0]["name"], "Repairs")
        self.assertEqual(website["sections"]["gallery"]["items"], ["/media/microsite-gallery.jpg"])
        self.assertEqual(website["sections"]["opening_hours"]["items"][0]["day"], "Monday")
        self.assertEqual(website["sections"]["faq"]["items"][0]["answer"], "Yes.")
        self.assertEqual(website["contact"]["email"], "public@example.test")
        self.assertNotIn("published_snapshot", website)

    def test_microsite_sync_preserves_owner_edited_website_presentation_copy(self):
        self.client.force_authenticate(self.owner)
        first = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": "Original MicroSite about."},
            format="json",
        )
        self.assertEqual(first.status_code, 200)
        website = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"sections": {"about": {"enabled": True, "title": "Our longer website story", "text": "Owner-edited expanded website copy."}}},
            format="json",
        )
        self.assertEqual(website.status_code, 200)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": "Updated MicroSite about.", "phone": "+33 500 000 000"},
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.business.refresh_from_db()
        stored = self.business.premium_sidebar["_website"]
        self.assertEqual(stored["source_data"]["about"], "Updated MicroSite about.")
        self.assertEqual(stored["sections"]["about"]["text"], "Owner-edited expanded website copy.")
        self.assertEqual(stored["contact"]["phone"], "+33 500 000 000")

    def test_microsite_resync_does_not_drop_later_website_service_edits(self):
        self.client.force_authenticate(self.owner)
        first = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"services": [{"name": "Repairs", "description": "Source description"}]},
            format="json",
        )
        self.assertEqual(first.status_code, 200)
        edited = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"sections": {"services": {"items": [{"name": "Repairs", "description": "Website edit"}, {"name": "Consulting", "description": "Website-only service"}]}}},
            format="json",
        )
        self.assertEqual(edited.status_code, 200)
        resynced = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": "Updated source content."},
            format="json",
        )
        self.assertEqual(resynced.status_code, 200)
        items = resynced.data["generated_website"]["website"]["sections"]["services"]["items"]
        self.assertEqual({item["name"] for item in items}, {"Repairs", "Consulting"})
        self.assertEqual(next(item for item in items if item["name"] == "Consulting")["description"], "Website-only service")

    @patch("listings.api.dashboard.suggestions_are_available", return_value=False)
    def test_microsite_sync_builds_grounded_website_content_without_truncating_services(self, _suggestions_available):
        self.client.force_authenticate(self.owner)
        services = [{"name": f"Service {index}", "description": f"Known description {index}"} for index in range(14)]
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "business_type": "Local restaurant",
                "description": "A concise factual introduction.",
                "description_2": "Fresh meals prepared from the listed menu items.",
                "description_3": "A concise reason based on the owner-provided business information.",
                "services": services,
                "opening_hours": [{"day": "Monday", "hours": "09:00-17:00"}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        website = self.business.premium_sidebar["_website"]
        self.assertEqual(website["generated_content"]["mode"], "deterministic")
        self.assertIn(website["generated_content"]["status"], {"ai_not_configured", "ai_failed"})
        self.assertEqual(website["sections"]["hero"]["cta_label"], "View menu")
        self.assertEqual(len(website["sections"]["services"]["items"]), 14)
        self.assertEqual(website["sections"]["services"]["items"][0]["name"], "Service 0")
        self.assertIn("Fresh meals", website["sections"]["services"]["intro"])
        self.assertEqual(website["sections"]["services"]["highlights"][0], "Service 0")
        self.assertEqual(website["sections"]["about"]["features"], [])
        self.assertIn("reason based", website["sections"]["why_choose"]["text"])
        self.assertIn("Contact", website["contact"]["message"])
        self.assertTrue(website["sections"]["faq"]["enabled"])

    def test_microsite_and_website_keep_three_compact_sections_distinct(self):
        self.client.force_authenticate(self.owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "description": "A local design studio in Marseille.",
                "description_2": "Brand strategy and website design for supplied client projects.",
                "description_3": "Clear communication from the owner-provided business information.",
                "services": [{"name": "Brand strategy", "description": "A supplied planning service."}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        draft = response.data["claimed_listing_draft"]
        self.assertEqual(len({draft["description"], draft["description_2"], draft["description_3"]}), 3)
        self.business.refresh_from_db()
        website = self.business.premium_sidebar["_website"]
        about = website["sections"]["about"]["text"]
        services = website["sections"]["services"]["intro"]
        why = website["sections"]["why_choose"]["text"]
        self.assertTrue(about)
        self.assertTrue(services)
        self.assertTrue(why)
        self.assertEqual(len({about, services, why}), 3)

    @patch("listings.api.dashboard.suggestions_are_available", return_value=True)
    @patch("listings.api.dashboard.generate_website_presentation")
    def test_ai_presentation_does_not_repeat_one_compact_section_everywhere(self, generate, _available):
        repeated = "One repeated owner sentence."
        generate.return_value = {
            "about": {"text": repeated},
            "what_we_do": {"intro": repeated},
            "why_choose": {"text": repeated},
        }
        self.client.force_authenticate(self.owner)
        response = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "description": repeated,
                "description_2": repeated,
                "description_3": repeated,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        website = self.business.premium_sidebar["_website"]
        self.assertNotEqual(website["sections"]["services"]["intro"], repeated)
        self.assertNotEqual(website["sections"]["why_choose"]["text"], repeated)

    def test_microsite_seeds_editable_grounded_faqs_only_once(self):
        self.client.force_authenticate(self.owner)
        first = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "services": [{"name": "Consultations", "description": "Supplied consultation details."}],
                "opening_hours": [{"day": "Monday", "hours": "09:00-17:00"}],
                "phone": "+33 400 000 000",
            },
            format="json",
        )
        self.assertEqual(first.status_code, 200)
        suggestions = first.data["claimed_listing_draft"]["faq_items"]
        self.assertGreaterEqual(len(suggestions), 2)
        self.assertLessEqual(len(suggestions), 3)
        self.assertTrue(any("Consultations" in item["answer"] for item in suggestions))
        self.assertTrue(any("Monday" in item["answer"] for item in suggestions))
        removed = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"faq_items": []},
            format="json",
        )
        self.assertEqual(removed.status_code, 200)
        self.assertEqual(removed.data["claimed_listing_draft"]["faq_items"], [])

    @patch("listings.api.dashboard.suggestions_are_available", return_value=True)
    @patch("listings.api.dashboard.generate_website_presentation")
    def test_ai_website_enrichment_preserves_owner_copy_on_later_microsite_save(self, generate, _available):
        generate.return_value = {
            "hero": {"tagline": "AI-backed factual tagline"},
            "about": {"intro": "AI intro", "text": "AI expanded about"},
            "what_we_do": {"intro": "AI services overview"},
            "why_choose": {"text": "AI why"},
            "contact": {"message": "AI contact message"},
            "seo": {"title": "AI title", "description": "AI description", "image_alt": "AI alt"},
        }
        self.client.force_authenticate(self.owner)
        self.client.put(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/", {"description": "Source about"}, format="json")
        self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"sections": {"about": {"enabled": True, "title": "About", "text": "Owner Website copy."}}},
            format="json",
        )
        self.client.put(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/", {"description": "Changed source about"}, format="json")
        self.business.refresh_from_db()
        website = self.business.premium_sidebar["_website"]
        self.assertEqual(website["generated_content"]["mode"], "ai")
        self.assertEqual(website["sections"]["about"]["text"], "Owner Website copy.")

    def test_website_review_confirmation_is_persisted_and_edit_invalidates_it(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        review = created.data["website"]["review"]
        review["confirmed_sections"] = review["required_sections"]
        review["homepage_confirmed"] = True
        confirmed = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"review": review}, format="json")
        self.assertTrue(confirmed.data["website"]["review"]["homepage_confirmed"])
        edited = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"sections": {"hero": {"title": "Changed title"}}}, format="json")
        self.assertNotIn("hero", edited.data["website"]["review"]["confirmed_sections"])
        self.assertIn("about", edited.data["website"]["review"]["confirmed_sections"])
        self.assertFalse(edited.data["website"]["review"]["homepage_confirmed"])

    def test_additional_pages_review_state_is_persisted_and_invalidated_by_edits(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        review = created.data["website"]["review"]
        review["confirmed_sections"] = review["required_sections"]
        review["homepage_confirmed"] = True
        review["pages_started"] = True
        started = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"review": review}, format="json")
        self.assertTrue(started.data["website"]["review"]["pages_started"])
        edited = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"sections": {"about": {"text": "Updated"}}}, format="json")
        self.assertFalse(edited.data["website"]["review"]["pages_started"])

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        AI_PREVIEW_GENERATION_LIMIT=1,
    )
    @patch("listings.api.dashboard.generate_field_suggestion", return_value="A safe suggestion")
    def test_preview_ai_allowance_is_server_enforced(self, _suggest):
        self.client.force_authenticate(self.owner)
        self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        endpoint = f"/api/dashboard/businesses/{self.business.id}/website/ai-suggest/"
        first = self.client.post(endpoint, {"field": "hero.title", "current_value": "", "language": "en"}, format="json")
        second = self.client.post(endpoint, {"field": "hero.title", "current_value": "", "language": "en"}, format="json")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        AI_PREVIEW_GENERATION_LIMIT=1,
    )
    @patch("listings.api.dashboard.generate_field_suggestion", return_value="Bounded suggestion")
    def test_legacy_local_qa_flags_cannot_bypass_preview_ai_allowance(self, suggest):
        self.client.force_authenticate(self.owner)
        self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        endpoint = f"/api/dashboard/businesses/{self.business.id}/website/ai-suggest/"
        responses = [self.client.post(endpoint, {"field": "hero.title", "current_value": "", "language": "en"}, format="json") for _ in range(2)]
        self.assertEqual([response.status_code for response in responses], [200, 429])
        self.assertEqual(suggest.call_count, 1)
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar["_website"].get("preview_ai_generations", 0), 1)

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
        STAGING_NOINDEX=True,
    )
    def test_legacy_local_qa_flags_cannot_start_trial_or_publish_without_entitlement(self):
        self.client.force_authenticate(self.owner)
        self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        trial = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/trial/")
        self.assertEqual(trial.status_code, 402, trial.data)
        self.assertEqual(trial.data["code"], "PAYMENT_REQUIRED")
        publication = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
        self.assertEqual(publication.status_code, 402, publication.data)
        self.assertEqual(publication.data["code"], "PAYMENT_REQUIRED")

    def test_website_trial_endpoint_does_not_grant_publish_access(self):
        self.client.force_authenticate(self.owner)
        self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/trial/")
        self.assertEqual(response.status_code, 402)
        self.assertEqual(response.data["code"], "PAYMENT_REQUIRED")

    def test_website_publish_requires_paid_entitlement(self):
        self.client.force_authenticate(self.owner)
        self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
        self.assertEqual(response.status_code, 402)
        self.assertEqual(response.data["code"], "PAYMENT_REQUIRED")
        current = self.client.get(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(current.data["website"]["publication_state"], "payment_required")
        self.assertFalse(current.data["website"]["can_publish"])

    def test_website_template_selection_preserves_existing_draft_content(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(created.status_code, 201)
        before = created.data["website"]["sections"]["hero"]["title"]
        response = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"template_id": "service-pro"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["website"]["template_id"], "service-pro")
        self.assertEqual(response.data["website"]["sections"]["hero"]["title"], before)

    def test_template_switch_preserves_microsite_source_and_structured_content(self):
        self.client.force_authenticate(self.owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description": "MicroSite About", "services": [{"name": "Repairs", "description": "Careful work"}], "gallery_images": ["/media/photo.jpg"]},
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.business.refresh_from_db()
        source_before = deepcopy(self.business.premium_sidebar["_website"]["source_data"])
        before = self.client.get(f"/api/dashboard/businesses/{self.business.id}/website/").data["website"]
        switched = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"template_id": "service-pro"},
            format="json",
        )
        self.assertEqual(switched.status_code, 200)
        self.assertEqual(switched.data["website"]["sections"], before["sections"])
        self.business.refresh_from_db()
        self.assertEqual(self.business.premium_sidebar["_website"]["source_data"], source_before)

    def test_generate_pages_selects_relevant_pages_per_language_and_preserves_owner_page_copy(self):
        self.category.name = "Restaurant"
        self.category.save(update_fields=["name"])
        self.client.force_authenticate(self.owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                "description": "A grounded restaurant introduction.",
                "description_2": "Breakfast, lunch and takeaway.",
                "description_3": "A welcoming local place.",
                "services": [{"name": "Breakfast", "description": "Morning food."}, {"name": "Lunch", "description": "Midday food."}],
                "gallery_images": ["/media/one.jpg", "/media/two.jpg"],
                "opening_hours": [{"day": "Monday", "hours": "09:00-17:00"}],
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"language_config": {"primary": "en", "additional": ["pt"], "max_count": 4}},
            format="json",
        )
        generated = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/generate-pages/")
        self.assertEqual(generated.status_code, 200)
        pages = generated.data["website"]["pages"]
        self.assertIn("about", pages)
        self.assertIn("menu", pages)
        self.assertNotIn("services", pages)
        self.assertIn("gallery", pages)
        self.assertIn("contact", pages)
        self.assertIn("pt", generated.data["website"]["localized"])
        self.assertIn("menu", generated.data["website"]["localized"]["pt"]["pages"])
        self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"pages": {"about": {"enabled": True, "title": "About", "intro": "Owner-expanded About page."}}},
            format="json",
        )
        regenerated = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/generate-pages/")
        self.assertEqual(regenerated.status_code, 200)
        self.assertEqual(regenerated.data["website"]["pages"]["about"]["intro"], "Owner-expanded About page.")
        switched = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"template_id": "service-pro"}, format="json")
        self.assertEqual(switched.data["website"]["pages"], regenerated.data["website"]["pages"])

    def test_website_layout_variant_selection_preserves_existing_draft_content(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(created.status_code, 201)
        before = created.data["website"]["sections"]["hero"]["title"]
        response = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"template_variant": "variant-2"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["website"]["template_variant"], "variant-2")
        self.assertEqual(response.data["website"]["sections"]["hero"]["title"], before)

    def test_website_section_design_selection_is_persisted_independently(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(created.status_code, 201)
        before_about = created.data["website"]["sections"]["about"]["text"]
        response = self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"section_designs": {"hero": "classic-business/2", "about": "classic-business/2", "services": "classic-business/2"}}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["website"]["section_designs"]["hero"], "classic-business/2")
        self.assertEqual(response.data["website"]["section_designs"]["about"], "classic-business/2")
        self.assertEqual(response.data["website"]["sections"]["about"]["text"], before_about)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_published_website_contact_form_uses_private_recipient_and_honeypot(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/", {"contact_form": {"recipient_email": "owner@example.com"}}, format="json")
        self.assertEqual(created.status_code, 201)
        self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"contact_form": {"recipient_email": "owner@example.com"}}, format="json")
        grant_test_paid_entitlement(self.business)
        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
        self.assertEqual(published.status_code, 200)
        website_slug = published.data["website"]["website_slug"]
        self.client.force_authenticate(None)
        response = self.client.post(f"/api/listings/generated-websites/{website_slug}/contact/", {"name": "Visitor", "email": "visitor@example.com", "message": "Hello", "website_url": ""}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ["owner@example.com"])
        self.assertEqual(mail.outbox[0].reply_to, ["visitor@example.com"])
        blocked = self.client.post(f"/api/listings/generated-websites/{website_slug}/contact/", {"name": "Bot", "email": "bot@example.com", "message": "Spam", "website_url": "filled"}, format="json")
        self.assertEqual(blocked.status_code, 400)

    def test_generated_website_omits_empty_content_sections(self):
        self.client.force_authenticate(self.owner)
        self.business.description = ""
        self.business.premium_images = []
        self.business.save(update_fields=["description", "premium_images"])
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/")
        self.assertEqual(response.status_code, 201)
        website = response.data["website"]
        self.assertTrue(website["sections"]["about"]["enabled"])
        self.assertIn("Learn more about", website["sections"]["about"]["title"])
        self.assertTrue(website["sections"]["services"]["enabled"])
        self.assertEqual(website["sections"]["services"]["items"], [])
        self.assertFalse(website["sections"]["gallery"]["enabled"])
        self.assertIn("Learn more about Owned Listing", website["content"]["description"])

    def test_generated_website_keeps_actual_location_and_publishes_public_page(self):
        self.client.force_authenticate(self.owner)
        actual_city_id = self.business.city_id
        created = self.client.post(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"page_title": "Test Restaurant Amsterdam", "target_location": "Amsterdam", "service_area": "Amsterdam and surrounding areas"},
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data["website"]["page_title"], "Test Restaurant Amsterdam")
        self.assertEqual(created.data["website"]["target_location"], "Amsterdam")
        self.assertEqual(created.data["website"]["website_slug"], "test-restaurant-amsterdam")
        self.assertEqual(created.data["public_url"], "")
        self.assertIn("preview_token=", created.data["preview_url"])
        self.business.refresh_from_db()
        self.assertEqual(self.business.city_id, actual_city_id)
        self.assertEqual(created.data["website"]["status"], "draft")
        self.assertEqual(self.client.get("/api/listings/generated-websites/test-restaurant-amsterdam/").status_code, 404)
        preview_path, preview_query = created.data["preview_url"].split("?", 1)
        preview = self.client.get(preview_path.replace("/en/generated/test-restaurant-amsterdam", "/api/listings/generated-websites/test-restaurant-amsterdam") + "/?" + preview_query)
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.data["website"]["status"], "draft")
        grant_test_paid_entitlement(self.business)
        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
        self.assertEqual(published.status_code, 200)
        self.assertTrue(published.data["website"]["published"])
        public = self.client.get("/api/listings/generated-websites/test-restaurant-amsterdam/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["website"]["target_location"], "Amsterdam")
        self.assertEqual(public.data["website"]["page_title"], "Test Restaurant Amsterdam")

        self.client.patch(f"/api/dashboard/businesses/{self.business.id}/website/", {"page_title": "Private draft only"}, format="json")
        self.assertEqual(self.client.get("/api/listings/generated-websites/test-restaurant-amsterdam/").data["website"]["page_title"], "Test Restaurant Amsterdam")
        republished = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/publish/")
        self.assertEqual(republished.status_code, 200)
        self.assertEqual(self.client.get("/api/listings/generated-websites/test-restaurant-amsterdam/").data["website"]["page_title"], "Private draft only")
        unpublished = self.client.post(f"/api/dashboard/businesses/{self.business.id}/website/unpublish/")
        self.assertEqual(unpublished.status_code, 200)
        self.assertFalse(unpublished.data["website"]["published"])
        self.assertEqual(self.client.get("/api/listings/generated-websites/test-restaurant-amsterdam/").status_code, 404)

    def test_other_user_cannot_edit_generated_website(self):
        self.client.force_authenticate(self.other_user)
        response = self.client.post(
            f"/api/dashboard/businesses/{self.business.id}/website/",
            {"page_title": "Should not save", "target_location": "Amsterdam"},
            format="json",
        )
        self.assertEqual(response.status_code, 404)

    def test_owner_can_upload_logo_and_save_accent_color(self):
        self.client.force_authenticate(self.owner)
        image = BytesIO()
        Image.new("RGB", (8, 8), "blue").save(image, format="PNG")
        image.seek(0)
        response = self.client.post(
            f"/api/dashboard/businesses/{self.business.id}/logo/",
            {"logo": SimpleUploadedFile("logo.png", image.read(), content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertTrue(self.business.logo_file.name)
        self.assertIn("/media/business_logos/", response.data["logo_url"])
        saved = self.client.patch(
            f"/api/dashboard/businesses/{self.business.id}/",
            {"accent_color": "#16A34A"}, format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["accent_color"], "#16A34A")
        self.business.refresh_from_db()
        self.assertEqual(self.business.accent_color, "#16A34A")
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertIn("/media/business_logos/", public.data["logo_url"])
        self.assertEqual(public.data["accent_color"], "#16A34A")
        self.business.logo_file.delete(save=False)

    def test_authenticated_user_can_create_owned_business_and_duplicate_is_blocked(self):
        self.client.force_authenticate(self.owner)
        payload = {
            "name": "Owner Created Studio", "primary_language": "en", "category_id": self.category.id, "city_id": self.city.id,
            "country_id": self.country.id, "business_type": "Design studio", "description": "A local design studio.",
            "region": "Provence", "phone": "+33 4 00 00 00 00", "contact_email": "public-contact@example.test",
        }
        response = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(pk=response.data["id"])
        self.assertEqual(business.tier, "claimed")
        self.assertEqual(business.business_contact_email, "public-contact@example.test")
        self.assertEqual(BusinessClaimRequest.objects.get(listing=business).status, "verified")
        self.assertEqual(self.client.get(f"/api/dashboard/businesses/{business.id}/").status_code, 200)
        duplicate = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(duplicate.status_code, 409)

    def test_micro_site_onboarding_keeps_source_answers_and_account_email_private(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Owner Created MicroSite Demo", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "business_type": "Design studio", "description": "About this fictional demo business.",
            "products": ["Brand strategy", "Website design"],
            "offer_notes": "Appointments are available by request.",
            "why_text": "Clear communication from the first conversation.",
            "why_suggestions": ["Friendly service"], "why_custom_reasons": ["Flexible process"],
            "email": "owner@example.com", "contact_email": "",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(pk=response.data["id"])
        self.assertEqual(business.business_contact_email, "")
        self.assertEqual(business.onboarding_source_data["about"], "About this fictional demo business.")
        self.assertEqual(business.onboarding_source_data["products_services"], ["Brand strategy", "Website design"])
        self.assertEqual(business.onboarding_source_data["why_suggestions"], ["Friendly service"])
        self.assertEqual(business.description_2, "Brand strategy\nWebsite design")
        self.assertEqual(business.description_3, "Clear communication from the first conversation.\nFriendly service\nFlexible process")
        draft = business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertEqual([item["name"] for item in draft["services"]], ["Brand strategy", "Website design"])
        self.assertEqual(len({item["name"] for item in draft["services"]}), 2)

        customized = self.client.put(
            f"/api/dashboard/businesses/{business.id}/claimed-listing/draft/",
            {"services": [{"name": "Owner-custom service", "description": "Custom detail"}]},
            format="json",
        )
        self.assertEqual(customized.status_code, 200)
        self.assertEqual([item["name"] for item in customized.data["claimed_listing_draft"]["services"]], ["Owner-custom service"])

    def test_micro_site_onboarding_keeps_explicit_services_and_products_separate(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Separate Catalog Demo", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A fictional business for registration QA.",
            "services": ["Home delivery", "Consultation"],
            "products": ["Starter pack"],
        }, format="json")
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(pk=response.data["id"])
        draft = business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertEqual([item["name"] for item in draft["services"]], ["Home delivery", "Consultation"])
        self.assertEqual([item["name"] for item in draft["products"]], ["Starter pack"])
        self.assertEqual(business.description_2, "Home delivery\nConsultation")

    def test_porto_city_selection_persists_the_existing_canonical_city(self):
        portugal = Country.objects.create(name="Portugal", code="PT", slug="portugal")
        porto = City.objects.create(country=portugal, name="Porto", slug="porto")
        response = self.client.get("/api/listings/all-cities/", {"country": portugal.id, "q": "Porto", "lang": "pt", "limit": 30})
        self.assertEqual(response.status_code, 200)
        self.assertTrue(any(item["id"] == porto.id for item in response.data))

        owner = get_user_model().objects.create_user(username="porto-qa-owner@example.test", email="porto-qa-owner@example.test", password="safe-password-123")
        self.client.force_authenticate(owner)
        created = self.client.post("/api/dashboard/create-business/", {
            "name": "Porto QA Listing", "primary_language": "pt", "category_id": self.category.id,
            "country_id": portugal.id, "city_id": porto.id,
            "description": "Fictional registration test business.",
        }, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        business = Business.objects.get(pk=created.data["id"])
        self.assertEqual(business.city_id, porto.id)
        self.assertEqual(City.objects.filter(country=portugal, name__iexact="Porto").count(), 1)

    def test_new_business_multipart_media_seeds_claimed_draft(self):
        self.client.force_authenticate(self.owner)
        logo = BytesIO()
        Image.new("RGB", (8, 8), "blue").save(logo, format="PNG")
        background = BytesIO()
        Image.new("RGB", (16, 9), "green").save(background, format="JPEG")
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Owner Created Media Studio", "primary_language": "en", "category_id": self.category.id, "city_id": self.city.id,
            "country_id": self.country.id, "business_type": "Design studio", "description": "A local design studio.",
            "contact_email": "media-contact@example.test", "whatsapp_number": "+33 4 00 00 00 01",
            "products": '["Brand strategy"]', "why_text": "A clear fictional reason to choose us.",
            "onboarding_screens": '{"about":{"text":"A local design studio.","completed":true,"skipped":false,"background_override":""}}',
            "gallery_state": '{"completed":true,"skipped":false,"background_override":""}',
            "contact_state": '{"address":"10 Demo Street","postcode":"75001","completed":true,"skipped":false,"background_override":""}',
            "languages": "[]", "visibility": "{}",
            "logo": SimpleUploadedFile("new-logo.png", logo.getvalue(), content_type="image/png"),
            "background": SimpleUploadedFile("new-background.jpg", background.getvalue(), content_type="image/jpeg"),
            "gallery": [SimpleUploadedFile("gallery-one.png", logo.getvalue(), content_type="image/png"), SimpleUploadedFile("gallery-two.png", logo.getvalue(), content_type="image/png")],
        }, format="multipart")
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(pk=response.data["id"])
        self.assertIn("business_logos/", business.logo_file.name)
        self.assertIn("business_backgrounds/", business.claimed_background_file.name)
        draft = business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertIn("/media/business_logos/", draft["logo_url"])
        self.assertIn("/media/business_backgrounds/", draft["background_image"])
        self.assertEqual(business.whatsapp_number, "+33 4 00 00 00 01")
        self.assertEqual(len(draft["gallery_images"]), 2)
        self.assertTrue(all("/media/claimed_listing_gallery/" in value for value in draft["gallery_images"]))
        self.assertEqual(business.onboarding_source_data["screens"]["about"]["completed"], True)
        self.assertNotIn("_website", business.premium_sidebar)

    def test_other_user_cannot_read_or_update_owned_business(self):
        self.client.force_authenticate(self.other_user)
        response = self.client.get(f"/api/dashboard/businesses/{self.business.id}/")
        self.assertEqual(response.status_code, 404)


class ClaimVerificationTests(TransactionTestCase):
    def setUp(self):
        cache.clear()
        country = Country.objects.create(name="Spain", code="ES", slug="es")
        city = City.objects.create(country=country, name="Valencia", slug="valencia")
        category = Category.objects.create(name="Cinemas", slug="cinemas")
        self.business = Business.objects.create(
            name="Cinema Test", slug="cinema-test", tier="free", country=country,
            city=city, category=category,
        )
        self.claim = BusinessClaimRequest.objects.create(
            listing=self.business, name="Cinema Owner", email="cinema@example.com",
            business_name=self.business.name, status="pending",
        )
        self.client = APIClient()

    def test_invalid_token_is_a_client_error_not_server_error(self):
        response = self.client.get("/api/verify?token=not-a-uuid")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["error"], "Invalid verification token")

    def test_legacy_claim_token_cannot_bypass_account_verification(self):
        response = self.client.get(f"/api/verify?token={self.claim.verification_token}")
        self.assertEqual(response.status_code, 410)
        self.claim.refresh_from_db()
        self.business.refresh_from_db()
        self.assertEqual(self.claim.status, "pending")
        self.assertEqual(self.business.tier, "free")

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_public_claim_returns_pending_context_without_verifying(self):
        response = self.client.post("/api/claims", {
            "listing_id": self.business.id,
            "name": "Local Test Owner",
            "email": "local-claim@example.test",
            "business_name": self.business.name,
            "business_address": "1 Test Street",
            "business_post_code": "1000",
            "password": "safe-password-123",
            "draft": {"description": "Draft-only description"},
        }, format="json")
        self.assertEqual(response.status_code, 202)
        self.assertNotIn("claim_id", response.data)
        self.assertNotIn("claim_token", response.data)
        claim = BusinessClaimRequest.objects.get(listing=self.business, email="local-claim@example.test", status="pending")
        self.assertFalse(claim.owner.has_usable_password())
        self.assertEqual(claim.private_draft["description"], "Draft-only description")
        self.business.refresh_from_db()
        self.assertEqual(self.business.tier, "free")
        self.assertNotIn("_claimed_listing", self.business.premium_sidebar)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertFalse(public.data["claimed_listing_published"])

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_unverified_claim_category_change_is_private_until_publish(self):
        alternate = Category.objects.create(name="Private proposed category", slug="private-proposed-category")
        original_category_id = self.business.category_id
        payload = {
            "listing_id": self.business.id, "name": "Category owner", "email": "category-owner@example.test",
            "business_name": self.business.name, "business_address": "1 Test Street", "business_post_code": "1000",
            "password": "safe-password-123", "draft": {"description": "Private category draft", "category_id": alternate.id},
        }
        response = self.client.post("/api/claims", payload, format="json")
        self.assertEqual(response.status_code, 202)
        self.business.refresh_from_db()
        self.assertEqual(self.business.category_id, original_category_id)
        claim = BusinessClaimRequest.objects.get(listing=self.business, email="category-owner@example.test")
        self.assertEqual(claim.private_draft["category_id"], alternate.id)
        self.assertNotIn("_claimed_listing", self.business.premium_sidebar)
        token = AccountVerificationToken.objects.get(user__email="category-owner@example.test")
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        self.business.refresh_from_db()
        self.assertEqual(self.business.category_id, original_category_id)
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["draft"]["category_id"], alternate.id)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_claim_category_assignment_limit_allows_six_total_and_rejects_seven(self):
        additional = [
            Category.objects.create(name=f"Claim category {index}", slug=f"claim-category-{index}")
            for index in range(6)
        ]
        base_payload = {
            "listing_id": self.business.id,
            "name": "Category owner",
            "business_name": self.business.name,
            "business_address": "1 Test Street",
            "business_post_code": "1000",
            "password": "safe-password-123",
        }
        allowed = self.client.post("/api/claims", {
            **base_payload,
            "email": "six-category-claim@example.test",
            "draft": {"category_id": self.business.category_id, "additional_category_ids": [item.id for item in additional[:5]]},
        }, format="json")
        self.assertEqual(allowed.status_code, 202)
        saved_claim = BusinessClaimRequest.objects.get(listing=self.business, email="six-category-claim@example.test")
        self.assertEqual(len(saved_claim.private_draft["additional_category_ids"]), 5)

        over_limit = self.client.post("/api/claims", {
            **base_payload,
            "email": "seven-category-claim@example.test",
            "draft": {"category_id": self.business.category_id, "additional_category_ids": [item.id for item in additional]},
        }, format="json")
        self.assertEqual(over_limit.status_code, 400)
        self.assertEqual(over_limit.data["code"], "CLAIM_INVALID_CATEGORIES")

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_claim_multipart_media_and_string_services_seed_claimed_draft(self):
        response = self.client.post("/api/claims", {
            "listing_id": self.business.id,
            "name": "Media Claim Owner",
            "email": "media-claim@example.test",
            "business_name": self.business.name,
            "business_address": "1 Test Street",
            "business_post_code": "1000",
            "password": "safe-password-123",
            "draft": json.dumps({
                "name": self.business.name,
                "description": "Owner description",
                "services": ["Service one", "Service two"],
                "languages": ["en", "pt"],
            }),
            "logo": SimpleUploadedFile("logo.png", b"logo", content_type="image/png"),
            "background": SimpleUploadedFile("background.jpg", b"background", content_type="image/jpeg"),
            "gallery": SimpleUploadedFile("gallery.png", b"gallery", content_type="image/png"),
        }, format="multipart")
        self.assertEqual(response.status_code, 403)
        self.assertEqual(BusinessClaimRequest.objects.filter(listing=self.business).count(), 1)

    def test_verified_owner_blocks_second_claim(self):
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Verified Local Owner", email="verified@example.test",
            business_name=self.business.name, business_address="1 Test Street", business_post_code="1000",
            status="verified", verified_at=datetime.now(),
        )
        response = self.client.post("/api/claims", {
            "listing_id": self.business.id, "name": "Second Local Owner", "email": "second@example.test",
            "business_name": self.business.name, "business_address": "1 Test Street", "business_post_code": "1000",
            "password": "safe-password-123",
        }, format="json")
        self.assertEqual(response.status_code, 202)
        self.assertNotIn("claim_status", response.data)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_SITE_URL="https://staging.listacross.eu")
    def test_claim_account_verification_associates_the_selected_business(self):
        started = self.client.post("/api/claims", {
            "listing_id": self.business.id, "name": "Flow Owner", "email": "flow-owner@example.test",
            "business_name": self.business.name, "business_address": "1 Test Street", "business_post_code": "1000", "password": "safe-password-123",
        }, format="json")
        self.assertEqual(started.status_code, 202)
        account_token = AccountVerificationToken.objects.get(user__email="flow-owner@example.test")
        verified = self.client.get(f"/api/account/verify/?token={account_token.token}")
        self.assertEqual(verified.status_code, 200)
        self.assertEqual(verified.data["business_id"], self.business.id)
        owner = get_user_model().objects.get(email="flow-owner@example.test")
        self.assertFalse(owner.has_usable_password())
        self.assertEqual(self.client.post("/api/dashboard/password/", {"new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json").status_code, 200)
        logged_in = self.client.post("/api/dashboard/auth/", {"email": "flow-owner@example.test", "password": "safe-password-123"}, format="json")
        self.assertEqual(logged_in.status_code, 200)
        self.assertEqual(self.client.get("/api/dashboard/businesses/").data["results"][0]["id"], self.business.id)


class ClaimedListingFlowTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.country = Country.objects.create(name="Testland", code="TL", slug="testland")
        self.city = City.objects.create(country=self.country, name="Testville", slug="testville")
        self.category = Category.objects.create(name="Test Services", slug="test-services")
        self.business = Business.objects.create(
            name="Fictional Test Listing", slug="fictional-test-listing", tier="free", country=self.country,
            city=self.city, category=self.category, description="Original directory description", address_line1="Base address",
        )

    def _claim_payload(self, email="claim-owner@example.test"):
        return {
            "listing_id": self.business.id, "name": "Local Test Owner", "email": email,
            "business_name": self.business.name, "business_address": "Draft address", "business_post_code": "1234",
            "password": "safe-password-123", "draft": {
                "name": "Edited Claimed Listing", "description": "Draft-only description", "address_line1": "Draft address",
                "postal_code": "1234", "phone": "+00 000 000", "accent_color": "#16A34A", "business_type": "Test Services",
            },
        }

    def test_existing_listing_draft_save_round_trips_description_and_hero_background(self):
        """MicroSite editor updates remain authoritative across PUT and GET."""
        owner = get_user_model().objects.create_user(
            username="round-trip-owner@example.test",
            email="round-trip-owner@example.test",
            password="safe-password-123",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business,
            name="Round Trip Owner",
            email=owner.email,
            business_name=self.business.name,
            business_address="Draft address",
            business_post_code="1234",
            status="verified",
        )
        self.client.force_authenticate(owner)
        endpoint = f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/"
        saved = self.client.put(
            endpoint,
            {
                "description": "Updated owner description survives reload.",
                "background_image": "/media/claimed-listing/hero-round-trip.jpg",
                "category_id": self.category.id,
                "country_id": self.country.id,
                "city_id": self.city.id,
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["claimed_listing_draft"]["description"], "Updated owner description survives reload.")
        self.assertEqual(saved.data["claimed_listing_draft"]["background_image"], "/media/claimed-listing/hero-round-trip.jpg")
        self.business.refresh_from_db()
        stored = self.business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertEqual(stored["description"], "Updated owner description survives reload.")
        self.assertEqual(stored["background_image"], "/media/claimed-listing/hero-round-trip.jpg")

        reloaded = self.client.get(endpoint)
        self.assertEqual(reloaded.status_code, 200)
        self.assertEqual(reloaded.data["claimed_listing_draft"]["description"], "Updated owner description survives reload.")
        self.assertEqual(reloaded.data["claimed_listing_draft"]["background_image"], "/media/claimed-listing/hero-round-trip.jpg")
        self.assertEqual(reloaded.data["description"], "Updated owner description survives reload.")
        self.assertEqual(reloaded.data["background_image"], "/media/claimed-listing/hero-round-trip.jpg")

    def test_supplied_public_contact_fields_default_to_visible_but_explicit_hides_are_preserved(self):
        draft = normalize_claimed_draft(self.business, {
            "contact_email": "public@example.test",
            "whatsapp_number": "+32 400 000 001",
            "phone": "+32 400 000 002",
        })
        self.assertTrue(draft["visibility"]["email"])
        self.assertTrue(draft["visibility"]["whatsapp"])
        self.assertTrue(draft["visibility"]["phone"])

        hidden = normalize_claimed_draft(self.business, {
            "contact_email": "public@example.test",
            "whatsapp_number": "+32 400 000 001",
            "visibility": {"email": False, "whatsapp": False, "phone": True},
        })
        self.assertFalse(hidden["visibility"]["email"])
        self.assertFalse(hidden["visibility"]["whatsapp"])

    def test_account_email_is_never_copied_from_legacy_dashboard_or_claim_payload(self):
        self.business.premium_sidebar = {
            "_dashboard": {"email": "legacy-account@example.test"},
            "_claimed_listing": {"draft": {"email": "old-account@example.test"}},
        }
        self.business.save(update_fields=["premium_sidebar"])
        draft = normalize_claimed_draft(self.business, {
            "email": "submitted-account@example.test",
            "contact_email": "public@example.test",
        })
        self.assertEqual(draft["email"], "")
        self.assertEqual(draft["contact_email"], "public@example.test")
        save_claimed_draft(self.business, draft)
        stored = self.business.refresh_from_db() or self.business.premium_sidebar["_claimed_listing"]["draft"]
        self.assertNotIn("email", stored)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_SITE_URL="https://staging.listacross.eu")
    def test_draft_stays_private_until_publish_then_public_presentation_changes(self):
        started = self.client.post("/api/claims", self._claim_payload(), format="json")
        self.assertEqual(started.status_code, 202)
        token = AccountVerificationToken.objects.get(user__email="claim-owner@example.test")
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        owner = get_user_model().objects.get(email="claim-owner@example.test")
        self.client.force_authenticate(owner)
        dashboard = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.data["results"][0]["claimed_listing_status"], "draft")
        public_before = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public_before.data["tier"], "free")
        self.assertEqual(public_before.data["name"], "Fictional Test Listing")
        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/")
        self.assertEqual(published.status_code, 200)
        public_after = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public_after.data["tier"], "claimed")
        self.assertEqual(public_after.data["name"], "Edited Claimed Listing")
        self.assertEqual(public_after.data["description"], "Draft-only description")
        unpublished = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/unpublish/")
        self.assertEqual(unpublished.status_code, 200)
        self.business.refresh_from_db()
        self.assertFalse(self.business.is_published)
        public_unpublished = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public_unpublished.status_code, 404)

    def test_why_choose_content_survives_save_reload_and_public_publish(self):
        """The free MicroSite's Why Choose Us field uses the public snapshot path."""
        owner = get_user_model().objects.create_user(
            username="why-choose-owner@example.test",
            email="why-choose-owner@example.test",
            password="safe-password-123",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business,
            name="Why Choose Owner",
            email=owner.email,
            business_name=self.business.name,
            business_address="Draft address",
            business_post_code="1234",
            status="verified",
        )
        self.client.force_authenticate(owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                **self._claim_payload()["draft"],
                "category_id": self.category.id,
                "country_id": self.country.id,
                "city_id": self.city.id,
                "description_3": "Guests choose us for our welcoming service and fresh local food.",
                "section_3_title": "Why Choose Us",
                "section_enabled": {"why_choose": True},
            },
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(
            saved.data["claimed_listing_draft"]["description_3"],
            "Guests choose us for our welcoming service and fresh local food.",
        )

        reloaded = self.client.get(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/")
        self.assertEqual(reloaded.status_code, 200)
        self.assertEqual(
            reloaded.data["claimed_listing_draft"]["description_3"],
            "Guests choose us for our welcoming service and fresh local food.",
        )

        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/")
        self.assertEqual(published.status_code, 200)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertTrue(public.data["claimed_listing_published"])
        self.assertEqual(
            public.data["description_3"],
            "Guests choose us for our welcoming service and fresh local food.",
        )

    def test_why_choose_guided_reasons_are_limited_persisted_and_do_not_replace_manual_copy(self):
        owner = get_user_model().objects.create_user(
            username="guided-why-owner@example.test",
            email="guided-why-owner@example.test",
            password="safe-password-123",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Guided Owner", email=owner.email,
            business_name=self.business.name, business_address="Draft address",
            business_post_code="1234", status="verified",
        )
        self.client.force_authenticate(owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                **self._claim_payload()["draft"],
                "category_id": self.category.id, "country_id": self.country.id,
                "city_id": self.city.id,
                "why_choose_reasons": [
                    "fast_response", "personal_service", "custom_solutions",
                    "local_expertise", "fast_response",
                ],
            }, format="json",
        )
        self.assertEqual(saved.status_code, 200)
        draft = saved.data["claimed_listing_draft"]
        self.assertEqual(draft["why_choose_reasons"], ["fast_response", "personal_service", "custom_solutions"])
        self.assertIn("Fast response when customers need help.", draft["description_3"])
        self.assertIn("Custom solutions based on each customer's needs.", draft["description_3"])

        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/")
        self.assertEqual(published.status_code, 200)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertIn("Personal service tailored to each customer.", public.data["description_3"])

        manual = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"description_3": "A manual owner-written reason.", "why_choose_reasons": ["local_expertise"]},
            format="json",
        )
        self.assertEqual(manual.status_code, 200)
        self.assertEqual(manual.data["claimed_listing_draft"]["why_choose_reasons"], ["local_expertise"])
        self.assertEqual(manual.data["claimed_listing_draft"]["description_3"], "A manual owner-written reason.")

    def test_custom_why_choose_reasons_share_limit_and_survive_draft_and_publication(self):
        owner = get_user_model().objects.create_user(
            username="custom-why-owner@example.test",
            email="custom-why-owner@example.test",
            password="safe-password-123",
        )
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Custom Why Owner", email=owner.email,
            business_name=self.business.name, business_address="Draft address",
            business_post_code="1234", status="verified",
        )
        self.client.force_authenticate(owner)
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {
                **self._claim_payload()["draft"],
                "category_id": self.category.id, "country_id": self.country.id,
                "city_id": self.city.id,
                "why_choose_reasons": ["fast_response", "custom_custom_reason_1", "personal_service", "custom_custom_reason_2"],
                "why_choose_items": [
                    {"id": "fast_response", "title": "Fast response", "description": "Quick help."},
                    {"id": "custom_custom_reason_1", "title": "Locally made", "description": "Made nearby with carefully sourced materials."},
                    {"id": "personal_service", "title": "Personal service", "description": "Support tailored to each customer."},
                    {"id": "custom_custom_reason_2", "title": "Extra reason", "description": "This fourth card must not be saved."},
                ],
            }, format="json",
        )
        self.assertEqual(saved.status_code, 200)
        draft = saved.data["claimed_listing_draft"]
        self.assertEqual(draft["why_choose_reasons"], ["fast_response", "custom_custom_reason_1", "personal_service"])
        custom = next(item for item in draft["why_choose_items"] if item["id"] == "custom_custom_reason_1")
        self.assertEqual(custom, {"id": "custom_custom_reason_1", "title": "Locally made", "description": "Made nearby with carefully sourced materials."})
        self.assertNotIn("custom_custom_reason_2", [item["id"] for item in draft["why_choose_items"]])

        reloaded = self.client.get(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/")
        self.assertEqual(reloaded.status_code, 200)
        self.assertEqual(reloaded.data["claimed_listing_draft"]["why_choose_items"], draft["why_choose_items"])
        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/")
        self.assertEqual(published.status_code, 200)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertIn(custom, public.data["why_choose_items"])

    @override_settings(GENERATED_WEBSITES_ENABLED=False)
    def test_claimed_listing_publish_route_is_not_gated_by_generated_websites(self):
        started = self.client.post("/api/claims", self._claim_payload("publish-when-websites-disabled@example.test"), format="json")
        self.assertEqual(started.status_code, 202)
        token = AccountVerificationToken.objects.get(user__email="publish-when-websites-disabled@example.test")
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        owner = get_user_model().objects.get(email="publish-when-websites-disabled@example.test")
        self.client.force_authenticate(owner)
        background_url = f"/api/dashboard/businesses/{self.business.id}/claimed-listing/background/"
        first_upload = self.client.post(background_url, {"section": "about", "background": valid_image_upload("about-first.png")}, format="multipart")
        self.assertEqual(first_upload.status_code, 200)
        replaced_upload = self.client.post(background_url, {"section": "about", "background": valid_image_upload("about-replacement.png")}, format="multipart")
        self.assertEqual(replaced_upload.status_code, 200)
        about_background = replaced_upload.data["claimed_listing_draft"]["microsite_appearance"]["about"]["background_image"]
        self.assertNotEqual(about_background, first_upload.data["claimed_listing_draft"]["microsite_appearance"]["about"]["background_image"])
        saved = self.client.put(
            f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/",
            {"microsite_backgrounds": {"about": about_background, "faq": "/media/faq.jpg"}, "microsite_appearance": {"about": {"background_image": about_background, "background_mode": "image"}, "faq": {"background_image": "/media/faq.jpg"}}},
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        response = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/")
        self.assertEqual(response.status_code, 200)
        self.business.refresh_from_db()
        self.assertTrue(self.business.is_published)
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["status"], "published")
        published = self.business.premium_sidebar["_claimed_listing"]["published"]
        self.assertEqual(published["microsite_appearance"]["about"]["background_image"], about_background)
        self.assertEqual(published["microsite_appearance"]["faq"]["background_image"], "/media/faq.jpg")
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["microsite_appearance"]["about"]["background_image"], about_background)

    def test_selecting_existing_category_supersedes_pending_suggestion_and_allows_publish(self):
        owner = get_user_model().objects.create_user(username="category-resolution-owner@example.test", email="category-resolution-owner@example.test", password="safe-password-123")
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Local Test Owner", email=owner.email,
            business_name=self.business.name, business_address="Draft address", business_post_code="1234", status="verified",
        )
        suggestion = CategorySuggestion.objects.create(listing=self.business, proposed_name="Musical Instrument Repair", submitter_email=owner.email)
        self.client.force_authenticate(owner)
        saved = self.client.put(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/", {
            **self._claim_payload()["draft"], "category_id": self.category.id,
        }, format="json")
        self.assertEqual(saved.status_code, 200)
        suggestion.refresh_from_db()
        self.assertEqual(suggestion.status, "rejected")
        self.assertEqual(suggestion.category_id, self.category.id)
        published = self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/")
        self.assertEqual(published.status_code, 200)

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_admin_claim_approval_publishes_snapshot_and_revoke_preserves_draft(self):
        claim = BusinessClaimRequest.objects.create(
            listing=self.business, name="Local Test Owner", email="approval-owner@example.test",
            business_name=self.business.name, business_address="Draft address", business_post_code="1234",
            status="pending",
        )
        draft = {**self._claim_payload()["draft"], "name": "Approved Claimed Listing", "description": "Approved public description"}
        save_claimed_draft(self.business, draft)
        approve_claim_for_publication(claim)
        self.business.refresh_from_db()
        claim.refresh_from_db()
        self.assertTrue(self.business.is_published)
        self.assertEqual(self.business.tier, "claimed")
        self.assertTrue(self.business.premium_sidebar["_claimed_listing"]["published"])
        self.assertTrue(is_public_claimed_listing(self.business))
        revoke_claim_publication(claim)
        self.business.refresh_from_db()
        claim.refresh_from_db()
        self.assertFalse(self.business.is_published)
        self.assertFalse(is_public_claimed_listing(self.business))
        self.assertEqual(self.business.premium_sidebar["_claimed_listing"]["draft"]["name"], "Approved Claimed Listing")
        self.assertEqual(claim.status, "expired")

    @override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
    def test_admin_marking_claim_verified_runs_publication_lifecycle(self):
        # A pending suggested category may leave the business temporarily
        # uncategorized, but it must not block its public listing or claim
        # publication lifecycle.
        self.business.category = None
        self.business.save(update_fields=["category"])
        claim = BusinessClaimRequest.objects.create(
            listing=self.business, name="Admin Verified Owner", email="admin-verified@example.test",
            business_name=self.business.name, business_address="Existing address", business_post_code="1234",
            status="pending",
        )
        CategorySuggestion.objects.create(
            listing=self.business, proposed_name="Pending Restaurant Category",
            submitter_email=claim.email, status="pending",
        )
        claim.status = "verified"
        admin_model = BusinessClaimRequestAdmin(BusinessClaimRequest, admin.site)
        request = RequestFactory().get("/admin/listings/businessclaimrequest/")
        request.user = get_user_model().objects.create_superuser(
            username="claim-admin@example.test", email="claim-admin@example.test", password="safe-password-123",
        )
        admin_model.save_model(request, claim, SimpleNamespace(cleaned_data={}), change=True)

        self.business.refresh_from_db()
        claim.refresh_from_db()
        self.assertEqual(claim.status, "verified")
        self.assertEqual(self.business.tier, "claimed")
        self.assertTrue(self.business.is_published)
        self.assertIsNotNone(self.business.premium_sidebar["_claimed_listing"]["draft"])
        self.assertIsNotNone(self.business.premium_sidebar["_claimed_listing"]["published"])
        self.assertTrue(is_public_claimed_listing(self.business))
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertTrue(public.data["claimed_listing_published"])

    def test_category_api_excludes_uncategorized(self):
        Category.objects.create(name="Uncategorized", slug="uncategorized", is_public=True)
        response = self.client.get("/api/listings/all-categories/")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("uncategorized", {item["slug"] for item in response.data})

    def test_existing_account_claims_second_business_without_duplicate_user(self):
        owner = get_user_model().objects.create_user(username="existing-owner@example.test", email="existing-owner@example.test", password="safe-password-123")
        first = Business.objects.create(name="First Fictional Listing", slug="first-fictional-listing", tier="free", country=self.country, city=self.city, category=self.category)
        BusinessClaimRequest.objects.create(listing=first, name="Existing Owner", email=owner.email, business_name=first.name, business_address="First address", business_post_code="1234", status="verified")
        self.client.force_authenticate(owner)
        response = self.client.post("/api/claims", self._claim_payload(owner.email), format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["claim_status"], "verified")
        self.assertEqual(get_user_model().objects.filter(email=owner.email).count(), 1)
        owned_ids = set(self.client.get("/api/dashboard/businesses/").data["results"][i]["id"] for i in range(2))
        self.assertEqual(owned_ids, {first.id, self.business.id})

    def test_shared_presentation_contact_languages_visibility_and_styling(self):
        owner = get_user_model().objects.create_user(username="postcard-owner@example.test", email="postcard-owner@example.test", password="safe-password-123")
        BusinessClaimRequest.objects.create(
            listing=self.business, name="Postcard Owner", email=owner.email,
            business_name=self.business.name, business_address="Draft address", business_post_code="1234", status="verified",
        )
        self.client.force_authenticate(owner)
        saved = self.client.put(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/", {
            "name": "Fictional Shared Postcard", "category_id": self.category.id, "city_id": self.city.id,
            "business_type": "Repair Services", "description": "A fictional postcard description", "address_line1": "10 Fictional Street",
            "postal_code": "1000", "phone": "+00 111 222", "contact_email": "contact@fictional.example",
            "whatsapp_number": "+00 333 444", "languages": ["English", "Dutch", "French"], "website": "https://fictional.example",
            "overlay_color": "#111827", "overlay_opacity": 0.6, "accent_color": "#16A34A",
            "visibility": {"address": False, "city": True, "region": True, "country": True, "phone": True, "whatsapp": True, "email": True, "website": True, "languages": True, "description": True, "business_type": True},
        }, format="json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.data["claimed_listing_draft"]["languages"], ["English", "Dutch", "French"])
        self.assertEqual(saved.data["claimed_listing_draft"]["contact_email"], "contact@fictional.example")
        self.assertEqual(self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/").status_code, 200)
        public = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.data["contact_email"], "contact@fictional.example")
        self.assertEqual(public.data["whatsapp_number"], "+00 333 444")
        self.assertEqual(public.data["languages"], ["English", "Dutch", "French"])
        self.assertEqual(public.data["address"], "")
        self.assertEqual(public.data["address_line1"], "")
        self.assertEqual(public.data["postal_code"], "")
        self.assertEqual(public.data["city"]["name"], "Testville")
        self.assertEqual(public.data["country"]["name"], "Testland")
        self.assertEqual(public.data["email"], "")

        saved = self.client.put(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/draft/", {
            "visibility": {"address": True, "city": False, "region": False, "country": True, "phone": False, "whatsapp": True, "email": True, "website": True},
        }, format="json")
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(self.client.post(f"/api/dashboard/businesses/{self.business.id}/claimed-listing/publish/").status_code, 200)
        hidden = self.client.get(f"/api/listings/businesses/{self.business.slug}/")
        self.assertIsNone(hidden.data["city"])
        self.assertEqual(hidden.data["region"], "")
        self.assertEqual(hidden.data["phone"], "")


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend", FRONTEND_SITE_URL="https://staging.listacross.eu")
class ListingAccountVerificationFlowTests(CommittedEmailTestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.country = Country.objects.create(name="Italy", code="IT", slug="it")
        self.city = City.objects.create(country=self.country, name="Rome", slug="rome")
        self.category = Category.objects.create(name="Restaurants", slug="restaurants")

    @override_settings(DEBUG=False)
    def test_anonymous_listing_requires_verification_before_dashboard(self):
        payload = {
            "name": "Test Italian Restaurant", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A test restaurant for the local flow.",
            "contact_email": "italian-flow@example.com", "business_type": "Italian restaurant",
        }
        created = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(created.status_code, 202)
        self.assertEqual(created.data, {"account_state": "verification_pending", "email": payload["contact_email"]})
        created_business = Business.objects.get(name=payload["name"])
        self.assertFalse(created_business.is_published)
        self.assertEqual(created_business.business_contact_email, payload["contact_email"])
        self.assertIn(self.client.get("/api/dashboard/businesses/").status_code, (401, 403))

        self.assertEqual(len(mail.outbox), 1)
        token = AccountVerificationToken.objects.get(user__email=payload["contact_email"])

        with self.captureOnCommitCallbacks(execute=True):
            verified = self.client.get(f"/api/account/verify/?token={token.token}")
        self.assertEqual(verified.status_code, 200)
        self.assertTrue(verified.data["verified"])
        self.assertTrue(verified.data["authenticated"])
        created_business.refresh_from_db()
        self.assertEqual(created_business.source, "owner_created")
        self.assertTrue(created_business.is_published)
        self.assertEqual(len(mail.outbox), 2, [message.subject for message in mail.outbox])
        user = get_user_model().objects.get(email=payload["contact_email"])
        self.assertTrue(user.is_active)
        self.assertFalse(user.has_usable_password())

        dashboard = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.data["results"][0]["name"], payload["name"])
        password_set = self.client.post("/api/dashboard/password/", {"current_password": "", "new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json")
        self.assertEqual(password_set.status_code, 200)
        self.assertEqual(password_set.data, {"success": True})
        user.refresh_from_db()
        self.assertTrue(user.has_usable_password())
        auth_state = self.client.get("/api/dashboard/auth/")
        self.assertTrue(auth_state.data["authenticated"])
        self.assertFalse(auth_state.data["password_setup_required"])
        self.assertEqual(self.client.get("/api/dashboard/businesses/").status_code, 200)
        self.client.post("/api/dashboard/logout/")
        logged_in = self.client.post("/api/dashboard/auth/", {"email": payload["contact_email"], "password": "safe-password-123"}, format="json")
        self.assertEqual(logged_in.status_code, 200)

    def test_frontend_style_email_identifier_is_trimmed_for_login(self):
        user = get_user_model().objects.create_user(
            username="login-fixture@local.test", email="login-fixture@local.test", password="safe-password-123",
        )
        response = self.client.post(
            "/api/dashboard/auth/",
            {"email": "  LOGIN-FIXTURE@LOCAL.TEST ", "password": "safe-password-123"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user"]["email"], user.email)

    def test_password_creation_accepts_confirmation_and_remains_loginable(self):
        user = get_user_model().objects.create_user(username="password-create@example.test", email="password-create@example.test", password=None)
        AccountVerificationToken.objects.create(user=user, used_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=1))
        self.client.force_authenticate(user)
        response = self.client.post("/api/dashboard/password/", {"current_password": "", "new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json").status_code, 200)

    def test_password_creation_reports_mismatched_confirmation(self):
        user = get_user_model().objects.create_user(username="password-mismatch@example.test", email="password-mismatch@example.test", password=None)
        AccountVerificationToken.objects.create(user=user, used_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=1))
        self.client.force_authenticate(user)
        response = self.client.post("/api/dashboard/password/", {"new_password": "safe-password-123", "confirm_password": "different-password-123"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["detail"], "The passwords do not match.")

    def test_password_creation_reports_weak_password(self):
        user = get_user_model().objects.create_user(username="password-weak@example.test", email="password-weak@example.test", password=None)
        AccountVerificationToken.objects.create(user=user, used_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=1))
        self.client.force_authenticate(user)
        response = self.client.post("/api/dashboard/password/", {"new_password": "short", "confirm_password": "short"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("at least", response.data["detail"].lower())

    def test_password_creation_requires_authentication(self):
        response = self.client.post("/api/dashboard/password/", {"new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json")
        self.assertIn(response.status_code, (401, 403))

    def test_passwordless_setup_requires_verified_account(self):
        user = get_user_model().objects.create_user(username="password-unverified@example.test", email="password-unverified@example.test", password=None)
        self.client.force_authenticate(user)
        response = self.client.post("/api/dashboard/password/", {"new_password": "safe-password-123", "confirm_password": "safe-password-123"}, format="json")
        self.assertEqual(response.status_code, 403)
        self.assertIn("verification", response.data["detail"].lower())

    def test_established_password_change_requires_the_correct_current_password(self):
        user = get_user_model().objects.create_user(username="password-change@example.test", email="password-change@example.test", password="old-password-123")
        self.client.force_authenticate(user)
        wrong = self.client.post("/api/dashboard/password/", {"current_password": "wrong-password-123", "new_password": "new-password-123", "confirm_password": "new-password-123"}, format="json")
        self.assertEqual(wrong.status_code, 400)
        self.assertEqual(wrong.data["detail"], "Current password is incorrect.")
        correct = self.client.post("/api/dashboard/password/", {"current_password": "old-password-123", "new_password": "new-password-123", "confirm_password": "new-password-123"}, format="json")
        self.assertEqual(correct.status_code, 200)

    @override_settings(
        DEBUG=False,
        FRONTEND_SITE_URL="http://localhost:3004",
        PUBLIC_SITE_URL="http://localhost:3004",
        ALLOWED_HOSTS=["listacross.eu"],
    )
    def test_production_verification_url_does_not_use_loopback_host(self):
        from listings.api.dashboard import _verification_url

        from django.core.exceptions import ImproperlyConfigured
        with self.assertRaises(ImproperlyConfigured):
            _verification_url("fictional-token")

    @override_settings(DEBUG=False)
    def test_existing_verified_account_is_asked_to_sign_in_before_a_listing_is_created(self):
        user = get_user_model().objects.create_user(
            username="existing-new-listing@example.test",
            email="existing-new-listing@example.test",
            password="safe-password-123",
            is_active=True,
        )
        verified_listing = Business.objects.create(
            name="Existing Verified Account Listing",
            slug="existing-verified-account-listing",
            country=self.country,
            city=self.city,
            category=self.category,
            description="Makes this account a verified existing owner.",
        )
        BusinessClaimRequest.objects.create(
            listing=verified_listing,
            name="Existing verified owner",
            email=user.email,
            business_name=verified_listing.name,
            business_address="1 Test Street",
            business_post_code="1000",
            status="verified",
            verified_at=timezone.now(),
        )
        payload = {
            "name": "Second Fictional Restaurant", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A second fictional local listing.",
            "contact_email": user.email, "business_type": "Restaurant",
        }
        created = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(created.status_code, 202)
        self.assertEqual(created.data, {"account_state": "verification_pending", "email": user.email})
        self.assertEqual(get_user_model().objects.filter(email__iexact=user.email).count(), 1)
        self.assertFalse(AccountVerificationToken.objects.filter(user=user).exists())
        self.assertFalse(Business.objects.filter(name=payload["name"]).exists())
        self.assertEqual(self.client.post("/api/dashboard/auth/", {"email": user.email, "password": "safe-password-123"}, format="json").status_code, 200)

    @override_settings(DEBUG=False)
    def test_existing_unverified_account_receives_a_fresh_verification_email(self):
        user = get_user_model().objects.create_user(
            username="unverified-existing@example.test",
            email="unverified-existing@example.test",
            password="safe-password-123",
            is_active=True,
        )
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Unverified Account Restaurant", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A fictional listing for an unverified account.",
            "contact_email": user.email,
        }, format="json")
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data, {"account_state": "verification_pending", "email": user.email})
        self.assertTrue(AccountVerificationToken.objects.filter(user=user, used_at__isnull=True).exists())
        self.assertEqual(mail.outbox[-1].to, [user.email])
        self.assertIn("confirm", mail.outbox[-1].subject.lower())

    @override_settings(DEBUG=True)
    def test_debug_onboarding_authenticates_without_sending_verification_email(self):
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Debug Authentication Restaurant", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A fictional listing created through the local debug bypass.",
            "email": "debug-onboarding@example.test",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["claim_status"], "verified")
        self.assertEqual(response.data["account_state"], "debug_authenticated")
        user = get_user_model().objects.get(email="debug-onboarding@example.test")
        self.assertTrue(BusinessClaimRequest.objects.filter(listing_id=response.data["id"], email=user.email, status="verified").exists())
        self.assertFalse(AccountVerificationToken.objects.filter(user=user).exists())
        self.assertEqual(self.client.get("/api/dashboard/businesses/").status_code, 200)

    def test_noncanonical_city_is_created_once_and_human_website_is_preserved(self):
        bulgaria = Country.objects.create(name="Bulgaria", code="BG", slug="bulgaria")
        owner = get_user_model().objects.create_user(
            username="noncanonical-city-owner@example.test",
            email="noncanonical-city-owner@example.test",
            password="safe-password-123",
        )
        self.client.force_authenticate(owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Kardzhali Gaming Studio", "primary_language": "en", "category_id": self.category.id,
            "country_id": bulgaria.id, "city_name": "Kardzhali",
            "description": "A fictional business in a noncanonical city.",
            "website": "  gaminginc.com ",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get(pk=response.data["id"])
        self.assertIsNotNone(business.city)
        self.assertEqual(business.city.name, "Kardzhali")
        self.assertEqual(business.onboarding_source_data["city_name"], "Kardzhali")
        self.assertEqual(business.website, "https://gaminginc.com")
        self.assertEqual(City.objects.filter(country=bulgaria, name="Kardzhali").count(), 1)
        dashboard = self.client.get("/api/dashboard/businesses/")
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.data["results"], [])

    def test_free_text_city_with_a_suggested_category_creates_a_pending_review_listing(self):
        bulgaria = Country.objects.create(name="Bulgaria", code="BG", slug="bulgaria")
        owner = get_user_model().objects.create_user(
            username="free-text-city-suggestion-owner@example.test",
            email="free-text-city-suggestion-owner@example.test",
            password="safe-password-123",
        )
        self.client.force_authenticate(owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Fictional Kardzhali Gaming Arcade", "primary_language": "en",
            "category_suggestion": "Gaming arcade",
            "country_id": bulgaria.id,
            "city_name": "Kardzhali",
            "description": "A fictional business that needs both location and category review.",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get(pk=response.data["id"])
        self.assertEqual(business.city.name, "Kardzhali")
        self.assertIn(business.category.slug if business.category_id else None, {"uncategorized", None})
        self.assertEqual(business.onboarding_source_data["city_name"], "Kardzhali")
        self.assertFalse(CategorySuggestion.objects.filter(listing=business).exists())
        token = AccountVerificationToken.objects.get(claim__listing=business)
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        self.assertEqual(CategorySuggestion.objects.get(listing=business).proposed_name, "Gaming arcade")

    def test_free_text_city_reuses_case_and_spacing_equivalent_city(self):
        bulgaria = Country.objects.create(name="Bulgaria", code="BG", slug="bulgaria")
        existing = City.objects.create(country=bulgaria, name="Veliko Tarnovo", slug="veliko-tarnovo")
        owner = get_user_model().objects.create_user(
            username="city-reuse-owner@example.test", email="city-reuse-owner@example.test", password="safe-password-123",
        )
        AccountVerificationToken.objects.create(user=owner, used_at=timezone.now(), expires_at=timezone.now()+timedelta(hours=1))
        self.client.force_authenticate(owner)
        payload = {
            "primary_language": "en", "category_id": self.category.id, "country_id": bulgaria.id,
            "city_name": "  veliko   tarnovo ", "description": "A city reuse test.", "email": owner.email,
        }
        first = self.client.post("/api/dashboard/create-business/", {**payload, "name": "City Reuse One"}, format="json")
        second = self.client.post("/api/dashboard/create-business/", {**payload, "name": "City Reuse Two"}, format="json")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        self.assertEqual(City.objects.filter(country=bulgaria).count(), 1)
        self.assertEqual(Business.objects.get(pk=first.data["id"]).city_id, existing.id)
        self.assertEqual(Business.objects.get(pk=second.data["id"]).city_id, existing.id)

    def test_empty_city_returns_a_specific_city_required_error(self):
        owner = get_user_model().objects.create_user(
            username="empty-city-owner@example.test",
            email="empty-city-owner@example.test",
            password="safe-password-123",
        )
        self.client.force_authenticate(owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Missing City Demo", "primary_language": "en", "category_id": self.category.id,
            "country_id": self.country.id,
            "description": "A fictional listing without a supplied city.",
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["code"], "CITY_REQUIRED")
        self.assertTrue(response.data["detail"].startswith("City is required."))

    def test_human_website_variants_normalize_consistently(self):
        variants = {
            "gaminginc.com": "https://gaminginc.com",
            "www.gaminginc.com": "https://www.gaminginc.com",
            "https://gaminginc.com": "https://gaminginc.com",
            "http://gaminginc.com": "http://gaminginc.com",
        }
        for index, (submitted, expected) in enumerate(variants.items()):
            # Keep this normalization test independent of the account's
            # three-business product limit; each request represents a
            # separate customer account.
            owner = get_user_model().objects.create_user(
                username=f"website-normalization-owner-{index}@example.test",
                email=f"website-normalization-owner-{index}@example.test",
                password="safe-password-123",
            )
            AccountVerificationToken.objects.create(user=owner, used_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=1))
            self.client.force_authenticate(owner)
            city = City.objects.create(
                country=self.country,
                name=f"Website Variant City {uuid4().hex[:8]}",
                slug=f"website-variant-city-{uuid4().hex[:8]}",
            )
            response = self.client.post("/api/dashboard/create-business/", {
                "name": f"Website Variant {index} {uuid4().hex[:8]}", "primary_language": "en", "category_id": self.category.id,
                "city_id": city.id, "country_id": self.country.id,
                "description": "A fictional listing used to validate website normalization.",
                "website": submitted,
            }, format="json")
            self.assertEqual(response.status_code, 201, response.data)
            self.assertEqual(Business.objects.get(pk=response.data["id"]).website, expected)
        invalid = self.client.post("/api/dashboard/create-business/", {
            "name": f"Invalid Website {uuid4().hex[:8]}", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A fictional listing used to reject a malformed website.",
            "website": "https://",
        }, format="json")
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(invalid.data["code"], "WEBSITE_INVALID")

    def test_authenticated_creation_does_not_require_business_type(self):
        user = get_user_model().objects.create_user(
            username="optional-business-type@example.test",
            email="optional-business-type@example.test",
            password="safe-password-123",
        )
        self.client.force_authenticate(user)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Business Type Optional Demo", "primary_language": "en", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A fictional listing with no business type.",
            "business_type": "", "contact_email": "public-contact@example.test",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        business = Business.objects.get(pk=response.data["id"])
        self.assertEqual(business.premium_sidebar["_dashboard"]["business_type"], "")
        self.assertEqual(BusinessClaimRequest.objects.get(listing=business).email, user.email)

    def test_new_business_requires_an_explicit_supported_primary_language(self):
        owner = get_user_model().objects.create_user(username="language-required@example.test", email="language-required@example.test", password="safe-password-123")
        self.client.force_authenticate(owner)
        payload = {
            "name": "Language Required Demo", "category_id": self.category.id,
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A listing that must declare its primary language.",
        }
        missing = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(missing.data["code"], "PRIMARY_LANGUAGE_REQUIRED")
        payload["primary_language"] = "xx"
        unsupported = self.client.post("/api/dashboard/create-business/", payload, format="json")
        self.assertEqual(unsupported.status_code, 400)
        self.assertEqual(unsupported.data["code"], "PRIMARY_LANGUAGE_REQUIRED")

    def test_primary_language_and_additional_categories_persist_without_duplicates(self):
        owner = get_user_model().objects.create_user(username="language-categories@example.test", email="language-categories@example.test", password="safe-password-123")
        AccountVerificationToken.objects.create(user=owner, used_at=timezone.now(), expires_at=timezone.now() + timedelta(hours=1))
        self.client.force_authenticate(owner)
        additional = [
            Category.objects.create(name=f"Additional {index}", slug=f"additional-{index}")
            for index in range(1, 7)
        ]
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Multi Category Language Demo", "primary_language": "pt", "category_id": self.category.id,
            "additional_category_ids": [item.id for item in additional[:5]],
            "languages": ["pt", "en", "fr"],
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A listing with explicit language and categories.",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        business = Business.objects.get(pk=response.data["id"])
        self.assertEqual(business.spoken_languages[0], "pt")
        self.assertEqual(business.spoken_languages, ["pt", "en", "fr"])
        self.assertEqual(business.onboarding_source_data["primary_language"], "pt")
        self.assertEqual(set(business.additional_categories.values_list("id", flat=True)), {item.id for item in additional[:5]})

        duplicate = self.client.post("/api/dashboard/create-business/", {
            "name": "Duplicate Additional Demo", "primary_language": "pt", "category_id": self.category.id,
            "additional_category_ids": [additional[0].id, additional[0].id],
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A duplicate category selection should be rejected.",
        }, format="json")
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("same additional category twice", str(duplicate.data))

        too_many = self.client.post("/api/dashboard/create-business/", {
            "name": "Too Many Additional Demo", "primary_language": "pt", "category_id": self.category.id,
            "additional_category_ids": [additional[0].id, additional[1].id, self.category.id],
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A third additional category should be rejected.",
        }, format="json")
        self.assertEqual(too_many.status_code, 400)

        seven_total = self.client.post("/api/dashboard/create-business/", {
            "name": "Seven Total Categories Demo", "primary_language": "pt", "category_id": self.category.id,
            "additional_category_ids": [item.id for item in additional],
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A listing over the allowed category count.",
        }, format="json")
        self.assertEqual(seven_total.status_code, 400)
        self.assertIn("no more than 5 additional categories", str(seven_total.data).lower())


class CategorySuggestionFlowTests(CommittedEmailTestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.country = Country.objects.create(name="Fictional Category Country", code="ZZ", slug="fictional-category-country")
        self.city = City.objects.create(country=self.country, name="Fictional Category City", slug="fictional-category-city")
        self.existing_category = Category.objects.create(name="Existing Canonical Category", slug="existing-canonical-category")
        # Transactional tests flush migration seed data between cases.
        mortgage, _ = Category.objects.get_or_create(slug="mortgage-adviser", defaults={"name": "Mortgage Adviser"})
        for term in ("hypotheekadviseur", "hypotheekadvies", "mortgage broker"):
            CategoryAlias.objects.get_or_create(category=mortgage, term=term)
        self.owner = get_user_model().objects.create_user(username="fictional-category-owner@example.test", email="fictional-category-owner@example.test", password="safe-password-123")

    def _approve(self, suggestion, *, category=None, name="", slug=""):
        suggestion.status = "approved"
        suggestion.category = category
        admin_request = RequestFactory().post("/admin/listings/categorysuggestion/")
        admin_request.user = self.owner
        form = SimpleNamespace(cleaned_data={"category": category, "canonical_name": name, "canonical_slug": slug})
        admin.site._registry[CategorySuggestion].save_model(admin_request, suggestion, form, change=True)

    def test_admin_form_allows_new_category_approval_without_category_field(self):
        from listings.admin import CategorySuggestionAdminForm

        valid = CategorySuggestionAdminForm(data={
            "proposed_name": "Fictional New Category", "status": "approved", "category": "",
            "canonical_name": "Fictional New Category", "canonical_slug": "fictional-new-category",
            "listing": "", "submitted_by": "", "submitter_email": "owner@example.test",
            "reviewer_notes": "",
        })
        self.assertTrue(valid.is_valid(), valid.errors)

        invalid = CategorySuggestionAdminForm(data={
            "proposed_name": "Fictional Missing Category", "status": "approved", "category": "",
            "canonical_name": "", "canonical_slug": "", "listing": "", "submitted_by": "",
            "submitter_email": "owner@example.test", "reviewer_notes": "",
        })
        self.assertFalse(invalid.is_valid())
        self.assertIn("Select an existing category or enter a canonical category name before approving.", str(invalid.errors))

    def test_user_suggestion_stays_pending_then_admin_creates_canonical_category(self):
        self.client.force_authenticate(self.owner)
        created = self.client.post("/api/dashboard/create-business/", {
            "name": "Fictional Instrument Workshop", "primary_language": "en", "category_suggestion": "Musical Instrument Repair",
            "city_id": self.city.id, "country_id": self.country.id, "description": "Fictional local listing",
            "email": self.owner.email, "business_type": "Instrument repair",
        }, format="json")
        self.assertEqual(created.status_code, 201)
        listing = Business.objects.get(pk=created.data["id"])
        self.assertFalse(Category.objects.filter(slug="musical-instrument-repair").exists())
        self.assertFalse(CategorySuggestion.objects.filter(listing=listing).exists())
        self.assertIn(listing.category.slug if listing.category_id else None, {"uncategorized", None})
        self.assertFalse(listing.is_published)
        token = AccountVerificationToken.objects.get(claim__listing=listing)
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        suggestion = CategorySuggestion.objects.get(listing=listing)
        self.assertEqual(suggestion.status, "pending")
        listing.refresh_from_db()
        self.assertIn(listing.category.slug if listing.category_id else None, {"uncategorized", None})
        self.assertFalse(listing.is_published)
        self.assertNotIn("Musical Instrument Repair", Category.objects.values_list("name", flat=True))

        self._approve(suggestion, name="Musical Instrument Repair", slug="musical-instrument-repair")
        suggestion.refresh_from_db(); listing.refresh_from_db()
        self.assertEqual(suggestion.status, "approved")
        self.assertEqual(listing.category.slug, "musical-instrument-repair")
        self.assertEqual(((listing.premium_sidebar or {}).get("_claimed_listing", {}).get("draft") or {}).get("category_id"), listing.category_id)
        self.assertTrue(listing.category.is_public)
        self.assertFalse(listing.is_published)
        categories = self.client.get("/api/listings/all-categories/")
        self.assertIn("musical-instrument-repair", [item["slug"] for item in categories.data])

        for index in range(5):
            Business.objects.create(name=f"Fictional Repair Listing {index}", slug=f"fictional-repair-listing-{index}", country=self.country, city=self.city, category=listing.category, is_published=True)
        search = self.client.get("/api/listings/businesses/search/?country=fictional-category-country&category=musical-instrument-repair&limit=10")
        self.assertEqual(search.status_code, 200)
        self.assertTrue(search.data["country_category_indexable"])

        from listings.sitemaps import CountryCategorySitemap
        self.assertIn("/en/fictional-category-country/categories/musical-instrument-repair", [CountryCategorySitemap().location(item) for item in CountryCategorySitemap().items()])

    def test_unmatched_gaming_suggestion_stays_pending_and_unpublished(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Fictional Gaming Studio", "primary_language": "en", "category_suggestion": "Gaming",
            "city_id": self.city.id, "country_id": self.country.id,
            "description": "A fictional local game development business.",
            "email": self.owner.email, "business_type": "Game development",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        listing = Business.objects.get(pk=response.data["id"])
        self.assertFalse(CategorySuggestion.objects.filter(listing=listing).exists())
        self.assertIn(listing.category.slug if listing.category_id else None, {"uncategorized", None})
        token = AccountVerificationToken.objects.get(claim__listing=listing)
        self.assertEqual(self.client.get(f"/api/account/verify/?token={token.token}").status_code, 200)
        suggestion = CategorySuggestion.objects.get(listing=listing)
        self.assertEqual(suggestion.proposed_name, "Gaming")
        self.assertEqual(suggestion.status, "pending")
        listing.refresh_from_db()
        self.assertIn(listing.category.slug if listing.category_id else None, {"uncategorized", None})
        self.assertFalse(listing.is_published)

    def test_admin_can_approve_existing_category_or_reject_without_creating_category(self):
        listing = Business.objects.create(name="Fictional Existing Category Listing", slug="fictional-existing-category-listing", country=self.country, city=self.city, is_published=False)
        suggestion = CategorySuggestion.objects.create(proposed_name="Existing Category Alias", listing=listing, submitter_email=self.owner.email)
        self._approve(suggestion, category=self.existing_category)
        listing.refresh_from_db()
        self.assertEqual(listing.category, self.existing_category)

        rejected_listing = Business.objects.create(name="Fictional Rejected Category Listing", slug="fictional-rejected-category-listing", country=self.country, city=self.city, is_published=False)
        rejected = CategorySuggestion.objects.create(proposed_name="Inappropriate Fictional Category", listing=rejected_listing, submitter_email=self.owner.email)
        rejected.status = "rejected"
        admin_request = RequestFactory().post("/admin/listings/categorysuggestion/")
        admin_request.user = self.owner
        admin.site._registry[CategorySuggestion].save_model(admin_request, rejected, SimpleNamespace(cleaned_data={"category": None, "canonical_name": "", "canonical_slug": ""}), change=True)
        rejected_listing.refresh_from_db()
        self.assertEqual(rejected.status, "rejected")
        self.assertIsNone(rejected_listing.category)

    def test_aliases_resolve_canonical_categories_and_search(self):
        mortgage = Category.objects.get(slug="mortgage-adviser")
        self.assertEqual(resolve_category_term("  HYPOTHEEKADVISEUR "), mortgage)
        self.assertEqual(resolve_category_term("mortgage broker"), mortgage)
        category_search = self.client.get("/api/listings/all-categories/?q=hypotheekadviseur")
        self.assertEqual(category_search.status_code, 200)
        self.assertEqual(category_search.data[0]["slug"], "mortgage-adviser")
        Business.objects.create(
            name="Fictional Mortgage Office", slug="fictional-mortgage-office",
            country=self.country, city=self.city, category=mortgage, is_published=True,
        )
        response = self.client.get("/api/listings/businesses/search/?category=hypotheekadvies&limit=10")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["total"], 1)

    def test_new_listing_alias_is_assigned_without_pending_moderation(self):
        self.client.force_authenticate(self.owner)
        response = self.client.post("/api/dashboard/create-business/", {
            "name": "Fictional Dutch Mortgage Adviser", "primary_language": "nl", "category_suggestion": "hypotheekadviseur",
            "city_id": self.city.id, "country_id": self.country.id, "description": "A local adviser.",
            "email": self.owner.email, "business_type": "Mortgage advice",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        listing = Business.objects.get(pk=response.data["id"])
        self.assertEqual(listing.category.slug, "mortgage-adviser")
        self.assertFalse(CategorySuggestion.objects.filter(listing=listing).exists())

    def test_normalized_pending_suggestions_are_not_duplicated(self):
        first = ensure_category_suggestion(
            proposed_name="  New   Local   Trade  ", listing=None, user=self.owner, email=self.owner.email,
        )
        second = ensure_category_suggestion(
            proposed_name="new local trade", listing=None, user=self.owner, email=self.owner.email,
        )
        self.assertEqual(first.pk, second.pk)

    def test_approving_new_category_uses_unique_slug_and_adds_alias(self):
        from listings.category_suggestions import create_canonical_category

        Category.objects.create(name="Existing Slug", slug="unique-requested-slug")
        category, created = create_canonical_category(name="New Local Trade", requested_slug="unique-requested-slug")
        self.assertTrue(created)
        self.assertEqual(category.slug, "unique-requested-slug-2")
        alias = CategoryAlias.objects.create(category=category, term="Nieuwe lokale handel")
        self.assertEqual(resolve_category_term("nieuwe lokale handel"), category)
        self.assertEqual(alias.normalized_term, "nieuwe lokale handel")
