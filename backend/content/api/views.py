from django.contrib.auth import authenticate, login, logout
from django.conf import settings
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from content.models import Page, Section, LandingPage
from listings.models import Business, Country, City, Category, CategoryAlias, StaffMFAState
from listings.api.serializers import BusinessSerializer
from listings.category_hierarchy import categories_for_page
from listings.public_querysets import public_businesses, public_categories
from django.db.models import Q, Case, When, Value, IntegerField, Count
from django.db import DatabaseError, IntegrityError, transaction
from django.utils import timezone
from blog.models import BlogPostTranslation
from django.utils.text import slugify
from listings.category_suggestions import normalize_category_term
from listings.category_directory import public_categories_with_counts
from listings.url_localization import localized_country_category_path

from .serializers import PageSerializer, SectionBusinessPickSerializer, SectionSerializer


def _directory_page_key(scope, slug):
    if scope not in {"country", "city", "category", "landing"}:
        return None
    return f"directory-{scope}-{slug}"


def _country_category_page_key(country, category):
    return f"directory-country-category-{country.slug}-{category.slug}"


def _page_indexing_mode(page):
    return getattr(page, "indexing_mode", "auto") if page else "auto"


def _directory_content(page, draft=False):
    section = page.sections.filter(key="hero").first()
    if not section:
        return None
    settings = section.settings if isinstance(section.settings, dict) else {}
    base = {
        "scope": settings.get("scope", ""),
        "slug": settings.get("slug", ""),
        "hero_image": settings.get("hero_image", ""),
        "title": section.title,
        "subtitle": section.subtitle,
        "intro": section.body,
        "cta_label": section.cta_label,
        "cta_href": section.cta_href,
        "seo_title": settings.get("seo_title", section.title),
        "meta_description": settings.get("meta_description", section.body),
        "related_links": settings.get("related_links", []),
    }
    snapshot = settings.get("_draft" if draft else "_public")
    return {**base, **snapshot} if isinstance(snapshot, dict) else base


def _directory_payload(request, scope, slug):
    key = _directory_page_key(scope, slug)
    page = Page.objects.filter(key=key, active=True).first()
    return _directory_content(page, draft=False) if page else None


