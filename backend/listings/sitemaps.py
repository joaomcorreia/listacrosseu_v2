from django.contrib.sitemaps import Sitemap
from django.db.models import Count, Q
from django.urls import reverse
from django.utils import timezone
from listings.models import Business, Category, City, Country
from listings.directory_indexability import COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS
from blog.models import BlogPostTranslation
from listings.public_querysets import public_businesses, public_categories
from listings.url_localization import STRUCTURAL_SEGMENTS, category_slug, city_slug, country_slug, localized_business_path, localized_country_path, localized_country_category_path, localized_city_category_path
from listings.category_hierarchy import categories_for_page
from listings.category_directory import public_categories_with_counts
from content.models import LandingPage

SUPPORTED_SITEMAP_LANGUAGES = ("en", "pt", "nl", "fr", "de", "es")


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
        """Return all businesses with city and country for URL generation."""
        return [(business, language) for business in public_businesses().select_related('city', 'country').filter(city__isnull=False) for language in SUPPORTED_SITEMAP_LANGUAGES]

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
        return [(item, language) for item in ('home', 'search', 'countries', 'cities', 'locations', 'categories', 'data-sources', 'list-your-business-free', 'about', 'how-it-works', 'blog', 'privacy', 'terms', 'cookies') for language in SUPPORTED_SITEMAP_LANGUAGES]

    def location(self, item):
        item, language = item
        segment_map = {'search': 'search', 'countries': 'countries', 'cities': 'cities', 'locations': 'locations', 'categories': 'categories', 'data-sources': 'data-sources', 'list-your-business-free': 'list-your-business-free', 'about': 'about', 'how-it-works': 'how-it-works', 'blog': 'blog', 'privacy': 'privacy', 'terms': 'terms', 'cookies': 'cookies'}
        source_segments = {'en': 'data-sources', 'pt': 'fontes-de-dados', 'nl': 'databronnen', 'fr': 'sources-de-donnees', 'de': 'datenquellen', 'es': 'fuentes-de-datos'}
        if item == 'home':
            return f'/{language}/'
        localized = STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS['en'])
        segment = segment_map[item]
        segment = source_segments.get(language, segment) if item == 'data-sources' else localized.get(segment, segment)
        return f'/{language}/{segment}/'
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
        items = []
        for country in Country.objects.all():
            for category in public_categories().filter(parent__isnull=True):
                ids = categories_for_page(category)
                count = public_businesses().filter(country=country).filter(Q(category_id__in=ids) | Q(additional_categories__id__in=ids)).distinct().count()
                if count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
                    items.extend({"country": country, "category": category, "listing_count": count, "language": language} for language in SUPPORTED_SITEMAP_LANGUAGES)
                for child in category.children.filter(is_public=True):
                    child_count = public_businesses().filter(country=country).filter(Q(category=child) | Q(additional_categories=child)).distinct().count()
                    if child_count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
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
        items = []
        for city in City.objects.select_related("country").all():
            for category in public_categories().filter(parent__isnull=True):
                ids = categories_for_page(category)
                count = public_businesses().filter(city=city).filter(Q(category_id__in=ids) | Q(additional_categories__id__in=ids)).distinct().count()
                if count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
                    items.extend({"city": city, "category": category, "listing_count": count, "language": language} for language in SUPPORTED_SITEMAP_LANGUAGES)
                for child in category.children.filter(is_public=True):
                    child_count = public_businesses().filter(city=city).filter(Q(category=child) | Q(additional_categories=child)).distinct().count()
                    if child_count >= COUNTRY_CATEGORY_INDEXABLE_MIN_LISTINGS:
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
        return [
            (country, language)
            for country in Country.objects.filter(
                businesses__is_published=True,
            ).distinct().order_by("id")
            for language in SUPPORTED_SITEMAP_LANGUAGES
        ]

    def location(self, item):
        country, language = item
        return localized_country_path(country, language)

    def lastmod(self, item):
        return item[0].businesses.filter(is_published=True).order_by("-updated_at").values_list("updated_at", flat=True).first()


class CitySitemap(Sitemap):
    """Localized city pages backed by published businesses."""

    changefreq = "weekly"
    priority = 0.5
    protocol = "https"

    def items(self):
        return [
            (city, language)
            for city in City.objects.filter(
                businesses__is_published=True,
            ).distinct().order_by("id")
            for language in SUPPORTED_SITEMAP_LANGUAGES
        ]

    def location(self, item):
        city, language = item
        return f"/{language}/{country_slug(city.country, language)}/{city_slug(city, language)}"

    def lastmod(self, item):
        return item[0].businesses.filter(is_published=True).order_by("-updated_at").values_list("updated_at", flat=True).first()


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
        for business in Business.objects.filter(tier="claimed").only("id", "premium_sidebar"):
            website = (business.premium_sidebar or {}).get("_website")
            snapshot = website.get("published_snapshot") if isinstance(website, dict) else None
            if not isinstance(snapshot, dict) or not website.get("published", True) or not snapshot.get("website_slug"):
                continue
            items.append(business)
        return items

    def location(self, item):
        website = (item.premium_sidebar or {}).get("_website", {})
        return f"/en/generated/{website['published_snapshot']['website_slug']}"

    def lastmod(self, item):
        website = (item.premium_sidebar or {}).get("_website", {})
        published_at = website.get("published_at")
        return timezone.datetime.fromisoformat(str(published_at).replace("Z", "+00:00")) if published_at else item.updated_at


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
