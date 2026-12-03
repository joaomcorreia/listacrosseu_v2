from django.contrib.sitemaps import Sitemap
from collections import defaultdict

from django.db.models import Max
from django.urls import reverse
from django.utils import timezone
from listings.models import Business, Category, City, Country
from listings.directory_indexability import COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS
from blog.models import BlogPostTranslation
from listings.public_querysets import public_businesses, public_categories
from listings.url_localization import STRUCTURAL_SEGMENTS, category_slug, city_slug, country_slug, localized_business_path, localized_country_path, localized_country_category_path, localized_city_category_path
from listings.category_directory import public_categories_with_counts
from content.models import LandingPage

SUPPORTED_SITEMAP_LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")


def business_sitemap_languages(*, claimed_microsite, ready_languages=(), legacy_language_unknown=False):
    """Return only locales backed by public content the route can serve safely."""
    if not claimed_microsite or legacy_language_unknown:
        return ("en",)
    ready = set(ready_languages or ())
    return tuple(language for language in SUPPORTED_SITEMAP_LANGUAGES if language in ready)


def _published_microsite_languages(business):
    from listings.api.business_translations import site_language_config
    from listings.claim_flow import is_public_claimed_listing
    from listings.services.business_translation import status as translation_review_status

    if not is_public_claimed_listing(business):
        return business_sitemap_languages(claimed_microsite=False)

    review = translation_review_status(business, "published")
    config = site_language_config(
        business,
        review["source_language"],
        channel="published",
        review=review,
    )
    return business_sitemap_languages(
        claimed_microsite=True,
        ready_languages=config.get("ready", ()),
        legacy_language_unknown=config.get("legacy_language_unknown", False),
    )


def public_business_sitemap_queryset():
    """Share public visibility rules and omit the explicitly noindex category."""
    return public_businesses(include_uncategorized=False)


def _aggregate_category_counts(categories, children, primary_rows, additional_rows):
    category_ids = {category.id for category in categories}
    assigned = defaultdict(lambda: defaultdict(set))
    for location_id, category_id, business_id in primary_rows:
        if category_id in category_ids:
            assigned[location_id][category_id].add(business_id)
    for location_id, category_id, business_id in additional_rows:
        if category_id in category_ids:
            assigned[location_id][category_id].add(business_id)

    descendants = {}

    def tree_ids(category_id):
        if category_id not in descendants:
            values = {category_id}
            for child_id in children[category_id]:
                values.update(tree_ids(child_id))
            descendants[category_id] = values
        return descendants[category_id]

    counts = {}
    for location_id, category_members in assigned.items():
        location_counts = {}
        for category in categories:
            members = set()
            for descendant_id in tree_ids(category.id):
                members.update(category_members.get(descendant_id, ()))
            location_counts[category.id] = len(members)
        counts[location_id] = location_counts
    return counts


def _public_category_counts_by_location(location_field):
    """Aggregate distinct public listing/category membership with two queries."""
    if location_field not in {"country_id", "city_id"}:
        raise ValueError("Unsupported sitemap location field")

    categories = list(public_categories().order_by("id"))
    category_ids = {category.id for category in categories}
    children = defaultdict(list)
    for category in categories:
        if category.parent_id in category_ids:
            children[category.parent_id].append(category.id)

    businesses = public_businesses().filter(**{f"{location_field}__isnull": False})
    primary_rows = businesses.values_list(location_field, "category_id", "id")
    additional_rows = businesses.filter(additional_categories__is_public=True).values_list(
        location_field, "additional_categories__id", "id"
    ).distinct()
    counts = _aggregate_category_counts(categories, children, primary_rows, additional_rows)
    return categories, children, counts