def _category_hub_payload(category, lang="en", request=None):
    category_ids = categories_for_page(category) if category.parent_id is None else {category.id}
    base = public_businesses().filter(
        Q(category_id__in=category_ids) | Q(additional_categories__id__in=category_ids)
    ).distinct()
    page = Page.objects.filter(key=_directory_page_key("category", category.slug), active=True).prefetch_related("sections").first()
    content = _directory_content(page, draft=False) if page else {
        "scope": "category", "slug": category.slug, "hero_image": "",
        "title": f"{category.name} in Europe",
        "subtitle": f"Explore {category.name.lower()} businesses across Europe.",
        "intro": "", "cta_label": "", "cta_href": "", "seo_title": f"{category.name} in Europe",
        "meta_description": f"Find {category.name.lower()} businesses across Europe.", "related_links": [],
    }
    sections = list(page.sections.filter(active=True).order_by("order", "id")) if page else []
    automatic = next((section for section in sections if section.type == "countries_for_category"), None)
    settings = automatic.settings if automatic and isinstance(automatic.settings, dict) else {}
    minimum = max(1, int(settings.get("minimum_listings") or 1))
    countries_by_id = {}
    country_rows = base.values(
        "id", "tier", "country_id", "country__name", "country__slug",
        "country__localized_names", "country__localized_slugs",
    ).order_by("country_id", "id")
    for row in country_rows:
        if not row["country_id"]:
            continue
        item = countries_by_id.setdefault(row["country_id"], {
            "id": row["country_id"],
            "name": ((row["country__localized_names"] or {}).get(lang) if isinstance(row["country__localized_names"], dict) else None) or row["country__name"],
            "slug": ((row["country__localized_slugs"] or {}).get(lang) if isinstance(row["country__localized_slugs"], dict) else None) or row["country__slug"],
            "count": 0,
            "claimed_count": 0,
            "generated_count": 0,
        })
        item["count"] += 1
        if row["tier"] == "claimed":
            item["claimed_count"] += 1
        if row["tier"] == "premium":
            item["generated_count"] += 1
    countries = [item for item in countries_by_id.values() if item["count"] >= minimum]
    sort_mode = settings.get("sort_mode") or "priority"
    if sort_mode == "name": countries.sort(key=lambda item: item["name"].casefold())
    elif sort_mode == "count": countries.sort(key=lambda item: (-item["count"], item["name"].casefold()))
    else: countries.sort(key=lambda item: (-bool(item["generated_count"]), -bool(item["claimed_count"]), -item["count"], item["name"].casefold()))
    max_countries = settings.get("maximum_countries")
    if max_countries not in (None, "", "all", 0): countries = countries[:max(1, int(max_countries))]
    for item in countries:
        category_slug = category.slug if lang == "en" else ((category.localized_slugs or {}).get(lang) if isinstance(category.localized_slugs, dict) else None)
        item["url"] = f"/{lang}/{item['slug']}/categories/{category_slug or category.slug}"
        preview = (
            base.filter(country_id=item["id"])
            .select_related("country", "city", "town", "category")
            .prefetch_related("additional_categories")
            .annotate(
                presentation_priority=Case(
                    When(tier="claimed", then=Value(0)),
                    default=Value(1),
                    output_field=IntegerField(),
                ),
            )
            .order_by("presentation_priority", "-created_at", "name", "id")[:6]
        )
        item["businesses"] = BusinessSerializer(
            preview,
            many=True,
            context={"request": request},
        ).data
    blocks = [{"type": "countries_for_category", "title": (automatic.title if automatic else f"{category.name} by country"), "settings": settings, "countries": countries, "match_count": len(countries)}]
    for section in sections:
        if section.type == "country_category":
            block_settings = section.settings if isinstance(section.settings, dict) else {}
            country_id = block_settings.get("country_id")
            country_slug = block_settings.get("country_slug")
            country = Country.objects.filter(Q(pk=country_id) | Q(slug=country_slug)).first() if (country_id or country_slug) else None
            if country:
                matching = base.filter(country_id=country.id)
                category_url_slug = category.slug if lang == "en" else (category.localized_slugs or {}).get(lang, category.slug)
                blocks.append({"type": "country_category", "title": section.title or f"{category.name} in {country.name}", "country": country.name, "url": f"/{lang}/{country.slug}/categories/{category_url_slug}", "match_count": matching.count(), "settings": block_settings})
    for section in sections:
        if section.type == "text": blocks.append({"type": "text", "title": section.title, "body": section.body, "settings": section.settings or {}})
    if any(section.type == "free_listings" and section.active for section in sections):
        blocks.append({"type": "europe_listings", "title": next(section.title for section in sections if section.type == "free_listings"), "match_count": base.count()})
    return {"category": {"id": category.id, "name": category.name, "slug": category.slug}, "content": content, "blocks": blocks, "business_count": base.count(), "customized": bool(page), "indexing_mode": _page_indexing_mode(page)}


class CategoryHubView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug):
        lang = str(request.query_params.get("lang") or "en")
        category = public_categories().filter(slug=slug).first()
        if not category:
            category = next((item for item in public_categories().only("id", "slug", "name", "localized_slugs", "localized_names", "parent_id") if isinstance(item.localized_slugs, dict) and item.localized_slugs.get(lang) == slug), None)
        if not category:
            from rest_framework.exceptions import NotFound
            alias = CategoryAlias.objects.filter(normalized_term=normalize_category_term(slug)).select_related("category").first()
            if alias and alias.category.is_public and alias.category.visibility_mode == "normal":
                category = alias.category
            else:
                raise NotFound("Category not found")
        return Response(_category_hub_payload(category, lang, request=request))


