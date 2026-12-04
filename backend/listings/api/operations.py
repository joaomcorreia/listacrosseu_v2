"""Read-only staff operations reporting for users and their businesses."""

from collections import defaultdict
import logging
from io import BytesIO
from uuid import uuid4
from django.core.files.base import ContentFile
from datetime import datetime, timedelta
import re
import unicodedata
from urllib.parse import urlparse

from django.core.files.storage import default_storage
from django.core.paginator import Paginator
from django.db import connection, transaction
from django.db.models import Case, Exists, OuterRef, Prefetch, Q, Value, When
from django.db.models.functions import Coalesce, Trim
from rest_framework.parsers import FormParser, MultiPartParser
from PIL import Image, UnidentifiedImageError

from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from listings.models import AccountCancellationAudit, Business, BusinessClaimRequest, Category, CategorySuggestion, Country, ListAcrossEUSocialSettings, MicrositePageOrderSettings, MicrositeSectionDefault
from listings.microsite_defaults import SECTION_KEYS, SYSTEM_PAGE_ORDER, normalize_page_order, platform_defaults, platform_page_order, BUILT_IN_DEFAULTS, microsite_default_columns
from listings.api.serializers import CountrySerializer
from listings.public_querysets import distinct_business_count
from listings.country_media import build_country_thumbnail, delete_country_thumbnail
from listings.services.category_classification import classify_category

logger = logging.getLogger(__name__)


def _normalized_text(value):
    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"[^a-z0-9]+", " ", value.casefold()).strip()


def _normalized_phone(value):
    return re.sub(r"\D+", "", str(value or ""))


def _normalized_domain(value):
    raw = str(value or "").strip()
    if not raw:
        return ""
    parsed = urlparse(raw if "://" in raw else f"https://{raw}")
    return (parsed.hostname or "").casefold().removeprefix("www.")


def _iso(value):
    return value.isoformat() if isinstance(value, datetime) else None


def _user_label(user):
    if not user:
        return ""
    full_name = f"{user.first_name} {user.last_name}".strip()
    return full_name or user.username or ""


def _relationship_records():
    """Build one row per claimant-email/business relationship.

    ClaimRequest is the existing persisted ownership link. No ownership is
    inferred from timestamps, numeric IDs, or matching business names.
    """
    claims = BusinessClaimRequest.objects.filter(
        listing__isnull=False,
        status__in=("pending", "verified"),
    ).select_related("listing__country", "listing__city", "listing__town").order_by(
        "listing_id", "-created_at", "-id"
    )
    users = {
        user.email.casefold(): user
        for user in get_user_model().objects.all()
        if user.email
    }
    relationships = {}
    for claim in claims:
        email = str(claim.email or "").strip().casefold()
        if not email:
            continue
        key = (claim.listing_id, email)
        existing = relationships.get(key)
        if existing is None or (claim.status == "verified" and existing.status != "verified"):
            relationships[key] = claim

    rows = []
    for claim in relationships.values():
        business = claim.listing
        user = users.get(str(claim.email).strip().casefold())
        user_email = (user.email if user else claim.email or "").strip().casefold()
        warnings = []
        if not user:
            warnings.append("No registered user matches the claim email; this is a claim-record relationship only.")
        user_created = business.source == "owner_created"
        if user_created:
            origin = "user-created"
            if claim.status != "verified":
                warnings.append("User-created business has a pending claim relationship.")
        elif claim.status == "verified":
            origin = "claimed"
        else:
            origin = "claimed"
            warnings.append("Existing listing has a pending claim request; ownership is not verified.")
        contact_email = (business.business_contact_email or "").strip().casefold()
        rows.append({
            "business_id": business.id,
            "user_name": _user_label(user),
            "user_email": user_email,
            "contact_email": contact_email if contact_email != user_email else "",
            "phone": business.phone or "",
            "business_name": business.name,
            "country": business.country.name if business.country else "",
            "city": business.city.name if business.city else "",
            "origin": origin,
            "claim_status": claim.status,
            "account_created_at": _iso(user.date_joined) if user else None,
            "business_created_at": _iso(business.created_at),
            "website": business.website or "",
            "duplicate_status": "",
            "duplicate_group_size": 0,
            "duplicate_signals": [],
            "classification_warning": " ".join(warnings),
            "_keys": {
                "user_email": f"user:{user_email}" if user_email else "",
                "contact_email": f"email:{contact_email}" if contact_email else "",
                "phone": f"phone:{_normalized_phone(business.phone)}" if _normalized_phone(business.phone) else "",
                "website": f"website:{_normalized_domain(business.website)}" if _normalized_domain(business.website) else "",
                "name_city": f"name-city:{_normalized_text(business.name)}|{_normalized_text(business.city.name if business.city else '')}" if business.name and business.city_id else "",
            },
        })
    return rows