class BusinessSitemap(Sitemap):
    """
    Sitemap for business detail pages with tier-based priorities.
    
    Only includes canonical URLs (location-first format).
    Premium businesses get highest priority and weekly updates.
    """
    changefreq = "monthly"
    priority = 0.5
    protocol = "https"

    def items(self):
        """Return indexable public businesses in genuinely available locales."""
        businesses = public_business_sitemap_queryset().select_related(
            "city", "country", "businesstranslation", "additional_language_policy"
        )
        items = []
        for business in businesses:
            business._translation_job_prefetched = True
            items.extend((business, language) for language in _published_microsite_languages(business))
        return items

    def location(self, obj):
        return localized_business_path(obj[0], obj[1])

    def lastmod(self, obj):
        return obj[0].created_at

    def changefreq(self, obj):
        return obj[0].get_sitemap_changefreq()

    def priority(self, obj):
        return obj[0].get_sitemap_priority()


class BusinessSlugSitemap(Sitemap):
    """
    Sitemap for /{lang}/business/{slug} URLs.
    Uses English locale by default.
    """
    changefreq = "monthly"
    priority = 0.4
    protocol = "https"

    def items(self):
        return [(business, language) for business in public_businesses() for language in SUPPORTED_SITEMAP_LANGUAGES]

    def location(self, obj):
        return localized_business_path(obj[0], obj[1])

    def lastmod(self, obj):
        return obj[0].created_at


class StaticPageSitemap(Sitemap):
    """Sitemap for important static and business-discovery pages."""
    changefreq = "monthly"
    priority = 0.8
    protocol = "https"

    def items(self):
        return [(item, language) for item in ('home', 'search', 'search-for-your-business', 'countries', 'cities', 'locations', 'categories', 'data-sources', 'list-your-business-free', 'about', 'how-it-works', 'blog', 'privacy', 'terms', 'cookies') for language in SUPPORTED_SITEMAP_LANGUAGES]

    def location(self, item):
        item, language = item
        segment_map = {'search': 'search', 'search-for-your-business': 'search-for-your-business', 'countries': 'countries', 'cities': 'cities', 'locations': 'locations', 'categories': 'categories', 'data-sources': 'data-sources', 'list-your-business-free': 'list-your-business-free', 'about': 'about', 'how-it-works': 'how-it-works', 'blog': 'blog', 'privacy': 'privacy', 'terms': 'terms', 'cookies': 'cookies'}
        source_segments = {'en': 'data-sources', 'pt': 'fontes-de-dados', 'nl': 'databronnen', 'fr': 'sources-de-donnees', 'de': 'datenquellen', 'es': 'fuentes-de-datos'}
        if item == 'home':
            return f'/{language}/'
        localized = STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS['en'])
        segment = segment_map[item]
        segment = source_segments.get(language, segment) if item == 'data-sources' else localized.get(segment, segment)
        # Public Next.js routes use canonical no-trailing-slash paths. Keep
        # localized homepages as the sole exception, matching the sitemap
        # generator's canonical URL validator.
        return f'/{language}/{segment}'
        # Legacy route map retained below for reference; unfinished landing pages are excluded.
        routes = {
            'home': '/en/',
            'search': '/en/search/',
            'list-business': '/en/list-your-business/',
            'business-visibility': '/en/business-visibility/',
            'ai-visibility': '/en/ai-visibility/',
            'promote-your-business-free': '/en/promote-your-business-free/',
            'get-found-online': '/en/get-found-online/',
            'list-your-business-free': '/en/list-your-business-free/',
            'free-business-listing-belgium': '/en/free-business-listing-belgium/',
            'free-business-listing-antwerp': '/en/free-business-listing-antwerp/',
            'free-business-listing-anderlecht': '/en/free-business-listing-anderlecht/',
            'generated-business-website': '/en/generated-business-website/',
            'get-your-business-online-free': '/en/get-your-business-online-free/',
            'get-your-small-business-online-fast': '/en/get-your-small-business-online-fast/',
            'promote-your-business-for-free': '/en/promote-your-business-for-free/',
            'advertise-your-business-online-free': '/en/advertise-your-business-online-free/',
            'free-online-presence-for-small-business': '/en/free-online-presence-for-small-business/',
            'create-a-business-page-free': '/en/create-a-business-page-free/',
            'put-your-business-online': '/en/put-your-business-online/',
            'free-business-listing-brussels': '/en/free-business-listing-brussels/',
            'free-business-listing-ghent': '/en/free-business-listing-ghent/',
            'free-business-listing-liege': '/en/free-business-listing-liege/',
            'free-business-listing-charleroi': '/en/free-business-listing-charleroi/',
            'free-business-listing-leuven': '/en/free-business-listing-leuven/',
            'free-business-listing-mechelen': '/en/free-business-listing-mechelen/',
            'free-business-listing-hasselt': '/en/free-business-listing-hasselt/',
            'free-business-listing-bruges': '/en/free-business-listing-bruges/',
        }
        return routes.get(item, f'/en/{item}/')


