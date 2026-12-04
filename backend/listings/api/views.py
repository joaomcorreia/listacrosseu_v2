from listings.email_delivery import notify_after_commit, EmailCooldown
from listings.verification_funnel import ClaimCreationAccountThrottle, ClaimCreationIPThrottle, serialized_claim
import logging
import json
from xml.sax.saxutils import escape as escape_xml
from pathlib import Path
import base64
import re
import uuid
from io import BytesIO

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.files.storage import default_storage
from django.http import Http404, HttpResponse
from django.views.decorators.http import require_GET
from django.db import transaction
from django.db.models import Case, Count, Exists, F, IntegerField, Max, OuterRef, Q, Value, When, Prefetch
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.views import APIView
from rest_framework.pagination import PageNumberPagination
from listings.models import Business, Country, City, Town, Category, BusinessClaimRequest
from listings.category_assignments import max_business_categories, resolve_additional_categories
from listings.url_localization import normalize_location_term, public_business_slug, resolve_city_param, resolve_country_param, localized_city_category_path, localized_country_category_path, localized_country_path, precompute_public_business_slugs
from listings.directory_indexability import is_country_category_indexable
from listings.public_querysets import public_businesses, public_businesses_for_search, public_business_relation_q, public_claimed_businesses, public_categories, public_presentation_priority
from listings.claim_flow import is_public_claimed_listing, normalize_claimed_draft, public_claimed_presentation, save_claimed_draft, send_claim_received_notification
from listings.media_urls import browser_media_url
from listings.category_suggestions import category_term_variants, ensure_category_suggestion, normalize_category_term, resolve_category_term, resolve_pending_category_suggestions
from listings.category_hierarchy import categories_for_page
from listings.account_limits import BUSINESS_LIMIT_ERROR, business_limit_status
from listings.category_directory import public_categories_with_counts, public_category_counts
from .homepage import HomepageCardsView as HomepageClaimedBusinessesView
from .serializers import (
    BusinessSerializer,
    CountrySerializer,
    CountryWithStatsSerializer,
    CitySerializer,
    TownSerializer,
    CategorySerializer,
    BusinessClaimRequestSerializer,
)

logger = logging.getLogger(__name__)

PUBLIC_BUSINESS_RELATION_Q = public_business_relation_q()


def _search_terms(value):
    """Return simple, punctuation-tolerant terms and singular variants."""
    normalized = re.sub(r"[^\w\s-]", " ", (value or "").lower(), flags=re.UNICODE)
    terms = []
    for token in normalized.split():
        if len(token) > 4 and token.endswith("s") and not token.endswith("ss"):
            token = token[:-1]
        if token and token not in terms:
            terms.append(token)
    return terms


SEARCH_CONNECTORS = {
    "in", "em", "na", "no", "nas", "nos", "en", "a", "ao", "aos",
    "Ã ", "au", "aux", "in", "im", "bei", "in", "dans", "de", "do",
}


def _natural_search_entities(value, *, include_search_only=False):
    """Extract canonical category/location identities from any supported language."""
    tokens = normalize_category_term(value).split()
    if not tokens:
        return None, None, None, ""

    countries = list(Country.objects.all())
    cities = list(City.objects.select_related("country").all())
    category_queryset = Category.objects.filter(is_public=True).exclude(slug="uncategorized")
    if not include_search_only:
        category_queryset = category_queryset.filter(visibility_mode="normal")
    categories = list(category_queryset.prefetch_related("aliases"))

    def terms_for(item, include_code=False):
        values = []
        if isinstance(item.localized_names, dict): values.extend(item.localized_names.values())
        if isinstance(item.localized_slugs, dict): values.extend(item.localized_slugs.values())
        values.extend([item.name, item.slug])
        if include_code: values.append(item.code)
        return {normalize_location_term(value) for value in values if value}

    country_terms = {term: country for country in countries for term in terms_for(country, include_code=True) if term}
    city_terms = {term: city for city in cities for term in terms_for(city) if term}
    category_terms = {}
    for category in categories:
        values = set(terms_for(category))
        values.update(alias.normalized_term for alias in category.aliases.all())
        for term in values:
            for variant in category_term_variants(term):
                category_terms.setdefault(variant, category)

    matches = []
    max_words = min(5, len(tokens))
    for size in range(max_words, 0, -1):
        for start in range(0, len(tokens) - size + 1):
            phrase = " ".join(tokens[start:start + size])
            if phrase in SEARCH_CONNECTORS:
                continue
            category = category_terms.get(phrase)
            country = country_terms.get(phrase)
            city = city_terms.get(phrase)
            if category or country or city:
                matches.append((start, start + size, category, country, city))

    selected_category = next((item[2] for item in matches if item[2]), None)
    selected_country = next((item[3] for item in matches if item[3]), None)
    selected_city = next((item[4] for item in matches if item[4]), None)
    if selected_city and selected_country is None:
        selected_country = selected_city.country
    used = set()
    for start, end, category, country, city in matches:
        if category is selected_category or country is selected_country or city is selected_city:
            used.update(range(start, end))
    residual = " ".join(token for index, token in enumerate(tokens) if index not in used and token not in SEARCH_CONNECTORS)
    return selected_category, selected_country, selected_city, residual


