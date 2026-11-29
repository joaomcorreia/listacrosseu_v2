from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from listings.account_limits import BUSINESS_LIMIT_ERROR, business_limit_status
from listings.models import Business, BusinessClaimRequest, Category, City, Country


class BusinessAccountLimitTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Limit Country", code="LC", slug="limit-country")
        self.city = City.objects.create(country=self.country, name="Limit City", slug="limit-city")
        self.category = Category.objects.create(name="Limit Services", slug="limit-services", is_public=True)
        self.user = get_user_model().objects.create_user(
            username="limit-owner@example.test", email="limit-owner@example.test", password="safe-password-123"
        )

    def add_business(self, number, status="verified"):
        business = Business.objects.create(
            name=f"Limit Business {number}", country=self.country, city=self.city,
            category=self.category, is_published=True,
        )
        BusinessClaimRequest.objects.create(
            listing=business, owner=self.user, name="Owner", email=self.user.email,
            business_name=business.name, business_address="1 Main Street",
            business_post_code="1000", status=status,
        )
        return business

    def test_zero_one_two_three_distinct_businesses_have_expected_capacity(self):
        for expected in range(4):
            status = business_limit_status(self.user)
            self.assertEqual(status["count"], expected)
            self.assertEqual(status["allowed"], expected < 3)
            if expected < 3:
                self.add_business(expected + 1)

    def test_created_claimed_and_mixed_rows_count_distinct_businesses(self):
        first = self.add_business(1, status="verified")
        # Duplicate claim rows do not consume another slot.
        BusinessClaimRequest.objects.create(
            listing=first, owner=self.user, name="Owner", email=self.user.email,
            business_name=first.name, business_address="1 Main Street", business_post_code="1000",
            status="pending",
        )
        self.add_business(2, status="pending")
        self.assertEqual(business_limit_status(self.user)["count"], 2)
        self.add_business(3, status="verified")
        self.assertEqual(business_limit_status(self.user)["count"], 3)

    def test_pending_claim_reserves_a_slot(self):
        self.add_business(1, status="pending")
        self.add_business(2, status="verified")
        self.assertTrue(business_limit_status(self.user)["allowed"])
        self.add_business(3, status="pending")
        self.assertFalse(business_limit_status(self.user)["allowed"])

    @override_settings(
        LISTACROSSEU_LOCAL_QA_RUNTIME=True,
        LISTACROSSEU_LOCAL_QA_UNLIMITED_COMMERCIAL=True,
    )
    def test_legacy_local_qa_flags_do_not_remove_managed_business_limit(self):
        for number in range(1, 7):
            self.add_business(number)
        result = business_limit_status(self.user)
        self.assertEqual(result["count"], 6)
        self.assertFalse(result["allowed"])
        self.assertEqual(result["limit"], 3)

    def test_staff_and_superuser_are_exempt(self):
        self.user.is_staff = True
        self.user.save(update_fields=["is_staff"])
        for number in range(1, 5):
            self.add_business(number)
        self.assertTrue(business_limit_status(self.user)["allowed"])

    def test_create_endpoint_rejects_a_fourth_business_with_exact_error(self):
        for number in range(1, 4):
            self.add_business(number)
        self.client.force_authenticate(self.user)
        response = self.client.post("/api/dashboard/create-business/", {}, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["detail"], BUSINESS_LIMIT_ERROR)
        self.assertEqual(Business.objects.count(), 3)

    def test_claim_endpoint_rejects_a_fourth_distinct_business_with_exact_error(self):
        for number in range(1, 4):
            self.add_business(number)
        target = Business.objects.create(
            name="Fourth target", country=self.country, city=self.city,
            category=self.category, is_published=True,
        )
        self.client.force_authenticate(self.user)
        response = self.client.post("/api/claims", {
            "business_id": target.id,
            "name": "Owner",
            "email": self.user.email,
            "business_name": target.name,
            "business_address": "1 Main Street",
            "business_post_code": "1000",
        }, format="json")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["detail"], BUSINESS_LIMIT_ERROR)
        self.assertFalse(BusinessClaimRequest.objects.filter(listing=target, owner=self.user).exists())