class GlobalCategorySitemap(Sitemap):
    """Useful global category pages, localized for every supported language."""

    changefreq = "weekly"
    priority = 0.6
    protocol = "https"

    def items(self):
        categories = public_categories_with_counts()
        return [(category, language) for category in categories for language in SUPPORTED_SITEMAP_LANGUAGES]

    def location(self, item):
        category, language = item
        return f"/{language}/{STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS['en'])['categories']}/{category_slug(category, language)}"


class CountryCategorySitemap(Sitemap):
    """Useful country/category combinations backed by real listings."""

    changefreq = "monthly"
    priority = 0.6
    protocol = "https"

    def items(self):
        categories, children, counts = _public_category_counts_by_location("country_id")
        country_ids = counts.keys()
        roots = [category for category in categories if category.parent_id is None]
        category_by_id = {category.id: category for category in categories}
        items = []
        for country in Country.objects.filter(id__in=country_ids).order_by("id"):
            country_counts = counts.get(country.id, {})
            for category in roots:
                count = country_counts.get(category.id, 0)
                if count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
                    items.extend({"country": country, "category": category, "listing_count": count, "language": language} for language in SUPPORTED_SITEMAP_LANGUAGES)
                for child_id in children[category.id]:
                    child = category_by_id.get(child_id)
                    child_count = country_counts.get(child_id, 0)
                    if child and child_count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
                        items.extend({"country": country, "category": category, "child": child, "listing_count": child_count, "language": language} for language in SUPPORTED_SITEMAP_LANGUAGES)
        return items

    def location(self, item):
        segments = STRUCTURAL_SEGMENTS.get(item["language"], STRUCTURAL_SEGMENTS["en"])
        return localized_country_category_path(item["country"], item["category"], item["language"], item.get("child"))


class CityCategorySitemap(Sitemap):
    """Localized city/category hierarchy pages backed by published listings."""

    changefreq = "monthly"
    priority = 0.6
    protocol = "https"

    def items(self):
        categories, children, counts = _public_category_counts_by_location("city_id")
        city_ids = counts.keys()
        roots = [category for category in categories if category.parent_id is None]
        category_by_id = {category.id: category for category in categories}
        items = []
        for city in City.objects.filter(id__in=city_ids).select_related("country").order_by("id"):
            city_counts = counts.get(city.id, {})
            for category in roots:
                count = city_counts.get(category.id, 0)
                if count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
                    items.extend({"city": city, "category": category, "listing_count": count, "language": language} for language in SUPPORTED_SITEMAP_LANGUAGES)
                for child_id in children[category.id]:
                    child = category_by_id.get(child_id)
                    child_count = city_counts.get(child_id, 0)
                    if child and child_count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
                        items.extend({"city": city, "category": category, "child": child, "listing_count": child_count, "language": language} for language in SUPPORTED_SITEMAP_LANGUAGES)
        return items

    def location(self, item):
        return localized_city_category_path(item["city"], item["category"], item["language"], item.get("child"))