class AdminCategoryPageView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request, slug=None):
        if slug is None:
            query = public_categories().order_by("name")
            q = str(request.query_params.get("q") or "").strip()
            if q: query = query.filter(Q(name__icontains=q) | Q(slug__icontains=q))
            result = []
            for category in query:
                payload = _category_hub_payload(category)
                result.append({"category": payload["category"], "url": f"/en/categories/{category.slug}", "business_count": payload["business_count"], "customized": payload["customized"], "indexing_mode": payload["indexing_mode"]})
            return Response(result)
        category = get_object_or_404(Category, slug=slug, is_public=True)
        payload = _category_hub_payload(category)
        page = Page.objects.filter(key=_directory_page_key("category", category.slug)).first()
        payload["sections"] = [{"id": section.id, "type": section.type, "title": section.title, "subtitle": section.subtitle, "body": section.body, "active": section.active, "order": section.order, "settings": section.settings or {}} for section in page.sections.order_by("order", "id")] if page else []
        return Response(payload)

    def patch(self, request, slug):
        category = get_object_or_404(Category, slug=slug, is_public=True)
        data = request.data
        with transaction.atomic():
            page, _ = Page.objects.get_or_create(key=_directory_page_key("category", category.slug), defaults={"active": True})
            page.indexing_mode = str(data.get("indexing_mode") or page.indexing_mode)
            if page.indexing_mode not in {"auto", "index", "noindex"}:
                page.indexing_mode = "auto"
            page.save(update_fields=["indexing_mode"])
            hero, _ = Section.objects.get_or_create(page=page, key="hero", defaults={"type": "hero", "order": 0, "title": f"{category.name} in Europe"})
            hero.title = str(data.get("title") or hero.title or f"{category.name} in Europe").strip()
            hero.subtitle = str(data.get("subtitle") or "").strip(); hero.body = str(data.get("intro") or "").strip()
            hero.settings = {**(hero.settings or {}), "scope": "category", "slug": category.slug, "hero_image": str(data.get("hero_image") or ""), "seo_title": str(data.get("seo_title") or hero.title), "meta_description": str(data.get("meta_description") or hero.body), "_public": {"hero_image": str(data.get("hero_image") or ""), "title": hero.title, "subtitle": hero.subtitle, "intro": hero.body, "cta_label": "", "cta_href": "", "seo_title": str(data.get("seo_title") or hero.title), "meta_description": str(data.get("meta_description") or hero.body), "related_links": []}}
            hero.save()
            sections = data.get("sections") if isinstance(data.get("sections"), list) else []
            page.sections.exclude(key="hero").delete()
            for index, item in enumerate(sections, start=1):
                if not isinstance(item, dict) or item.get("type") not in {"countries_for_category", "country_category", "free_listings", "text"}: continue
                Section.objects.create(page=page, key=f"category-{index}", type=item["type"], order=index, title=str(item.get("title") or ""), body=str(item.get("body") or ""), active=bool(item.get("active", True)), settings=item.get("settings") if isinstance(item.get("settings"), dict) else {})
        return self.get(request, slug)


class CountryCategoryContentView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, country_slug, category_slug):
        country = Country.objects.filter(slug=country_slug).first()
        category = public_categories().filter(slug=category_slug).first()
        if not country or not category:
            from rest_framework.exceptions import NotFound
            raise NotFound("Country or category not found")
        page = Page.objects.filter(key=_country_category_page_key(country, category), active=True).prefetch_related("sections").first()
        if not page:
            return Response({"content": None, "indexing_mode": "auto", "sections": []})
        return Response({
            "content": _directory_content(page, draft=False),
            "indexing_mode": _page_indexing_mode(page),
            "sections": [{"type": section.type, "title": section.title, "body": section.body, "active": section.active, "settings": section.settings or {}} for section in page.sections.filter(active=True).exclude(key="hero").order_by("order", "id")],
        })


