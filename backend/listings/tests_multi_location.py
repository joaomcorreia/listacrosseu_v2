from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from listings.models import Business, BusinessClaimRequest, BusinessPhysicalLocation, BusinessServiceArea, Category, City, Country


class MultiLocationSearchTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.spain = Country.objects.create(name="Spain", code="ES", slug="spain")
        self.portugal = Country.objects.create(name="Portugal", code="PT", slug="portugal")
        self.valencia = City.objects.create(country=self.spain, name="Valencia", slug="valencia")
        self.madrid = City.objects.create(country=self.spain, name="Madrid", slug="madrid")
        self.barcelona = City.objects.create(country=self.spain, name="Barcelona", slug="barcelona")
        self.category = Category.objects.create(name="Restaurant", slug="restaurant", is_public=True)
        self.business = Business.objects.create(
            name="Multi Location Regression Business", slug="multi-location-regression-business",
            country=self.spain, city=self.valencia, category=self.category,
            is_published=True, tier="free", description="Fictional test business",
        )
        BusinessPhysicalLocation.objects.create(
            business=self.business, country=self.spain, city=self.madrid,
            label="Branch", address="22 Fictional Branch Avenue",
        )
        BusinessServiceArea.objects.create(business=self.business, country=self.spain, city=self.barcelona, label="Barcelona service area")
        BusinessServiceArea.objects.create(business=self.business, country=self.portugal, label="Portugal service area")
        self.local_barcelona = Business.objects.create(
            name="Barcelona Physical Regression Business", slug="barcelona-physical-regression-business",
            country=self.spain, city=self.barcelona, category=self.category,
            is_published=True, tier="free", description="Fictional local ranking fixture",
        )
        self.owner = get_user_model().objects.create_user(username="multi-location-owner", email="multi-location-owner@example.invalid", password="test-password")
        BusinessClaimRequest.objects.create(listing=self.business, email=self.owner.email, status="verified", name=self.owner.username, business_name=self.business.name)

    def _result(self, **params):
        response = self.client.get("/api/listings/businesses/search/", params)
        self.assertEqual(response.status_code, 200)
        return next(item for item in response.json()["results"] if item["id"] == self.business.id)

    def test_main_branch_city_and_service_area_contexts_use_one_business(self):
        self.assertEqual(self._result(city="valencia")["location_context"]["type"], "main")
        branch = self._result(city="madrid")["location_context"]
        self.assertEqual(branch["type"], "branch")
        self.assertEqual(branch["address"], "22 Fictional Branch Avenue")
        self.assertEqual(self._result(city="barcelona")["location_context"]["type"], "service_area")
        self.assertEqual(self._result(country="portugal")["location_context"]["label"], "Portugal")
        self.assertEqual(Business.objects.filter(pk=self.business.pk).count(), 1)

    def test_location_search_parameter_also_includes_non_primary_locations(self):
        for value in ("Madrid", "Barcelona", "Portugal"):
            result = self._result(location=value)
            self.assertIn(result["location_context"]["type"], {"branch", "service_area"})

    def test_physical_location_ranks_before_service_area(self):
        response = self.client.get("/api/listings/businesses/search/", {"city": "barcelona", "limit": 100})
        self.assertEqual(response.status_code, 200)
        ids = [item["id"] for item in response.json()["results"] if item["id"] in {self.business.id, self.local_barcelona.id}]
        self.assertEqual(ids[:2], [self.local_barcelona.id, self.business.id])

    def test_owner_can_add_edit_remove_branch_and_service_area_without_new_business(self):
        self.client.force_authenticate(self.owner)
        before = Business.objects.count()
        response = self.client.post(f"/api/listings/dashboard/businesses/{self.business.id}/physical-locations/", {"country_id": self.spain.id, "city_id": self.madrid.id, "address": "99 Fictional Road", "postal_code": "28002", "phone": "+34 000"}, format="json")
        self.assertEqual(response.status_code, 201)
        branch_id = response.json()["id"]
        response = self.client.patch(f"/api/listings/dashboard/businesses/{self.business.id}/physical-locations/{branch_id}/", {"country_id": self.spain.id, "city_id": self.madrid.id, "address": "100 Updated Road"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["address"], "100 Updated Road")
        response = self.client.post(f"/api/listings/dashboard/businesses/{self.business.id}/service-areas/", {"country_id": self.spain.id, "city_id": self.barcelona.id}, format="json")
        self.assertEqual(response.status_code, 409)
        response = self.client.post(f"/api/listings/dashboard/businesses/{self.business.id}/service-areas/", {"country_id": self.portugal.id}, format="json")
        self.assertEqual(response.status_code, 409)
        response = self.client.delete(f"/api/listings/dashboard/businesses/{self.business.id}/physical-locations/{branch_id}/")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(Business.objects.count(), before)

    def test_unverified_owner_cannot_change_locations(self):
        outsider = get_user_model().objects.create_user(username="multi-location-outsider", email="outsider@example.invalid", password="test-password")
        self.client.force_authenticate(outsider)
        response = self.client.post(f"/api/listings/dashboard/businesses/{self.business.id}/physical-locations/", {"country_id": self.spain.id, "city_id": self.madrid.id}, format="json")
        self.assertEqual(response.status_code, 404)