@require_GET
def microsite_qr_code(request):
    """Generate a print-ready, branded QR asset for a canonical public MicroSite path."""
    path = str(request.GET.get("path") or "")
    image_format = str(request.GET.get("format") or "png").lower()
    if (image_format not in {"png", "svg"} or not re.fullmatch(r"/(?:en|pt|nl|fr|de|es)/[a-zA-Z0-9/_-]{1,500}", path)
            or "//" in path or "\\" in path or ".." in path):
        from django.http import JsonResponse
        return JsonResponse({"detail": "A valid public MicroSite path and image format are required."}, status=400)
    try:
        import qrcode
        from qrcode.constants import ERROR_CORRECT_H
        from PIL import Image, ImageDraw, ImageFont

        target = f"https://listacross.eu{path}"
        qr = qrcode.QRCode(version=None, error_correction=ERROR_CORRECT_H, box_size=24, border=4)
        qr.add_data(target)
        qr.make(fit=True)
        logo_path = Path(settings.BASE_DIR).parent / "frontend" / "public" / "images" / "listacrosseu-logo.png"
        logo_bytes = logo_path.read_bytes()
        logo = Image.open(BytesIO(logo_bytes)).convert("RGBA")
        labels = {
            "en": "Visit Us", "pt": "Visite-nos", "nl": "Bezoek ons",
            "fr": "Visitez-nous", "de": "Besuchen Sie uns", "es": "Visítanos",
        }
        visit_label = labels[path.split("/", 2)[1]]

        qr_image = qr.make_image(fill_color="black", back_color="white").convert("RGBA")
        qr_width, qr_height = qr_image.size
        logo_diameter = round(qr_width * 0.18)
        backing_diameter = round(qr_width * 0.235)
        logo.thumbnail((logo_diameter, logo_diameter), Image.Resampling.LANCZOS)
        logo_x = (qr_width - logo.width) // 2
        logo_y = (qr_height - logo.height) // 2
        backing = Image.new("RGBA", (backing_diameter, backing_diameter), (255, 255, 255, 0))
        ImageDraw.Draw(backing).ellipse((0, 0, backing_diameter - 1, backing_diameter - 1), fill="white")
        qr_image.alpha_composite(backing, ((qr_width - backing_diameter) // 2, (qr_height - backing_diameter) // 2))
        qr_image.alpha_composite(logo, (logo_x, logo_y))

        header_height = max(120, round(qr_width * 0.24))
        footer_height = max(96, round(qr_width * 0.18))
        canvas_height = header_height + qr_height + footer_height
        font_size = max(54, round(qr_width * 0.085))
        try:
            font = ImageFont.truetype("DejaVuSans-Bold.ttf", font_size)
        except OSError:
            font = ImageFont.load_default(size=font_size)

        buffer = BytesIO()
        if image_format == "svg":
            matrix = qr.get_matrix()
            modules = len(matrix)
            path_parts = []
            for y, row in enumerate(matrix):
                for x, dark in enumerate(row):
                    if dark:
                        path_parts.append(f"M{x} {y}h1v1h-1z")
            scale = qr_width / modules
            module_path = "".join(path_parts)
            logo_data = base64.b64encode(logo_bytes).decode("ascii")
            center_x = qr_width / 2
            center_y = header_height + qr_height / 2
            logo_display = qr_width * 0.18
            backing_radius = qr_width * 0.1175
            svg = (
                f'<svg xmlns="http://www.w3.org/2000/svg" width="{qr_width}px" height="{canvas_height}px" '
                f'viewBox="0 0 {qr_width} {canvas_height}" role="img" aria-labelledby="qr-title">'
                f'<title id="qr-title">{escape_xml(visit_label)} — ListAcross EU</title>'
                f'<rect width="100%" height="100%" fill="#fff"/>'
                f'<text x="{center_x}" y="{header_height / 2}" text-anchor="middle" dominant-baseline="central" '
                f'font-family="Arial, Helvetica, sans-serif" font-size="{font_size}" font-weight="700" fill="#111">{escape_xml(visit_label)}</text>'
                f'<g transform="translate(0 {header_height}) scale({scale})"><path d="{module_path}" fill="#000"/></g>'
                f'<circle cx="{center_x}" cy="{center_y}" r="{backing_radius}" fill="#fff"/>'
                f'<image href="data:image/png;base64,{logo_data}" x="{center_x - logo_display / 2}" y="{center_y - logo_display / 2}" '
                f'width="{logo_display}" height="{logo_display}" preserveAspectRatio="xMidYMid meet"/>'
                f'<text x="{center_x}" y="{header_height + qr_height + footer_height / 2}" text-anchor="middle" dominant-baseline="central" '
                f'font-family="Arial, Helvetica, sans-serif" font-size="{round(font_size * 0.82)}" font-weight="700" fill="#111">ListAcross EU</text>'
                '</svg>'
            )
            buffer.write(svg.encode("utf-8"))
            content_type = "image/svg+xml"
        else:
            canvas = Image.new("RGB", (qr_width, canvas_height), "white")
            canvas.paste(qr_image.convert("RGB"), (0, header_height))
            draw = ImageDraw.Draw(canvas)
            draw.text((qr_width / 2, header_height / 2), visit_label, fill="#111111", font=font, anchor="mm")
            draw.text((qr_width / 2, header_height + qr_height + footer_height / 2), "ListAcross EU", fill="#111111", font=font, anchor="mm")
            canvas.save(buffer, format="PNG", optimize=True, dpi=(300, 300))
            content_type = "image/png"
    except Exception:
        logger.exception("Local MicroSite QR generation failed")
        from django.http import JsonResponse
        return JsonResponse({"detail": "The QR code could not be generated."}, status=503)
    response = HttpResponse(buffer.getvalue(), content_type=content_type)
    disposition = "attachment" if "format" in request.GET else "inline"
    response["Content-Disposition"] = f'{disposition}; filename="listacrosseu-microsite.{image_format}"'
    response["Cache-Control"] = "public, max-age=3600"
    return response


class BusinessListPagination(PageNumberPagination):
    page_size = 24
    page_size_query_param = "page_size"
    max_page_size = 100

class BusinessList(generics.ListAPIView):
    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        if page is not None:
            precompute_public_business_slugs(page)
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        precompute_public_business_slugs(queryset)
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    queryset = public_businesses().prefetch_related(
        "category__aliases",
        Prefetch("additional_categories", queryset=Category.objects.prefetch_related("aliases")),
    ).select_related("country", "city__country", "category", "town__city__country")
    serializer_class = BusinessSerializer
    pagination_class = BusinessListPagination


class BusinessDetail(generics.RetrieveAPIView):
    lookup_field = "slug"
    # Preserve production's published direct URLs, including legacy holding-
    # category listings. Passive directory filtering remains a separate policy.
    queryset = public_businesses(include_search_only=True, include_uncategorized=True).prefetch_related("additional_categories").select_related("country", "city", "category")
    serializer_class = BusinessSerializer

    def get_object(self):
        requested_slug = self.kwargs["slug"]
        if not re.fullmatch(r"[-a-zA-Z0-9_]{1,300}", requested_slug):
            raise Http404
        queryset = self.filter_queryset(self.get_queryset())
        country_value = self.request.query_params.get("country")
        city_value = self.request.query_params.get("city")
        country_id_value = self.request.query_params.get("country_id")
        city_id_value = self.request.query_params.get("city_id")
        country = None
        if country_id_value is not None:
            if not country_id_value.isdecimal():
                raise Http404
            country = Country.objects.filter(pk=int(country_id_value)).first()
            if not country:
                raise Http404
            if country_value and resolve_country_param(country_value) != country:
                raise Http404
        else:
            country = resolve_country_param(country_value) if country_value else None
        if country_value is not None and not country:
            raise Http404
        city = None
        if city_id_value is not None:
            if not city_id_value.isdecimal():
                raise Http404
            city = City.objects.filter(pk=int(city_id_value)).first()
            if not city or (country and city.country_id != country.id):
                raise Http404
            if city_value and resolve_city_param(city_value, country=country) != city:
                raise Http404
        else:
            city = resolve_city_param(city_value, country=country) if city_value else None
        if city_value is not None and not city:
            raise Http404
        if country:
            queryset = queryset.filter(country_id=country.id)
        if city:
            queryset = queryset.filter(city_id=city.id)

        exact = queryset.filter(slug=requested_slug).first()
        if exact:
            self.check_object_permissions(self.request, exact)
            return exact

        # Seek the exact derived base key, never normalize or scan city names
        # during lookup. Match the generator's stored-slug collision rule.
        collisions = Business.objects.filter(
            country_id=OuterRef("country_id"), city_id=OuterRef("city_id"),
            public_lookup_key=requested_slug, slug__startswith=requested_slug,
        ).exclude(pk=OuterRef("pk"))
        matches = list(queryset.filter(public_lookup_key=requested_slug).alias(
            has_public_slug_collision=Exists(collisions)
        ).filter(has_public_slug_collision=False).order_by("pk")[:2])
        if len(matches) == 1:
            business = matches[0]
            self.check_object_permissions(self.request, business)
            return business
        # A duplicate normalized identity is never resolved by arbitrary order.
        raise Http404

    def retrieve(self, request, *args, **kwargs):
        business = self.get_object()
        serializer = self.get_serializer(business)
        response = Response(serializer.data)
        return response


class CountryList(generics.ListAPIView):
    queryset = Country.objects.all()
    serializer_class = CountrySerializer


def countries_with_public_counts():
    # Aggregate the two relations independently: joining businesses and
    # cities first multiplies every business by every city in its country.
    counts = dict(public_businesses().order_by().values('country_id').annotate(total=Count('id')).values_list('country_id', 'total'))
    city_counts = dict(City.objects.order_by().values('country_id').annotate(total=Count('id')).values_list('country_id', 'total'))
    countries = list(Country.objects.filter(pk__in=counts).prefetch_related(
        Prefetch('cities', queryset=City.objects.order_by('-population', 'name', 'id'), to_attr='_objective_cities')
    ).order_by('name'))
    for country in countries:
        country.business_count = counts[country.id]
        country.city_count = city_counts.get(country.id, 0)
    return countries


class CountryStatsListView(generics.ListAPIView):
    """Countries with independently aggregated business and city counts."""
    serializer_class = CountryWithStatsSerializer

    def get_queryset(self):
        return countries_with_public_counts()


class CityList(generics.ListAPIView):
    queryset = City.objects.all().select_related("country")
    serializer_class = CitySerializer

    def get_queryset(self):
        queryset = self.queryset
        country_id = self.request.query_params.get("country")
        if country_id:
            queryset = queryset.filter(country_id=country_id)
        query = (self.request.query_params.get("q") or "").strip()
        if query:
            queryset = queryset.filter(
                Q(name__icontains=query)
                | Q(ascii_name__icontains=query)
                | Q(alternate_names__icontains=query)
                | Q(localized_names__icontains=query)
            )
        try:
            limit = min(max(int(self.request.query_params.get("limit") or 100), 1), 100)
        except ValueError:
            limit = 100
        return queryset.order_by("name")[:limit]


class TownList(generics.ListAPIView):
    queryset = Town.objects.all().select_related("city__country")
    serializer_class = TownSerializer

    def get_queryset(self):
        queryset = self.queryset
        city_slug = self.request.query_params.get('city', None)
        if city_slug:
            city = resolve_city_param(city_slug)
            queryset = queryset.filter(city=city) if city else queryset.none()
        return queryset


@method_decorator(never_cache, name="dispatch")
class CategoryList(generics.ListAPIView):
    queryset = public_categories()
    serializer_class = CategorySerializer

    def get_queryset(self):
        # This endpoint is the full public category selector. Counts and link
        # eligibility are computed once so every result remains available to
        # onboarding even before a category has a published listing.
        counts = public_category_counts()
        queryset = list(public_categories().select_related("parent").prefetch_related("aliases").order_by("name", "id"))
        for category in queryset:
            category.business_count = counts.get(category.id, 0)
        self._directory_categories = [category for category in queryset if category.business_count > 0]
        query = (self.request.query_params.get("q") or "").strip()
        if not query:
            return queryset
        # Category lookup is an explicit user search; keep matching normal
        # categories available even before their first published assignment.
        normalized = normalize_category_term(query)
        matching_ids = []
        for category in queryset:
            localized_names = category.localized_names if isinstance(category.localized_names, dict) else {}
            localized_slugs = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
            category_terms = [
                normalize_category_term(value)
                for value in (category.name, category.slug, *localized_names.values(), *localized_slugs.values())
            ]
            # aliases are already prefetched on the category queryset. Using
            # another filtered queryset here issued one database query per
            # category on every keystroke in the registration autocomplete.
            alias_terms = (alias.normalized_term for alias in category.aliases.all())
            if any(normalized in term for term in (*category_terms, *alias_terms)):
                matching_ids.append(category.id)
        return [category for category in queryset if category.id in matching_ids]

    def get_serializer_context(self):
        context = super().get_serializer_context()
        categories = getattr(self, "_directory_categories", None)
        if categories is not None:
            language = str(self.request.query_params.get("lang", "en")).lower()
            slug_counts = {}
            category_slugs = {}
            for category in categories:
                values = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
                slug = str(values.get(language) or category.slug)
                slug_counts[slug] = slug_counts.get(slug, 0) + 1
                category_slugs[category.id] = slug
            context["_directory_category_linkability"] = (category_slugs, slug_counts)
        return context


class CategoryAssignmentPolicyView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"max_categories": max_business_categories()})