class AdminCountryCategoryPageView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def _objects(self, country_slug, category_slug):
        return get_object_or_404(Country, slug=country_slug), get_object_or_404(Category, slug=category_slug, is_public=True)

    def get(self, request, country_slug, category_slug):
        country, category = self._objects(country_slug, category_slug)
        page = Page.objects.filter(key=_country_category_page_key(country, category)).prefetch_related("sections").first()
        content = _directory_content(page, draft=False) if page else {"scope": "country-category", "slug": category.slug, "hero_image": "", "title": f"{category.name} in {country.name}", "subtitle": f"Explore {category.name.lower()} businesses in {country.name}.", "intro": "", "seo_title": f"{category.name} in {country.name}", "meta_description": ""}
        return Response({"country": {"id": country.id, "name": country.name, "slug": country.slug}, "category": {"id": category.id, "name": category.name, "slug": category.slug}, "content": content, "indexing_mode": _page_indexing_mode(page), "sections": [{"id": section.id, "type": section.type, "title": section.title, "body": section.body, "active": section.active, "order": section.order, "settings": section.settings or {}} for section in page.sections.order_by("order", "id")] if page else []})

    def patch(self, request, country_slug, category_slug):
        country, category = self._objects(country_slug, category_slug)
        with transaction.atomic():
            page, _ = Page.objects.get_or_create(key=_country_category_page_key(country, category), defaults={"active": True})
            page.indexing_mode = str(request.data.get("indexing_mode") or page.indexing_mode)
            if page.indexing_mode not in {"auto", "index", "noindex"}:
                page.indexing_mode = "auto"
            page.save(update_fields=["indexing_mode"])
            hero, _ = Section.objects.get_or_create(page=page, key="hero", defaults={"type": "hero", "order": 0})
            hero.title = str(request.data.get("title") or f"{category.name} in {country.name}").strip()
            hero.subtitle = str(request.data.get("subtitle") or "").strip(); hero.body = str(request.data.get("intro") or "").strip()
            hero.settings = {**(hero.settings or {}), "scope": "country-category", "slug": category.slug, "country_slug": country.slug, "hero_image": str(request.data.get("hero_image") or ""), "seo_title": str(request.data.get("seo_title") or hero.title), "meta_description": str(request.data.get("meta_description") or hero.body), "_public": {"title": hero.title, "subtitle": hero.subtitle, "intro": hero.body, "hero_image": str(request.data.get("hero_image") or ""), "seo_title": str(request.data.get("seo_title") or hero.title), "meta_description": str(request.data.get("meta_description") or hero.body)}}
            hero.save()
            page.sections.exclude(key="hero").delete()
            for index, item in enumerate(request.data.get("sections") if isinstance(request.data.get("sections"), list) else [], start=1):
                if isinstance(item, dict) and item.get("type") in {"country_category", "free_listings", "text", "priority_business_slider"}:
                    Section.objects.create(page=page, key=f"country-category-{index}", type=item["type"], order=index, title=str(item.get("title") or ""), body=str(item.get("body") or ""), active=bool(item.get("active", True)), settings=item.get("settings") if isinstance(item.get("settings"), dict) else {})
        return self.get(request, country_slug, category_slug)


class PageView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, key):
        page = get_object_or_404(Page, key=key, active=True)
        serializer = PageSerializer(page)
        data = serializer.data
        data["sections"] = [section for section in data["sections"] if section["active"]]
        return Response(data, status=status.HTTP_200_OK)


class DirectoryContentView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, scope, slug):
        return Response({"content": _directory_payload(request, scope, slug)}, status=status.HTTP_200_OK)


class AdminDirectoryContentView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get_object(self, scope, slug):
        key = _directory_page_key(scope, slug)
        if not key:
            from rest_framework.exceptions import NotFound
            raise NotFound("Unsupported directory content scope.")
        return get_object_or_404(Page, key=key)

    def get(self, request, scope, slug):
        page = self.get_object(scope, slug)
        section = get_object_or_404(Section, page=page, key="hero")
        settings = section.settings if isinstance(section.settings, dict) else {}
        return Response({
            "content": _directory_content(page, draft=True),
            "status": "draft" if isinstance(settings.get("_draft"), dict) else "published",
        }, status=status.HTTP_200_OK)

    def patch(self, request, scope, slug):
        page = self.get_object(scope, slug)
        section = get_object_or_404(Section, page=page, key="hero")
        settings = dict(section.settings or {})
        draft = dict(_directory_content(page, draft=True) or {})
        allowed = {"hero_image", "title", "subtitle", "intro", "cta_label", "cta_href", "seo_title", "meta_description", "related_links"}
        for field in allowed:
            if field not in request.data:
                continue
            value = request.data[field]
            draft[field] = value if field == "related_links" and isinstance(value, list) else str(value or "").strip()
        settings["_draft"] = draft
        section.settings = settings
        section.save(update_fields=["settings"])
        return Response({"content": draft, "status": "draft"}, status=status.HTTP_200_OK)

    def post(self, request, scope, slug):
        page = self.get_object(scope, slug)
        section = get_object_or_404(Section, page=page, key="hero")
        settings = dict(section.settings or {})
        draft = settings.get("_draft")
        if not isinstance(draft, dict):
            return Response({"detail": "Save a draft before publishing."}, status=status.HTTP_400_BAD_REQUEST)
        section.title = draft.get("title", section.title)
        section.subtitle = draft.get("subtitle", section.subtitle)
        section.body = draft.get("intro", section.body)
        section.cta_label = draft.get("cta_label", section.cta_label)
        section.cta_href = draft.get("cta_href", section.cta_href)
        settings["hero_image"] = draft.get("hero_image", settings.get("hero_image", ""))
        settings["seo_title"] = draft.get("seo_title", settings.get("seo_title", section.title))
        settings["meta_description"] = draft.get("meta_description", settings.get("meta_description", section.body))
        settings["related_links"] = draft.get("related_links", settings.get("related_links", []))
        settings["_public"] = draft
        settings.pop("_draft", None)
        section.settings = settings
        section.save(update_fields=["settings", "title", "subtitle", "body", "cta_label", "cta_href"])
        return Response({"content": _directory_content(page, draft=False), "status": "published"}, status=status.HTTP_200_OK)


