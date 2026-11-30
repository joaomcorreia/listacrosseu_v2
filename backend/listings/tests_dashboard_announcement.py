from copy import deepcopy

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from listings.dashboard_announcement import DEFAULT_DASHBOARD_ANNOUNCEMENT, SUPPORTED_DASHBOARD_ANNOUNCEMENT_LANGUAGES
from listings.models import CustomerDashboardAnnouncement


class DashboardAnnouncementApiTests(TestCase):
    def setUp(self):
        self.customer = get_user_model().objects.create_user(username="customer-test", password="test-password")
        self.staff = get_user_model().objects.create_user(
            username="staff-test", password="test-password", is_staff=True,
        )
        self.announcement = CustomerDashboardAnnouncement.objects.get(pk=1)
        self.customer_client = APIClient()
        self.customer_client.force_authenticate(self.customer)
        self.staff_client = APIClient()
        self.staff_client.force_authenticate(self.staff)

    def test_customer_endpoint_requires_authentication_and_localizes_content(self):
        anonymous = APIClient().get("/api/dashboard/announcement/?lang=en")
        self.assertIn(anonymous.status_code, (401, 403))

        response = self.customer_client.get("/api/dashboard/announcement/?lang=nl")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["enabled"])
        self.assertEqual(response.data["content"]["title"], DEFAULT_DASHBOARD_ANNOUNCEMENT["nl"]["title"])
        self.assertEqual(response.data["support_email"], "support@listacross.eu")
        for language in SUPPORTED_DASHBOARD_ANNOUNCEMENT_LANGUAGES:
            localized = self.customer_client.get(f"/api/dashboard/announcement/?lang={language}")
            self.assertEqual(localized.status_code, 200)
            self.assertEqual(localized.data["content"]["title"], DEFAULT_DASHBOARD_ANNOUNCEMENT[language]["title"])

    def test_staff_can_edit_and_publish_new_revision_for_all_locales(self):
        copy = deepcopy(DEFAULT_DASHBOARD_ANNOUNCEMENT)
        copy["en"]["title"] = "Updated platform notice"
        response = self.staff_client.put(
            "/api/operations/dashboard-announcement/",
            {"enabled": True, "support_email": "help@listacross.eu", "translations": copy},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.assertGreater(response.data["revision"], self.announcement.revision)
        self.assertEqual(response.data["translations"]["en"]["title"], "Updated platform notice")
        self.assertEqual(response.data["support_email"], "help@listacross.eu")

    def test_disabled_announcement_is_not_returned_to_customers(self):
        self.announcement.enabled = False
        self.announcement.save(update_fields=("enabled", "updated_at"))
        response = self.customer_client.get("/api/dashboard/announcement/?lang=fr")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {"enabled": False})

    def test_customer_cannot_edit_announcement(self):
        response = self.customer_client.put(
            "/api/operations/dashboard-announcement/",
            {"enabled": False, "support_email": "support@listacross.eu", "translations": DEFAULT_DASHBOARD_ANNOUNCEMENT},
            format="json",
        )
        self.assertIn(response.status_code, (401, 403))
        self.announcement.refresh_from_db()
        self.assertTrue(self.announcement.enabled)