class BusinessClaimRequestCreate(generics.CreateAPIView):
    queryset = BusinessClaimRequest.objects.all()
    serializer_class = BusinessClaimRequestSerializer

@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([ClaimCreationIPThrottle, ClaimCreationAccountThrottle])
@transaction.atomic
@serialized_claim
def create_claim(request):
    """
    POST /api/claims
    Create new business claim and send verification email
    """
    data = request.data
    from .dashboard import _verified_account, _send_account_verification
    # Match verification's user-before-listing lock order.
    lock_email = request.user.email if request.user.is_authenticated else str(data.get("email") or "").strip().lower()
    get_user_model().objects.select_for_update().filter(email__iexact=lock_email).first()

    business_id = data.get("business_id") or data.get("listing_id")
    business = Business.objects.select_for_update().filter(id=business_id, is_published=True).first() if business_id else None
    if business is None:
        return Response({"code": "LISTING_NOT_FOUND", "detail": "Choose an existing published business listing."}, status=status.HTTP_400_BAD_REQUEST)

    submitted_account_email = str(data.get("email") or "").strip().lower()
    if request.user.is_authenticated:
        canonical_session_email = str(request.user.email or "").strip().lower()
        if submitted_account_email and submitted_account_email != canonical_session_email:
            return Response({"code": "ACCOUNT_EMAIL_MISMATCH", "detail": "This claim form is associated with a different signed-in account. Sign out and use the intended account email, or continue with the signed-in email."}, status=status.HTTP_409_CONFLICT)
        email = canonical_session_email
    else:
        email = submitted_account_email
    limit_user = request.user if request.user.is_authenticated else get_user_model().objects.select_for_update().filter(email__iexact=email).first()
    if request.user.is_authenticated:
        limit_user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
    if limit_user:
        limit = business_limit_status(limit_user, additional_business_id=business.id)
        if not limit["allowed"]:
            if not request.user.is_authenticated:
                return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)
            return Response({"code": "BUSINESS_LIMIT_REACHED", "detail": BUSINESS_LIMIT_ERROR}, status=status.HTTP_409_CONFLICT)
    required = (data.get("name"), email, data.get("business_name"), data.get("business_address"), data.get("business_post_code"))
    if any(not str(value or "").strip() for value in required):
        return Response({"code": "CLAIM_REQUIRED_FIELDS", "detail": "Name, email, business name, address and post code are required."}, status=status.HTTP_400_BAD_REQUEST)
    raw_draft = data.get("draft")
    if isinstance(raw_draft, str):
        try:
            raw_draft = json.loads(raw_draft)
        except (TypeError, ValueError):
            raw_draft = {}
    draft_payload = raw_draft if isinstance(raw_draft, dict) else {}
    if len(str(draft_payload.get("website") or "").strip()) > Business.WEBSITE_MAX_LENGTH:
        return Response({"code": "CLAIM_INVALID_WEBSITE", "detail": f"Website URLs must be {Business.WEBSITE_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
    category_suggestion = str(draft_payload.get("category_suggestion") or "").strip()

    verified_claim = BusinessClaimRequest.objects.filter(listing=business, status="verified").order_by("-created_at").first()
    verified_session = bool(request.user.is_authenticated and _verified_account(request.user))
    if verified_claim:
        if verified_session and (
            verified_claim.owner_id == request.user.pk
            or (verified_claim.owner_id is None and verified_claim.email.lower() == email.lower())
        ):
            return Response({"claim_status": "verified", "business_id": business.id})
        return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)

    pending = BusinessClaimRequest.objects.filter(listing=business, email__iexact=email, status="pending").order_by("-created_at").first()
    if pending and not (
        verified_session
        or (request.user.is_authenticated and pending.owner_id == request.user.pk)
    ):
        return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)
    draft = normalize_claimed_draft(
        business, draft_payload,
        existing_draft=pending.private_draft if pending else {},
    )
    uploads = (
        (request.FILES.get("logo"), "claimed_listing_logos", "logo_url", 5 * 1024 * 1024),
        (request.FILES.get("background"), "claimed_listing_backgrounds", "background_image", 10 * 1024 * 1024),
    )
    gallery_upload = request.FILES.get("gallery")
    if gallery_upload:
        uploads += ((gallery_upload, "claimed_listing_gallery", "gallery_images", 8 * 1024 * 1024),)
    if any(upload for upload, *_ in uploads) and not verified_session:
        return Response({"detail": "Verify your account before uploading listing images."}, status=status.HTTP_403_FORBIDDEN)
    from listings.services.website_media import validate_website_image
    for upload, _folder, _field, max_bytes in uploads:
        if upload and upload.size > max_bytes:
            return Response({"code": "CLAIM_IMAGE_TOO_LARGE", "detail": "Uploaded images are too large."}, status=status.HTTP_400_BAD_REQUEST)
        if upload:
            if validate_website_image(upload, max_bytes=max_bytes):
                return Response({"code": "CLAIM_INVALID_IMAGE", "detail": "Upload a valid PNG, JPEG, or WebP image."}, status=status.HTTP_400_BAD_REQUEST)
    def save_media():
        if not any(upload for upload, *_ in uploads):
            return
        try:
            from listings.claim_flow import claimed_listing_container
            with transaction.atomic():
                current = Business.objects.select_for_update().get(pk=business.pk)
                media_draft = dict(claim.private_draft or {})
                for upload, folder, field, _max_bytes in uploads:
                    if not upload:
                        continue
                    stored = default_storage.save(f"{folder}/{business.id}/{uuid.uuid4().hex}_{upload.name}", upload)
                    media_url = browser_media_url(default_storage.url(stored))
                    if field == "gallery_images":
                        media_draft[field] = [*media_draft.get(field, []), media_url][:4]
                    else:
                        media_draft[field] = media_url
                        if field == "background_image":
                            backgrounds = dict(media_draft.get("microsite_backgrounds", {}))
                            backgrounds["business"] = media_url
                            media_draft["microsite_backgrounds"] = backgrounds
                if claim.status == "verified":
                    save_claimed_draft(current, media_draft)
                else:
                    claim.private_draft = media_draft
                    claim.save(update_fields=["private_draft"])
        except Exception as exc:
            logger.error("Claim media failed business_id=%s error_type=%s", business.pk, type(exc).__name__)

    if pending:
        claim = pending
    else:
        claim = BusinessClaimRequest.objects.create(
            listing=business,
            name=str(data.get("name")).strip(),
            email=email,
            business_name=str(data.get("business_name")).strip(),
            business_address=str(data.get("business_address")).strip(),
            business_post_code=str(data.get("business_post_code")).strip(),
        )
    selected_category = Category.objects.filter(
        pk=draft.get("category_id"), is_public=True,
    ).exclude(slug="uncategorized").first() if draft.get("category_id") else None
    resolved_suggestion_category = resolve_category_term(category_suggestion) if category_suggestion else None
    if resolved_suggestion_category:
        draft["category_id"] = resolved_suggestion_category.id
        draft["category_suggestion"] = ""
    primary_id = resolved_suggestion_category.id if resolved_suggestion_category else (selected_category.id if selected_category and not category_suggestion else None)
    try:
        additional_categories = resolve_additional_categories(draft.get("additional_category_ids", []), primary_id=primary_id)
    except ValidationError as exc:
        return Response({"code": "CLAIM_INVALID_CATEGORIES", "detail": exc.message_dict}, status=400)
    draft["additional_category_ids"] = [item.id for item in additional_categories]
    claim.private_draft = draft

    if verified_session:
        if not request.user.is_active:
            return Response({"code": "ACCOUNT_NOT_ACTIVE", "detail": "Verify your account before claiming this business."}, status=status.HTTP_403_FORBIDDEN)
        claim.owner = request.user
        claim.status = "verified"
        claim.verified_at = timezone.now()
        claim.save(update_fields=["owner", "status", "verified_at", "private_draft"])
        from listings.claim_flow import promote_verified_claim_draft
        promote_verified_claim_draft(claim)
        notify_after_commit(send_claim_received_notification, claim)
        transaction.on_commit(save_media)
        return Response({"claim_status": "verified", "business_id": business.id}, status=status.HTTP_201_CREATED)

    claim.save(update_fields=["private_draft"])

    user = get_user_model().objects.filter(email__iexact=email).first()
    if user is None:
        user = get_user_model().objects.create_user(username=email, email=email, password=None, is_active=True)
        from listings.operations_notifications import queue_operations_notification

        queue_operations_notification(
            "account_registration",
            f"account-registration:user:{user.pk}",
            user=user,
        )
        claim.owner = user
        claim.save(update_fields=["owner"])
        from .dashboard import _send_account_verification
        try:
            _send_account_verification(user, claim)
        except EmailCooldown:
            pass
        except Exception:
            logger.warning("Claim verification delivery failed claim_id=%s", claim.pk)
            return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)
        return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)

    if not _verified_account(user):
        claim.owner = user
        claim.save(update_fields=["owner"])
        from .dashboard import _send_account_verification
        try:
            _send_account_verification(user, claim)
        except EmailCooldown:
            pass
        except Exception:
            return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)
        return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)

    claim.owner = user
    claim.save(update_fields=["owner"])
    try:
        _send_account_verification(user, claim)
    except EmailCooldown:
        pass
    except Exception:
        logger.warning("Claim verification delivery failed claim_id=%s", claim.pk)
    return Response({"detail": "If the claim can be continued, verification instructions will be sent to the submitted address."}, status=status.HTTP_202_ACCEPTED)

    return Response({
        "message": "Claim started. Create an account or sign in with this email to receive the verification email.",
        "claim_id": claim.id,
        "business_id": business.id,
        "claim_status": claim.status,
        "claim_token": str(claim.verification_token),
        "email": claim.email,
    }, status=status.HTTP_201_CREATED)