class AdminSectionListView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request, key):
        page = get_object_or_404(Page, key=key)
        sections = page.sections.all().order_by("order")
        serializer = SectionSerializer(sections, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)


class AdminSectionUpdateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def patch(self, request, pk):
        section = get_object_or_404(Section, pk=pk)
        serializer = SectionSerializer(section, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save()
            return Response(serializer.data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


class AdminSectionReorderView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def post(self, request, key):
        page = get_object_or_404(Page, key=key)
        order = request.data.get("order", [])
        if not isinstance(order, list):
            return Response({"error": "Order must be a list"}, status=status.HTTP_400_BAD_REQUEST)
        for idx, section_id in enumerate(order):
            try:
                section = page.sections.get(id=section_id)
                section.order = idx
                section.save(update_fields=["order"])
            except Section.DoesNotExist:
                continue
        return Response({"success": True}, status=status.HTTP_200_OK)


@method_decorator(ensure_csrf_cookie, name="dispatch")
@method_decorator(csrf_protect, name="dispatch")
class AdminAuthView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username")
        password = request.data.get("password")

        if not username or not password:
            return Response({"error": "Username and password required"}, status=status.HTTP_400_BAD_REQUEST)

        user = authenticate(request, username=username, password=password)
        if user and user.is_staff:
            login(request, user)
            try:
                mfa_state = StaffMFAState.objects.filter(user_id=user.pk).first()
            except DatabaseError:
                if settings.STAFF_MFA_ENFORCEMENT_ENABLED:
                    raise
                mfa_state = None
            return Response(
                {
                    "success": True,
                    "csrfToken": get_token(request),
                    "user": {"username": user.username, "is_staff": user.is_staff},
                    "staff_mfa_required": bool(settings.STAFF_MFA_ENFORCEMENT_ENABLED),
                    "staff_mfa_enrollment_required": not bool(mfa_state and mfa_state.enabled),
                }
            )
        return Response({"error": "Invalid credentials or not staff"}, status=status.HTTP_401_UNAUTHORIZED)

    def delete(self, request):
        logout(request)
        return Response({"success": True})

    def get(self, request):
        response = {"authenticated": False, "csrfToken": get_token(request)}
        if request.user.is_authenticated and request.user.is_staff:
            response["authenticated"] = True
            response["user"] = {"username": request.user.username, "is_staff": request.user.is_staff}
        return Response(response)


class SectionBusinessPicksView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, section_id):
        section = get_object_or_404(Section, pk=section_id)
        picks = section.business_picks.all().order_by("order")
        serializer = SectionBusinessPickSerializer(picks, many=True)
        businesses = [pick["business"] for pick in serializer.data]
        return Response({"results": businesses, "count": len(businesses)}, status=status.HTTP_200_OK)


def _landing_url(landing, lang="en"):
    country = (landing.country.localized_slugs or {}).get(lang) or landing.country.slug
    prefix = f"/{lang}/{country}"
    if landing.city:
        city = (landing.city.localized_slugs or {}).get(lang) or landing.city.slug
        prefix += f"/{city}"
    return f"{prefix}/categories/{landing.slug}"


def _landing_blocks(landing, lang="en"):
    blocks = []
    base = public_businesses().select_related("country", "city", "town", "category").prefetch_related("additional_categories")
    for section in landing.page.sections.filter(active=True).order_by("order", "id"):
        settings = section.settings if isinstance(section.settings, dict) else {}
        kind = section.type
        if kind in {"priority_business_slider", "grouped_city_priority", "free_listings"}:
            query = base
            category_ids = settings.get("category_ids") or [landing.category_id]
            if kind in {"priority_business_slider", "grouped_city_priority"}:
                tiers = []
                if settings.get("include_generated_websites", True): tiers.append("premium")
                if settings.get("include_claimed", True): tiers.append("claimed")
                query = query.filter(tier__in=tiers or ["claimed"])
            else:
                query = query.filter(tier="free")
            query = query.filter(Q(category_id__in=category_ids) | Q(additional_categories__id__in=category_ids)).distinct()
            query = query.filter(country=landing.country)
            if landing.city or settings.get("city_id"):
                query = query.filter(city_id=landing.city_id or settings.get("city_id"))
            query = query.order_by("name")
            limit = int(settings.get("max_items") or settings.get("count") or 12)
            if kind == "grouped_city_priority" or settings.get("group_by_city"):
                minimum = max(1, int(settings.get("minimum_businesses") or 1))
                city_limit = max(1, min(int(settings.get("max_cities") or 12), 100))
                per_city = max(1, min(int(settings.get("businesses_per_city") or limit), 100))
                groups = []
                for city in query.exclude(city__isnull=True).values("city_id", "city__name").annotate(total=Count("id")).filter(total__gte=minimum).order_by("city__name")[:city_limit]:
                    records = list(query.filter(city_id=city["city_id"])[:per_city])
                    groups.append({"city": city["city__name"], "count": city["total"], "items": BusinessSerializer(records, many=True, context={"request": None}).data})
                blocks.append({"id": section.id, "type": kind, "title": section.title, "enabled": section.active, "settings": settings, "match_count": query.count(), "groups": groups})
                continue
            records = list(query[:max(1, min(limit, 100))])
            if kind in {"priority_business_slider", "grouped_city_priority"}:
                records.sort(key=lambda item: (0 if isinstance(item.premium_sidebar, dict) and isinstance(item.premium_sidebar.get("_website"), dict) and item.premium_sidebar["_website"].get("published") else 1 if item.tier == "claimed" else 2, item.name.lower()))
            results = BusinessSerializer(records, many=True, context={"request": None}).data
            blocks.append({"id": section.id, "type": kind, "title": section.title, "enabled": section.active, "settings": settings, "match_count": query.count(), "items": results, "group_by_city": bool(settings.get("group_by_city"))})
        elif kind == "text":
            blocks.append({"id": section.id, "type": kind, "title": section.title, "enabled": section.active, "settings": settings, "body": section.body, "match_count": None})
        elif kind == "blog_posts":
            limit = max(1, min(int(settings.get("count") or 3), 12))
            posts = BlogPostTranslation.objects.filter(language=lang, is_published=True, post__status="published").select_related("post").order_by("-post__published_at", "-post__created_at")[:limit]
            blocks.append({"id": section.id, "type": kind, "title": section.title, "enabled": section.active, "settings": settings, "items": [{"title": post.title, "excerpt": post.excerpt, "slug": post.post.slug, "url": f"/{lang}/blog/{post.post.slug}", "image": post.post.hero_image_url} for post in posts], "match_count": BlogPostTranslation.objects.filter(language=lang, is_published=True, post__status="published").count()})
    return blocks


def _landing_payload(landing, lang="en"):
    count_query = public_businesses().filter(country=landing.country)
    if landing.city_id:
        count_query = count_query.filter(city_id=landing.city_id)
    count_query = count_query.filter(Q(category_id__in=categories_for_page(landing.category)) | Q(additional_categories__id__in=categories_for_page(landing.category))).distinct()
    return {"id": landing.id, "internal_name": landing.internal_name, "title": landing.public_title, "country_id": landing.country_id, "city_id": landing.city_id, "category_id": landing.category_id, "updated_at": landing.updated_at.isoformat(),
            "slug": landing.slug, "country": landing.country.name, "city": landing.city.name if landing.city else None,
            "category": landing.category.name, "hero_image": landing.hero_image, "intro": landing.intro,
            "seo_title": landing.seo_title or landing.public_title, "seo_title_custom": bool(landing.seo_title), "meta_description": landing.meta_description,
            "published": landing.published, "url": _landing_url(landing, lang), "matching_business_count": count_query.count(), "blocks": _landing_blocks(landing, lang)}


class LandingPageView(APIView):
    permission_classes = [AllowAny]
    def get(self, request, country_slug, slug):
        country = next((item for item in Country.objects.all() if country_slug in {item.slug, item.name, (item.localized_slugs or {}).get(request.query_params.get("lang", "en")), *((item.localized_slugs or {}).values())}), None)
        queryset = LandingPage.objects.select_related("page", "country", "city", "category").filter(slug=slug, published=True, page__active=True)
        if country:
            queryset = queryset.filter(country=country)
        city_slug = request.query_params.get("city")
        if city_slug:
            queryset = queryset.filter(city__slug=city_slug)
        landing = get_object_or_404(queryset)
        return Response(_landing_payload(landing, request.query_params.get("lang", "en")))


class AdminLandingPageView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    def get(self, request, pk=None):
        qs = LandingPage.objects.select_related("page", "country", "city", "category")
        if pk: return Response(_landing_payload(get_object_or_404(qs, pk=pk), request.query_params.get("lang", "en")))
        return Response([_landing_payload(item, request.query_params.get("lang", "en")) for item in qs])
    def post(self, request):
        data = request.data
        errors = _landing_validation(data)
        if errors: return Response({"detail": "Please correct the highlighted fields.", "errors": errors}, status=status.HTTP_400_BAD_REQUEST)
        country_id, category_id, slug = int(data["country_id"]), int(data["category_id"]), slugify(str(data["slug"]).strip())
        try:
            with transaction.atomic():
                page = Page.objects.create(key=f"landing-{country_id}-{slug}")
                landing = LandingPage.objects.create(page=page, internal_name=str(data["internal_name"]).strip(), public_title=str(data["public_title"]).strip(), slug=slug, country_id=country_id, city_id=data.get("city_id") or None, category_id=category_id, hero_image=str(data.get("hero_image") or ""), intro=str(data.get("intro") or ""), seo_title=str(data.get("seo_title") or ""), meta_description=str(data.get("meta_description") or ""))
        except IntegrityError:
            return Response({"detail": "A landing page with this country and slug already exists.", "errors": {"slug": "This public URL is already in use."}}, status=status.HTTP_400_BAD_REQUEST)
        return Response(_landing_payload(landing), status=status.HTTP_201_CREATED)
    def patch(self, request, pk):
        landing = get_object_or_404(LandingPage.objects.select_related("page"), pk=pk)
        errors = _landing_validation(request.data, instance=landing)
        if errors: return Response({"detail": "Please correct the highlighted fields.", "errors": errors}, status=status.HTTP_400_BAD_REQUEST)
        for field in ("internal_name", "public_title", "slug", "hero_image", "intro", "seo_title", "meta_description"):
            if field in request.data: setattr(landing, field, str(request.data[field] or "").strip())
        for field in ("country_id", "city_id", "category_id"):
            if field in request.data: setattr(landing, field, request.data[field] or None)
        if "published" in request.data:
            landing.published = bool(request.data["published"]); landing.published_at = timezone.now() if landing.published else None
        try: landing.save()
        except IntegrityError: return Response({"detail": "A landing page with this country and slug already exists.", "errors": {"slug": "This public URL is already in use."}}, status=status.HTTP_400_BAD_REQUEST)
        landing.page.active = True; landing.page.save(update_fields=["active"])
        if isinstance(request.data.get("blocks"), list):
            landing.page.sections.all().delete()
            for index, block in enumerate(request.data["blocks"]):
                Section.objects.create(page=landing.page, key=f"block-{index}", type=block.get("type", "text"), order=index, active=bool(block.get("enabled", True)), title=block.get("title", ""), body=block.get("body", ""), settings=block.get("settings", {}))
        return Response(_landing_payload(landing))

    def delete(self, request, pk):
        landing = get_object_or_404(LandingPage.objects.select_related("page"), pk=pk)
        landing.page.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _directory_landing_entries(lang="en"):
    """Build management rows for data-driven directory URLs without creating CMS rows."""
    categories = public_categories_with_counts()
    countries = list(Country.objects.all().order_by("name"))
    entries = []
    for category in categories:
        page_key = _directory_page_key("category", category.slug)
        entries.append({
            "key": f"category:{category.id}", "type": "category",
            "title": f"{category.name} in Europe", "url": f"/{lang}/categories/{category.slug}",
            "country": None, "city": None,
            "category": {"id": category.id, "name": category.name, "slug": category.slug},
            "matching_business_count": category.business_count,
            "customized": Page.objects.filter(key=page_key, active=True).exists(),
            "edit_url": f"/{lang}/admin/operations/category-pages?category={category.slug}",
        })
        category_ids = categories_for_page(category) if category.parent_id is None else {category.id}
        by_country = public_businesses().filter(
            Q(category_id__in=category_ids) | Q(additional_categories__id__in=category_ids)
        ).values("country_id").annotate(count=Count("id", distinct=True))
        counts = {row["country_id"]: row["count"] for row in by_country}
        for country in countries:
            count = counts.get(country.id, 0)
            if not count:
                continue
            page_key = _country_category_page_key(country, category)
            entries.append({
                "key": f"country-category:{country.id}:{category.id}", "type": "country-category",
                "title": f"{category.name} in {country.name}",
                "url": localized_country_category_path(country, category, lang),
                "country": {"id": country.id, "name": country.name, "slug": country.slug}, "city": None,
                "category": {"id": category.id, "name": category.name, "slug": category.slug},
                "matching_business_count": count,
                "customized": Page.objects.filter(key=page_key, active=True).exists(),
                "edit_url": f"/{lang}/admin/operations/category-pages?country={country.slug}&category={category.slug}",
            })
    return entries


class AdminLandingWorkspaceView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]

    def get(self, request):
        lang = str(request.query_params.get("lang") or "en")
        manual = LandingPage.objects.select_related("page", "country", "city", "category")
        return Response({
            "manual_pages": [_landing_payload(item, lang) for item in manual],
            "directory_pages": _directory_landing_entries(lang),
        })


