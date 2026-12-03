from io import BytesIO
import uuid

from PIL import Image, ImageOps, UnidentifiedImageError
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.parsers import FormParser, MultiPartParser, JSONParser
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.api.serializers import CitySerializer
from listings.models import City
from listings.media_urls import browser_media_url
from listings.public_querysets import public_businesses
from content.models import Section

MAX_HOMEPAGE_POPULAR_CITIES = 12
CITY_IMAGE_MAX_BYTES = 8 * 1024 * 1024
CITY_IMAGE_MAX_PIXELS = 24_000_000
CITY_IMAGE_MAX_DIMENSION = 2400
ALLOWED_CITY_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}
TOP_FIVE_EU_CITY_IDENTITIES = (
    ("FR", "paris"),
    ("ES", "madrid"),
    ("IT", "rome"),
    ("IT", "milan"),
    ("NL", "amsterdam"),
)


def _top_five_cities():
    identities = set(TOP_FIVE_EU_CITY_IDENTITIES)
    cities = City.objects.select_related("country").filter(
        country__code__in={code for code, _ in identities},
        slug__in={slug for _, slug in identities},
    )
    by_identity = {(city.country.code.upper(), city.slug): city for city in cities}
    return [by_identity[identity] for identity in TOP_FIVE_EU_CITY_IDENTITIES if identity in by_identity]


def _rows(cities, request):
    city_ids = [city.pk for city in cities]
    counts = dict(
        public_businesses().filter(city_id__in=city_ids)
        .values("city_id").annotate(total=Count("pk"))
        .values_list("city_id", "total")
    )
    results = []
    for city in cities:
        city.business_count = counts.get(city.pk, 0)
        data = dict(CitySerializer(city, context={"request": request}).data)
        data["public_business_count"] = city.business_count
        data["business_count"] = city.business_count
        data["has_image"] = bool(city.image)
        data["image_url"] = browser_media_url(city.image.url) if city.image else None
        data["order"] = city.homepage_popular_order
        results.append(data)
    return results


def _city_detail_payload(city, request):
    count = public_businesses().filter(city_id=city.pk).count()
    data = dict(CitySerializer(city, context={"request": request}).data)
    data.update({
        "public_business_count": count,
        "image_url": browser_media_url(city.image.url) if city.image else None,
        "has_image": bool(city.image),
        "source_name": city.source_name,
        "source_url": city.source_url,
        "geonames_id": city.geonames_id,
        "latitude": city.latitude,
        "longitude": city.longitude,
        "population": city.population,
        "feature_code": city.feature_code,
        "admin1_code": city.admin1_code,
        "admin2_code": city.admin2_code,
        "admin3_code": city.admin3_code,
        "admin4_code": city.admin4_code,
        "localized_names": city.localized_names if isinstance(city.localized_names, dict) else {},
    })
    return data


@method_decorator(never_cache, name="dispatch")
class OperationsCityDetailView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [JSONParser]

    def get(self, request, city_id):
        city = get_object_or_404(City.objects.select_related("country"), pk=city_id)
        return Response(_city_detail_payload(city, request))

    def patch(self, request, city_id):
        city = get_object_or_404(City.objects.select_related("country"), pk=city_id)
        update_fields = []
        if "name" in request.data:
            name = str(request.data.get("name") or "").strip()
            if not name or len(name) > 120:
                return Response({"detail": "City name must contain 1 to 120 characters."}, status=400)
            city.name = name
            update_fields.append("name")
        if "localized_names" in request.data:
            localized_names = request.data.get("localized_names")
            if not isinstance(localized_names, dict):
                return Response({"detail": "Localized names must be an object keyed by language."}, status=400)
            supported = {"en", "nl", "pt", "fr", "de", "es"}
            if any(key not in supported or not isinstance(value, str) or len(value.strip()) > 120 for key, value in localized_names.items()):
                return Response({"detail": "Use supported languages and labels of at most 120 characters."}, status=400)
            city.localized_names = {key: value.strip() for key, value in localized_names.items() if value.strip()}
            update_fields.append("localized_names")
        if update_fields:
            city.save(update_fields=update_fields)
        return Response(_city_detail_payload(city, request))


@method_decorator(never_cache, name="dispatch")
class OperationsCityImageView(APIView):
    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, city_id):
        city = get_object_or_404(City.objects.select_related("country"), pk=city_id)
        upload = request.FILES.get("image")
        if not upload:
            return Response({"detail": "Choose a city image."}, status=400)
        if upload.size > CITY_IMAGE_MAX_BYTES or upload.content_type not in ALLOWED_CITY_IMAGE_TYPES:
            return Response({"detail": "Upload a PNG, WebP or JPEG image up to 8 MB."}, status=400)
        try:
            with Image.open(upload) as source:
                if source.format not in {"PNG", "WEBP", "JPEG"} or source.width * source.height > CITY_IMAGE_MAX_PIXELS:
                    raise ValueError("Unsupported city image dimensions or format")
                source.verify()
            upload.seek(0)
            with Image.open(upload) as source:
                source = ImageOps.exif_transpose(source).convert("RGB")
                source.thumbnail((CITY_IMAGE_MAX_DIMENSION, CITY_IMAGE_MAX_DIMENSION), Image.Resampling.LANCZOS)
                output = BytesIO()
                source.save(output, format="WEBP", quality=88, method=5)
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
            return Response({"detail": "Invalid image. Use PNG, WebP or JPEG no larger than 24 megapixels."}, status=400)

        city.image.save(f"{uuid.uuid4().hex}.webp", ContentFile(output.getvalue()), save=False)
        city.save(update_fields=["image"])
        return Response(_city_detail_payload(city, request))

    def delete(self, request, city_id):
        city = get_object_or_404(City.objects.select_related("country"), pk=city_id)
        city.image = None
        city.save(update_fields=["image"])
        return Response(_city_detail_payload(city, request))