@api_view(["GET"])
@permission_classes([AllowAny])
def verify_claim(request):
    """
    GET /api/verify?token=xxx
    Verify business claim token
    """
    token = request.GET.get("token")

    if not token:
        return Response({"error": "Token required"}, status=status.HTTP_400_BAD_REQUEST)

    try:
        token_uuid = uuid.UUID(str(token))
    except (TypeError, ValueError, AttributeError):
        return Response({"error": "Invalid verification token"}, status=status.HTTP_400_BAD_REQUEST)

    if not BusinessClaimRequest.objects.filter(verification_token=token_uuid).exists():
        return Response({"error": "Invalid token"}, status=status.HTTP_404_NOT_FOUND)
    return Response({"error": "Account verification is required. Use the verification link sent after account creation."}, status=status.HTTP_410_GONE)


class BusinessSearchView(APIView):
    """
    Search and filter businesses.

    Supports query parameters:
    - q: free text search
    - location: free text city, region, or country search
    - country: country slug or name (case-insensitive)
    - city: city slug or name (case-insensitive)
    - category: category slug or name (case-insensitive)
    - is_micro: true/false
    - limit: page size (default 20, max 100)
    - offset: pagination offset (default 0)
    """



    def get(self, request, *args, **kwargs):
        original_query = " ".join((request.query_params.get("q") or "").split())
        q = original_query
        location = (request.query_params.get("location") or "").strip()
        country = (request.query_params.get("country") or "").strip()
        city = (request.query_params.get("city") or "").strip()
        town = (request.query_params.get("town") or "").strip()
        category = (request.query_params.get("category") or "").strip()
        explicit_country, explicit_city, explicit_category = country, city, category
        search_relevance = " ".join(item for item in (original_query, explicit_category) if item)
        qs = public_businesses_for_search(
            public_businesses(include_search_only=True, include_uncategorized=True).prefetch_related(
                "category__aliases",
                Prefetch("additional_categories", queryset=Category.objects.select_related("parent").prefetch_related("aliases")),
                "physical_locations", "service_areas",
            ).select_related("country", "city__country", "category__parent", "town__city__country"),
            search_relevance,
        )
        category_any = [
            value.strip()
            for value in (request.query_params.get("category_any") or "").split(",")
            if value.strip()
        ]
        natural_category = natural_country = natural_city = None
        natural_entity_query = False
        if q:
            natural_category, natural_country, natural_city, residual_query = _natural_search_entities(q, include_search_only=True)
            natural_entity_query = bool(natural_category or natural_country or natural_city)
            if not country and natural_country:
                country = natural_country.slug
            if not city and natural_city:
                city = natural_city.slug
            if not category and natural_category:
                category = natural_category.slug
            if natural_entity_query:
                q = residual_query
        include_children = (request.query_params.get("include_children") or "").lower() in {"1", "true", "yes"}
        category_match_requested = False
        tier_filter = (request.query_params.get("tier") or "").strip()
        exclude_ids = [int(value) for value in request.query_params.getlist("exclude_ids") if value.isdigit()]
        is_micro = (request.query_params.get("is_micro") or "").strip()
        claimed_newest = (request.query_params.get("claimed_newest") or "").lower() in {"1", "true", "yes"}
        claimable_only = (request.query_params.get("claimable_only") or "").lower() in {"1", "true", "yes"}
        try:
            limit = int(request.query_params.get("limit", 20))
        except ValueError:
            limit = 20
        try:
            offset = int(request.query_params.get("offset", 0))
        except ValueError:
            offset = 0

        if limit <= 0:
            limit = 20
        if limit > 100:
            limit = 100
        if offset < 0:
            offset = 0

        # Natural localized entities have already been resolved above. Keep
        # the explicit location parameter behavior independent from query
        # parsing.
        detected_location = ""
        if natural_country:
            detected_location = natural_country.name
        elif natural_city:
            detected_location = natural_city.name

        # Location is deliberately applied independently from keyword terms.
        # This lets one keyword match a category while another matches content.
        country_obj = None
        city_obj = None
        if location:
            resolved_country = resolve_country_param(location)
            resolved_city = resolve_city_param(location, resolved_country)
            country_obj = resolved_country
            city_obj = resolved_city
            if resolved_city:
                qs = qs.filter(
                    Q(city=resolved_city)
                    | Q(physical_locations__city=resolved_city)
                    | Q(service_areas__city=resolved_city)
                ).distinct()
            elif resolved_country:
                qs = qs.filter(
                    Q(country=resolved_country)
                    | Q(physical_locations__country=resolved_country)
                    | Q(service_areas__country=resolved_country)
                ).distinct()
            else:
                for term in _search_terms(location):
                    qs = qs.filter(
                        Q(city__name__icontains=term)
                        | Q(city__slug__icontains=term)
                        | Q(country__name__icontains=term)
                        | Q(country__slug__icontains=term)
                        | Q(country__code__icontains=term)
                        | Q(town__name__icontains=term)
                        | Q(town__slug__icontains=term)
                    )

        def term_query(term):
            return (
                Q(name__icontains=term)
                | Q(description__icontains=term)
                | Q(address__icontains=term)
                | Q(city__name__icontains=term)
                | Q(city__slug__icontains=term)
                | Q(country__name__icontains=term)
                | Q(country__slug__icontains=term)
                | Q(country__code__icontains=term)
                | Q(website__icontains=term)
                | Q(category__name__icontains=term)
                | Q(category__slug__icontains=term)
                | Q(additional_categories__name__icontains=term)
                | Q(keywords__icontains=term)
                | Q(premium_sidebar__icontains=term)
            )

        def strong_term_query(term):
            return Q(name__icontains=term) | Q(category__name__icontains=term) | Q(additional_categories__name__icontains=term)

        query_terms = _search_terms(q)
        fallback_used = False
        fallback_term = ""
        ranking_terms = query_terms
        if query_terms:
            exact_qs = qs
            for term in query_terms:
                exact_qs = exact_qs.filter(term_query(term))

            if exact_qs.exists():
                qs = exact_qs
            elif len(query_terms) > 1:
                # If the full intersection is empty, prefer the strongest
                # business-type/category term for a transparent related result.
                candidates = []
                for index, term in enumerate(query_terms):
                    candidate_qs = qs.filter(term_query(term))
                    candidate_count = candidate_qs.count()
                    strong_count = qs.filter(strong_term_query(term)).count()
                    if candidate_count and strong_count:
                        candidates.append((strong_count, candidate_count, -index, term, candidate_qs))
                if candidates:
                    _, _, _, fallback_term, qs = max(candidates, key=lambda item: item[:3])
                    fallback_used = True
                    ranking_terms = [fallback_term]
                else:
                    qs = exact_qs
            else:
                qs = exact_qs

        # Lightweight relevance: name, then category, then keywords/services,
        # then descriptive content. The fallback uses the same ordering.
        if ranking_terms:
            score = Value(0, output_field=IntegerField())
            for term in ranking_terms:
                score = score + Case(
                    When(name__iexact=term, then=Value(100)),
                    When(name__icontains=term, then=Value(80)),
                    When(category__name__icontains=term, then=Value(60)),
                    When(additional_categories__name__icontains=term, then=Value(50)),
                    When(keywords__icontains=term, then=Value(45)),
                    When(premium_sidebar__icontains=term, then=Value(40)),
                    When(description__icontains=term, then=Value(20)),
                    default=Value(0),
                    output_field=IntegerField(),
                )
            qs = qs.annotate(search_score=score)

        # Country filter accepts the canonical slug, code, name, and localized
        # slugs used by location-first public URLs.
        if country:
            country_obj = resolve_country_param(country)
            if country_obj is None:
                return Response({"detail": "Country not found"}, status=status.HTTP_404_NOT_FOUND)
            qs = qs.filter(
                Q(country=country_obj)
                | Q(physical_locations__country=country_obj)
                | Q(service_areas__country=country_obj)
            ).distinct()

        # City filter (slug or name)
        if city:
            city_obj = resolve_city_param(city, country_obj)
            qs = qs.filter(
                Q(city=city_obj)
                | Q(physical_locations__city=city_obj)
                | Q(service_areas__city=city_obj)
            ).distinct() if city_obj else qs.none()

        # Town filter (slug or name)
        if town:
            qs = qs.filter(
                Q(town__slug__iexact=town)
                | Q(town__name__iexact=town)
            )

        # Category filter (slug or name)
        if category:
            category_obj = resolve_category_term(category, include_search_only=bool(original_query or explicit_category))
            if category_obj is None or not category_obj.is_public or category_obj.slug == "uncategorized":
                qs = qs.none()
            else:
                category_ids = categories_for_page(category_obj) if (include_children or natural_entity_query) else {category_obj.id}
                qs = qs.filter(Q(category_id__in=category_ids) | Q(additional_categories__id__in=category_ids)).distinct()
                qs = qs.annotate(category_match_order=Case(When(category=category_obj, then=Value(0)), default=Value(1), output_field=IntegerField()))
                category_match_requested = True
        elif category_any:
            category_objects = []
            seen_category_ids = set()
            for value in category_any:
                category_obj = resolve_category_term(value, include_search_only=bool(original_query or explicit_category or category_any))
                if not category_obj or not category_obj.is_public or category_obj.slug == "uncategorized" or category_obj.id in seen_category_ids:
                    continue
                seen_category_ids.add(category_obj.id)
                category_objects.append(category_obj)
            if not category_objects:
                qs = qs.none()
            else:
                qs = qs.filter(
                    Q(category_id__in=[item.id for item in category_objects])
                    | Q(additional_categories__id__in=[item.id for item in category_objects])
                ).distinct()

        if claimable_only:
            active_claims = BusinessClaimRequest.objects.filter(
                listing_id=OuterRef("pk"), status__in=("pending", "verified")
            )
            qs = qs.filter(tier="free").annotate(_has_active_claim=Exists(active_claims)).filter(_has_active_claim=False)
        elif tier_filter in {"free", "claimed", "premium"}:
            qs = qs.filter(tier=tier_filter)

        if exclude_ids:
            qs = qs.exclude(pk__in=exclude_ids)

        # Micro business filter
        if is_micro:
            flag = is_micro.strip().lower() in {"1", "true", "yes", "y"}
            qs = qs.filter(is_micro=flag)

        if city_obj or country_obj:
            physical_city = Q(physical_locations__city=city_obj) if city_obj else Q()
            physical_country = Q(physical_locations__country=country_obj) if country_obj else Q()
            service_city = Q(service_areas__city=city_obj) if city_obj else Q()
            service_country = Q(service_areas__country=country_obj) if country_obj else Q()
            qs = qs.annotate(location_match_order=Case(
                When(Q(city=city_obj) if city_obj else Q(country=country_obj), then=Value(0)),
                When(physical_city | physical_country, then=Value(0)),
                When(service_city | service_country, then=Value(1)),
                default=Value(2),
                output_field=IntegerField(),
            ))

        total = qs.count()
        tier_priority = Case(
            When(tier="premium", then=0),
            When(tier="claimed", then=1),
            When(tier="free", then=2),
            default=3,
            output_field=IntegerField(),
        )
        ordering = [public_presentation_priority()]
        ordering += (["-search_score"] if ranking_terms else [])
        ordering += (["category_match_order"] if category_match_requested else [])
        ordering += (["location_match_order"] if city_obj or country_obj else [])
        ordering += [tier_priority, "created_at", "name", "id"]
        # Country pages always put published claimed microsites first by their
        # verified/publication timestamp.  Keep the explicit flag supported
        # for other callers, but do not let a missing query parameter restore
        # insertion-order cards on the public country route.
        if claimed_newest or country_obj:
            qs = qs.annotate(
                claimed_published_at=Max(
                    "businessclaimrequest__verified_at",
                    filter=Q(businessclaimrequest__status="verified"),
                )
            )
            ordering = [item for item in ordering if item not in {"created_at", "name", "id"}]
            ordering += ["-claimed_published_at", "-created_at", "name", "id"]
        qs = qs.order_by(*ordering)[offset : offset + limit]

        results = list(qs)
        from listings.url_localization import precompute_public_business_slugs
        precompute_public_business_slugs(results)
        for business in results:
            business._location_context = None
            if city_obj and business.city_id == city_obj.id:
                business._location_context = {"type": "main", "label": city_obj.name}
                continue
            branch = next((item for item in business.physical_locations.all() if city_obj and item.city_id == city_obj.id), None)
            if branch:
                business._location_context = {"type": "branch", "label": branch.city.name, "address": branch.address, "postal_code": branch.postal_code}
                continue
            service = next((item for item in business.service_areas.all() if (city_obj and item.city_id == city_obj.id) or (country_obj and item.country_id == country_obj.id)), None)
            if service:
                label = service.city.name if service.city_id else service.country.name
                business._location_context = {"type": "service_area", "label": label}
        serializer = BusinessSerializer(results, many=True, context={"request": request})
        data = {
            "total": total,
            "limit": limit,
            "offset": offset,
            "results": serializer.data,
            "fallback": fallback_used,
            "fallback_term": fallback_term,
            "detected_location": detected_location,
            "normalized_query": q,
        }
        if (
            natural_country and not natural_city and not natural_category
            and not q.strip() and not explicit_country and not explicit_city
            and not explicit_category and not location and not category_any
        ):
            data["country_context"] = {
                "id": natural_country.id,
                "slug": natural_country.slug,
            }
        # A clean natural-language country + category query is a directory
        # discovery request. Let the localized frontend move it to the
        # canonical country/category page, while explicit filter URLs remain
        # ordinary search results.
        if (
            natural_category and natural_country and not natural_city
            and not q.strip() and not explicit_country and not explicit_city and not explicit_category
            and not location and not category_any
        ):
            language = str(request.query_params.get("lang") or "en").lower()
            data["canonical_location"] = {
                "country_id": natural_country.id,
                "category_id": natural_category.id,
                "path": localized_country_category_path(natural_country, natural_category, language),
            }
        if country and category:
            data["country_category_indexable"] = is_country_category_indexable(total)
        if fallback_used:
            data["fallback_message"] = (
                f"No exact matches found. Showing related results for {fallback_term}"
                + (f" in {location}." if location else ".")
            )
        return Response(data, status=status.HTTP_200_OK)


