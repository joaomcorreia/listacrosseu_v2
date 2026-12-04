from rest_framework import serializers
from django.db.models import Q, Count
from listings.models import Country, City, Town, Category, Business, BusinessClaimRequest
from listings.claim_flow import is_public_claimed_listing, public_claimed_presentation, public_social_links
from listings.microsite_defaults import platform_defaults, platform_page_order
from listings.url_localization import public_business_slug
from listings.media_urls import browser_media_url, normalize_browser_media
from listings.country_media import country_thumbnail_url
from listings.public_querysets import public_business_count, public_businesses


# Only these direct values are part of the public listing API. Owner/account
# objects and unpublished editor state never cross this boundary.
PUBLIC_PREMIUM_SIDEBAR_FIELDS = (
    "sidebar_highlight",
    "services",
    "contact_phone",
    "contact_email",
    "opening_hours",
)


def normalize_keywords(value):
    """Return the public keyword contract: a clean list of non-empty strings."""
    if isinstance(value, list):
        return [item.strip() for item in value if isinstance(item, str) and item.strip()]
    if isinstance(value, str):
        return [item.strip() for item in value.split(",") if item.strip()]
    return []


def requested_language(context):
    request = context.get("request") if context else None
    if not request:
        return "en"
    params = getattr(request, "query_params", None)
    if params is None:
        params = getattr(request, "GET", {})
    return str(params.get("lang", "en")).lower()


class CountrySerializer(serializers.ModelSerializer):
    default_name = serializers.CharField(source="name", read_only=True)
    localized_name = serializers.SerializerMethodField()
    localized_slug = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    class Meta:
        model = Country
        fields = ["id", "name", "default_name", "localized_name", "slug", "localized_slug", "code", "image_url"]

    def get_localized_name(self, obj):
        language = requested_language(self.context)
        values = obj.localized_names if isinstance(obj.localized_names, dict) else {}
        return str(values.get(language) or obj.name)

    def get_localized_slug(self, obj):
        language = requested_language(self.context)
        values = obj.localized_slugs if isinstance(obj.localized_slugs, dict) else {}
        return str(values.get(language) or obj.slug)

    def get_image_url(self, obj):
        if not obj.image:
            return None
        thumbnail = country_thumbnail_url(obj)
        return browser_media_url(thumbnail or obj.image.url)


class CountryWithStatsSerializer(serializers.ModelSerializer):
    default_name = serializers.CharField(source="name", read_only=True)
    localized_name = serializers.SerializerMethodField()
    localized_slug = serializers.SerializerMethodField()
    business_count = serializers.SerializerMethodField()
    city_count = serializers.SerializerMethodField()
    major_cities = serializers.SerializerMethodField()
    industries = serializers.SerializerMethodField()
    image_url = serializers.SerializerMethodField()
    
    class Meta:
        model = Country
        fields = ["id", "name", "default_name", "localized_name", "slug", "localized_slug", "code", "image_url", "business_count", "city_count", "major_cities", "industries"]

    def get_localized_name(self, obj):
        language = requested_language(self.context)
        values = obj.localized_names if isinstance(obj.localized_names, dict) else {}
        return str(values.get(language) or obj.name)

    def get_localized_slug(self, obj):
        language = requested_language(self.context)
        values = obj.localized_slugs if isinstance(obj.localized_slugs, dict) else {}
        return str(values.get(language) or obj.slug)
    
    def get_business_count(self, obj):
        # Use annotated count if available, otherwise do a query
        count = getattr(obj, 'business_count', None)
        return count if count is not None else public_business_count(obj.businesses.all())
    
    def get_city_count(self, obj):
        # Use annotated count if available, otherwise do a query  
        count = getattr(obj, 'city_count', None)
        return count if count is not None else obj.cities.count()

    def get_major_cities(self, obj):
        cities = getattr(obj, "_objective_cities", None)
        if cities is None:
            cities = obj.cities.all().order_by("-population", "name", "id")
        return [
            {
                "id": city.id,
                "name": city.name,
                "slug": city.slug,
                "localized_name": (city.localized_names or {}).get(requested_language(self.context), city.name),
                "localized_slug": (city.localized_slugs or {}).get(requested_language(self.context), city.slug),
                "population": city.population,
            }
            for city in list(cities)[:3]
            if city.population is not None
        ]

    def get_industries(self, obj):
        # Kept as a source-ready contract until an authoritative reference
        # dataset is integrated. Never infer this from directory categories.
        return []

    def get_image_url(self, obj):
        if not obj.image:
            return None
        thumbnail = country_thumbnail_url(obj)
        return browser_media_url(thumbnail or obj.image.url)