def _mark_duplicates(rows):
    key_rows = defaultdict(list)
    for index, row in enumerate(rows):
        for key_name, key in row["_keys"].items():
            if key:
                key_rows[(key_name, key)].append(index)

    parent = list(range(len(rows)))

    def find(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(left, right):
        left_root, right_root = find(left), find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    for indexes in key_rows.values():
        for index in indexes[1:]:
            union(indexes[0], index)

    groups = defaultdict(list)
    for index in range(len(rows)):
        groups[find(index)].append(index)

    duplicate_groups = 0
    for indexes in groups.values():
        matching_keys = {
            key_name
            for key_name, key in row_keys(rows, indexes)
            if len(key_rows[(key_name, key)]) > 1
        }
        if len(indexes) <= 1 and not matching_keys:
            continue
        duplicate_groups += 1
        exact = matching_keys - {"name_city"}
        status = "Duplicate" if exact else "Possible duplicate"
        labels = {
            "user_email": "same user email",
            "contact_email": "same business email",
            "phone": "same phone",
            "website": "same website domain",
            "name_city": "same business name + city",
        }
        for index in indexes:
            rows[index]["duplicate_status"] = status
            rows[index]["duplicate_group_size"] = len(indexes)
            rows[index]["duplicate_signals"] = [labels[key] for key in sorted(matching_keys)]
    return duplicate_groups


def row_keys(rows, indexes):
    keys = set()
    for index in indexes:
        for key_name, key in rows[index]["_keys"].items():
            if key:
                keys.add((key_name, key))
    return keys


def business_inventory_queryset(*, website=None, status=None, country_id=None,
                                city_id=None, town_id=None, category_id=None,
                                country=None, city=None, category=None, query=""):
    """Return one row per Business for staff inventory reporting.

    This deliberately does not join claim, category, or location tables for
    the count.  Those relationships are used only for filtering/presentation;
    the Business primary key remains the unit of inventory.
    """
    verified_claim = BusinessClaimRequest.objects.filter(
        listing_id=OuterRef("pk"), status="verified"
    )
    qs = Business.objects.select_related("country", "city", "town", "category").prefetch_related(
        Prefetch(
            "businessclaimrequest_set",
            queryset=BusinessClaimRequest.objects.filter(status__in=("pending", "verified")).order_by("-created_at", "-id"),
            to_attr="operations_claims",
        )
    ).annotate(
        website_trimmed=Coalesce(Trim("website"), Value("")),
        has_verified_claim=Exists(verified_claim),
        inventory_status=Case(
            When(source="owner_created", then=Value("user-created")),
            When(has_verified_claim=True, then=Value("claimed")),
            default=Value("unclaimed"),
        ),
    ).distinct()
    if website == "has":
        qs = qs.filter(website_trimmed__gt="")
    elif website == "none":
        qs = qs.filter(website_trimmed="")
    if status == "user-created":
        qs = qs.filter(source="owner_created")
    elif status == "claimed":
        qs = qs.filter(source__in=("owner_created", "unknown"), has_verified_claim=True).exclude(source="owner_created")
    elif status == "unclaimed":
        qs = qs.filter(has_verified_claim=False, source__isnull=False).exclude(source="owner_created")
    if country_id:
        qs = qs.filter(country_id=country_id)
    if city_id:
        qs = qs.filter(city_id=city_id)
    if town_id:
        qs = qs.filter(town_id=town_id)
    if category_id:
        qs = qs.filter(Q(category_id=category_id) | Q(additional_categories__id=category_id)).distinct()
    if category:
        qs = qs.filter(Q(category__name__icontains=category) | Q(additional_categories__name__icontains=category)).distinct()
    if query:
        qs = qs.filter(
            Q(name__icontains=query) |
            Q(business_contact_email__icontains=query) |
            Q(phone__icontains=query) |
            Q(website__icontains=query) |
            Q(businessclaimrequest__email__icontains=query) |
            Q(city__name__icontains=query) |
            Q(country__name__icontains=query) |
            Q(category__name__icontains=query)
        ).distinct()
    country_name = str(country or "").strip()
    city_name = str(city or "").strip()
    if country_name and not country_name.isdigit():
        qs = qs.filter(country__name__icontains=country_name)
    if city_name and not city_name.isdigit():
        qs = qs.filter(city__name__icontains=city_name)
    return qs


def _inventory_origin(business, claims):
    if business.source == "owner_created":
        return "user-created", ""
    if any(claim.status == "verified" for claim in claims):
        return "claimed", ""
    return "unclaimed", ""


def _inventory_row(business, users_by_email):
    claims = list(getattr(business, "operations_claims", []))
    claim = claims[0] if claims else None
    email = (claim.email if claim else "").strip().casefold()
    user = users_by_email.get(email) if email else None
    origin, warning = _inventory_origin(business, claims)
    contact_email = (business.business_contact_email or "").strip().casefold()
    row = {
        "business_id": business.id,
        "user_name": _user_label(user),
        "user_email": (user.email if user else "").strip().casefold(),
        "contact_email": contact_email,
        "phone": business.phone or "",
        "business_name": business.name,
        "country": business.country.name if business.country else "",
        "city": business.city.name if business.city else "",
        "town": business.town.name if business.town else "",
        "category": business.category.name if business.category else "",
        "origin": origin,
        "claim_status": claim.status if claim else "",
        "account_created_at": _iso(user.date_joined) if user else None,
        "business_created_at": _iso(business.created_at),
        "website": business.website or "",
        "source": business.source or "",
        "duplicate_status": "",
        "duplicate_group_size": 0,
        "duplicate_signals": [],
        "classification_warning": warning,
        "_keys": {
            "user_email": f"user:{email}" if email else "",
            "contact_email": f"email:{contact_email}" if contact_email else "",
            "phone": f"phone:{_normalized_phone(business.phone)}" if _normalized_phone(business.phone) else "",
            "website": f"website:{_normalized_domain(business.website)}" if _normalized_domain(business.website) else "",
            "name_city": f"name-city:{_normalized_text(business.name)}|{_normalized_text(business.city.name if business.city else '')}" if business.name and business.city_id else "",
        },
    }
    return row


def _inventory_rows(queryset=None):
    users_by_email = {
        user.email.casefold(): user
        for user in get_user_model().objects.all()
        if user.email
    }
    return [_inventory_row(business, users_by_email) for business in (business_inventory_queryset() if queryset is None else queryset)]


def aggregate_business_inventory(*, website=None, status=None, country_id=None,
                                 city_id=None, town_id=None, category_id=None,
                                 country=None, city=None, category=None, query="", group_by="country"):
    """Group inventory businesses without counting joined rows twice.

    Categories are assigned as a set of primary + additional category IDs per
    business, so a multi-category business contributes at most once per group.
    """
    qs = business_inventory_queryset(
        website=website, status=status, country_id=country_id,
        city_id=city_id, town_id=town_id, category_id=category_id,
        country=country, city=city, query=query,
        category=category,
    ).prefetch_related("additional_categories")
    allowed = {"country", "city", "town", "category"}
    if group_by not in allowed:
        raise ValueError("group_by must be country, city, town, or category")
    counts = defaultdict(set)
    for business in qs:
        if group_by == "category":
            keys = {business.category_id, *business.additional_categories.values_list("id", flat=True)} - {None}
            for key in keys:
                counts[key].add(business.id)
        else:
            key = getattr(business, f"{group_by}_id", None)
            if key:
                counts[key].add(business.id)
    if group_by == "category":
        labels = dict(Category.objects.filter(pk__in=counts).values_list("pk", "name"))
    else:
        model = {"country": Country, "city": Business._meta.get_field("city").remote_field.model, "town": Business._meta.get_field("town").remote_field.model}[group_by]
        labels = dict(model.objects.filter(pk__in=counts).values_list("pk", "name"))
    ordered = sorted(counts.items(), key=lambda item: (-len(item[1]), labels.get(item[0], "").casefold(), item[0]))
    return [{"id": key, "name": labels.get(key, ""), "business_count": len(ids)} for key, ids in ordered]


class OperationsOverviewView(APIView):
    """Staff-only, read-only users/businesses operations overview."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        businesses = Business.objects.all()
        query = str(request.query_params.get("q") or "").strip().casefold()
        origin = str(request.query_params.get("origin") or "").strip().casefold()
        website_filter = str(request.query_params.get("website") or "").strip().casefold()
        duplicates_only = request.query_params.get("duplicates") in {"1", "true", "yes"}
        scope = str(request.query_params.get("scope") or "").strip().casefold()
        inventory_scope = scope in {"with-website", "without-website", "duplicates"}
        if inventory_scope:
            inventory = business_inventory_queryset(
                website="has" if scope == "with-website" else "none" if scope == "without-website" else website_filter or None,
                status=origin if origin in {"claimed", "user-created", "unclaimed"} else None,
                country_id=request.query_params.get("country_id"),
                city_id=request.query_params.get("city_id"),
                town_id=request.query_params.get("town_id"),
                category_id=request.query_params.get("category_id"),
                country=request.query_params.get("country"),
                city=request.query_params.get("city"),
                category=request.query_params.get("category"),
                query=query,
            )
            ordering = str(request.query_params.get("sort") or "business_created")
            if scope == "without-website" and ordering == "account_created":
                inventory = inventory.order_by("country__name", "city__name", "category__name", "name", "pk")
            else:
                order_fields = {
                    "business_created": "created_at",
                    "business_name": "name",
                    "country": "country__name",
                    "city": "city__name",
                    "category": "category__name",
                    "status": "inventory_status",
                }
                order_field = order_fields.get(ordering, "created_at")
                if str(request.query_params.get("direction") or "desc").casefold() != "asc":
                    order_field = f"-{order_field}"
                inventory = inventory.order_by(order_field, "pk")
            if scope == "duplicates" or duplicates_only:
                rows = _inventory_rows(inventory)
                duplicate_groups = _mark_duplicates(rows)
                rows = [row for row in rows if row["duplicate_status"]]
            else:
                rows = None
                duplicate_groups = 0
        else:
            rows = _relationship_records()
            _mark_duplicates(rows)
            # Duplicate inventory is business-wide, while the displayed rows
            # on user-related pages intentionally remain relationship-based.
            duplicate_groups = _mark_duplicates(_inventory_rows())
            if query:
                rows = [row for row in rows if query in " ".join(str(row.get(field) or "").casefold() for field in ("user_name", "user_email", "contact_email", "phone", "business_name", "website", "city", "country"))]
            if origin in {"claimed", "user-created"}:
                rows = [row for row in rows if row["origin"] == origin]
            if website_filter == "has":
                rows = [row for row in rows if row["website"]]
            elif website_filter == "none":
                rows = [row for row in rows if not row["website"]]
            if scope == "claimed":
                rows = [row for row in rows if row["origin"] == "claimed"]
            elif scope == "created":
                rows = [row for row in rows if row["origin"] == "user-created"]
            if duplicates_only:
                rows = [row for row in rows if row["duplicate_status"]]

        ordering = str(request.query_params.get("sort") or "account_created")
        allowed = {
            "account_created": lambda row: row["account_created_at"] or "",
            "business_created": lambda row: row["business_created_at"] or "",
            "business_name": lambda row: row["business_name"].casefold(),
            "country": lambda row: row["country"].casefold(),
            "city": lambda row: row["city"].casefold(),
        }
        sort_key = allowed.get(ordering, allowed["account_created"])
        descending = str(request.query_params.get("direction") or "desc").casefold() != "asc"
        if not inventory_scope:
            rows.sort(key=sort_key, reverse=descending)

        try:
            page_size = min(max(int(request.query_params.get("page_size", 50)), 1), 100)
        except (TypeError, ValueError):
            page_size = 50
        try:
            page = max(int(request.query_params.get("page", 1)), 1)
        except (TypeError, ValueError):
            page = 1
        if inventory_scope and rows is None:
            paginator = Paginator(inventory, page_size)
            page_obj = paginator.get_page(page)
            page_rows = _inventory_rows(page_obj.object_list)
            total = paginator.count
            page = page_obj.number
        else:
            total = len(rows)
            start = (page - 1) * page_size
            page_rows = rows[start:start + page_size]
        for row in page_rows:
            row.pop("_keys", None)

        verified_claim_businesses = BusinessClaimRequest.objects.filter(
            listing__isnull=False, status="verified"
        ).exclude(
            listing__source="owner_created"
        ).values("listing_id").distinct().count()
        payload = {
            "summary": {
                "total_users": get_user_model().objects.count(),
                "claimed_businesses": verified_claim_businesses,
                "user_created_businesses": distinct_business_count(businesses.filter(source="owner_created")),
                "businesses_with_website": business_inventory_queryset(website="has").count(),
                "businesses_without_website": business_inventory_queryset(website="none").count(),
                "duplicate_groups": duplicate_groups,
            },
            "results": page_rows,
            "count": total,
            "page": page,
            "page_size": page_size,
            "total_pages": (total + page_size - 1) // page_size,
        }
        today = timezone.localdate()
        week_start = today - timedelta(days=today.weekday())
        month_start = today.replace(day=1)
        cancellations = AccountCancellationAudit.objects.all()
        latest_cancellation = cancellations.values_list("cancelled_at", flat=True).first()
        payload["summary"]["account_cancellations"] = {
            "total": cancellations.count(),
            "today": cancellations.filter(cancelled_at__date=today).count(),
            "this_week": cancellations.filter(cancelled_at__date__gte=week_start).count(),
            "this_month": cancellations.filter(cancelled_at__date__gte=month_start).count(),
            "latest_at": latest_cancellation.isoformat() if latest_cancellation else None,
        }
        return Response(payload)


class OperationsCountryMediaView(APIView):
    """Staff-only country image management for the public discovery cards."""

    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]
    max_image_bytes = 5 * 1024 * 1024
    allowed_content_types = {"image/jpeg", "image/png", "image/webp"}

    def get(self, request):
        countries = Country.objects.all().order_by("name")
        return Response(CountrySerializer(countries, many=True, context={"request": request}).data)

    def post(self, request, country_id):
        country = Country.objects.filter(pk=country_id).first()
        if not country:
            return Response({"detail": "Country not found."}, status=404)
        upload = request.FILES.get("image")
        if not upload:
            return Response({"detail": "Choose a country image."}, status=400)
        if upload.size > self.max_image_bytes:
            return Response({"detail": "Country images must be 5 MB or smaller."}, status=400)
        if upload.content_type not in self.allowed_content_types:
            return Response({"detail": "Upload a JPEG, PNG, or WebP image."}, status=400)
        try:
            with Image.open(upload) as image:
                image.verify()
            upload.seek(0)
        except (UnidentifiedImageError, OSError):
            return Response({"detail": "The uploaded file is not a valid image."}, status=400)

        old_name = country.image.name if country.image else ""
        delete_country_thumbnail(country)
        country.image = upload
        country.save(update_fields=["image"])
        try:
            build_country_thumbnail(country)
        except Exception:
            # The uploaded original is authoritative; the thumbnail is optional.
            try:
                delete_country_thumbnail(country)
            except Exception:
                logger.debug("Country thumbnail cleanup failed for country_id=%s", country.pk)
            logger.warning("Country thumbnail generation failed for country_id=%s", country.pk)
        if old_name and old_name != country.image.name:
            default_storage.delete(old_name)
        return Response(CountrySerializer(country, context={"request": request}).data)

    def delete(self, request, country_id):
        country = Country.objects.filter(pk=country_id).first()
        if not country:
            return Response({"detail": "Country not found."}, status=404)
        delete_country_thumbnail(country)
        if country.image:
            country.image.delete(save=False)
        country.image = None
        country.save(update_fields=["image"])
        return Response(CountrySerializer(country, context={"request": request}).data)


class OperationsMicrositeDefaultsView(APIView):
    def post(self, request):
        key = request.data.get("section_key")
        upload = request.FILES.get("image")
        if key not in SECTION_KEYS or not upload or upload.size > 5 * 1024 * 1024:
            return Response({"detail": "Choose a section and an image up to 5 MB."}, status=400)
        try:
            with Image.open(upload) as image:
                if image.format not in ("JPEG", "PNG", "WEBP") or image.width * image.height > 16000000:
                    raise ValueError("Unsupported image")
                image.thumbnail((2560, 2560))
                output = BytesIO()
                image.convert("RGB").save(output, format="WEBP", quality=88)
        except (ValueError, OSError, Image.DecompressionBombError):
            return Response({"detail": "Choose a valid JPEG, PNG or WebP image under 16 megapixels."}, status=400)
        stored = default_storage.save(f"microsite_defaults/{key}_{uuid4().hex}.webp", ContentFile(output.getvalue()))
        try:
            with transaction.atomic():
                row, _ = MicrositeSectionDefault.objects.get_or_create(section_key=key, defaults=BUILT_IN_DEFAULTS[key])
                row.background_image = default_storage.url(stored)
                row.save(update_fields=["background_image", "updated_at"])
        except Exception:
            default_storage.delete(stored)
            raise
        return Response({"section_key": key, "background_image": row.background_image})

    permission_classes = [IsAdminUser]

    def get(self, request):
        return Response({"sections": platform_defaults(), "page_order": platform_page_order()})

    def put(self, request):
        if "page_order" in request.data or request.data.get("restore_system_default") is True:
            table = MicrositePageOrderSettings._meta.db_table
            with connection.cursor() as cursor:
                if table not in connection.introspection.table_names(cursor):
                    return Response({"detail": "Apply migration 0067_microsite_page_order before saving the global MicroSite page order."}, status=503)
            order = list(SYSTEM_PAGE_ORDER) if request.data.get("restore_system_default") is True else normalize_page_order(request.data.get("page_order"))
            MicrositePageOrderSettings.objects.update_or_create(pk=1, defaults={"page_order": order})
            return Response({"page_order": order, "sections": platform_defaults()})
        key = str(request.data.get("section_key") or "").strip()
        if key not in SECTION_KEYS:
            return Response({"detail": "Choose a valid microsite section."}, status=400)
        base = platform_defaults()[key]
        present_columns = microsite_default_columns()
        missing_color_columns = [field for field in ("heading_color", "body_text_color", "link_color", "link_hover_color") if field in request.data and MicrositeSectionDefault._meta.get_field(field).column not in present_columns]
        if missing_color_columns:
            if any(field in missing_color_columns for field in ("link_color", "link_hover_color")):
                return Response({"detail": "Apply listings migration 0077_microsite_link_colors before saving link colours."}, status=503)
            return Response({"detail": "Apply listings migration 0065_microsite_heading_body_colors before saving separate heading and body colours."}, status=503)
        values = {}
        for field in ("background_color", "overlay_color", "border_color", "gradient_color_1", "gradient_color_2", "text_color", "heading_color", "body_text_color", "link_color", "link_hover_color"):
            if field not in request.data:
                continue
            value = request.data[field]
            if value in (None, "") and field in ("gradient_color_1", "gradient_color_2", "text_color", "heading_color", "body_text_color", "link_color", "link_hover_color"):
                values[field] = None
            elif isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", value):
                values[field] = value.upper()
            else:
                return Response({"detail": f"Choose a six-digit hex color for {field}."}, status=400)
        for field, choices in (("background_mode", ("image", "color", "gradient")), ("gradient_direction", ("to bottom", "to right", "to bottom right"))):
            if field in request.data:
                value = request.data[field]
                if value is not None and value not in choices:
                    return Response({"detail": f"Invalid {field}."}, status=400)
                values[field] = value
        if "background_image" in request.data:
            image = request.data["background_image"]
            if not isinstance(image, str) or len(image) > 500:
                return Response({"detail": "Invalid image URL."}, status=400)
            values["background_image"] = image.strip()
        if values.get("background_mode", base.get("background_mode")) == "image" and not values.get("background_image", base.get("background_image")):
            return Response({"detail": "Choose an image before saving image mode."}, status=400)
        if "available_to_businesses" in request.data:
            if not isinstance(request.data["available_to_businesses"], bool):
                return Response({"detail": "Availability must be true or false."}, status=400)
            values["available_to_businesses"] = request.data["available_to_businesses"]
        if "border_width" in request.data:
            width = request.data["border_width"]
            if width is not None and (type(width) is not int or not 0 <= width <= 8):
                return Response({"detail": "Border width must be 0 to 8."}, status=400)
            values["border_width"] = width
        try:
            if "overlay_opacity" in request.data:
                values["overlay_opacity"] = float(request.data["overlay_opacity"])
                if not 0 <= values["overlay_opacity"] <= 1:
                    raise ValueError
        except (TypeError, ValueError):
            return Response({"detail": "Overlay opacity must be between 0 and 1."}, status=400)
        row, _ = MicrositeSectionDefault.objects.update_or_create(section_key=key, defaults=values, create_defaults={**BUILT_IN_DEFAULTS[key], **values})
        return Response({"section_key": row.section_key, "sections": platform_defaults()})

SOCIAL_NETWORKS = {
    "facebook": "Facebook",
    "instagram": "Instagram",
    "linkedin": "LinkedIn",
    "youtube": "YouTube",
    "x": "X/Twitter",
}


def _social_payload(*, include_disabled=False):
    settings = ListAcrossEUSocialSettings.objects.filter(pk=1).first()
    values = settings.networks if settings and isinstance(settings.networks, list) else []
    cleaned = []
    for item in values:
        if not isinstance(item, dict) or item.get("network") not in SOCIAL_NETWORKS:
            continue
        url = str(item.get("url") or "").strip()
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            continue
        if not include_disabled and not item.get("enabled"):
            continue
        cleaned.append({
            "network": item["network"],
            "label": SOCIAL_NETWORKS[item["network"]],
            "url": url,
            "enabled": bool(item.get("enabled")),
            "order": int(item.get("order", 0)),
        })
    return sorted(cleaned, key=lambda item: (item["order"], item["network"]))


class SocialNetworksView(APIView):
    """Public read / staff write corporate social-network settings."""

    def get_permissions(self):
        return [AllowAny()] if self.request.method == "GET" else [IsAdminUser()]

    def get(self, request):
        # Operations needs to edit disabled profiles too; the public endpoint
        # deliberately exposes only enabled, valid profiles.
        is_operations_request = request.path.startswith("/api/operations/")
        return Response({"networks": _social_payload(include_disabled=is_operations_request)})

    def patch(self, request):
        networks = request.data.get("networks")
        if not isinstance(networks, list):
            return Response({"detail": "networks must be a list."}, status=400)
        cleaned = []
        for index, item in enumerate(networks):
            if not isinstance(item, dict) or item.get("network") not in SOCIAL_NETWORKS:
                return Response({"detail": "Unsupported social network."}, status=400)
            url = str(item.get("url") or "").strip()
            parsed = urlparse(url)
            if url and (parsed.scheme not in {"http", "https"} or not parsed.netloc or len(url) > 1000):
                return Response({"detail": "Social profile URLs must be valid HTTP or HTTPS URLs."}, status=400)
            try:
                order = int(item.get("order", index))
            except (TypeError, ValueError):
                return Response({"detail": "Social network order must be a number."}, status=400)
            cleaned.append({"network": item["network"], "url": url, "enabled": bool(item.get("enabled")), "order": order})
        settings, _ = ListAcrossEUSocialSettings.objects.get_or_create(pk=1)
        settings.networks = cleaned
        settings.save(update_fields=["networks", "updated_at"])
        return Response({"networks": _social_payload(include_disabled=True)})


def _uncategorized_queryset():
    return (Business.objects.filter(Q(category__isnull=True) | Q(category__slug="uncategorized"))
            .exclude(additional_categories__is_public=True)
            .select_related("country", "city", "category")
            .prefetch_related(Prefetch("category_suggestions", queryset=CategorySuggestion.objects.filter(status="pending").order_by("-created_at"), to_attr="pending_category_suggestions")))


def _uncategorized_row(business):
    suggestion = next(iter(getattr(business, "pending_category_suggestions", [])), None)
    classification = classify_category(suggestion.proposed_name if suggestion else "", public_only=True)
    assigned = list(business.additional_categories.filter(is_public=True).values("id", "name", "slug"))
    return {
        "id": business.id, "name": business.name, "country": business.country.name if business.country else "",
        "city": business.city.name if business.city else "", "claimed": business.tier == "claimed",
        "free": business.tier == "free", "published": business.is_published, "source": business.source,
        "description": business.description, "website": business.website, "raw_category": suggestion.proposed_name if suggestion else "",
        "primary_category": ({"id": business.category.id, "name": business.category.name, "slug": business.category.slug} if business.category else None), "additional_categories": assigned,
        "suggested_category": ({"id": classification.category.id, "name": classification.category.name, "slug": classification.category.slug} if classification.category else None),
        "confidence": classification.confidence, "reason": classification.reason,
        "moderation_visibility": business.moderation_visibility,
    }


class OperationsUncategorizedView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        qs = _uncategorized_queryset()
        query = str(request.query_params.get("q") or "").strip()
        if query:
            qs = qs.filter(Q(name__icontains=query) | Q(description__icontains=query) | Q(country__name__icontains=query) | Q(city__name__icontains=query) | Q(source__icontains=query))
        confidence = str(request.query_params.get("confidence") or "").strip()
        if confidence in {"high", "needs_review"}:
            rows = [_uncategorized_row(item) for item in qs]
            rows = [row for row in rows if row["confidence"] == confidence]
        else:
            rows = [_uncategorized_row(item) for item in qs]
        return Response({"count": len(rows), "results": rows})

    def post(self, request):
        action = str(request.data.get("action") or "").strip()
        ids = request.data.get("ids", [])
        if isinstance(ids, (str, int)):
            ids = [ids]
        ids = [int(value) for value in ids if str(value).isdigit()]
        category_id = request.data.get("category_id")
        if action not in {"approve", "bulk_approve"} or not ids:
            return Response({"detail": "Choose businesses and an approval action."}, status=400)
        category = Category.objects.filter(pk=category_id, is_public=True, visibility_mode="normal").first() if category_id else None
        if action == "approve" and not category:
            return Response({"detail": "Choose a public canonical category."}, status=400)
        approved, skipped, failed = [], [], []
        with transaction.atomic():
            for business in _uncategorized_queryset().filter(pk__in=ids):
                if action == "bulk_approve":
                    row = _uncategorized_row(business)
                    if row["confidence"] != "high" or not row["suggested_category"]:
                        skipped.append(business.id); continue
                    target = Category.objects.filter(pk=row["suggested_category"]["id"], is_public=True, visibility_mode="normal").first()
                else:
                    target = category
                if not target:
                    failed.append(business.id); continue
                business.category = target
                business.save(update_fields=["category"])
                approved.append(business.id)
        return Response({"approved": approved, "skipped": skipped, "failed": failed})