class BusinessSearchSuggestionsView(APIView):
    """Return a small, read-only autocomplete payload for public businesses."""

    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        query = " ".join((request.query_params.get("q") or "").split())
        if len(query) < 2:
            return Response({"query": query, "results": []}, status=status.HTTP_200_OK)

        language = str(request.query_params.get("lang") or "en").lower()
        try:
            limit = max(1, min(int(request.query_params.get("limit", 8)), 8))
        except (TypeError, ValueError):
            limit = 8

        # Keep keystroke traffic bounded to indexed/operational directory
        # fields. Rich descriptions, JSON blobs and contact fields are not
        # searched here; the normal search endpoint remains responsible for
        # natural-language discovery.
        matches = (
            public_businesses_for_search(public_businesses(include_search_only=True, include_uncategorized=True), query)
            .filter(
                Q(name__icontains=query)
                | Q(city__name__icontains=query)
                | Q(country__name__icontains=query)
                | Q(category__name__icontains=query)
                | Q(category__slug__icontains=query)
            )
            .select_related("country", "city", "category")
            .annotate(
                suggestion_score=Case(
                    When(name__iexact=query, then=Value(1000)),
                    When(name__istartswith=query, then=Value(850)),
                    When(name__icontains=query, then=Value(700)),
                    When(category__name__icontains=query, then=Value(360)),
                    When(category__slug__icontains=query, then=Value(340)),
                    When(city__name__icontains=query, then=Value(300)),
                    When(country__name__icontains=query, then=Value(280)),
                    default=Value(0),
                    output_field=IntegerField(),
                )
                + Case(
                    When(tier="claimed", then=Value(10)),
                    default=Value(0),
                    output_field=IntegerField(),
                )
            )
            .order_by("-suggestion_score", "name", "id")[:limit]
        )

        results = []
        for business in matches:
            results.append({
                "id": business.id,
                "name": business.name,
                "city": business.city.name if business.city else "",
                "country": business.country.name if business.country else "",
                "category": business.category.name if business.category else "",
                "logo_url": browser_media_url(business.logo_file.url) if business.logo_file else (business.logo_url or ""),
                "canonical_path": business.get_canonical_path(language),
            })
        return Response({"query": query, "results": results}, status=status.HTTP_200_OK)