class CitySerializer(serializers.ModelSerializer):
    country = CountrySerializer()
    default_name = serializers.CharField(source="name", read_only=True)
    localized_name = serializers.SerializerMethodField()
    slug = serializers.SerializerMethodField()
    localized_slug = serializers.SerializerMethodField()
    business_count = serializers.IntegerField(read_only=True, required=False)

    def _language(self):
        return requested_language(self.context)

    def get_localized_name(self, obj):
        values = obj.localized_names if isinstance(obj.localized_names, dict) else {}
        return str(values.get(self._language()) or obj.name)

    def get_localized_slug(self, obj):
        from listings.url_localization import city_slug

        values = obj.localized_slugs if isinstance(obj.localized_slugs, dict) else {}
        return str(values.get(self._language()) or city_slug(obj, self._language()))

    def get_slug(self, obj):
        from listings.url_localization import city_slug

        return city_slug(obj, "en")

    class Meta:
        model = City
        fields = ["id", "name", "default_name", "localized_name", "localized_slug", "slug", "country", "business_count"]


class TownSerializer(serializers.ModelSerializer):
    city = CitySerializer()
    business_count = serializers.IntegerField(read_only=True, required=False)

    class Meta:
        model = Town
        fields = ["id", "name", "slug", "city", "business_count"]


class CategorySerializer(serializers.ModelSerializer):
    business_count = serializers.SerializerMethodField()
    directory_link_eligible = serializers.SerializerMethodField()
    default_name = serializers.CharField(source="name", read_only=True)
    localized_name = serializers.SerializerMethodField()
    localized_slug = serializers.SerializerMethodField()
    parent_slug = serializers.SerializerMethodField()
    parent_localized_slug = serializers.SerializerMethodField()
    aliases = serializers.SerializerMethodField()
    card_image_url = serializers.SerializerMethodField()
    card_appearance = serializers.SerializerMethodField()
    
    class Meta:
        model = Category
        fields = ["id", "name", "default_name", "localized_name", "slug", "localized_slug", "is_public", "visibility_mode", "business_count", "directory_link_eligible", "recommended_template_family", "parent_id", "parent_slug", "parent_localized_slug", "aliases", "card_image_url", "card_appearance"]

    def get_card_image_url(self, obj):
        if not obj.card_image:
            return None
        from listings.media_urls import browser_media_url
        return browser_media_url(obj.card_image.url)

    def get_card_appearance(self, obj):
        from listings.category_card_appearance import effective_category_card_appearance
        return effective_category_card_appearance(obj)

    def get_localized_name(self, obj):
        language = requested_language(self.context)
        localized_names = obj.localized_names if isinstance(obj.localized_names, dict) else {}
        return str(localized_names.get(language) or obj.name)

    def get_localized_slug(self, obj):
        language = requested_language(self.context)
        values = obj.localized_slugs if isinstance(obj.localized_slugs, dict) else {}
        return str(values.get(language) or obj.slug)

    def get_parent_slug(self, obj):
        return obj.parent.slug if obj.parent_id else None

    def get_parent_localized_slug(self, obj):
        if not obj.parent_id:
            return None
        language = requested_language(self.context)
        values = obj.parent.localized_slugs if isinstance(obj.parent.localized_slugs, dict) else {}
        return str(values.get(language) or obj.parent.slug)

    def get_aliases(self, obj):
        return [alias.term for alias in obj.aliases.all()]
    
    def get_business_count(self, obj):
        # BusinessList shares one request context across nested categories. Build
        # a small category-count cache once instead of COUNT(DISTINCT) per row.
        annotated = getattr(obj, "business_count", None)
        if annotated is not None:
            return annotated
        cache = self.context.get("_category_business_counts")
        if cache is None:
            from django.db.models import F
            cache = self.context["_category_business_counts"] = {}
            primary = public_businesses().values("category_id").annotate(total=Count("id"))
            additional = public_businesses().filter(additional_categories__isnull=False).exclude(category_id=F("additional_categories__id")).values("additional_categories").annotate(total=Count("id", distinct=True))
            cache.update({row["category_id"]: row["total"] for row in primary if row["category_id"]})
            for row in additional:
                cache[row["additional_categories"]] = cache.get(row["additional_categories"], 0) + row["total"]
        return cache.get(obj.id, 0)

    def get_directory_link_eligible(self, obj):
        if not obj.is_public or obj.visibility_mode != "normal" or obj.slug == "uncategorized":
            return False

        # Category pages use localized slugs when present. Do not emit a link
        # when two visible category pages resolve to the same slug in a locale.
        language = requested_language(self.context)
        cache = self.context.get("_directory_category_linkability")
        if cache is None:
            from listings.category_directory import public_categories_with_counts

            slug_counts = {}
            category_slugs = {}
            for category in public_categories_with_counts():
                values = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
                slug = str(values.get(language) or category.slug)
                slug_counts[slug] = slug_counts.get(slug, 0) + 1
                category_slugs[category.id] = slug
            cache = self.context["_directory_category_linkability"] = (category_slugs, slug_counts)
        category_slugs, slug_counts = cache
        slug = category_slugs.get(obj.id)
        if not slug:
            return False
        return slug_counts.get(slug, 0) == 1


