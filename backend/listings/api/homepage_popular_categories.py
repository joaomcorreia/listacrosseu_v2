"""Staff configuration and canonical icon media for homepage popular categories."""
from io import BytesIO
import uuid

from PIL import Image, ImageOps, UnidentifiedImageError
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.category_directory import public_category_counts
from listings.media_urls import browser_media_url
from listings.models import Category, CategoryCardDefaults
from listings.category_card_appearance import DEFAULT_DIRECTORY_CARD_LAYOUTS, effective_category_card_appearance
from listings.category_card_appearance import effective_directory_card_layouts, normalize_directory_card_layouts
from listings.category_card_appearance import normalize_category_card_appearance
from django.core.cache import cache
from listings.public_querysets import public_categories
from listings.api.serializers import requested_language


MAX_HOMEPAGE_POPULAR_CATEGORIES = 24
ICON_MAX_BYTES = 5 * 1024 * 1024
ICON_MAX_PIXELS = 16_000_000
ICON_MAX_DIMENSION = 512
ALLOWED_ICON_TYPES = {"image/jpeg", "image/png", "image/webp"}


def _icon_url(category):
    return browser_media_url(category.icon_image.url) if category.icon_image else None


def _category_row(category, counts):
    return {
        "id": category.pk,
        "name": category.name,
        "slug": category.slug,
        "parent_id": category.parent_id,
        "parent_name": category.parent.name if category.parent_id else None,
        "business_count": counts.get(category.pk, 0),
        "selected": category.homepage_popular_order is not None,
        "order": category.homepage_popular_order,
        "icon_url": _icon_url(category),
        "card_image_url": browser_media_url(category.card_image.url) if category.card_image else None,
        "card_appearance": effective_category_card_appearance(category),
        "card_overrides": category.card_appearance if isinstance(category.card_appearance, dict) else {},
    }


@method_decorator(never_cache, name="dispatch")
class OperationsHomepagePopularCategoriesView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [JSONParser]

    def get(self, request):
        categories = list(public_categories().select_related("parent").order_by("name", "pk"))
        counts = public_category_counts()
        selected = sorted(
            (category for category in categories if category.homepage_popular_order is not None),
            key=lambda category: (category.homepage_popular_order, category.name.casefold(), category.pk),
        )
        query = " ".join(str(request.query_params.get("q") or "").split())[:120]
        available = categories
        if query:
            available = [
                category for category in available
                if query.casefold() in category.name.casefold()
                or query.casefold() in category.slug.casefold()
                or (category.parent_id and query.casefold() in category.parent.name.casefold())
            ]
        selected_ids = {category.pk for category in selected}
        matches = [category for category in available if category.pk not in selected_ids][:30]
        return Response({
            "selected": [_category_row(category, counts) for category in selected],
            "matches": [_category_row(category, counts) for category in matches],
            "max_categories": MAX_HOMEPAGE_POPULAR_CATEGORIES,
        })

    @transaction.atomic
    def put(self, request):
        ids = request.data.get("category_ids")
        if not isinstance(ids, list) or any(type(value) is not int or value <= 0 for value in ids):
            return Response({"detail": "category_ids must be a list of category IDs."}, status=400)
        if len(ids) > MAX_HOMEPAGE_POPULAR_CATEGORIES:
            return Response({"detail": f"Choose no more than {MAX_HOMEPAGE_POPULAR_CATEGORIES} categories."}, status=400)
        if len(ids) != len(set(ids)):
            return Response({"detail": "A category can only be selected once."}, status=400)

        existing = list(
            Category.objects.select_for_update()
            .filter(Q(homepage_popular_order__isnull=False) | Q(pk__in=ids))
            .order_by("pk")
        )
        by_id = {category.pk: category for category in existing}
        valid_ids = set(
            Category.objects.filter(pk__in=ids, is_public=True, visibility_mode="normal")
            .exclude(slug="uncategorized").values_list("pk", flat=True)
        )
        if valid_ids != set(ids) or any(category_id not in by_id for category_id in ids):
            return Response({"detail": "Select existing public categories only."}, status=400)

        for category in existing:
            category.homepage_popular_order = ids.index(category.pk) + 1 if category.pk in ids else None
        Category.objects.bulk_update(existing, ["homepage_popular_order"])
        return self.get(request)