class CountrySitemap(Sitemap):
    """Localized country landing pages backed by published businesses."""

    changefreq = "weekly"
    priority = 0.6
    protocol = "https"

    def items(self):
        public_country_ids = public_businesses().filter(country_id__isnull=False).values("country_id")
        country_lastmods = {
            row["country_id"]: row["lastmod"]
            for row in public_businesses().filter(country_id__isnull=False)
            .values("country_id").annotate(lastmod=Max("created_at"))
        }
        return [
            (country, language, country_lastmods[country.id])
            for country in Country.objects.filter(id__in=public_country_ids).order_by("id")
            for language in SUPPORTED_SITEMAP_LANGUAGES
        ]

    def location(self, item):
        country, language, _lastmod = item
        return localized_country_path(country, language)

    def lastmod(self, item):
        return item[2]


class CitySitemap(Sitemap):
    """Localized city pages backed by published businesses."""

    changefreq = "weekly"
    priority = 0.5
    protocol = "https"

    def items(self):
        public_city_ids = public_businesses().filter(city_id__isnull=False).values("city_id")
        city_lastmods = {
            row["city_id"]: row["lastmod"]
            for row in public_businesses().filter(city_id__isnull=False)
            .values("city_id").annotate(lastmod=Max("created_at"))
        }
        return [
            (city, language, city_lastmods[city.id])
            for city in City.objects.filter(id__in=public_city_ids).select_related("country").order_by("id")
            for language in SUPPORTED_SITEMAP_LANGUAGES
        ]

    def location(self, item):
        city, language, _lastmod = item
        return f"/{language}/{country_slug(city.country, language)}/{city_slug(city, language)}"

    def lastmod(self, item):
        return item[2]


class BlogSitemap(Sitemap):
    """Published blog translations with their language-specific public URLs."""

    changefreq = "monthly"
    priority = 0.7
    protocol = "https"

    def items(self):
        return BlogPostTranslation.objects.filter(
            is_published=True,
            post__status="published",
        ).select_related("post")

    def location(self, item):
        return f"/{item.language}/blog/{item.slug}"

    def lastmod(self, item):
        return item.updated_at


class GeneratedWebsiteSitemap(Sitemap):
    changefreq = "weekly"
    priority = 0.5
    protocol = "https"

    def items(self):
        items = []
        for business in public_businesses(Business.objects.filter(tier="claimed")).only("id", "premium_sidebar", "created_at"):
            website = (business.premium_sidebar or {}).get("_website")
            website = website if isinstance(website, dict) else {}
            snapshot = website.get("published_snapshot")
            published = website.get("published") is True or ("published" not in website and website.get("status") == "published")
            if not isinstance(snapshot, dict) or not published or not snapshot.get("website_slug"):
                continue
            items.append(business)
        return items

    def location(self, item):
        website = (item.premium_sidebar or {}).get("_website", {})
        return f"/en/generated/{website['published_snapshot']['website_slug']}"

    def lastmod(self, item):
        website = (item.premium_sidebar or {}).get("_website", {})
        published_at = website.get("published_at")
        return timezone.datetime.fromisoformat(str(published_at).replace("Z", "+00:00")) if published_at else item.created_at


class LandingPageSitemap(Sitemap):
    changefreq = "weekly"
    priority = 0.7
    protocol = "https"
    def items(self):
        return [(page, language) for page in LandingPage.objects.filter(published=True, page__active=True).select_related("country", "city") for language in SUPPORTED_SITEMAP_LANGUAGES]
    def location(self, item):
        page, language = item
        country = (page.country.localized_slugs or {}).get(language) or page.country.slug
        city = f"/{(page.city.localized_slugs or {}).get(language) or page.city.slug}" if page.city else ""
        return f"/{language}/{country}{city}/categories/{page.slug}"
    def lastmod(self, item): return item[0].updated_at


sitemaps = {
    'businesses': BusinessSitemap,
    'static': StaticPageSitemap,
    'categories': GlobalCategorySitemap,
    'country-categories': CountryCategorySitemap,
    'city-categories': CityCategorySitemap,
    'countries': CountrySitemap,
    'cities': CitySitemap,
    'blogs': BlogSitemap,
    'generated-websites': GeneratedWebsiteSitemap,
    'landing-pages': LandingPageSitemap,
}
