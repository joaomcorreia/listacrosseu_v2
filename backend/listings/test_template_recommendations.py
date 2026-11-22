from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, Category, City, Country
from listings.services.template_recommendations import recommendation_for_category_slug, recommended_template_family


class TemplateRecommendationTests(TestCase):
    def test_supported_existing_categories_map_to_certified_families(self):
        self.assertEqual(recommendation_for_category_slug("business-consultants"), "classic-business")
        self.assertEqual(recommendation_for_category_slug("auto-repair"), "service-pro")
        self.assertEqual(recommendation_for_category_slug("hair-salon"), "")

    def test_unsupported_categories_remain_unassigned(self):
        self.assertEqual(recommendation_for_category_slug("restaurant"), "restaurant-editorial")
        self.assertEqual(recommendation_for_category_slug("cafe"), "restaurant-editorial")
        self.assertEqual(recommendation_for_category_slug("retail"), "")

    def test_stored_family_is_defensive(self):
        category = Category.objects.create(name="Test category", slug="test-category", recommended_template_family="testing")
        self.assertEqual(recommended_template_family(category), "")
        category.recommended_template_family = "service-pro"
        self.assertEqual(recommended_template_family(category), "service-pro")


@override_settings(GENERATED_WEBSITES_ENABLED=True)
class WebsiteCreationRecommendationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Recommendation Country", code="RC", slug="recommendation-country")
        self.city = City.objects.create(country=self.country, name="Recommendation City", slug="recommendation-city")
        self.owner = get_user_model().objects.create_user(username="recommendation-owner", password="safe-password-123")

    def create_business(self, slug, primary, additional=None):
        business = Business.objects.create(name=slug, slug=slug, country=self.country, city=self.city, category=primary, tier="claimed")
        if additional:
            business.additional_categories.add(additional)
        BusinessClaimRequest.objects.create(
            listing=business, name="Owner", email=self.owner.email, business_name=business.name,
            business_address="1 Main Street", business_post_code="1000", status="verified",
        )
        return business

    def category(self, name, slug, family=""):
        category, _ = Category.objects.get_or_create(slug=slug, defaults={"name": name})
        if category.recommended_template_family != family:
            category.recommended_template_family = family
            category.save(update_fields=["recommended_template_family"])
        return category

    def test_new_website_uses_primary_category_recommendation_only(self):
        primary = self.category("Business Consultants", "business-consultants", "classic-business")
        additional = self.category("Plumber", "plumber", "service-pro")
        business = self.create_business("primary-business", primary, additional)
        self.client.force_authenticate(self.owner)
        response = self.client.post(f"/api/dashboard/businesses/{business.id}/website/")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["website"]["template_id"], "classic-business")

    def test_new_website_uses_service_recommendation_and_safe_barber_fallback(self):
        for slug, family in (("plumber", "service-pro"), ("hair-salon", "classic-business")):
            with self.subTest(family=family):
                category = self.category(slug.replace("-", " "), slug, family)
                business = self.create_business(f"business-{slug}", category)
                self.client.force_authenticate(self.owner)
                response = self.client.post(f"/api/dashboard/businesses/{business.id}/website/")
                self.assertEqual(response.status_code, 201)
                self.assertEqual(response.data["website"]["template_id"], family)

    def test_unassigned_category_keeps_safe_existing_fallback(self):
        category = self.category("Restaurant", "restaurant", "")
        business = self.create_business("restaurant-business", category)
        self.client.force_authenticate(self.owner)
        response = self.client.post(f"/api/dashboard/businesses/{business.id}/website/")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["website"]["template_id"], "restaurant-editorial")

    def test_existing_website_family_is_not_recommended_again(self):
        first = self.category("Business Consultants", "business-consultants", "classic-business")
        second = self.category("Plumber", "plumber", "service-pro")
        business = self.create_business("existing-business", first)
        self.client.force_authenticate(self.owner)
        created = self.client.post(f"/api/dashboard/businesses/{business.id}/website/")
        self.assertEqual(created.data["website"]["template_id"], "classic-business")
        business.category = second
        business.save(update_fields=["category"])
        existing = self.client.get(f"/api/dashboard/businesses/{business.id}/website/")
        self.assertEqual(existing.data["website"]["template_id"], "classic-business")