@method_decorator(never_cache, name="dispatch")
class OperationsCategoryIconView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]
    max_upload_bytes = ICON_MAX_BYTES

    def post(self, request, category_id):
        category = get_object_or_404(Category, pk=category_id)
        upload = request.FILES.get("icon") or request.FILES.get("image")
        if not upload:
            return Response({"detail": "Choose a category icon."}, status=400)
        if upload.size > self.max_upload_bytes or upload.content_type not in ALLOWED_ICON_TYPES:
            return Response({"detail": "Upload a PNG, WebP or JPEG icon up to 5 MB."}, status=400)
        try:
            with Image.open(upload) as source:
                if source.format not in {"PNG", "WEBP", "JPEG"} or source.width * source.height > ICON_MAX_PIXELS:
                    raise ValueError("Unsupported icon dimensions or format")
                source.verify()
            upload.seek(0)
            with Image.open(upload) as source:
                source = ImageOps.exif_transpose(source)
                has_alpha = "A" in source.getbands() or "transparency" in source.info
                source = source.convert("RGBA" if has_alpha else "RGB")
                source.thumbnail((ICON_MAX_DIMENSION, ICON_MAX_DIMENSION), Image.Resampling.LANCZOS)
                output = BytesIO()
                source.save(output, format="WEBP", quality=88, method=5, lossless=has_alpha)
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
            return Response({"detail": "Invalid icon. Use PNG, WebP or JPEG no larger than 16 megapixels."}, status=400)

        category.icon_image.save(f"{uuid.uuid4().hex}.webp", ContentFile(output.getvalue()), save=False)
        category.save(update_fields=["icon_image"])
        return Response({"id": category.pk, "icon_url": _icon_url(category)})

    def delete(self, request, category_id):
        category = get_object_or_404(Category, pk=category_id)
        category.icon_image = None
        category.save(update_fields=["icon_image"])
        return Response({"id": category.pk, "icon_url": None})


@method_decorator(never_cache, name="dispatch")
class OperationsCategoryCardAppearanceView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [JSONParser]

    def get(self, request, category_id=None):
        if category_id is None:
            row = CategoryCardDefaults.objects.filter(key="default").first()
            return Response({"appearance": row.appearance if row and isinstance(row.appearance, dict) else {}})
        category = get_object_or_404(Category, pk=category_id)
        return Response({"appearance": category.card_appearance or {}, "effective": effective_category_card_appearance(category)})

    @transaction.atomic
    def put(self, request, category_id=None):
        try:
            appearance = normalize_category_card_appearance(request.data.get("appearance"))
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=400)
        if category_id is None:
            row = CategoryCardDefaults.objects.select_for_update().filter(key="default").first()
            if row is None:
                row = CategoryCardDefaults.objects.create(key="default", appearance=appearance)
            else:
                row.appearance = appearance
                row.save(update_fields=["appearance", "updated_at"])
            cache.delete("category-card-appearance-defaults")
            return Response({"appearance": appearance})
        category = get_object_or_404(Category.objects.select_for_update(), pk=category_id)
        category.card_appearance = appearance
        category.save(update_fields=["card_appearance"])
        return Response({"appearance": appearance, "effective": effective_category_card_appearance(category)})

    @transaction.atomic
    def delete(self, request, category_id):
        category = get_object_or_404(Category.objects.select_for_update(), pk=category_id)
        category.card_appearance = {}
        category.save(update_fields=["card_appearance"])
        return Response({"appearance": {}, "effective": effective_category_card_appearance(category)})


@method_decorator(never_cache, name="dispatch")
class DirectoryCardLayoutsView(APIView):
    """Public read and staff-only update for responsive directory card sizing."""
    parser_classes = [JSONParser]

    def get_permissions(self):
        return [AllowAny()] if self.request.method == "GET" else [IsAdminUser()]

    def get(self, request):
        return Response({"layouts": effective_directory_card_layouts()})

    @transaction.atomic
    def put(self, request):
        try:
            layouts = normalize_directory_card_layouts(request.data.get("layouts"))
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=400)
        row = CategoryCardDefaults.objects.select_for_update().filter(key="directory-layouts").first()
        if row is None:
            row = CategoryCardDefaults.objects.create(key="directory-layouts", appearance=layouts)
        else:
            row.appearance = layouts
            row.save(update_fields=["appearance", "updated_at"])
        return Response({"layouts": effective_directory_card_layouts()})

    @transaction.atomic
    def delete(self, request):
        if not request.user.is_staff:
            return Response(status=403)
        CategoryCardDefaults.objects.filter(key="directory-layouts").delete()
        return Response({"layouts": DEFAULT_DIRECTORY_CARD_LAYOUTS})


@method_decorator(never_cache, name="dispatch")
class HomepagePopularCategoriesView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        all_categories = list(public_categories().select_related("parent").prefetch_related("aliases"))
        counts = public_category_counts()
        categories = sorted(
            (category for category in all_categories if category.homepage_popular_order is not None),
            key=lambda category: (category.homepage_popular_order, category.pk),
        )
        for category in categories:
            category.business_count = counts.get(category.pk, 0)
        language = requested_language({"request": request})
        return Response([{
            "id": category.pk,
            "name": category.name,
            "default_name": category.name,
            "localized_name": (category.localized_names or {}).get(language) or category.name,
            "slug": category.slug,
            "localized_slug": (category.localized_slugs or {}).get(language) or category.slug,
            "business_count": category.business_count,
            "icon_url": _icon_url(category),
            "card_image_url": browser_media_url(category.card_image.url) if category.card_image else None,
            "card_appearance": effective_category_card_appearance(category),
        } for category in categories])