class CountryCategoryCityGroupsView(APIView):
    """Return bounded, claimed-first city previews for a country/category page."""

    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        country = resolve_country_param(request.query_params.get("country", ""))
        category = resolve_category_term(request.query_params.get("category", ""))
        if country is None:
            return Response({"detail": "Country not found"}, status=status.HTTP_404_NOT_FOUND)
        if category is None or not category.is_public or category.slug == "uncategorized":
            return Response({"detail": "Category not found"}, status=status.HTTP_404_NOT_FOUND)

        category_ids = categories_for_page(category) if category.parent_id is None else {category.id}
        base = (
            public_businesses()
            .filter(country=country, city__isnull=False)
            .filter(Q(category_id__in=category_ids) | Q(additional_categories__id__in=category_ids))
            .select_related("country", "city", "town", "category")
            .prefetch_related("additional_categories")
            .distinct()
        )
        preview_limit = 6
        try:
            preview_limit = max(1, min(int(request.query_params.get("preview_limit", 6)), 8))
        except (TypeError, ValueError):
            pass

        grouped = {}
        for business in base.order_by("city_id", "created_at", "name"):
            group = grouped.setdefault(business.city_id, {"city": business.city, "businesses": []})
            group["businesses"].append(business)

        language = str(request.query_params.get("lang") or "en").lower()
        output = []
        for group in grouped.values():
            claimed = [item for item in group["businesses"] if is_public_claimed_listing(item)]
            claimed_ids = {item.id for item in claimed}
            ordinary = [item for item in group["businesses"] if item.id not in claimed_ids]
            claimed_total = len(claimed)
            claimed = claimed[:preview_limit]
            ordinary = ordinary[:max(0, preview_limit - len(claimed))]
            city = group["city"]
            city_results = claimed + ordinary
            if not city_results:
                continue
            output.append({
                "city": CitySerializer(city, context={"request": request}).data,
                "total": len(group["businesses"]),
                "claimed_count": claimed_total,
                "claimed_results": BusinessSerializer(claimed, many=True, context={"request": request}).data,
                "ordinary_results": BusinessSerializer(ordinary, many=True, context={"request": request}).data,
                "canonical_path": localized_city_category_path(city, category.parent or category, language, category if category.parent_id else None),
            })

        output.sort(key=lambda item: (-item["claimed_count"], -item["total"], (item["city"].get("localized_name") or item["city"].get("name") or "").casefold()))
        return Response({
            "country": CountrySerializer(country, context={"request": request}).data,
            "category": CategorySerializer(category, context={"request": request}).data,
            "total": base.count(),
            "cities": output,
        }, status=status.HTTP_200_OK)