def _landing_validation(data, instance=None):
    errors = {}
    required_values = {"internal_name": data.get("internal_name", getattr(instance, "internal_name", "")), "public_title": data.get("public_title", getattr(instance, "public_title", "")), "slug": data.get("slug", getattr(instance, "slug", "")), "country_id": data.get("country_id", getattr(instance, "country_id", "")), "category_id": data.get("category_id", getattr(instance, "category_id", ""))}
    for field, value in required_values.items():
        if not str(value or "").strip(): errors[field] = "This field is required."
    if errors: return errors
    try:
        country_id, category_id = int(required_values["country_id"]), int(required_values["category_id"])
        if not Country.objects.filter(pk=country_id).exists(): errors["country_id"] = "Select a valid country."
        if not Category.objects.filter(pk=category_id, is_public=True).exists(): errors["category_id"] = "Select a valid public category."
        city_id = data.get("city_id")
        if city_id and not City.objects.filter(pk=city_id, country_id=country_id).exists(): errors["city_id"] = "Select a city in the selected country."
        slug = slugify(str(required_values["slug"]).strip())
        if not slug: errors["slug"] = "Enter a valid URL slug."
        duplicate = LandingPage.objects.filter(country_id=country_id, slug=slug)
        if instance: duplicate = duplicate.exclude(pk=instance.pk)
        if duplicate.exists(): errors["slug"] = "This public URL is already in use."
    except (TypeError, ValueError): errors["country_id"] = "Country, city, and category must be valid IDs."
    return errors


class AdminCategoryCreateView(APIView):
    permission_classes = [IsAuthenticated, IsAdminUser]
    def post(self, request):
        name = str(request.data.get("name") or "").strip()
        normalized = normalize_category_term(name)
        if len(normalized) < 2: return Response({"detail": "Enter a category name."}, status=status.HTTP_400_BAD_REQUEST)
        for category in Category.objects.all():
            if normalized in {normalize_category_term(category.name), normalize_category_term(category.slug)}:
                return Response({"category": {"id": category.id, "name": category.name, "slug": category.slug}, "created": False})
        base, slug, suffix = slugify(name) or "category", slugify(name) or "category", 2
        while Category.objects.filter(slug__iexact=slug).exists(): slug, suffix = f"{base}-{suffix}", suffix + 1
        category = Category.objects.create(name=name, slug=slug, is_public=True)
        return Response({"category": {"id": category.id, "name": category.name, "slug": category.slug}, "created": True}, status=status.HTTP_201_CREATED)