class BusinessSerializer(serializers.ModelSerializer):
    website = serializers.URLField(required=False, allow_blank=True, max_length=Business.WEBSITE_MAX_LENGTH)
    languages = serializers.JSONField(source="spoken_languages", read_only=True)
    country = CountrySerializer()
    city = CitySerializer()
    town = TownSerializer()
    category = CategorySerializer()
    additional_categories = CategorySerializer(many=True, read_only=True)

    country_slug = serializers.SerializerMethodField()
    city_slug = serializers.SerializerMethodField()
    town_slug = serializers.SerializerMethodField()
    category_slug = serializers.SerializerMethodField()
    canonical_path = serializers.SerializerMethodField()
    public_slug = serializers.SerializerMethodField()
    logo_url = serializers.SerializerMethodField()
    location_context = serializers.SerializerMethodField()

    class Meta:
        model = Business
        fields = [
            "id",
            "name",
            "slug",
            "public_slug",
            "tier",
            "is_published",
            "visibility_scope",
            "visibility_country",
            "premium_layout_width",
            "country",
            "city",
            "town",
            "category",
            "additional_categories",
            "country_slug",
            "city_slug",
            "town_slug",
            "category_slug",
            "canonical_path",
            "address",
            "address_line1",
            "postal_code",
            "latitude",
            "longitude",
            "website",
            "languages",
            "phone",
            "description",
            "section_1_title",
            "description_2",
            "section_2_title",
            "description_3",
            "section_3_title",
            "keywords",
            "logo_url",
            "location_context",
            "accent_color",
            "image_url",
            "premium_content",
            "premium_images",
            "premium_sidebar",
            "is_micro",
            "employee_count",
        ]

    def get_location_context(self, obj):
        context = getattr(obj, "_location_context", None)
        if not isinstance(context, dict):
            return None
        return context

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if "microsite_defaults" not in self.context:
            self.context["microsite_defaults"] = platform_defaults()
        data["microsite_defaults"] = self.context["microsite_defaults"]
        if "microsite_page_order_default" not in self.context:
            self.context["microsite_page_order_default"] = platform_page_order()
        data["microsite_page_order_default"] = self.context["microsite_page_order_default"]
        # Do not serialize the internal JSON object and redact it afterward.
        # Public fields are projected explicitly after visibility is resolved.
        sidebar = instance.premium_sidebar if isinstance(instance.premium_sidebar, dict) else {}
        # A claimed presentation overrides the normal Business fields when it
        # exists.  Claimed/public businesses without a snapshot still render
        # their persisted Business fields.
        published = public_claimed_presentation(instance)
        data["claimed_listing_published"] = is_public_claimed_listing(instance)
        claimed_published_at = getattr(instance, "claimed_published_at", None)
        if claimed_published_at:
            data["claimed_published_at"] = claimed_published_at.isoformat()
        if published:
            for field in ("name", "description", "about_rich", "why_choose_items", "microsite_videos", "microsite_featured_video_id", "youtube_channel_url", "videos_section_title", "section_1_title", "description_2", "section_2_title", "description_3", "section_3_title", "microsite_section_titles", "microsite_menu_labels", "address", "address_line1", "postal_code", "phone", "website", "social_links", "logo_url", "image_url", "background_image", "gallery_images", "about_image", "about_image_disabled", "microsite_contact_map_enabled", "microsite_contact_qr_enabled", "microsite_backgrounds", "microsite_appearance", "business_type", "region", "contact_email", "whatsapp_number", "languages", "overlay_color", "overlay_opacity", "accent_color", "card_background_color", "card_text_color", "card_secondary_text_color", "services", "products", "microsite_services", "opening_hours", "microsite_timezone", "faq_items", "section_enabled", "microsite_page_order"):
                if field in published:
                    data[field] = published[field]
        data["social_links"] = public_social_links(published.get("social_links")) if published else {}
        if not data.get("languages") and isinstance(instance.spoken_languages, list):
            data["languages"] = instance.spoken_languages
        data["keywords"] = normalize_keywords(instance.keywords)
        dashboard = (instance.premium_sidebar or {}).get("_dashboard", {})
        data.update({
            "region": data.get("region", dashboard.get("region", "")),
            "business_type": data.get("business_type", dashboard.get("business_type", "")),
            "owner_name": "",
            "email": "",
            "contact_email": data.get("contact_email", ""),
            "whatsapp_number": data.get("whatsapp_number", ""),
            "languages": data.get("languages", []),
            "background_image": data.get("background_image", ""),
            "overlay_color": data.get("overlay_color", "#0F172A"),
            "overlay_opacity": data.get("overlay_opacity", 0.72),
        })
        visibility = (published or {}).get("visibility") if published else None
        visibility = visibility if isinstance(visibility, dict) else dashboard.get("visibility", {})
        defaults = {
            "owner_name": False,
            "email": False,
            "phone": True,
            "website": True,
            "city": True,
            "region": True,
            "country": True,
        }
        for field, default in defaults.items():
            if visibility.get(field, default) is False:
                data[field] = None if field in {"city", "country"} else ""
        data["visibility"] = visibility
        data["gallery_images"] = (published or {}).get("gallery_images", []) if published else []
        if visibility.get("address", True) is False:
            data["address"] = ""
            data["address_line1"] = ""
            data["postal_code"] = ""
        if visibility.get("whatsapp", False) is False:
            data["whatsapp_number"] = ""
        if visibility.get("email", False) is False:
            data["contact_email"] = ""
        if visibility.get("languages", True) is False:
            data["languages"] = []

        public_sidebar = {
            key: sidebar[key]
            for key in PUBLIC_PREMIUM_SIDEBAR_FIELDS
            if key in sidebar
        }
        if visibility.get("phone", True) is False:
            public_sidebar.pop("contact_phone", None)
        if visibility.get("email", False) is False:
            public_sidebar.pop("contact_email", None)
        website = sidebar.get("_website")
        if isinstance(website, dict) and website.get("published") is True:
            snapshot = website.get("published_snapshot")
            slug = snapshot.get("website_slug") if isinstance(snapshot, dict) else None
            if isinstance(slug, str) and slug:
                public_sidebar["_website"] = {
                    "published": True,
                    "published_snapshot": {"website_slug": slug},
                }
        data["premium_sidebar"] = public_sidebar

        # Project only the published claimed snapshot; never read the owner draft
        # on a public request. apply_overlay supplies field-level source fallback.
        request = self.context.get("request")
        query_params = getattr(request, "query_params", {}) if request else {}
        if (data.get("claimed_listing_published")
                and query_params.get("include_localized_paths") == "1"
                and self.context.get("translation_scope") != "source"):
            from listings.api.business_translations import site_language_config
            from listings.services.business_translation import (
                saved_snapshot, translation_job_for_business, apply_overlay,
                status as translation_review_status, SCALARS, COLLECTIONS,
            )
            snapshot = saved_snapshot(instance, "published")
            review = translation_review_status(instance, "published")
            config = site_language_config(
                instance, review["source_language"], channel="published", review=review,
            )
            data["site_languages"] = config
            data["localized_paths"] = {
                language: instance.get_canonical_path(language)
                for language in config.get("ready", ())
            }
            language = requested_language(self.context)
            ready_languages = set(config.get("ready", ()))
            # Public MicroSites must not render an enabled-but-incomplete target
            # as translated content. Until every required published field is
            # current, serve only the source language snapshot.
            if language in ready_languages and snapshot is not None:
                job = translation_job_for_business(instance)
                translated = apply_overlay(snapshot, job.state if job else {}, language, channel="published")
                for field in (*SCALARS, *COLLECTIONS):
                    if field in translated and field in data:
                        data[field] = translated[field]
            data["content_translation"] = {
                "source_language": review["source_language"],
                "language": language if language in ready_languages else (config.get("primary") or review["source_language"]),
                # The requested language may be enabled while its published
                # snapshot is incomplete. Keep this status aligned with the
                # same readiness gate used by the language selector.
                "status": ("needs_update" if language in config.get("enabled", ())
                           and language != config.get("primary")
                           and language not in ready_languages else review["status"]),
            }

        if visibility.get("description", True) is False:
            data["description"] = ""
            data["about_rich"] = ""
        if visibility.get("business_type", True) is False:
            data["business_type"] = ""
        if data.get("about_rich"):
            from listings.microsite_rich_text import sanitize_about_rich
            data["about_rich"] = sanitize_about_rich(data["about_rich"])[0] if visibility.get("description", True) and instance.tier != "free" else ""

        if instance.tier == "free":
            # Unclaimed free listings expose directory discovery data only.
            # Rich contact/profile fields become available after claiming.
            for field in (
                "address", "address_line1", "postal_code", "latitude", "longitude",
                "website", "phone", "email", "contact_email", "whatsapp_number", "owner_name", "region", "logo_url",
                "image_url", "premium_content", "premium_images",
                "employee_count",
            ):
                data[field] = None if field in {"latitude", "longitude"} else ""
            data["accent_color"] = ""
            data["background_image"] = ""
        return normalize_browser_media(data)

    def get_logo_url(self, obj):
        if obj.logo_file:
            request = self.context.get("request")
            return browser_media_url(obj.logo_file.url)
        return obj.logo_url or ""

    def get_country_slug(self, obj):
        return obj.country.slug if obj.country else None

    def get_city_slug(self, obj):
        return obj.city.slug if obj.city else None

    def get_town_slug(self, obj):
        return obj.town.slug if obj.town else None

    def get_category_slug(self, obj):
        return obj.category.slug if obj.category else None
    
    def get_canonical_path(self, obj):
        lang = requested_language(self.context)
        return obj.get_canonical_path(lang)

    def get_public_slug(self, obj):
        return public_business_slug(obj)


class BusinessClaimRequestSerializer(serializers.ModelSerializer):
    listing = BusinessSerializer(read_only=True)
    listing_id = serializers.IntegerField(write_only=True, required=False, allow_null=True)

    class Meta:
        model = BusinessClaimRequest
        fields = [
            "id",
            "listing",
            "listing_id",
            "name",
            "email",
            "business_name",
            "business_address",
            "business_post_code",
            "created_at",
        ]