class CountryDiscoveryView(APIView):
    """Return bounded discovery data for a country-intent search."""

    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        from django.db.models import Count, F

        country = resolve_country_param(request.query_params.get("country", ""))
        if country is None:
            return Response({"detail": "Country not found"}, status=status.HTTP_404_NOT_FOUND)

        base = public_businesses().filter(country=country).select_related("country", "city", "category").prefetch_related("additional_categories")
        claimed = list(public_claimed_businesses(base))
        claimed_ids = {business.id for business in claimed}
        claimed_city_ids = {business.city_id for business in claimed}

        city_qs = City.objects.filter(PUBLIC_BUSINESS_RELATION_Q, country=country).annotate(
            business_count=Count("businesses", filter=PUBLIC_BUSINESS_RELATION_Q, distinct=True),
        ).filter(business_count__gt=0).select_related("country")
        cities = CitySerializer(city_qs, many=True, context={"request": request}).data
        cities.sort(key=lambda item: (
            0 if item["id"] in claimed_city_ids else 1,
            -int(item.get("business_count") or 0),
            (item.get("localized_name") or item.get("name") or "").casefold(),
        ))

        category_rows = list(public_categories().select_related("parent"))
        direct_counts = public_category_counts(country=country)
        categories_with_counts = []
        for row in category_rows:
            row.business_count = direct_counts.get(row.id, 0)
            if row.business_count > 0:
                categories_with_counts.append(row)
        categories_with_counts.sort(key=lambda row: (-int(row.business_count), row.name.casefold()))
        categories = CategorySerializer(categories_with_counts[:24], many=True, context={"request": request}).data

        ordinary = base.exclude(id__in=claimed_ids).order_by("-created_at", "name")[:8]
        language = str(request.query_params.get("lang") or "en").lower()
        return Response({
            "country": CountrySerializer(country, context={"request": request}).data,
            "cities": cities,
            "categories": categories,
            "claimed_businesses": BusinessSerializer(claimed[:8], many=True, context={"request": request}).data,
            "ordinary_businesses": BusinessSerializer(ordinary, many=True, context={"request": request}).data,
            "canonical_path": localized_country_path(country, language),
        })




class LatestPublishedMicrositesView(APIView):
    """Return a small newest-first feed of publicly published claimed microsites."""

    permission_classes = [AllowAny]

    def get(self, request, *args, **kwargs):
        limit = min(max(int(request.query_params.get("limit", 8)), 1), 12)
        businesses = list(public_claimed_businesses().select_related(
            "country", "city", "category"
        ).prefetch_related("additional_categories"))
        businesses = [business for business in businesses if public_claimed_presentation(business)]
        latest_claims = {
            row["listing_id"]: row["latest_verified_at"]
            for row in BusinessClaimRequest.objects.filter(
                listing_id__in=[business.id for business in businesses],
                status="verified",
                verified_at__isnull=False,
            ).values("listing_id").annotate(latest_verified_at=Max("verified_at"))
        }
        businesses.sort(key=lambda business: (
            -(latest_claims.get(business.id).timestamp() if latest_claims.get(business.id) else 0),
            business.name.casefold(),
            business.id,
        ))
        return Response({
            "results": BusinessSerializer(
                businesses[:limit], many=True, context={"request": request}
            ).data,
        })


class DebugListingsSampleView(APIView):
    """Debug endpoint - returns first 20 listings with all fields."""

    permission_classes = [IsAdminUser]
    
    def get(self, request):
        listings = public_businesses().select_related('country', 'city', 'category')[:20]
        serializer = BusinessSerializer(listings, many=True, context={"request": request})
        
        return Response({
            'count': listings.count(),
            'sample_data': serializer.data,
            'debug_info': {
                'total_listings': public_businesses().count(),
                'total_countries': Country.objects.count(), 
                'total_cities': City.objects.count(),
                'total_categories': Category.objects.count()
            }
        })


class FilteredCountryListView(APIView):
    """Get countries that have listings with business counts"""
    
    def get(self, request):
        from django.db.models import Count
        
        countries = countries_with_public_counts()
        return Response(CountryWithStatsSerializer(countries, many=True, context={"request": request}).data)


class FilteredCityListView(APIView):
    """Get cities that have listings, optionally filtered by country"""
    
    def get(self, request):
        country_param = request.GET.get('country', '').strip()
        country_obj = resolve_country_param(country_param) if country_param else None
        
        qs = City.objects.filter(PUBLIC_BUSINESS_RELATION_Q).annotate(
            business_count=Count('businesses', filter=PUBLIC_BUSINESS_RELATION_Q, distinct=True),
        ).select_related('country')
        
        if country_param:
            qs = qs.filter(country=country_obj) if country_obj else qs.none()
        
        cities = qs.distinct().order_by('name')
        serializer = CitySerializer(cities, many=True, context={"request": request})
        return Response(serializer.data)


