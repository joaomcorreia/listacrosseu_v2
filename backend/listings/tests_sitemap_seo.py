from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from listings.sitemaps import (
    BusinessSitemap,
    _aggregate_category_counts,
    _published_microsite_languages,
    business_sitemap_languages,
    public_business_sitemap_queryset,
    sitemaps,
)
from listings.url_localization import localized_business_path


class SitemapSeoRulesTests(SimpleTestCase):
    def test_registered_backend_sections_have_known_public_sitemap_routes(self):
        self.assertEqual(
            set(sitemaps),
            {
                "businesses", "static", "categories", "country-categories",
                "city-categories", "countries", "cities", "blogs",
                "generated-websites", "landing-pages",
            },
        )

    def test_untranslated_directory_listing_is_submitted_in_default_locale_only(self):
        self.assertEqual(
            business_sitemap_languages(claimed_microsite=False),
            ("en",),
        )

    def test_micro_site_sitemap_uses_only_ready_supported_languages(self):
        self.assertEqual(
            business_sitemap_languages(
                claimed_microsite=True,
                ready_languages=("nl", "en", "sv", "fr"),
            ),
            ("en", "nl", "fr"),
        )

    def test_unknown_legacy_source_uses_the_public_english_fallback(self):
        self.assertEqual(
            business_sitemap_languages(
                claimed_microsite=True,
                ready_languages=(),
                legacy_language_unknown=True,
            ),
            ("en",),
        )

    def test_claimed_micro_site_uses_translation_readiness_projection(self):
        business = SimpleNamespace(is_published=True, tier="claimed", premium_sidebar={})
        with (
            patch("listings.claim_flow.is_public_claimed_listing", return_value=True),
            patch("listings.services.business_translation.saved_snapshot", return_value={}),
            patch("listings.services.business_translation.translation_job_for_business", return_value=None),
            patch("listings.services.business_translation.translation_status", return_value={"source_language": "en"}),
            patch(
                "listings.api.business_translations.site_language_config",
                return_value={"ready": ["en", "nl"], "legacy_language_unknown": False},
            ),
        ):
            self.assertEqual(_published_microsite_languages(business), ("en", "nl"))

    def test_uncategorized_businesses_are_excluded_from_business_sitemap_queryset(self):
        with patch("listings.sitemaps.public_businesses", return_value=object()) as public_filter:
            public_business_sitemap_queryset()
        public_filter.assert_called_once_with(include_uncategorized=False)

    def test_location_category_aggregation_counts_public_businesses_once(self):
        categories = [
            SimpleNamespace(id=1, parent_id=None),
            SimpleNamespace(id=2, parent_id=1),
            SimpleNamespace(id=3, parent_id=None),
        ]
        children = {1: [2], 2: [], 3: []}
        counts = _aggregate_category_counts(
            categories,
            children,
            [(10, 1, 100), (10, 2, 100), (10, 2, 101), (11, 3, 102)],
            [(10, 2, 100)],
        )
        self.assertEqual(counts[10][1], 2)
        self.assertEqual(counts[10][2], 2)
        self.assertEqual(counts[11][3], 1)

    def test_cityless_public_business_keeps_supported_fallback_canonical(self):
        business = SimpleNamespace(city_id=None, country_id=4, slug="sample-business")
        self.assertEqual(localized_business_path(business, "nl"), "/nl/bedrijf/sample-business")

    def test_business_sitemap_uses_the_business_creation_timestamp(self):
        created_at = object()
        self.assertIs(BusinessSitemap().lastmod((SimpleNamespace(created_at=created_at), "en")), created_at)
