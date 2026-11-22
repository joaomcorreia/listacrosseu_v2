from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient, APIRequestFactory

from listings.models import Business, BusinessTrafficDaily, Category, City, Country
from listings.services.traffic import traffic_summary, track_public_listing_view


class PublicListingTrafficTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.country = Country.objects.create(name="Traffic Country", code="TC", slug="traffic-country")
        self.city = City.objects.create(country=self.country, name="Traffic City", slug="traffic-city")
        self.category = Category.objects.create(name="Traffic Category", slug="traffic-category")
        self.business = Business.objects.create(
            name="Traffic Listing", slug="traffic-listing", country=self.country,
            city=self.city, category=self.category, is_published=True,
        )
        self.url = f"/api/listings/businesses/{self.business.slug}/"

    def test_public_listing_visit_increments_daily_and_lifetime_totals(self):
        # The production resolver deliberately keeps GET/prefetch read-only.
        # Exercise the traffic service directly, not an obsolete GET side effect.
        for _ in range(2):
            request = APIRequestFactory().get(self.url, HTTP_USER_AGENT="Mozilla/5.0")
            self.assertTrue(track_public_listing_view(self.business, request))
        row = BusinessTrafficDaily.objects.get(business=self.business, date=timezone.localdate())
        self.business.refresh_from_db()
        self.assertEqual(row.total_views, 2)
        self.assertEqual(row.direct_unknown_views, 2)
        self.assertEqual(row.desktop_views, 2)
        self.assertEqual(self.business.total_views, 2)
        self.assertIsNotNone(self.business.last_viewed_at)

    def test_referrer_sources_and_devices_are_classified(self):
        headers = (
            ("https://www.google.com/search?q=listing", "Mozilla/5.0", "google_views", "desktop_views"),
            ("https://www.facebook.com/", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile", "facebook_views", "mobile_views"),
            ("https://www.instagram.com/", "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", "instagram_views", "tablet_views"),
            ("https://www.bing.com/", "Mozilla/5.0", "bing_views", "desktop_views"),
            ("https://listacross.eu/en/categories/restaurants", "Mozilla/5.0", "internal_views", "desktop_views"),
        )
        for referrer, user_agent, source_field, device_field in headers:
            request = APIRequestFactory().get(self.url, HTTP_REFERER=referrer, HTTP_USER_AGENT=user_agent)
            self.assertTrue(track_public_listing_view(self.business, request))

        row = BusinessTrafficDaily.objects.get(business=self.business, date=timezone.localdate())
        self.assertEqual(row.total_views, len(headers))
        for _, _, source_field, device_field in headers:
            self.assertEqual(getattr(row, source_field), 1 if source_field != "internal_views" else 1)
            self.assertGreaterEqual(getattr(row, device_field), 1)

    def test_obvious_crawler_is_ignored_and_public_response_survives_tracking(self):
        response = self.client.get(self.url, HTTP_USER_AGENT="Googlebot/2.1 (+http://www.google.com/bot.html)")

        self.assertEqual(response.status_code, 200)
        self.assertFalse(BusinessTrafficDaily.objects.filter(business=self.business).exists())
        self.business.refresh_from_db()
        self.assertEqual(self.business.total_views, 0)

    def test_traffic_summary_calculates_seven_and_thirty_day_windows(self):
        today = timezone.localdate()
        BusinessTrafficDaily.objects.create(business=self.business, date=today, total_views=3, google_views=2, mobile_views=3)
        BusinessTrafficDaily.objects.create(business=self.business, date=today - timedelta(days=6), total_views=4, internal_views=4, desktop_views=4)
        BusinessTrafficDaily.objects.create(business=self.business, date=today - timedelta(days=29), total_views=5, direct_unknown_views=5, tablet_views=5)
        BusinessTrafficDaily.objects.create(business=self.business, date=today - timedelta(days=30), total_views=7)

        seven = traffic_summary(self.business, days=7)
        thirty = traffic_summary(self.business, days=30)
        self.assertEqual(seven["total_views"], 7)
        self.assertEqual(thirty["total_views"], 12)
        self.assertEqual(seven["views_today"], 3)