class FilteredTownListView(APIView):
    """Get towns that have listings, filtered by country and optionally city"""
    
    def get(self, request):
        country_param = request.GET.get('country', '').strip()
        country_obj = resolve_country_param(country_param) if country_param else None
        city_param = request.GET.get('city', '').strip()

        towns = Town.objects.filter(
            PUBLIC_BUSINESS_RELATION_Q,
        ).annotate(
            business_count=Count('businesses', filter=PUBLIC_BUSINESS_RELATION_Q, distinct=True),
        ).filter(
            business_count__gt=0,
        ).select_related('city__country').distinct()

        if country_param:
            towns = towns.filter(city__country=country_obj) if country_obj else towns.none()
        if city_param:
            city_obj = resolve_city_param(city_param, country_obj)
            towns = towns.filter(city=city_obj) if city_obj else towns.none()

        return Response(TownSerializer(towns.order_by('city__name', 'name', 'id'), many=True, context={'request': request}).data)


class FilteredCategoryListView(APIView):
    """Get categories that have listings, optionally filtered by country"""
    
    def get(self, request):
        country_param = request.GET.get('country', '').strip()
        city_param = request.GET.get('city', '').strip()
        town_param = request.GET.get('town', '').strip()
        global_top = request.GET.get('global_top', '').strip().lower() in {'1', 'true', 'yes'}
        country = resolve_country_param(country_param) if country_param else None
        city = resolve_city_param(city_param, country) if city_param else None
        town = Town.objects.filter(slug__iexact=town_param).first() if town_param else None
        if country_param and country is None or city_param and city is None or town_param and town is None:
            categories_list = []
        else:
            categories_list = public_categories_with_counts(country=country, city=city, town=town)
            categories_list.sort(key=lambda category: (-category.business_count, category.name.casefold(), category.id))
            if global_top:
                categories_list = categories_list[:5]
        
        context = {"request": request}
        slug_counts = {}
        category_slugs = {}
        language = str(request.query_params.get("lang", "en")).lower()
        for category in categories_list:
            values = category.localized_slugs if isinstance(category.localized_slugs, dict) else {}
            slug = str(values.get(language) or category.slug)
            slug_counts[slug] = slug_counts.get(slug, 0) + 1
            category_slugs[category.id] = slug
        context["_directory_category_linkability"] = (category_slugs, slug_counts)
        serializer = CategorySerializer(categories_list, many=True, context=context)
        return Response(serializer.data)


class TopCitiesView(APIView):
    """Get top cities with most businesses, grouped by country"""
    
    def get(self, request):
        from django.db.models import Count
        
        limit_per_country = int(request.GET.get('limit_per_country', 3))
        max_countries = int(request.GET.get('max_countries', 50))  # Show all countries
        
        # Get top countries by business count
        top_countries = Country.objects.filter(
            PUBLIC_BUSINESS_RELATION_Q
        ).annotate(
            business_count=Count('businesses', filter=PUBLIC_BUSINESS_RELATION_Q, distinct=True)
        ).order_by('-business_count')[:max_countries]
        
        result = []
        
        for country in top_countries:
            # Get top cities for this country
            top_cities = City.objects.filter(
                PUBLIC_BUSINESS_RELATION_Q,
                country=country
            ).annotate(
                business_count=Count('businesses', filter=PUBLIC_BUSINESS_RELATION_Q, distinct=True)
            ).order_by('-business_count')[:limit_per_country]
            
            if top_cities.exists():
                country_data = {
                    'country': {
                        'id': country.id,
                        'name': country.name,
                        'slug': country.slug,
                        'business_count': country.business_count
                    },
                    'cities': []
                }
                
                for city in top_cities:
                    country_data['cities'].append({
                        'id': city.id,
                        'name': city.name,
                        'slug': city.slug,
                        'business_count': city.business_count
                    })
                
                result.append(country_data)
        
        return Response(result)


class TopCountriesWithCategoriesView(APIView):
    """
    Returns countries with their top categories (by business count)
    """
    def get(self, request):
        from django.db.models import Count
        
        # Get countries that have businesses
        countries_with_businesses = Country.objects.annotate(
            business_count=Count('businesses', filter=PUBLIC_BUSINESS_RELATION_Q, distinct=True)
        ).filter(business_count__gt=0).order_by('-business_count')
        
        max_countries = int(request.GET.get('max_countries', 50))
        countries_with_businesses = countries_with_businesses[:max_countries]
        
        result = []
        
        for country in countries_with_businesses:
            # Get top 4 categories for this country
            top_categories = (
                public_businesses()
                .filter(country=country, category__isnull=False, category__is_public=True)
                .values('category__name', 'category__slug')
                .annotate(business_count=Count('id', filter=Q(is_published=True)))
                .order_by('-business_count')[:4]
            )
            
            if top_categories:
                country_data = {
                    'country': {
                        'id': country.id,
                        'name': country.name,
                        'slug': country.slug,
                        'business_count': country.business_count
                    },
                    'categories': []
                }
                
                for category in top_categories:
                    country_data['categories'].append({
                        'name': category['category__name'],
                        'slug': category['category__slug'],
                        'business_count': category['business_count']
                    })
                
                result.append(country_data)
        
        return Response(result)


class FeaturedBusinessListView(APIView):
    """
    Return businesses based on tier visibility rules.
    
    Premium businesses get EU-wide visibility.
    Claimed businesses get regional visibility.
    Free businesses get local visibility only.
    
    Query parameters:
    - scope: 'eu', 'country', 'city', 'local' (default: 'local')
    - country: country slug for country/city scopes
    - city: city slug for city scope
    - tier: filter by tier ('free', 'claimed', 'premium')
    - limit: max results (default 10, max 50)
    """
    
    def get(self, request, *args, **kwargs):
        scope = request.query_params.get('scope', 'local')
        country_slug = request.query_params.get('country', '')
        city_slug = request.query_params.get('city', '')
        tier_filter = request.query_params.get('tier', '')
        
        try:
            limit = min(int(request.query_params.get('limit', 10)), 50)
        except ValueError:
            limit = 10
            
        qs = public_businesses().select_related('country', 'city', 'town', 'category')
        
        if scope == 'eu':
            # EU-wide: premium listings with EU-wide visibility only
            qs = qs.filter(tier="premium", visibility_scope="eu")
        elif scope == 'country':
            # Country-wide: expose every tier, with premium/claimed ranking below.
            country_param = (country_slug or "").strip()
            if not country_param:
                return Response({'error': 'country parameter is required'}, status=400)
            try:
                country = Country.objects.get(
                    Q(slug__iexact=country_param)
                    | Q(code__iexact=country_param)
                    | Q(name__iexact=country_param)
                )
                # Location scopes expose every listing tier. Premium and claimed
                # listings are ranked first below, but free listings remain discoverable.
                qs = qs.filter(country=country)
            except Country.DoesNotExist:
                return Response({'error': 'Country not found'}, status=404)
        elif scope == 'city' and city_slug:
            # City-wide: expose every tier, with premium/claimed ranking below.
            try:
                city = City.objects.get(slug=city_slug)
                qs = qs.filter(city=city)
            except City.DoesNotExist:
                return Response({'error': 'City not found'}, status=404)
        else:
            # Local/default: All tiers
            pass
            
        # Apply tier filter if specified
        if tier_filter in ['free', 'claimed', 'premium']:
            qs = qs.filter(tier=tier_filter)
            
        # Order by tier priority (premium first, then claimed, then free)
        # Then by created_at for consistency
        tier_priority = Case(
            When(tier="premium", then=0),
            When(tier="claimed", then=1),
            When(tier="free", then=2),
            default=3,
            output_field=IntegerField(),
        )
        businesses = qs.order_by(tier_priority, "created_at", "name")[:limit]
        
        serializer = BusinessSerializer(businesses, many=True, context={'request': request})
        
        return Response({
            'scope': scope,
            'count': len(businesses),
            'results': serializer.data
        })