def _curated_country_cities(country_code):
    """Read country selections from the existing homepage section settings."""
    section = Section.objects.filter(page__key="home", key="cities_interactive").first()
    settings = section.settings if section and isinstance(section.settings, dict) else {}
    groups = settings.get("country_popular_city_ids") or {}
    ids = groups.get(country_code) if isinstance(groups, dict) else None
    if not isinstance(ids, list) or not ids or any(type(pk) is not int for pk in ids):
        return []
    cities = City.objects.select_related("country").filter(pk__in=ids, country__code=country_code)
    by_id = {city.pk: city for city in cities}
    return [by_id[pk] for pk in ids if pk in by_id]


@method_decorator(never_cache, name="dispatch")
class OperationsHomepagePopularCitiesView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        selected = list(City.objects.select_related("country").filter(
            homepage_popular_order__isnull=False
        ).order_by("homepage_popular_order", "pk"))
        query = " ".join(str(request.query_params.get("q") or "").split())[:120]
        matches_qs = City.objects.select_related("country").all()
        if query:
            matches_qs = matches_qs.filter(
                Q(name__icontains=query) | Q(ascii_name__icontains=query)
                | Q(alternate_names__icontains=query) | Q(localized_names__icontains=query)
                | Q(country__name__icontains=query) | Q(country__localized_names__icontains=query)
            )
        selected_ids = [city.pk for city in selected]
        matches = list(matches_qs.exclude(pk__in=selected_ids).order_by("country__name", "name", "pk")[:30])
        return Response({
            "selected": _rows(selected, request),
            "matches": _rows(matches, request),
            "max_cities": MAX_HOMEPAGE_POPULAR_CITIES,
        })

    @transaction.atomic
    def put(self, request):
        ids = request.data.get("city_ids")
        if not isinstance(ids, list) or any(type(value) is not int or value <= 0 for value in ids):
            return Response({"detail": "city_ids must be a list of city IDs."}, status=400)
        if len(ids) > MAX_HOMEPAGE_POPULAR_CITIES:
            return Response({"detail": f"Choose no more than {MAX_HOMEPAGE_POPULAR_CITIES} cities."}, status=400)
        if len(ids) != len(set(ids)):
            return Response({"detail": "A city can only be selected once."}, status=400)
        cities = list(City.objects.select_for_update().filter(
            Q(homepage_popular_order__isnull=False) | Q(pk__in=ids)
        ).order_by("pk"))
        by_id = {city.pk: city for city in cities}
        if any(city_id not in by_id for city_id in ids):
            return Response({"detail": "Select existing canonical cities only."}, status=400)
        for city in cities:
            city.homepage_popular_order = ids.index(city.pk) + 1 if city.pk in ids else None
        City.objects.bulk_update(cities, ["homepage_popular_order"])
        return self.get(request)


@method_decorator(never_cache, name="dispatch")
class HomepagePopularCitiesView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        group = request.query_params.get("group", "")
        if group == "top-five":
            return Response([row for row in _rows(_top_five_cities(), request) if row["business_count"] > 0])
        if group == "country":
            code = str(request.query_params.get("country") or "").strip().upper()
            if len(code) != 2 or not code.isalpha():
                return Response({"detail": "Choose a two-letter country code."}, status=400)
            return Response([row for row in _rows(_curated_country_cities(code), request) if row["business_count"] > 0])
        if group:
            return Response({"detail": "Unknown city group."}, status=400)
        cities = list(City.objects.select_related("country").filter(
            homepage_popular_order__isnull=False
        ).order_by("homepage_popular_order", "pk")[:MAX_HOMEPAGE_POPULAR_CITIES])
        if not cities:
            counts = list(
                public_businesses().exclude(city_id__isnull=True)
                .values("city_id").annotate(total=Count("pk"))
                .order_by("-total", "city_id")[:8]
            )
            count_by_id = {row["city_id"]: row["total"] for row in counts}
            cities = list(City.objects.select_related("country").filter(pk__in=count_by_id))
            cities.sort(key=lambda city: (-count_by_id[city.pk], city.pk))
        cities = [city for city in cities if (city.country.code.upper(), city.slug) not in TOP_FIVE_EU_CITY_IDENTITIES]
        return Response([row for row in _rows(cities, request) if row["business_count"] > 0])
