from transactional_emails.service import email_content
from datetime import timedelta
from copy import deepcopy
import json
import logging
import re
import unicodedata
import uuid
from time import perf_counter
from listings.verification_funnel import ClaimCreationAccountThrottle, ClaimCreationIPThrottle, event, registration_lock, serialized_registration, submission_started, VerificationResendThrottle
from urllib.parse import urlparse

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.db import DatabaseError, IntegrityError, transaction, connection
from django.db.models import Q, F
from listings.email_delivery import EmailCooldown, email_url, notify_after_commit, send_mail
from django.core.files.storage import default_storage
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.cache import never_cache
from listings.media_urls import browser_media_url, normalize_browser_media
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.utils.text import slugify
from django.utils.decorators import method_decorator
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.parsers import JSONParser, MultiPartParser, FormParser
from rest_framework.response import Response
from rest_framework.views import APIView
from PIL import Image

from listings.models import AccountCancellationAudit, AccountVerificationToken, Business, BusinessApprovalAudit, BusinessClaimRequest, BusinessPhysicalLocation, BusinessPublicationSettings, BusinessServiceArea, BusinessSubmissionReview, Category, CategorySuggestion, City, Country, PasswordResetToken, StaffMFAState
from listings.category_assignments import resolve_additional_categories, set_additional_categories
from listings.claim_flow import claimed_listing_container, normalize_claimed_draft, promote_verified_claim_draft, public_claimed_presentation, save_claimed_draft, send_claim_received_notification
from listings.category_suggestions import create_canonical_category, ensure_category_suggestion, resolve_category_term, resolve_pending_category_suggestions
from listings.services.ai_suggestions import SUPPORTED_LANGUAGES, build_suggestion_context, generate_field_suggestion, generate_website_presentation, normalize_language, suggestions_are_available
from listings.services.generated_website_templates import DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID, normalize_generated_website_template_id
from listings.services.template_recommendations import recommended_template_family
from listings.account_limits import BUSINESS_LIMIT_ERROR, business_limit_status
from listings.operations_notifications import queue_operations_notification
from listings.microsite_defaults import platform_page_order

from .serializers import BusinessSerializer, CitySerializer


logger = logging.getLogger(__name__)


def _staff_mfa_login_payload(user):
    if not (user and user.is_authenticated and (user.is_staff or user.is_superuser)):
        return {"staff_mfa_required": False, "staff_mfa_enrollment_required": False}
    try:
        state = StaffMFAState.objects.filter(user_id=user.pk).first()
    except DatabaseError:
        if settings.STAFF_MFA_ENFORCEMENT_ENABLED:
            raise
        # Older installations may not have applied the opt-in MFA schema yet;
        # keep existing staff login behavior unchanged while enforcement is off.
        state = None
    enabled = bool(state and state.enabled)
    return {
        "staff_mfa_required": bool(settings.STAFF_MFA_ENFORCEMENT_ENABLED),
        "staff_mfa_enrollment_required": not enabled,
        "staff_mfa_enabled": enabled,
    }


EDITABLE_FIELDS = {
    "name", "business_type", "phone", "description", "owner_name", "email",
    "website", "logo_url", "image_url", "region", "address", "address_line1", "postal_code",
}

WEBSITE_APPEARANCE_SECTIONS = {"hero", "about", "services", "gallery", "why_choose", "opening_hours", "faq", "cta", "contact", "location"}


def _validate_claim_image(upload, *, max_bytes):
    from listings.services.website_media import validate_website_image
    return validate_website_image(upload, max_bytes=max_bytes)


def _sanitize_website_appearance(value):
    if not isinstance(value, dict):
        return {}

    def clean_group(group, allowed):
        if not isinstance(group, dict):
            return {}
        cleaned = {}
        for key, raw in group.items():
            if key not in allowed or not isinstance(raw, dict):
                continue
            item = {}
            color = raw.get("color")
            image = str(raw.get("image") or "").strip()
            if isinstance(color, str) and re.fullmatch(r"#[0-9a-fA-F]{6}", color):
                item["color"] = color.lower()
            if image and len(image) <= 2000 and not any(char in image for char in ('"', "'", "<", ">", "\r", "\n")):
                item["image"] = image
            if item:
                cleaned[key] = item
        return cleaned

    homepage = clean_group(value.get("homepage"), WEBSITE_APPEARANCE_SECTIONS)
    inner_page = clean_group(value.get("inner_page"), {"hero", "body"})
    return {key: group for key, group in (("homepage", homepage), ("inner_page", inner_page)) if group}


def _normalized_business_name(value):
    return re.sub(r"[^a-z0-9]+", " ", str(value or "").casefold()).strip()


def _normalized_city_name(value):
    value = unicodedata.normalize("NFKC", str(value or ""))
    return re.sub(r"\s+", " ", value).strip().casefold()


def _resolve_or_create_city(*, country, name):
    """Resolve a city within its selected country, creating it when absent."""
    normalized = _normalized_city_name(name)
    if not normalized:
        return None
    locked_country = Country.objects.select_for_update().get(pk=country.pk)
    for city in City.objects.select_for_update().filter(country=locked_country):
        if _normalized_city_name(city.name) == normalized:
            return city
    clean_name = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", str(name))).strip()
    try:
        # A country row lock does not serialize this check-and-insert on SQLite.
        # Use a savepoint so a concurrent unique-key winner can be queried below
        # even when this helper is called inside a larger transaction.
        with transaction.atomic():
            return City.objects.create(country=locked_country, name=clean_name)
    except IntegrityError:
        for city in City.objects.filter(country_id=locked_country.pk):
            if _normalized_city_name(city.name) == normalized:
                return city
        raise


def _website_domain(value):
    raw = str(value or "").strip()
    if not raw:
        return ""
    parsed = urlparse(raw if "://" in raw else f"https://{raw}")
    return (parsed.hostname or "").casefold().removeprefix("www.")


def _normalize_website(value):
    """Accept ordinary domain input while storing a canonical web URL."""
    raw = str(value or "").strip()
    if not raw:
        return ""
    if any(character.isspace() for character in raw):
        return None
    candidate = raw if re.match(r"^https?://", raw, flags=re.IGNORECASE) else f"https://{raw}"
    parsed = urlparse(candidate)
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
        return None
    return candidate
VISIBILITY_FIELDS = {"owner_name", "city", "region", "country", "phone", "email", "website", "address", "whatsapp", "languages", "description", "business_type"}
ACCENT_COLORS = {"#2563EB", "#16A34A", "#0F766E", "#7C3AED", "#EA580C", "#DC2626", "#0F172A", "#64748B"}
WEBSITE_PALETTES = [
    ("#2563eb", "#0f172a"), ("#0f766e", "#102a2a"), ("#b45309", "#2a1a0f"),
    ("#be123c", "#2a1018"), ("#7c3aed", "#1e1633"), ("#15803d", "#102719"),
    ("#c2410c", "#29150d"), ("#334155", "#111827"),
]
# New customer drafts must always start on a certified launch renderer.
# editorial-v1 remains accepted below for older/internal drafts.
DEFAULT_WEBSITE_TEMPLATE = DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID
WEBSITE_CONTACT_FIELDS = ("phone", "whatsapp", "email", "website")
WEBSITE_CONTACT_VISIBILITY_FIELDS = (*WEBSITE_CONTACT_FIELDS, "address")
WEBSITE_REVIEW_SECTIONS = ("hero", "about", "services", "contact")
WEBSITE_GENERATED_PAGE_IDS = ("about", "services", "menu", "gallery", "projects", "faq", "contact")


def _safe_accent(value):
    value = str(value or "").upper()
    return value if value in ACCENT_COLORS else None


def _verification_url(token):
    return email_url(f"/en/verify-account?token={token}")


def _send_account_verification(user, claim=None):
    with transaction.atomic():
        user = get_user_model().objects.select_for_update().get(pk=user.pk)
        if _verified_account(user) and not (claim and claim.status == "pending"):
            return None
        pending_tokens = AccountVerificationToken.objects.filter(user=user, used_at__isnull=True)
        now = timezone.now()
        if pending_tokens.filter(created_at__gt=now - timedelta(seconds=60), expires_at__gt=now).exists():
            recent = pending_tokens.filter(created_at__gt=now - timedelta(seconds=60), expires_at__gt=now).first()
            if claim and recent.claim_id is None:
                recent.claim = claim
                recent.save(update_fields=["claim"])
                return recent
            raise EmailCooldown()
        # Expiration is not proof of verification. Only consuming a link sets used_at.
        # Keep previously issued links usable: late-arriving mail must recover
        # the same pending registration, never create another registration.
        token = AccountVerificationToken.objects.create(user=user, claim=claim, expires_at=now + timedelta(hours=24), delivery_requested_at=now)
        event("email_requested", user_id=user.pk, verification_id=token.pk)
        submitted_at = submission_started.get()
        def deliver():
            started = perf_counter()
            try:
                subject, body = email_content('account_verification', {'first_name': user.first_name, 'verification_url': _verification_url(token.token)})
                send_mail(subject, body, settings.ACCOUNT_FROM_EMAIL, [user.email], fail_silently=False)
                token.provider_accepted_at = timezone.now()
                token.save(update_fields=["provider_accepted_at"])
                event("provider_accepted", user_id=user.pk, verification_id=token.pk,
                      submission_to_accepted_ms=round((perf_counter()-submitted_at)*1000) if submitted_at else "resend",
                      api_ms=round((perf_counter()-started)*1000),
                      requested_to_accepted_ms=round((token.provider_accepted_at-now).total_seconds()*1000))
            except Exception as exc:
                token.delivery_error_type = type(exc).__name__
                token.save(update_fields=["delivery_error_type"])
                event("provider_failed", verification_id=token.pk, error_type=type(exc).__name__)
        transaction.on_commit(deliver)
        return token


def _verified_account(user):
    if not user or not user.is_active:
        return False
    if BusinessClaimRequest.objects.filter(email__iexact=user.email, status="verified").exists():
        return True
    # Verification is monotonic.  Once any account-verification token has
    # been consumed, a later stale/pending token must not make the account
    # unverified again.  This also prevents resend/create flows from issuing
    # more pending tokens for an already verified account.
    return AccountVerificationToken.objects.filter(user=user, used_at__isnull=False).exists()


def _send_password_reset(user):
    with transaction.atomic():
        user = get_user_model().objects.select_for_update().get(pk=user.pk)
        now = timezone.now()
        pending = PasswordResetToken.objects.filter(user=user, used_at__isnull=True)
        if pending.filter(created_at__gt=now - timedelta(seconds=60), expires_at__gt=now).exists():
            raise EmailCooldown()
        pending.update(expires_at=now)
        token = PasswordResetToken.objects.create(user=user, expires_at=now + timedelta(hours=1))
        subject, body = email_content('password_reset', {'first_name': user.first_name, 'reset_url': email_url(f'/en/reset-password?token={token.token}')})
        send_mail(
            subject,
            body,
            settings.ACCOUNT_FROM_EMAIL,
            [user.email],
            fail_silently=False,
        )
        return token


def _verify_claim_for_user(claim, user):
    if not claim or not user or not user.is_active or claim.email.lower() != user.email.lower():
        return False
    if claim.owner_id and claim.owner_id != user.pk:
        return False
    # Account locks serialize links for one owner; the listing lock also
    # serializes competing claimants for the same imported listing.
    if claim.listing_id:
        Business.objects.select_for_update().get(pk=claim.listing_id)
        if BusinessClaimRequest.objects.filter(listing_id=claim.listing_id, status="verified").exclude(pk=claim.pk).exists():
            return False
    claim.refresh_from_db()
    was_verified = claim.status == "verified"
    claim.owner = user
    claim.status = "verified"
    claim.verified_at = timezone.now()
    claim.save(update_fields=["owner", "status", "verified_at"])
    promote_verified_claim_draft(claim)
    if claim.listing_id and claim.listing.source == "owner_created":
        suggestion = str((claim.listing.onboarding_source_data or {}).get("category_suggestion") or "").strip()
        if suggestion:
            ensure_category_suggestion(proposed_name=suggestion, listing=claim.listing, user=user, email=claim.email)
    if not was_verified:
        _publish_verified_owner_created_claim(claim)
        notify_after_commit(send_claim_received_notification, claim)
    return True


def _publish_verified_owner_created_claim(claim):
    """Publish an owner-created listing on initial verification."""
    business = getattr(claim, "listing", None)
    if not business or business.source != "owner_created":
        return False
    if BusinessSubmissionReview.objects.filter(claim_id=claim.pk).exists():
        from listings.business_approvals import submission_publication_block_reason

        if submission_publication_block_reason(claim):
            return False
    if CategorySuggestion.objects.filter(listing=business, status="pending").exists():
        return False

    if business.is_published:
        if business.tier != "claimed":
            business.tier = "claimed"
            business.save(update_fields=["tier"])
        return False

    business.tier = "claimed"
    business.is_published = True
    business.save(update_fields=["tier", "is_published"])
    event("listing_published", business_id=business.pk, claim_id=claim.pk)
    return True


def _authenticate_local_debug_onboarding(request, user, claim):
    """Complete a local-only onboarding continuation without email delivery.

    This is deliberately guarded by Django's server-side DEBUG setting.  It
    consumes any pending token for this claim, marks the claim verified through
    the normal lifecycle helper, and creates the same authenticated session the
    real verification endpoint would create.  It is never reachable in a
    production settings process.
    """
    if not settings.DEBUG:
        return False
    was_private = bool(claim and claim.listing and not claim.listing.is_published and claim.listing.source == "owner_created")
    _verify_claim_for_user(claim, user)
    if was_private and claim.listing.is_published:
        notify_after_commit(send_claim_received_notification, claim)
    AccountVerificationToken.objects.filter(user=user, claim=claim, used_at__isnull=True).update(used_at=timezone.now())
    login(request, user)
    return True


def _verified_business(request, business_id):
    return get_object_or_404(verified_owned_businesses(request.user), pk=business_id)


def _claimed_business_for_private_editing(request, business_id):
    """Shared business drafts and translations are available after verification only."""
    return get_object_or_404(verified_owned_businesses(request.user), pk=business_id)


def _website_slug_is_used(slug, exclude_business_id=None):
    businesses = Business.objects.exclude(pk=exclude_business_id) if exclude_business_id else Business.objects.all()
    for sidebar in businesses.values_list("premium_sidebar", flat=True).iterator():
        website = sidebar.get("_website") if isinstance(sidebar, dict) else None
        if isinstance(website, dict) and website.get("website_slug") == slug:
            return True
    return False


def _ensure_website_slug(business, draft):
    current = str(draft.get("website_slug") or "").strip()
    if current and not _website_slug_is_used(current, business.id):
        draft["website_slug"] = current
        return draft
    title_slug = slugify(str(draft.get("page_title") or business.name).strip())
    target_slug = slugify(str(draft.get("target_location") or draft.get("target_city") or "").strip())
    base = title_slug or target_slug or f"business-{business.id}-website"
    if target_slug and target_slug not in base.split("-"):
        base = f"{base}-{target_slug}"
    candidate = base
    suffix = 2
    while _website_slug_is_used(candidate, business.id):
        candidate = f"{base}-{suffix}"
        suffix += 1
    draft["website_slug"] = candidate
    return draft


def _website_content_from_draft(business, draft):
    sections = draft.get("sections", {}) if isinstance(draft.get("sections"), dict) else {}
    hero = sections.get("hero", {}) if isinstance(sections.get("hero"), dict) else {}
    about = sections.get("about", {}) if isinstance(sections.get("about"), dict) else {}
    services = sections.get("services", {}) if isinstance(sections.get("services"), dict) else {}
    gallery = sections.get("gallery", {}) if isinstance(sections.get("gallery"), dict) else {}
    location = sections.get("contact", {}) if isinstance(sections.get("contact"), dict) else {}
    contact = draft.get("contact", {}) if isinstance(draft.get("contact"), dict) else {}
    visibility = contact.get("visibility", {}) if isinstance(contact.get("visibility"), dict) else {}
    claimed = claimed_listing_container(business)
    claimed_draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else {}
    return {
        "tagline": str(hero.get("tagline") or ""),
        "description": str(about.get("text") or ""),
        "about_intro": str(about.get("intro") or ""),
        "about_features": about.get("features") if isinstance(about.get("features"), list) else [],
        "about_cta_label": str(about.get("cta_label") or ""),
        "logo": _website_logo_from_business(business),
        "hero_image": str(hero.get("image") or ""),
        "category": business.category.name if business.category_id else "",
        "category_id": business.category_id,
        "category_slug": business.category.slug if business.category_id else "",
        "additional_categories": [item.name for item in business.additional_categories.all()],
        "additional_category_ids": list(business.additional_categories.values_list("id", flat=True)),
        "business_type": str(draft.get("business_type") or claimed_draft.get("business_type") or getattr(business, "business_type", "") or "").strip(),
        "services": services.get("items") if isinstance(services.get("items"), list) else [],
        "contact": {
            key: str((contact.get(key) if visibility.get(key, True) else "") or (location.get(key) if visibility.get("address", True) else "") or "")
            for key in (*WEBSITE_CONTACT_FIELDS, "address", "city", "region", "country", "eyebrow", "title", "message", "location_label", "location_title", "location_intro")
        },
        "gallery": gallery.get("items") if isinstance(gallery.get("items"), list) else [],
        "opening_hours": (sections.get("opening_hours", {}) or {}).get("items", []) if isinstance(sections.get("opening_hours"), dict) else [],
    }


def _normalize_website_contact(draft):
    """Move legacy section contact values into one reusable website contact object."""
    sections = dict(draft.get("sections", {})) if isinstance(draft.get("sections"), dict) else {}
    legacy = sections.get("contact", {}) if isinstance(sections.get("contact"), dict) else {}
    contact = dict(draft.get("contact", {})) if isinstance(draft.get("contact"), dict) else {}
    for field in (*WEBSITE_CONTACT_FIELDS, "eyebrow", "title", "message"):
        if not str(contact.get(field) or "").strip() and legacy.get(field) is not None:
            contact[field] = legacy.get(field)
    visibility = dict(contact.get("visibility", {})) if isinstance(contact.get("visibility"), dict) else {}
    legacy_visibility = legacy.get("visibility", {}) if isinstance(legacy.get("visibility"), dict) else {}
    for field in WEBSITE_CONTACT_VISIBILITY_FIELDS:
        if field not in visibility:
            visibility[field] = bool(legacy_visibility.get(field, True))
    contact["visibility"] = visibility
    draft["contact"] = contact
    sections["contact"] = {
        key: value for key, value in legacy.items()
        if key not in (*WEBSITE_CONTACT_FIELDS, "eyebrow", "title", "message", "visibility")
    }
    draft["sections"] = sections
    return draft


def _normalize_website_trial(draft):
    trial = draft.get("trial") if isinstance(draft.get("trial"), dict) else {}
    started_at = parse_datetime(str(trial.get("started_at"))) if trial.get("started_at") else None
    ends_at = parse_datetime(str(trial.get("ends_at"))) if trial.get("ends_at") else None
    if started_at and timezone.is_naive(started_at):
        started_at = timezone.make_aware(started_at)
    if ends_at and timezone.is_naive(ends_at):
        ends_at = timezone.make_aware(ends_at)
    if started_at and ends_at and timezone.now() >= ends_at and trial.get("status") in {"trial", "active"}:
        draft["trial"] = {**trial, "status": "expired"}
    return draft


def _website_attribution_eligible(_business):
    """Return the server-controlled entitlement for hiding site attribution.

    The billing model does not yet expose a first successful paid-month signal.
    Keep the test hook explicit and backend-only until that signal exists.
    """
    return bool(getattr(settings, "GENERATED_WEBSITE_ATTRIBUTION_TEST_ELIGIBLE", False))


def _website_has_paid_entitlement(draft):
    """Read the server-issued paid entitlement used for publication.

    Preview creation and editing are free.  This value is intentionally not
    writable through the website draft PATCH endpoint; a future payment
    integration must issue it from a verified provider event.
    """
    billing = draft.get("billing") if isinstance(draft, dict) else None
    entitlement = billing.get("paid_entitlement") if isinstance(billing, dict) else None
    return bool(
        isinstance(entitlement, dict)
        and entitlement.get("status") == "active"
        and str(entitlement.get("provider") or "").strip()
        and str(entitlement.get("reference") or "").strip()
    )


def _website_logo_from_business(business):
    """Resolve the inherited identity logo without overwriting website edits."""
    claimed = claimed_listing_container(business)
    for presentation_key in ("draft", "published"):
        presentation = claimed.get(presentation_key)
        if isinstance(presentation, dict) and str(presentation.get("logo_url") or "").strip():
            return _browser_asset_url(presentation["logo_url"])
    if business.logo_file:
        return _browser_asset_url(business.logo_file.url)
    return _browser_asset_url(business.logo_url)


def _postcard_identity(business):
    claimed = claimed_listing_container(business)
    presentations = [item for item in (claimed.get("draft"), claimed.get("published")) if isinstance(item, dict)]
    accent = next((str(item.get("accent_color") or "").strip().lower() for item in presentations if item.get("accent_color")), str(business.accent_color or "").strip().lower())
    overlay = next((str(item.get("overlay_color") or "").strip().lower() for item in presentations if item.get("overlay_color")), "")
    background = next((_browser_asset_url(item.get("background_image")) for item in presentations if item.get("background_image")), "")
    image = next((_browser_asset_url(item.get("image_url")) for item in presentations if item.get("image_url")), "")
    return {
        "logo": _website_logo_from_business(business),
        "accent": accent if re.fullmatch(r"#[0-9a-f]{6}", accent) else "",
        "overlay": overlay if re.fullmatch(r"#[0-9a-f]{6}", overlay) else "",
        "background": background or image or _browser_asset_url(business.image_url),
    }


def _browser_asset_url(value):
    return browser_media_url(value)


def _website_opening_hours_from_business(business):
    """Read existing structured hours, or conservatively parse legacy stored lines."""
    sidebar = business.premium_sidebar if isinstance(business.premium_sidebar, dict) else {}
    raw = sidebar.get("opening_hours")
    if raw is None and isinstance(sidebar.get("_dashboard"), dict):
        raw = sidebar["_dashboard"].get("opening_hours")
    if isinstance(raw, list):
        return [item for item in raw if isinstance(item, dict) and item.get("day") is not None and str(item["day"]).strip()]
    if isinstance(raw, dict):
        return [{"day": str(day), "hours": str(value or "")} for day, value in raw.items() if str(day).strip()]
    if not isinstance(raw, str):
        return []
    items = []
    for line in raw.splitlines():
        if ":" not in line:
            continue
        day, hours = line.split(":", 1)
        if day.strip():
            items.append({"day": day.strip(), "hours": hours.strip()})
    return items


def _website_language_config(draft):
    raw = draft.get("language_config") if isinstance(draft.get("language_config"), dict) else {}
    primary = normalize_language(raw.get("primary") or "en")
    max_count = 4 if raw.get("max_count") == 4 else 1
    additional = []
    for value in raw.get("additional", []) if isinstance(raw.get("additional"), list) else []:
        language = normalize_language(value)
        if language in SUPPORTED_LANGUAGES and language != primary and language not in additional and len(additional) < 3:
            additional.append(language)
    return {"primary": primary, "additional": additional if max_count == 4 else [], "max_count": max_count}


def _website_legacy_localized_content(draft):
    sections = draft.get("sections", {}) if isinstance(draft.get("sections"), dict) else {}
    hero = sections.get("hero", {}) if isinstance(sections.get("hero"), dict) else {}
    about = sections.get("about", {}) if isinstance(sections.get("about"), dict) else {}
    services = sections.get("services", {}) if isinstance(sections.get("services"), dict) else {}
    why_choose = sections.get("why_choose", {}) if isinstance(sections.get("why_choose"), dict) else {}
    gallery = sections.get("gallery", {}) if isinstance(sections.get("gallery"), dict) else {}
    opening_hours = sections.get("opening_hours", {}) if isinstance(sections.get("opening_hours"), dict) else {}
    faq = sections.get("faq", {}) if isinstance(sections.get("faq"), dict) else {}
    contact = draft.get("contact", {}) if isinstance(draft.get("contact"), dict) else {}
    return {
        "page_title": str(draft.get("page_title") or ""),
        "sections": {
            "hero": {key: str(hero.get(key) or "") for key in ("title", "tagline", "cta_label", "secondary_cta_label")},
            "about": {key: str(about.get(key) or "") for key in ("eyebrow", "title", "intro", "text")},
            "services": {"eyebrow": str(services.get("eyebrow") or ""), "title": str(services.get("title") or ""), "intro": str(services.get("intro") or ""), "highlights": [str(item).strip() for item in services.get("highlights", []) if str(item).strip()][:6], "items": [{"name": str(item if isinstance(item, str) else item.get("name") or ""), "description": "" if isinstance(item, str) else str(item.get("description") or "")} for item in services.get("items", []) if isinstance(item, (str, dict))]},
            "why_choose": {"title": str(why_choose.get("title") or ""), "text": str(why_choose.get("text") or "")},
            "gallery": {"title": str(gallery.get("title") or "")},
            "opening_hours": {"title": str(opening_hours.get("title") or "")},
            "faq": {"title": str(faq.get("title") or ""), "items": [{"question": str(item.get("question") or ""), "answer": str(item.get("answer") or "")} for item in faq.get("items", []) if isinstance(item, dict)]},
        },
        "contact": {key: str(contact.get(key) or "") for key in ("eyebrow", "title", "message")},
    }


def _website_localized_content(draft):
    config = _website_language_config(draft)
    legacy = _website_legacy_localized_content(draft)
    stored = draft.get("localized") if isinstance(draft.get("localized"), dict) else {}
    primary_value = stored.get(config["primary"]) if isinstance(stored.get(config["primary"]), dict) else {}
    primary = {**legacy, **primary_value}
    for key in ("sections", "contact"):
        if isinstance(primary_value.get(key), dict):
            primary[key] = {**legacy.get(key, {}), **primary_value[key]}
    localized = {config["primary"]: primary}
    for language in config["additional"]:
        localized[language] = stored.get(language) if isinstance(stored.get(language), dict) else {}
    return localized


def _website_source_language(business, claimed_draft=None):
    """Choose the initial website content language from explicit listing data."""
    website = (business.premium_sidebar or {}).get("_website", {})
    claimed_draft = claimed_draft if isinstance(claimed_draft, dict) else {}
    for value in (
        website.get("source_content_language"),
        website.get("content_language"),
        claimed_draft.get("source_content_language"),
        claimed_draft.get("content_language"),
    ):
        raw_language = str(value or "").strip().lower().split("-")[0]
        if raw_language in SUPPORTED_LANGUAGES:
            return raw_language

    text = " ".join(str(claimed_draft.get(field) or "") for field in (
        "section_1_title", "description", "section_2_title", "description_2",
        "section_3_title", "description_3", "business_type",
    )).casefold()
    markers = {
        "pt": (" café ", " português", " portuguesa", " porquê ", " servimos ", " uma ", " para ", " é "),
        "nl": (" het ", " een ", " voor ", " van ", " nederlands", " waarom "),
        "fr": (" le ", " une ", " pour ", " français", " pourquoi "),
        "de": (" der ", " eine ", " für ", " deutsch", " warum "),
        "es": (" el ", " una ", " para ", " español", " por qué "),
    }
    scores = {language: sum(text.count(marker) for marker in values) for language, values in markers.items()}
    best_language = max(scores, key=scores.get)
    return best_language if scores[best_language] > 0 else "en"


def _normalize_website_languages(draft):
    draft["language_config"] = _website_language_config(draft)
    draft["localized"] = _website_localized_content(draft)
    return draft


def _normalize_website_review(draft):
    raw = draft.get("review") if isinstance(draft.get("review"), dict) else {}
    required = [section for section in raw.get("required_sections", WEBSITE_REVIEW_SECTIONS) if section in WEBSITE_REVIEW_SECTIONS]
    required = list(dict.fromkeys(required)) or list(WEBSITE_REVIEW_SECTIONS)
    confirmed = [section for section in raw.get("confirmed_sections", []) if section in required]
    draft["review"] = {
        "required_sections": required,
        "confirmed_sections": list(dict.fromkeys(confirmed)),
        "homepage_confirmed": bool(raw.get("homepage_confirmed", False)) and set(required).issubset(confirmed),
        "confirmed_languages": raw.get("confirmed_languages", {}) if isinstance(raw.get("confirmed_languages"), dict) else {},
        "pages_started": bool(raw.get("pages_started", False)) and bool(raw.get("homepage_confirmed", False)) and set(required).issubset(confirmed),
    }
    return draft


def _reset_website_review(draft, sections=None):
    review = dict(draft.get("review", {})) if isinstance(draft.get("review"), dict) else {}
    required = review.get("required_sections", list(WEBSITE_REVIEW_SECTIONS))
    reset = set(sections or required)
    review["confirmed_sections"] = [section for section in review.get("confirmed_sections", []) if section not in reset]
    review["homepage_confirmed"] = False
    review["pages_started"] = False
    draft["review"] = review
    return draft


def _website_draft(business):
    stored = (business.premium_sidebar or {}).get("_website")
    if stored:
        original = dict(stored)
        draft = dict(stored)
        # Migrate the earlier local implementation, which used the editable
        # draft itself as the published record, into the snapshot shape.
        if draft.get("status") == "published" and not isinstance(draft.get("published_snapshot"), dict):
            legacy_snapshot = deepcopy(draft)
            draft["published_snapshot"] = legacy_snapshot
            draft["status"] = "trial"
            draft["published_at"] = legacy_snapshot.get("published_at")
        draft = _normalize_website_trial(draft)
        draft = _normalize_website_contact(draft)
        draft = _normalize_website_languages(draft)
        draft = _normalize_website_review(draft)
        sections = dict(draft.get("sections", {}))
        sections.setdefault("why_choose", {"enabled": False, "title": "Why choose us", "text": ""})
        sections.setdefault("opening_hours", {"enabled": False, "title": "Opening Hours", "items": _website_opening_hours_from_business(business)})
        sections.setdefault("faq", {"enabled": False, "title": "Frequently Asked Questions", "items": []})
        sections.setdefault("gallery", {"enabled": False, "items": []})
        draft["sections"] = sections
        hero = dict(sections.get("hero", {}))
        identity = _postcard_identity(business)
        theme = dict(draft.get("theme", {})) if isinstance(draft.get("theme"), dict) else {}
        default_primary, default_dark = WEBSITE_PALETTES[business.id % len(WEBSITE_PALETTES)]
        if (not str(theme.get("primary") or "").strip() or str(theme.get("primary")).lower() == default_primary) and identity["accent"]:
            theme["primary"] = identity["accent"]
        if (not str(theme.get("dark") or "").strip() or str(theme.get("dark")).lower() == default_dark) and identity["overlay"]:
            theme["dark"] = identity["overlay"]
        if theme != draft.get("theme"):
            draft["theme"] = theme
        if (not str(hero.get("image") or "").strip() or str(hero.get("image")) == business.image_url) and identity["background"]:
            hero["image"] = identity["background"]
            sections["hero"] = hero
            draft["sections"] = sections
        draft = _normalize_website_languages(draft)
        draft.setdefault("page_title", hero.get("title") or business.name)
        draft.setdefault("template_id", DEFAULT_WEBSITE_TEMPLATE)
        draft.setdefault("template_variant", "variant-1")
        dashboard = (business.premium_sidebar or {}).get("_dashboard", {})
        draft.setdefault("social_links", dashboard.get("social_links", {}) if isinstance(dashboard.get("social_links"), dict) else {})
        draft.setdefault("location", {"address": ", ".join(value for value in (business.address_line1 or business.address, business.postal_code, business.city.name if business.city else "", dashboard.get("region", ""), business.country.name if business.country else "") if value), "latitude": business.latitude, "longitude": business.longitude, "map_enabled": True, "directions_enabled": True})
        draft.setdefault("contact_form", {"enabled": True, "recipient_email": business.business_contact_email or ""})
        hero.setdefault("slides", [{"enabled": True, "title": hero.get("title") or business.name, "tagline": hero.get("tagline") or "", "cta_label": hero.get("cta_label") or "Get in touch", "order": 0}])
        sections["hero"] = hero
        draft["sections"] = sections
        draft.setdefault("effects", {"reveal": False, "background_parallax": False})
        content = draft.get("content") if isinstance(draft.get("content"), dict) else _website_content_from_draft(business, draft)
        if not str(content.get("logo") or "").strip():
            content["logo"] = _website_logo_from_business(business)
        draft["content"] = content
        draft = _ensure_website_slug(business, draft)
        draft.setdefault("target_location", "")
        draft.setdefault("target_city", "")
        draft.setdefault("target_region", "")
        draft.setdefault("target_country", "")
        draft.setdefault("service_area", "")
        settings_section = draft.get("settings") if isinstance(draft.get("settings"), dict) else {}
        settings_section.setdefault("attribution_visible", True)
        draft["settings"] = settings_section
        if draft != original:
            _save_website(business, draft)
        return draft
    identity = _postcard_identity(business)
    claimed = claimed_listing_container(business)
    claimed_draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else {}
    default_primary, default_dark = WEBSITE_PALETTES[business.id % len(WEBSITE_PALETTES)]
    primary = identity["accent"] or default_primary
    dark = identity["overlay"] or default_dark
    dashboard = (business.premium_sidebar or {}).get("_dashboard", {})
    services = dashboard.get("services", [])
    if not isinstance(services, list):
        services = []
    gallery_values = claimed_draft.get("gallery_images") if isinstance(claimed_draft.get("gallery_images"), list) else []
    if not gallery_values:
        gallery_values = [business.image_url] + (business.premium_images if isinstance(business.premium_images, list) else [])
    gallery = list(dict.fromkeys(str(image).strip() for image in gallery_values if str(image).strip()))
    city_name = business.city.name if business.city else ""
    country_name = business.country.name if business.country else ""
    category_name = business.category.name if business.category_id else ""
    category_lower = category_name.lower()
    offering_label = "Products" if any(word in category_lower for word in ("shop", "store", "retail", "boutique")) else "Services"
    location_phrase = ", ".join(value for value in (city_name, country_name) if value)
    safe_intro = f"Learn more about {business.name}{f' in {location_phrase}' if location_phrase else ''}."
    source = lambda field, fallback="": str(claimed_draft.get(field, fallback) or "").strip()
    starter_description = source("description", business.description) or safe_intro
    section_2_text = source("description_2", getattr(business, "description_2", ""))
    section_3_text = source("description_3", getattr(business, "description_3", ""))
    claimed_section_1_title = source("section_1_title", getattr(business, "section_1_title", "")) or "About the business"
    claimed_section_2_title = source("section_2_title", getattr(business, "section_2_title", "")) or "What we offer"
    claimed_section_3_title = source("section_3_title", getattr(business, "section_3_title", "")) or "Why choose us"
    source_business_type = source("business_type", dashboard.get("business_type", ""))
    source_phone = source("phone", business.phone)
    source_whatsapp = source("whatsapp_number", business.whatsapp_number)
    source_email = source("contact_email", business.business_contact_email)
    source_website = source("website", business.website)
    source_address = source("address_line1", source("address", business.address_line1 or business.address))
    source_postal_code = source("postal_code", business.postal_code)
    source_region = source("region", dashboard.get("region", ""))
    source_languages = claimed_draft.get("languages", business.spoken_languages)
    source_languages = source_languages if isinstance(source_languages, list) else []
    source_visibility = claimed_draft.get("visibility", {})
    source_visibility = source_visibility if isinstance(source_visibility, dict) else {}
    service_items = services or ([{"name": claimed_section_2_title, "description": section_2_text}] if claimed_draft and section_2_text else [])
    hero_slides = [
        {"enabled": True, "title": business.name, "tagline": starter_description, "cta_label": "Get in touch", "order": 0},
    ]
    if section_2_text:
        hero_slides.append({"enabled": True, "title": claimed_section_2_title, "tagline": section_2_text, "cta_label": "Discover our services", "order": 1})
    if section_3_text or source_address or source_phone or source_website:
        hero_slides.append({"enabled": True, "title": claimed_section_3_title if section_3_text else "Visit us", "tagline": section_3_text or f"Get in touch with {business.name}{f' in {location_phrase}' if location_phrase else ''}.", "cta_label": "Get in touch", "order": len(hero_slides)})
    recommended_family = recommended_template_family(business.category) if business.category_id else ""
    draft = {
        "version": 1,
        "template_id": recommended_family or DEFAULT_WEBSITE_TEMPLATE,
        "template_variant": "variant-1",
        "social_links": {**(dashboard.get("social_links", {}) if isinstance(dashboard.get("social_links"), dict) else {}), "whatsapp": business.whatsapp_number if business.whatsapp_number else ""},
        "location": {"address": ", ".join(value for value in (source_address, source_postal_code, city_name, source_region, country_name) if value), "latitude": business.latitude, "longitude": business.longitude, "map_enabled": True, "directions_enabled": True},
        "contact_form": {"enabled": True, "recipient_email": business.business_contact_email or ""},
        "status": "draft",
        "layout_mode": "one_page",
        "page_title": business.name,
        "website_slug": "",
        "target_location": "",
        "target_city": "",
        "target_region": "",
        "target_country": "",
        "service_area": "",
        "theme": {"primary": primary, "dark": dark},
        "effects": {"reveal": False, "background_parallax": False},
        "trial": {"status": "not_started", "started_at": None, "ends_at": None},
        "preview_ai_generations": 0,
        "review": {"required_sections": list(WEBSITE_REVIEW_SECTIONS), "confirmed_sections": [], "homepage_confirmed": False, "confirmed_languages": {}},
        "settings": {"attribution_visible": True},
        "claimed_listing_sections": {
            "section_1": {"title": claimed_section_1_title, "text": starter_description},
            "section_2": {"title": claimed_section_2_title, "text": section_2_text},
            "section_3": {"title": claimed_section_3_title, "text": section_3_text},
        },
        "contact": {
            "eyebrow": "Contact",
            "title": "Get in touch",
            "message": "Use the published contact details to reach the business directly.",
            "phone": source_phone,
            "whatsapp": source_whatsapp,
            "email": source_email,
            "website": source_website,
            "visibility": {field: bool(source_visibility.get(field, True)) for field in WEBSITE_CONTACT_VISIBILITY_FIELDS},
            "languages": source_languages,
        },
        "sections": {
            "hero": {"enabled": True, "title": business.name, "tagline": starter_description, "cta_label": "Get in touch", "image": identity["background"] or business.image_url or "", "slides": hero_slides},
            # Keep empty service slots private to the dashboard preview until the
            # owner supplies real service content.
            "services": {"enabled": True, "eyebrow": claimed_section_2_title if claimed_draft else "What we offer", "title": claimed_section_2_title if claimed_draft and section_2_text else f"{offering_label} from {business.name}", "items": service_items},
            # Preserve the existing generated-site fallback title when a legacy
            # listing has no description; structured titles take over as soon
            # as the owner supplies section content or a custom title.
            "about": {"enabled": True, "eyebrow": "About", "title": claimed_section_1_title if (business.description or getattr(business, "section_1_title", "")) else safe_intro, "intro": "", "text": starter_description, "image": gallery[0] if gallery else "", "background_color": "#f8fafc"},
            "why_choose": {"enabled": bool(section_3_text), "title": claimed_section_3_title, "text": section_3_text},
            "gallery": {"enabled": bool(gallery), "items": gallery},
            "opening_hours": {"enabled": bool(_website_opening_hours_from_business(business)), "title": "Opening Hours", "items": _website_opening_hours_from_business(business)},
            "faq": {"enabled": False, "title": "Frequently Asked Questions", "items": []},
            "contact": {
                "enabled": True,
                "location_label": "Location",
                "location_title": "Find the business",
                "location_intro": f"Contact {business.name}{f' in {location_phrase}' if location_phrase else ''}.",
                "address": source_address,
                "city": business.city.name if business.city else "",
                "region": source_region,
                "country": business.country.name if business.country else "",
            },
        },
    }
    draft = _normalize_website_contact(draft)
    draft["language_config"] = {"primary": _website_source_language(business, claimed_draft), "additional": [], "max_count": 1}
    draft = _normalize_website_languages(draft)
    draft["content"] = _website_content_from_draft(business, draft)
    return draft


def _save_website(business, draft):
    business.premium_sidebar = {**(business.premium_sidebar or {}), "_website": draft}
    business.save(update_fields=["premium_sidebar"])


def _claimed_website_source(business, claimed_draft):
    """Return the factual MicroSite source used to feed a Generated Website.

    This deliberately lives inside the existing ``_website`` JSON document:
    the current MVP has no GeneratedWebsite model and adding one would make a
    small synchronization change depend on an unreleased schema redesign.
    """
    claimed_draft = claimed_draft if isinstance(claimed_draft, dict) else {}
    dashboard = (business.premium_sidebar or {}).get("_dashboard", {})
    dashboard = dashboard if isinstance(dashboard, dict) else {}
    city_name = business.city.name if business.city_id else str(claimed_draft.get("city_name") or "").strip()
    country_name = business.country.name if business.country_id else ""
    address = str(claimed_draft.get("address_line1") or claimed_draft.get("address") or business.address_line1 or business.address or "").strip()
    postal_code = str(claimed_draft.get("postal_code") or business.postal_code or "").strip()
    region = str(claimed_draft.get("region") or dashboard.get("region") or "").strip()
    gallery = claimed_draft.get("gallery_images") if isinstance(claimed_draft.get("gallery_images"), list) else []
    if not gallery:
        gallery = [business.image_url] + (business.premium_images if isinstance(business.premium_images, list) else [])
    services = claimed_draft.get("services") if isinstance(claimed_draft.get("services"), list) else dashboard.get("services", [])
    onboarding = business.onboarding_source_data if isinstance(business.onboarding_source_data, dict) else {}
    if not services and isinstance(onboarding.get("products_services"), list):
        services = [{"name": str(item).strip(), "description": ""} for item in onboarding["products_services"] if str(item).strip()]
    if not services and str(onboarding.get("offer_notes") or "").strip():
        services = [{"name": "Services and products", "description": str(onboarding["offer_notes"]).strip()}]
    opening_hours = claimed_draft.get("opening_hours") if isinstance(claimed_draft.get("opening_hours"), list) else _website_opening_hours_from_business(business)
    faq_items = claimed_draft.get("faq_items") if isinstance(claimed_draft.get("faq_items"), list) else []
    section_enabled = claimed_draft.get("section_enabled") if isinstance(claimed_draft.get("section_enabled"), dict) else {}
    visibility = claimed_draft.get("visibility") if isinstance(claimed_draft.get("visibility"), dict) else {}
    return {
        "name": str(claimed_draft.get("name") or business.name or "").strip(),
        "source_language": _website_source_language(business, claimed_draft),
        "logo": _website_logo_from_business(business),
        "background": _postcard_identity(business)["background"],
        "category": business.category.name if business.category_id else "",
        "category_id": business.category_id,
        "additional_categories": [item.name for item in business.additional_categories.all()],
        "additional_category_ids": list(business.additional_categories.values_list("id", flat=True)),
        "business_type": str(claimed_draft.get("business_type") or dashboard.get("business_type") or getattr(business, "business_type", "") or "").strip(),
        "about_title": str(claimed_draft.get("section_1_title") or getattr(business, "section_1_title", "") or "About the business").strip(),
        "about": str(claimed_draft.get("description") or business.description or "").strip(),
        "services_title": str(claimed_draft.get("section_2_title") or getattr(business, "section_2_title", "") or "What we offer").strip(),
        "services_text": str(claimed_draft.get("description_2") or getattr(business, "description_2", "") or "").strip(),
        "services": [item for item in services if isinstance(item, dict)],
        "why_title": str(claimed_draft.get("section_3_title") or getattr(business, "section_3_title", "") or "Why choose us").strip(),
        "why": str(claimed_draft.get("description_3") or getattr(business, "description_3", "") or "").strip(),
        "gallery": list(dict.fromkeys(str(item).strip() for item in gallery if str(item).strip())),
        "about_image": "" if claimed_draft.get("about_image_disabled") else str(claimed_draft.get("about_image") or "").strip(),
        "opening_hours": [item for item in opening_hours if isinstance(item, dict)],
        "faq_items": [item for item in faq_items if isinstance(item, dict)],
        "section_enabled": section_enabled,
        "address": address,
        "postal_code": postal_code,
        "city": city_name,
        "country": country_name,
        "region": region,
        "latitude": business.latitude,
        "longitude": business.longitude,
        "phone": str(claimed_draft.get("phone") or business.phone or "").strip(),
        "email": str(claimed_draft.get("contact_email") or business.business_contact_email or "").strip(),
        "website": str(claimed_draft.get("website") or business.website or "").strip(),
        "whatsapp": str(claimed_draft.get("whatsapp_number") or business.whatsapp_number or "").strip(),
        "languages": claimed_draft.get("languages") if isinstance(claimed_draft.get("languages"), list) else (business.spoken_languages if isinstance(business.spoken_languages, list) else []),
        "visibility": visibility,
    }


def _initial_microsite_faq_suggestions(business, draft):
    """Offer editable, factual FAQs only when an owner has not added any.

    These are part of the claimed draft (rather than Website-only generated
    copy), so an owner can amend or remove them before they reach either
    public presentation.  No policy, promise, or unsupported claim is added.
    """
    source = _claimed_website_source(business, draft)
    name = str(source.get("name") or "this business").strip()
    suggestions = []
    services = [item for item in source.get("services", []) if isinstance(item, dict) and str(item.get("name") or "").strip()]
    if services:
        names = ", ".join(str(item.get("name") or "").strip() for item in services[:6])
        suggestions.append({"question": f"What does {name} offer?", "answer": names})
    hours = [item for item in source.get("opening_hours", []) if isinstance(item, dict) and str(item.get("day") or "").strip() and str(item.get("hours") or "").strip()]
    if hours:
        suggestions.append({"question": "What are your opening hours?", "answer": "; ".join(f"{item['day']}: {item['hours']}" for item in hours)})
    contact_methods = [label for label, key in (("phone", "phone"), ("WhatsApp", "whatsapp"), ("email", "email"), ("website", "website")) if str(source.get(key) or "").strip()]
    if contact_methods:
        suggestions.append({"question": "How can I get in touch?", "answer": "Use the published " + ", ".join(contact_methods) + "."})
    location = ", ".join(value for value in (str(source.get("city") or "").strip(), str(source.get("country") or "").strip()) if value)
    if location:
        suggestions.append({"question": f"Where is {name} located?", "answer": location + "."})
    return suggestions[:3]


def _replace_website_presentation_if_unedited(section, key, old_source, new_source, source_key):
    """Update presentation copy only while it still mirrors the old source."""
    current = str(section.get(key) or "")
    previous = str((old_source or {}).get(source_key) or "")
    replacement = str(new_source.get(source_key) or "")
    if not current or (old_source is not None and current == previous):
        section[key] = replacement


_WEBSITE_PRESENTATION_COPY = {
    "en": {"view": "View services", "menu": "View menu", "contact": "Contact us", "listed": "The listed services include {services}.", "identity": "{name} is a {identity}.", "contact_message": "Contact {name} using the published business details."},
    "pt": {"view": "Ver serviços", "menu": "Ver menu", "contact": "Contacte-nos", "listed": "Os serviços indicados incluem {services}.", "identity": "{name} é {identity}.", "contact_message": "Contacte {name} através dos dados comerciais publicados."},
    "nl": {"view": "Bekijk diensten", "menu": "Bekijk menu", "contact": "Neem contact op", "listed": "De vermelde diensten omvatten {services}.", "identity": "{name} is {identity}.", "contact_message": "Neem contact op met {name} via de gepubliceerde bedrijfsgegevens."},
    "fr": {"view": "Voir les services", "menu": "Voir le menu", "contact": "Nous contacter", "listed": "Les services indiqués comprennent {services}.", "identity": "{name} est {identity}.", "contact_message": "Contactez {name} à l’aide des coordonnées professionnelles publiées."},
    "de": {"view": "Leistungen ansehen", "menu": "Menü ansehen", "contact": "Kontakt aufnehmen", "listed": "Die aufgeführten Leistungen umfassen {services}.", "identity": "{name} ist {identity}.", "contact_message": "Kontaktieren Sie {name} über die veröffentlichten Unternehmensdaten."},
    "es": {"view": "Ver servicios", "menu": "Ver menú", "contact": "Contactar", "listed": "Los servicios indicados incluyen {services}.", "identity": "{name} es {identity}.", "contact_message": "Contacta con {name} mediante los datos comerciales publicados."},
}


def _website_presentation_copy(source):
    return _WEBSITE_PRESENTATION_COPY.get(str(source.get("source_language") or "en").lower(), _WEBSITE_PRESENTATION_COPY["en"])


def _website_cta_labels(source):
    """Choose conservative labels from known category/service facts only."""
    category = " ".join((str(source.get("category") or ""), str(source.get("business_type") or ""))).casefold()
    has_services = bool(source.get("services") or source.get("services_text"))
    copy = _website_presentation_copy(source)
    if any(word in category for word in ("restaurant", "cafe", "café", "bar", "bakery")):
        return copy["menu"], copy["contact"]
    if has_services:
        return copy["view"], copy["contact"]
    return copy["contact"], ""


def _source_service_items(source):
    items = []
    for item in source.get("services", []) if isinstance(source.get("services"), list) else []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or item.get("title") or "").strip()
        description = str(item.get("description") or "").strip()
        if name:
            items.append({"name": name, "description": description[:600]})
    return items


def _grounded_paragraphs(text, *, supporting_facts=(), maximum=4):
    """Split owner wording into readable paragraphs without adding claims.

    The compact MicroSite stays authoritative.  Factual supporting sentences
    are used only when the owner supplied a short single paragraph, so the
    Website can be more readable without inventing marketing copy.
    """
    value = re.sub(r"\s+", " ", str(text or "")).strip()
    paragraphs = [item.strip() for item in re.split(r"\n\s*\n", str(text or "")) if item.strip()]
    if len(paragraphs) <= 1 and value:
        sentences = re.split(r"(?<=[.!?])\s+", value)
        if len(sentences) >= 3:
            midpoint = max(1, len(sentences) // 2)
            paragraphs = [" ".join(sentences[:midpoint]).strip(), " ".join(sentences[midpoint:]).strip()]
        else:
            paragraphs = [value]
    for fact in supporting_facts:
        fact = str(fact or "").strip()
        if fact and all(fact.casefold() not in paragraph.casefold() for paragraph in paragraphs):
            paragraphs.append(fact)
        if len(paragraphs) >= maximum:
            break
    return "\n\n".join(paragraphs[:maximum])


def _same_grounded_content(first, second):
    """Detect accidental repeated compact-section content without changing it."""
    normalize = lambda value: re.sub(r"\W+", "", str(value or "").casefold())
    return bool(normalize(first)) and normalize(first) == normalize(second)


def _deterministic_website_presentation(source):
    """A grounded, immediately usable fallback when AI is not configured.

    It only reformats facts already supplied by the owner. This is also the
    stable baseline that makes local development and tests deterministic.
    """
    name = str(source.get("name") or "").strip()
    location = ", ".join(value for value in (str(source.get("city") or "").strip(), str(source.get("country") or "").strip()) if value)
    category = str(source.get("category") or "").strip()
    business_type = str(source.get("business_type") or "").strip()
    about = str(source.get("about") or "").strip()
    why = str(source.get("why") or "").strip()
    service_items = _source_service_items(source)
    if not service_items and str(source.get("services_text") or "").strip():
        service_items = [{"name": str(source.get("services_title") or "What we offer").strip(), "description": str(source.get("services_text") or "").strip()[:600]}]
    primary_cta, secondary_cta = _website_cta_labels(source)
    headline_context = business_type or category
    tagline = " ".join(value for value in (headline_context, f"in {location}" if location else "") if value)
    if not tagline:
        tagline = about
    service_names = [item["name"] for item in service_items]
    copy = _website_presentation_copy(source)
    business_identity = " ".join(value for value in (business_type or category, f"in {location}" if location else "") if value).strip()
    about_facts = []
    if business_identity:
        about_facts.append(copy["identity"].format(name=name, identity=business_identity) if name else business_identity + ".")
    if service_names:
        about_facts.append(copy["listed"].format(services=", ".join(service_names[:6])))
    about_text = _grounded_paragraphs(about, supporting_facts=() if about else about_facts, maximum=4)
    # The compact MicroSite fields sometimes came from an older one-field
    # flow. Do not turn that accidental duplication into three Website
    # sections: retain the owner data in the MicroSite editor, but omit an
    # unsupported repeated Website summary until it is edited distinctly.
    services_text = str(source.get("services_text") or "").strip()
    distinct_services_text = "" if _same_grounded_content(services_text, about) else services_text
    distinct_why = "" if any(_same_grounded_content(why, value) for value in (about, services_text)) else why
    why_text = _grounded_paragraphs(distinct_why, maximum=3)
    # Services belong to the Services section. Keep About-specific highlights
    # empty unless an owner supplies them separately; otherwise the generated
    # About card duplicates the canonical service list.
    features = []
    faq = [item for item in source.get("faq_items", []) if isinstance(item, dict) and str(item.get("question") or "").strip() and str(item.get("answer") or "").strip()]
    if not faq and service_items:
        joined = ", ".join(item["name"] for item in service_items)
        faq.append({"question": f"What does {name} offer?" if name else "What do you offer?", "answer": joined})
    hours = [item for item in source.get("opening_hours", []) if isinstance(item, dict) and str(item.get("day") or "").strip() and str(item.get("hours") or "").strip()]
    if len(faq) < 6 and hours:
        faq.append({"question": "What are your opening hours?", "answer": "; ".join(f"{item['day']}: {item['hours']}" for item in hours)})
    contact_methods = [label for label, key in (("phone", "phone"), ("WhatsApp", "whatsapp"), ("email", "email"), ("website", "website")) if str(source.get(key) or "").strip()]
    if len(faq) < 6 and contact_methods:
        faq.append({"question": "How can I get in touch?", "answer": "Contact the business using the published " + ", ".join(contact_methods) + "."})
    if len(faq) < 6 and location:
        faq.append({"question": "Where is the business located?", "answer": location + "."})
    return {
        "hero": {"title": name, "tagline": tagline[:700], "cta_label": primary_cta, "secondary_cta_label": secondary_cta},
        "about": {"intro": (about.split("\n\n", 1)[0] if about else (about_facts[0] if about_facts else ""))[:700], "text": about_text[:2000], "features": features},
        "what_we_do": {"intro": _grounded_paragraphs(distinct_services_text, supporting_facts=(copy["listed"].format(services=", ".join(service_names[:6])) if service_names else "",), maximum=2)[:1200], "highlights": service_names[:6]},
        "services": service_items,
        "why_choose": {"text": why_text[:2000], "highlights": [{"title": item["name"], "description": item["description"]} for item in service_items[:4]]},
        "faq": faq,
        "contact": {"message": copy["contact_message"].format(name=name) if name else copy["contact"]},
        "seo": {"title": " | ".join(value for value in (name, location) if value)[:160], "description": (about or tagline)[:160], "image_alt": f"{name} {category}".strip()[:160]},
    }


def _generated_presentation(source):
    fallback = _deterministic_website_presentation(source)
    if not suggestions_are_available():
        return fallback, "deterministic", "ai_not_configured"
    try:
        generated = generate_website_presentation(source)
    except Exception:
        return fallback, "deterministic", "ai_failed"
    deterministic = deepcopy(fallback)
    # The model may enrich wording, but source service names and factual
    # arrays remain server-controlled below.
    for section in ("hero", "about", "what_we_do", "why_choose", "contact", "seo"):
        if isinstance(generated.get(section), dict):
            fallback[section].update({key: str(value).strip()[:2000] for key, value in generated[section].items() if key in fallback[section] and isinstance(value, str) and value.strip()})
    # Keep AI enrichment within the same explicit section contracts as the
    # deterministic path. Exact repeated copy adds no customer value and is
    # usually a sign that a source field was echoed into every section.
    used = []
    for section, key in (("about", "text"), ("what_we_do", "intro"), ("why_choose", "text")):
        value = fallback[section][key]
        if any(_same_grounded_content(value, previous) for previous in used):
            fallback[section][key] = deterministic[section][key]
        used.append(fallback[section][key])
    return fallback, "ai", "ready"


def _apply_generated_value(section, key, value, previous):
    """Never overwrite a Website value the owner changed after generation."""
    current = section.get(key)
    generic_defaults = {"Get in touch", "Contact", "Contact us", "Request a quote", "Use the published contact details to reach the business directly.", "Add a short contact message"}
    if current in (None, "", [], {}) or current == previous or (previous is None and isinstance(current, str) and current in generic_defaults):
        section[key] = value
        return value
    return current


_PRESENTATION_SOURCE_KEYS = (
    "name", "source_language", "category", "additional_categories", "business_type", "city", "country", "about", "about_image",
    "services_title", "services_text", "services", "why_title", "why", "opening_hours", "faq_items",
)


def _presentation_source_changed(old_source, source):
    return any((old_source or {}).get(key) != source.get(key) for key in _PRESENTATION_SOURCE_KEYS)


def _presentation_from_metadata(fallback, previous):
    """Reuse the last generated wording when only contact/factual fields changed."""
    fields = previous.get("fields") if isinstance(previous.get("fields"), dict) else {}
    mapping = {
        ("hero", "title"): "hero.title", ("hero", "tagline"): "hero.tagline", ("hero", "cta_label"): "hero.cta_label", ("hero", "secondary_cta_label"): "hero.secondary_cta_label",
        ("about", "intro"): "about.intro", ("about", "text"): "about.text",
        ("what_we_do", "intro"): "services.intro", ("what_we_do", "highlights"): "services.highlights",
        ("why_choose", "text"): "why_choose.text", ("why_choose", "highlights"): "why_choose.highlights",
        ("contact", "message"): "contact.message",
    }
    for (section, key), field in mapping.items():
        if field in fields:
            fallback[section][key] = fields[field]
    if "services.items" in fields:
        fallback["services"] = fields["services.items"]
    if "faq.items" in fields:
        fallback["faq"] = fields["faq.items"]
    if isinstance(previous.get("seo"), dict):
        fallback["seo"] = previous["seo"]
    return fallback


def sync_generated_website_from_claimed_draft(business):
    """Synchronize factual MicroSite data without publishing or charging.

    The helper is intentionally idempotent. It creates the existing draft
    shape on first sync and preserves Website-only copy that an owner has
    changed since the last source synchronization.
    """
    claimed = claimed_listing_container(business)
    claimed_draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else {}
    had_draft = isinstance((business.premium_sidebar or {}).get("_website"), dict)
    draft = _website_draft(business)
    old_source = draft.get("source_data") if isinstance(draft.get("source_data"), dict) else None
    source = _claimed_website_source(business, claimed_draft)
    previous_generated = draft.get("generated_content") if isinstance(draft.get("generated_content"), dict) else {}
    previous_fields = previous_generated.get("fields") if isinstance(previous_generated.get("fields"), dict) else {}
    if old_source and previous_fields and not _presentation_source_changed(old_source, source):
        generated = _presentation_from_metadata(_deterministic_website_presentation(source), previous_generated)
        generation_mode = str(previous_generated.get("mode") or "deterministic")
        generation_status = str(previous_generated.get("status") or "ready")
    else:
        generated, generation_mode, generation_status = _generated_presentation(source)
    sections = dict(draft.get("sections", {})) if isinstance(draft.get("sections"), dict) else {}
    if not had_draft:
        # `_website_draft` supplies a presentable first-draft shell. Its
        # content fields are source placeholders, not owner Website edits, so
        # allow the first sync to replace them with the structured output.
        previous_fields = {
            **previous_fields,
            "hero.title": str((sections.get("hero") or {}).get("title") or ""),
            "hero.tagline": str((sections.get("hero") or {}).get("tagline") or ""),
            "about.intro": str((sections.get("about") or {}).get("intro") or ""),
            "about.text": str((sections.get("about") or {}).get("text") or ""),
            "why_choose.text": str((sections.get("why_choose") or {}).get("text") or ""),
        }

    hero = dict(sections.get("hero", {})) if isinstance(sections.get("hero"), dict) else {}
    _apply_generated_value(hero, "title", generated["hero"]["title"], previous_fields.get("hero.title"))
    _apply_generated_value(hero, "tagline", generated["hero"]["tagline"], previous_fields.get("hero.tagline"))
    _apply_generated_value(hero, "cta_label", generated["hero"]["cta_label"], previous_fields.get("hero.cta_label"))
    _apply_generated_value(hero, "secondary_cta_label", generated["hero"]["secondary_cta_label"], previous_fields.get("hero.secondary_cta_label"))
    hero["image"] = source["background"]
    hero["slides"] = [{**dict(slide), "title": generated["hero"]["title"] if str(slide.get("title") or "") in {"", str(previous_fields.get("hero.title") or "")} else slide.get("title"), "tagline": generated["hero"]["tagline"] if str(slide.get("tagline") or "") in {"", str(previous_fields.get("hero.tagline") or "")} else slide.get("tagline"), "cta_label": generated["hero"]["cta_label"] if str(slide.get("cta_label") or "") in {"", str(previous_fields.get("hero.cta_label") or "")} else slide.get("cta_label")} for slide in hero.get("slides", []) if isinstance(slide, dict)] or [{"enabled": True, "title": generated["hero"]["title"], "tagline": generated["hero"]["tagline"], "cta_label": generated["hero"]["cta_label"], "order": 0}]
    sections["hero"] = hero

    about = dict(sections.get("about", {})) if isinstance(sections.get("about"), dict) else {}
    _replace_website_presentation_if_unedited(about, "title", old_source, source, "about_title")
    _apply_generated_value(about, "intro", generated["about"]["intro"], previous_fields.get("about.intro"))
    _apply_generated_value(about, "text", generated["about"]["text"], previous_fields.get("about.text"))
    _apply_generated_value(about, "features", generated["about"]["features"], previous_fields.get("about.features"))
    if not about.get("image") or about.get("image") == (old_source or {}).get("about_image"):
        about["image"] = source["about_image"] or (source["gallery"][0] if source["gallery"] else "")
    about["enabled"] = bool(source["about"] or about.get("text"))
    sections["about"] = about

    services = dict(sections.get("services", {})) if isinstance(sections.get("services"), dict) else {}
    _replace_website_presentation_if_unedited(services, "title", old_source, source, "services_title")
    _apply_generated_value(services, "intro", generated["what_we_do"]["intro"], previous_fields.get("services.intro"))
    _apply_generated_value(services, "highlights", generated["what_we_do"]["highlights"], previous_fields.get("services.highlights"))
    existing_services = {str(item.get("name") or ""): item for item in services.get("items", []) if isinstance(item, dict)}
    previous_services = {str(item.get("name") or ""): item for item in previous_fields.get("services.items", []) if isinstance(item, dict)}
    generated_service_items = [
        {"name": item["name"], "description": existing_services.get(item["name"], {}).get("description") if existing_services.get(item["name"], {}).get("description") not in (None, "", previous_services.get(item["name"], {}).get("description")) else item["description"]}
        for item in generated["services"]
    ]
    generated_names = {item["name"] for item in generated_service_items}
    previous_names = set(previous_services)
    if had_draft:
        for item in services.get("items", []) if isinstance(services.get("items"), list) else []:
            if not isinstance(item, dict) or item.get("private_placeholder"):
                continue
            name = str(item.get("name") or "").strip()
            if name and name not in generated_names and (name not in previous_names or item != previous_services.get(name)):
                generated_service_items.append({"name": name, "description": str(item.get("description") or "")})
    services["items"] = generated_service_items
    services["enabled"] = bool(services["items"] or services.get("enabled", True))
    sections["services"] = services

    why_choose = dict(sections.get("why_choose", {})) if isinstance(sections.get("why_choose"), dict) else {}
    _replace_website_presentation_if_unedited(why_choose, "title", old_source, source, "why_title")
    _apply_generated_value(why_choose, "text", generated["why_choose"]["text"], previous_fields.get("why_choose.text"))
    _apply_generated_value(why_choose, "highlights", generated["why_choose"]["highlights"], previous_fields.get("why_choose.highlights"))
    why_choose["enabled"] = bool(generated["why_choose"]["text"] or why_choose.get("text"))
    sections["why_choose"] = why_choose

    sections["gallery"] = {**dict(sections.get("gallery", {})), "enabled": bool(source["gallery"]), "items": source["gallery"]}
    sections["opening_hours"] = {**dict(sections.get("opening_hours", {})), "enabled": bool(source["opening_hours"]) and source["section_enabled"].get("hours", True), "items": source["opening_hours"]}
    faq = dict(sections.get("faq", {})) if isinstance(sections.get("faq"), dict) else {}
    _apply_generated_value(faq, "items", generated["faq"], previous_fields.get("faq.items"))
    faq["enabled"] = bool(faq.get("items")) and source["section_enabled"].get("faq", True)
    sections["faq"] = faq
    contact_section = dict(sections.get("contact", {})) if isinstance(sections.get("contact"), dict) else {}
    contact_section.update({"address": source["address"], "city": source["city"], "region": source["region"], "country": source["country"]})
    sections["contact"] = contact_section
    draft["sections"] = sections

    draft["page_title"] = source["name"] if not draft.get("page_title") or (old_source is not None and draft.get("page_title") == old_source.get("name")) else draft.get("page_title")
    draft["location"] = {**dict(draft.get("location", {})), "address": ", ".join(value for value in (source["address"], source["postal_code"], source["city"], source["region"], source["country"]) if value), "latitude": source["latitude"], "longitude": source["longitude"], "map_enabled": bool(dict(draft.get("location", {})).get("map_enabled", True)), "directions_enabled": bool(dict(draft.get("location", {})).get("directions_enabled", True))}
    contact = {**dict(draft.get("contact", {})), "phone": source["phone"], "whatsapp": source["whatsapp"], "email": source["email"], "website": source["website"], "languages": source["languages"], "visibility": {field: bool(source["visibility"].get(field, True)) for field in WEBSITE_CONTACT_VISIBILITY_FIELDS}}
    _apply_generated_value(contact, "message", generated["contact"]["message"], previous_fields.get("contact.message"))
    draft["contact"] = contact
    draft["contact_form"] = {**dict(draft.get("contact_form", {})), "recipient_email": source["email"]}
    draft["social_links"] = {**dict(draft.get("social_links", {})), "whatsapp": source["whatsapp"]}
    draft["source_data"] = source
    draft["generated_content"] = {
        "version": 1,
        "mode": generation_mode,
        "status": generation_status,
        "fields": {
            "hero.title": generated["hero"]["title"], "hero.tagline": generated["hero"]["tagline"], "hero.cta_label": generated["hero"]["cta_label"], "hero.secondary_cta_label": generated["hero"]["secondary_cta_label"],
            "about.intro": generated["about"]["intro"], "about.text": generated["about"]["text"], "about.features": generated["about"]["features"],
            "services.intro": generated["what_we_do"]["intro"], "services.highlights": generated["what_we_do"]["highlights"], "services.items": generated["services"], "why_choose.text": generated["why_choose"]["text"], "why_choose.highlights": generated["why_choose"]["highlights"], "faq.items": generated["faq"], "contact.message": generated["contact"]["message"],
        },
        "seo": generated["seo"],
    }
    draft["content"] = _website_content_from_draft(business, draft)
    draft = _normalize_website_contact(draft)
    draft = _normalize_website_languages(draft)
    draft = _normalize_website_review(draft)
    _save_website(business, draft)
    # Inner-page metadata is part of the first complete draft. The helper
    # preserves page edits by comparing them with its generated baseline.
    generate_website_pages_from_source(business)
    return {"status": "ready", "created": not had_draft}


def _sync_generated_website_after_microsite_save(business):
    """Keep an optional Website draft from blocking the core MicroSite save."""
    try:
        return sync_generated_website_from_claimed_draft(business)
    except Exception:
        return {"status": "failed", "created": False}


def _page_localized_labels(language):
    labels = {
        "en": {"about": "About", "services": "Services", "menu": "Menu", "gallery": "Gallery", "projects": "Projects", "faq": "Frequently Asked Questions", "contact": "Contact"},
        "pt": {"about": "Sobre nós", "services": "Serviços", "menu": "Menu", "gallery": "Galeria", "projects": "Projetos", "faq": "Perguntas frequentes", "contact": "Contactos"},
        "nl": {"about": "Over ons", "services": "Diensten", "menu": "Menu", "gallery": "Galerij", "projects": "Projecten", "faq": "Veelgestelde vragen", "contact": "Contact"},
        "fr": {"about": "À propos", "services": "Services", "menu": "Menu", "gallery": "Galerie", "projects": "Projets", "faq": "Questions fréquentes", "contact": "Contact"},
        "de": {"about": "Über uns", "services": "Leistungen", "menu": "Menü", "gallery": "Galerie", "projects": "Projekte", "faq": "Häufige Fragen", "contact": "Kontakt"},
        "es": {"about": "Sobre nosotros", "services": "Servicios", "menu": "Menú", "gallery": "Galería", "projects": "Proyectos", "faq": "Preguntas frecuentes", "contact": "Contacto"},
    }
    return labels.get(normalize_language(language), labels["en"])


def _generated_page_drafts(source):
    """Select only pages with useful source content; no empty SEO pages."""
    category = str(source.get("category") or "").casefold()
    about = str(source.get("about") or "").strip()
    services = _source_service_items(source)
    services_text = str(source.get("services_text") or "").strip()
    why = str(source.get("why") or "").strip()
    gallery = source.get("gallery") if isinstance(source.get("gallery"), list) else []
    faq = source.get("faq_items") if isinstance(source.get("faq_items"), list) else []
    location = ", ".join(value for value in (str(source.get("address") or "").strip(), str(source.get("city") or "").strip(), str(source.get("country") or "").strip()) if value)
    food_business = any(word in category for word in ("restaurant", "cafe", "café", "bakery", "bar", "food", "pizza"))
    project_business = any(word in category for word in ("builder", "construction", "contractor", "roof", "painter", "plumber", "electrician", "carpenter", "landscap"))
    pages = {}
    if about or why:
        pages["about"] = {"enabled": True, "title": str(source.get("about_title") or "About").strip(), "intro": "\n\n".join(value for value in (about, why) if value)}
    if services or services_text:
        page_id = "menu" if food_business else "services"
        service_details = "\n\n".join(
            " - ".join(value for value in (item.get("name"), item.get("description")) if str(value or "").strip())
            for item in services
            if isinstance(item, dict) and str(item.get("name") or "").strip()
        )
        pages[page_id] = {"enabled": True, "title": str(source.get("services_title") or ("Menu" if food_business else "Services")).strip(), "intro": "\n\n".join(value for value in (services_text, service_details) if value)}
    if len([item for item in gallery if str(item).strip()]) >= 2:
        image_count = len([item for item in gallery if str(item).strip()])
        pages["projects" if project_business else "gallery"] = {"enabled": True, "title": "Projects" if project_business else "Gallery", "intro": f"{image_count} image{'s' if image_count != 1 else ''} from {source.get('name') or 'this business'}."}
    if faq:
        faq_intro = "\n\n".join(f"{item.get('question')}\n{item.get('answer')}" for item in faq if isinstance(item, dict) and item.get("question") and item.get("answer"))
        pages["faq"] = {"enabled": True, "title": "Frequently Asked Questions", "intro": faq_intro}
    if location or any(str(source.get(key) or "").strip() for key in ("phone", "email", "website", "whatsapp")):
        pages["contact"] = {"enabled": True, "title": "Contact", "intro": location}
    return pages


def generate_website_pages_from_source(business):
    """Generate draft-only internal page metadata without publishing anything."""
    draft = _website_draft(business)
    claimed = claimed_listing_container(business)
    claimed_draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else {}
    source = _claimed_website_source(business, claimed_draft)
    generated_pages = _generated_page_drafts(source)
    existing = draft.get("pages") if isinstance(draft.get("pages"), dict) else {}
    previous = draft.get("generated_pages") if isinstance(draft.get("generated_pages"), dict) else {}
    pages = {}
    for page_id, generated in generated_pages.items():
        current = existing.get(page_id) if isinstance(existing.get(page_id), dict) else {}
        prior = previous.get(page_id) if isinstance(previous.get(page_id), dict) else {}
        pages[page_id] = {
            "enabled": True,
            "title": current.get("title") if current.get("title") not in (None, "", prior.get("title")) else generated["title"],
            "intro": current.get("intro") if current.get("intro") not in (None, "", prior.get("intro")) else generated["intro"],
        }
    draft["pages"] = pages
    draft["generated_pages"] = deepcopy(generated_pages)
    localized = draft.get("localized") if isinstance(draft.get("localized"), dict) else {}
    config = _website_language_config(draft)
    for language in [config["primary"], *config["additional"]]:
        language_entry = dict(localized.get(language, {})) if isinstance(localized.get(language), dict) else {}
        language_pages = dict(language_entry.get("pages", {})) if isinstance(language_entry.get("pages"), dict) else {}
        labels = _page_localized_labels(language)
        for page_id, page in pages.items():
            current = language_pages.get(page_id) if isinstance(language_pages.get(page_id), dict) else {}
            language_pages[page_id] = {"title": current.get("title") or labels.get(page_id, page["title"]), "intro": current.get("intro") if current.get("intro") is not None else page["intro"]}
        language_entry["pages"] = language_pages
        localized[language] = language_entry
    draft["localized"] = localized
    review = dict(draft.get("review", {})) if isinstance(draft.get("review"), dict) else {}
    review["pages_started"] = True
    draft["review"] = review
    _save_website(business, draft)
    return draft


def _website_response(business, created=False):
    draft = _website_draft(business)
    if created:
        _save_website(business, draft)
    published_snapshot = draft.get("published_snapshot") if isinstance(draft.get("published_snapshot"), dict) else None
    response_draft = {
        **draft,
        "published_snapshot": None,
        "published": bool(published_snapshot and draft.get("published", True)),
        "published_at": draft.get("published_at"),
        "entitlement": {"attribution_visibility_unlocked": _website_attribution_eligible(business)},
    }
    # Payment-provider references are server-owned and never part of the
    # dashboard/public website payload.
    response_draft.pop("billing", None)
    response_draft.pop("source_data", None)
    paid = _website_has_paid_entitlement(draft)
    response_draft["publication_state"] = "published" if response_draft["published"] else ("paid_publishable" if paid else "payment_required")
    response_draft["can_publish"] = bool(paid or response_draft["published"])
    public_url = f"/en/generated/{draft['website_slug']}" if published_snapshot and draft.get("published", True) else ""
    return {"business_id": business.id, "business_slug": business.slug, "business_name": business.name, "public_url": public_url, "website": response_draft}


def _generated_websites_enabled():
    return bool(getattr(settings, "GENERATED_WEBSITES_ENABLED", False))


@method_decorator(ensure_csrf_cookie, name="dispatch")
@method_decorator(never_cache, name="dispatch")
class DashboardAuthView(APIView):
    permission_classes = [AllowAny]

    def get_throttles(self):
        if self.request.method == "PUT":
            return [ClaimCreationIPThrottle()]
        return []

    def get(self, request):
        limit = business_limit_status(request.user) if request.user.is_authenticated else None
        payload = {
            "authenticated": request.user.is_authenticated,
            "csrfToken": get_token(request),
            "password_setup_required": bool(request.user.is_authenticated and not request.user.has_usable_password()),
            "user": {"username": request.user.username, "email": request.user.email, "is_staff": request.user.is_staff, "is_superuser": request.user.is_superuser} if request.user.is_authenticated else None,
            "business_limit": limit,
        }
        payload.update(_staff_mfa_login_payload(request.user))
        return Response(payload)

    @transaction.atomic
    def post(self, request):
        identifier = str(request.data.get("email") or request.data.get("username") or "").strip()
        password = request.data.get("password")
        if not identifier or not password:
            return Response({"detail": "Email and password are required."}, status=status.HTTP_400_BAD_REQUEST)
        user = authenticate(request, username=identifier, password=password)
        candidate = get_user_model().objects.filter(email__iexact=identifier).first() if "@" in identifier else get_user_model().objects.filter(username__iexact=identifier).first()
        if user is None and candidate and candidate.check_password(password):
            user = candidate
            user.backend = "django.contrib.auth.backends.ModelBackend"
        if user is None:
            return Response({"detail": "Invalid email or password."}, status=status.HTTP_401_UNAUTHORIZED)
        if not user.is_active:
            pending_verification = AccountVerificationToken.objects.filter(
                user=user, used_at__isnull=True, expires_at__gt=timezone.now(),
            ).exists()
            if not pending_verification:
                return Response({"detail": "Invalid email or password."}, status=status.HTTP_401_UNAUTHORIZED)
            # Django's session backend will discard an inactive user on the
            # next request. A live verification token identifies a pending
            # account, while ownership-sensitive operations still require a
            # verified claim.
            user.is_active = True
            user.save(update_fields=["is_active"])
        claim = None
        pending_token = request.data.get("pending_token")
        if pending_token:
            claim = BusinessClaimRequest.objects.filter(
                verification_token=pending_token, email__iexact=user.email,
                status__in=["pending", "verified"],
            ).select_related("listing").first()
            if claim is None:
                return Response({"detail": "The listing continuation is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
            if BusinessClaimRequest.objects.filter(listing=claim.listing, status="verified").exclude(email__iexact=user.email).exists():
                return Response({"detail": "This business has already been claimed by another verified owner."}, status=status.HTTP_409_CONFLICT)
            if claim.status == "pending" and _verified_account(user) and not AccountVerificationToken.objects.filter(
                user=user, claim=claim, used_at__isnull=True, expires_at__gt=timezone.now(),
            ).exists():
                if not _verify_claim_for_user(claim, user):
                    return Response({"detail": "This claim is not linked to the signed-in account."}, status=status.HTTP_409_CONFLICT)
        login(request, user)
        payload = {"authenticated": True, "csrfToken": get_token(request), "business_id": claim.listing_id if claim else None, "user": {"username": user.username, "email": user.email}}
        payload.update(_staff_mfa_login_payload(user))
        return Response(payload)

    @serialized_registration
    def put(self, request):
        from django.contrib.auth import get_user_model
        email = (request.data.get("email") or "").strip().lower()
        if not email:
            return Response({"detail": "Email is required."}, status=status.HTTP_400_BAD_REQUEST)
        existing = get_user_model().objects.filter(email__iexact=email).first()
        if existing:
            # Recovery never changes an existing password or issues proof of
            # email ownership to the anonymous caller.
            return Response({"authenticated": False, "email": email, "account_state": "verification_pending"}, status=status.HTTP_202_ACCEPTED)
        pending_token = request.data.get("pending_token")
        claim = None
        if pending_token:
            claim = BusinessClaimRequest.objects.filter(verification_token=pending_token, status="pending", email__iexact=email).select_related("listing").first()
            if claim is None:
                return Response({"detail": "The listing continuation is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        user = get_user_model().objects.create_user(username=email, email=email, password=None, is_active=True)
        queue_operations_notification(
            "account_registration",
            f"account-registration:user:{user.pk}",
            user=user,
        )
        request.session["verification_recovery_user"] = user.pk
        try:
            token = _send_account_verification(user, claim)
        except EmailCooldown:
            return Response({"authenticated": False, "email": email, "account_state": "verification_pending"}, status=status.HTTP_202_ACCEPTED)
        except Exception as exc:
            logger.error("Registration email failed user_id=%s error_type=%s", user.pk, type(exc).__name__)
            user.delete()
            return Response({"authenticated": False, "email": email, "account_state": "verification_pending"}, status=status.HTTP_202_ACCEPTED)
        return Response({"authenticated": False, "email": email, "account_state": "verification_pending"}, status=status.HTTP_202_ACCEPTED)


class AccountVerificationView(APIView):
    permission_classes = [AllowAny]

    @transaction.atomic
    def get(self, request):
        token = request.GET.get("token")
        try:
            token_uuid = uuid.UUID(str(token))
        except (TypeError, ValueError, AttributeError):
            return Response({"detail": "This verification link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        if connection.vendor == "sqlite":
            AccountVerificationToken.objects.filter(token=token_uuid).update(used_at=F("used_at"))
        record = AccountVerificationToken.objects.select_related("user", "claim", "claim__listing").filter(token=token_uuid).first()
        if record:
            # Serialize verification against resend on the same account.
            get_user_model().objects.select_for_update().get(pk=record.user_id)
            record.refresh_from_db()
        if record and record.used_at:
            return Response({"verified": True, "authenticated": bool(request.user.is_authenticated and request.user.pk == record.user_id), "already_verified": True})
        if not record or record.expires_at <= timezone.now():
            return Response({"detail": "This verification link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        if record.claim and BusinessClaimRequest.objects.filter(listing=record.claim.listing, status="verified").exclude(pk=record.claim.pk).exists():
            return Response({"detail": "This business has already been claimed by another verified owner."}, status=status.HTTP_409_CONFLICT)
        user = record.user
        previously_verified = _verified_account(user)
        # Older registration flows assigned a password before proving email
        # ownership. Revoke it on first verification; the verified session can
        # create a fresh password through the normal password-setup endpoint.
        if not previously_verified and user.has_usable_password():
            user.set_unusable_password()
        user.is_active = True
        user.save(update_fields=["is_active", "password"])
        if record.claim and not _verify_claim_for_user(record.claim, user):
            return Response({"detail": "This verification link is not linked to the claiming account."}, status=status.HTTP_409_CONFLICT)
        record.used_at = timezone.now()
        record.save(update_fields=["used_at"])
        event("verification_completed", verification_id=record.pk, user_id=user.pk)
        authenticated = not user.has_usable_password()
        if authenticated:
            login(request, user)
        payload = {"verified": True, "authenticated": authenticated, "password_setup_required": not user.has_usable_password(), "email": user.email, "business_id": record.claim.listing_id if record.claim and record.claim.listing_id else None}
        payload.update(_staff_mfa_login_payload(user) if authenticated else {"staff_mfa_required": False, "staff_mfa_enrollment_required": False})
        return Response(payload)


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        email = str(request.data.get("email") or "").strip().lower()
        user = get_user_model().objects.filter(email__iexact=email).first()
        if user and _verified_account(user):
            try:
                _send_password_reset(user)
            except EmailCooldown:
                pass
            except Exception as exc:
                # Keep the same response for existing and absent accounts.
                logger.error("Password reset delivery failed user_id=%s error_type=%s", user.pk, type(exc).__name__)
        return Response({"detail": "If an account exists for this email, we have sent instructions."})


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        token = str(request.data.get("token") or "").strip()
        try:
            token = uuid.UUID(token)
        except (ValueError, TypeError, AttributeError):
            return Response({"detail": "This password reset link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        new_password = str(request.data.get("new_password") or "")
        if new_password != str(request.data.get("confirm_password") or ""):
            return Response({"detail": "The passwords do not match."}, status=status.HTTP_400_BAD_REQUEST)
        record = PasswordResetToken.objects.filter(
            token=token, used_at__isnull=True, expires_at__gt=timezone.now(), user__is_active=True,
        ).select_related("user").first()
        if not record or not _verified_account(record.user):
            return Response({"detail": "This password reset link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_password(new_password, record.user)
        except ValidationError as error:
            return Response({"detail": " ".join(error.messages)}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            locked = PasswordResetToken.objects.select_for_update().filter(pk=record.pk, used_at__isnull=True, expires_at__gt=timezone.now()).select_related("user").first()
            if not locked or not _verified_account(locked.user):
                return Response({"detail": "This password reset link is invalid or expired."}, status=status.HTTP_400_BAD_REQUEST)
            locked.user.set_password(new_password)
            locked.user.save(update_fields=["password"])
            locked.used_at = timezone.now()
            locked.save(update_fields=["used_at"])
        return Response({"success": True})


class AccountVerificationResendView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [VerificationResendThrottle]

    def post(self, request):
        email = str(request.data.get("email") or "").strip().lower()
        token = None
        with registration_lock(email) as guard:
            now = timezone.now()
            if guard.resend_requested_at and guard.resend_requested_at > now - timedelta(seconds=60):
                wait = max(1, 60 - int((now-guard.resend_requested_at).total_seconds()))
                return Response({"code": "EMAIL_COOLDOWN", "retry_after": wait, "detail": "Please wait before requesting another link."}, status=429, headers={"Retry-After": str(wait)})
            guard.resend_requested_at = now
            guard.save(update_fields=["resend_requested_at"])
            user = get_user_model().objects.filter(email__iexact=email).first()
            if user:
                claim = BusinessClaimRequest.objects.filter(owner=user, status="pending").order_by("-created_at").first()
                try:
                    token = _send_account_verification(user, claim)
                except EmailCooldown:
                    pass
        if (token and token.delivery_error_type and
                (request.session.get("verification_recovery_user") == user.pk or
                 request.user.is_authenticated and request.user.pk == user.pk)):
            return Response({"code": "EMAIL_DELIVERY_FAILED", "detail": "We could not send the email. Your pending registration is saved; please try again after the countdown.", "retry_after": 60}, status=503)
        # Identical response for absent, verified, pending and cooling-down
        # accounts. The only visible rate limit is on the request itself.
        return Response({"detail": "If this address has a pending registration, a verification link has been requested. Check your inbox and spam folder.", "retry_after": 60})


class BusinessDuplicateCheckView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        name = _normalized_business_name(request.query_params.get("name"))
        city_id = request.query_params.get("city_id")
        city_name = _normalized_city_name(request.query_params.get("city_name"))
        country_id = request.query_params.get("country_id")
        if not name or (not city_id and not city_name) or not country_id:
            return Response({"duplicates": []})
        if city_id:
            candidates = Business.objects.filter(city_id=city_id, country_id=country_id)
        else:
            matching_city_ids = [
                city.pk for city in City.objects.filter(country_id=country_id).only("id", "name")
                if _normalized_city_name(city.name) == city_name
            ]
            candidates = Business.objects.filter(city_id__in=matching_city_ids, country_id=country_id)
        candidates = candidates.only("id", "name", "slug", "website")
        domain = _website_domain(request.query_params.get("website"))
        duplicates = [
            item for item in candidates
            if _normalized_business_name(item.name) == name
            or (domain and _website_domain(item.website) == domain)
        ]
        return Response({"duplicates": [{"id": item.id, "name": item.name, "slug": item.slug, "canonical_path": f"/en/claim?business={item.id}&slug={item.slug}"} for item in duplicates[:5]]})


class ListingEmailFailure(Exception):
    pass


class CreateBusinessView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ClaimCreationIPThrottle, ClaimCreationAccountThrottle]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    @staticmethod
    def _decode_json_field(data, field, default):
        value = data.get(field)
        if isinstance(value, str):
            try:
                decoded = json.loads(value)
                return decoded
            except (TypeError, ValueError):
                return default
        return value if value is not None else default

    @staticmethod
    def _send_listing_verification(user, claim):
        try:
            return _send_account_verification(user, claim)
        except EmailCooldown:
            raise
        except Exception as exc:
            logger.error("Listing verification delivery failed user_id=%s error_type=%s", user.pk, type(exc).__name__)
            raise ListingEmailFailure() from exc

    def post(self, request):
        try:
            return self._create(request)
        except EmailCooldown:
            email = str(request.data.get("email") or request.data.get("contact_email") or "").strip().lower()
            return Response({"account_state": "verification_pending", "email": email}, status=status.HTTP_202_ACCEPTED)
        except ListingEmailFailure:
            email = str(request.data.get("email") or request.data.get("contact_email") or "").strip().lower()
            return Response({"account_state": "verification_pending", "email": email}, status=status.HTTP_202_ACCEPTED)

    @serialized_registration
    def _create(self, request):
        email = str(request.user.email if request.user.is_authenticated else request.data.get("email") or request.data.get("contact_email") or "").strip().lower()
        existing = get_user_model().objects.filter(email__iexact=email).first()
        if existing and not _verified_account(existing):
            pending = BusinessClaimRequest.objects.filter(owner=existing, status="pending", listing__source="owner_created").first()
            if pending:
                return Response({"account_state": "verification_pending", "email": email}, status=status.HTTP_202_ACCEPTED)
        if request.user.is_authenticated:
            locked_user = get_user_model().objects.select_for_update().get(pk=request.user.pk)
            limit = business_limit_status(locked_user)
            if not limit["allowed"]:
                return Response({"code": "BUSINESS_LIMIT_REACHED", "detail": BUSINESS_LIMIT_ERROR}, status=status.HTTP_409_CONFLICT)
        data = {key: request.data.get(key) for key in request.data.keys()}
        data["languages"] = self._decode_json_field(data, "languages", [])
        data["visibility"] = self._decode_json_field(data, "visibility", {})
        data["additional_category_ids"] = self._decode_json_field(data, "additional_category_ids", [])
        services_supplied = "services" in data
        data["products"] = self._decode_json_field(data, "products", [])
        data["services"] = self._decode_json_field(data, "services", [])
        data["why_suggestions"] = self._decode_json_field(data, "why_suggestions", [])
        data["why_custom_reasons"] = self._decode_json_field(data, "why_custom_reasons", [])
        data["onboarding_screens"] = self._decode_json_field(data, "onboarding_screens", {})
        data["gallery_state"] = self._decode_json_field(data, "gallery_state", {})
        data["contact_state"] = self._decode_json_field(data, "contact_state", {})
        required = ("name", "country_id", "description")
        if any(not str(data.get(field, "")).strip() for field in required):
            return Response({"code": "BUSINESS_REQUIRED_FIELDS", "detail": "Business name, country and description are required."}, status=status.HTTP_400_BAD_REQUEST)
        city_name = str(data.get("city_name") or "").strip()
        if not data.get("city_id") and not city_name:
            return Response({"code": "CITY_REQUIRED", "detail": "City is required. Choose a suggestion or enter the city where the business is based."}, status=status.HTTP_400_BAD_REQUEST)
        if len(city_name) > 120:
            return Response({"code": "CITY_INVALID", "detail": "City names must be 120 characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
        category_suggestion = str(data.get("category_suggestion") or "").strip()
        if not data.get("category_id") and not category_suggestion:
            return Response({"code": "CATEGORY_REQUIRED", "detail": "Choose a category or suggest a missing category."}, status=status.HTTP_400_BAD_REQUEST)
        account_verified = bool(request.user.is_authenticated and _verified_account(request.user))
        category = get_object_or_404(Category, pk=data["category_id"]) if data.get("category_id") else None
        if category_suggestion and category is None:
            category = resolve_category_term(category_suggestion)
            if category:
                category_suggestion = ""
                data["category_id"] = category.id
                data["category_suggestion"] = ""
            elif account_verified:
                # Verified owners may create a suggestion-backed category.
                category, _ = create_canonical_category(name=category_suggestion)
            else:
                # Unverified submissions must not create a public taxonomy row.
                category = Category.objects.filter(slug="uncategorized").first()
        if category and (not category.is_public or category.slug == "uncategorized"):
            return Response({"code": "CATEGORY_INVALID", "detail": "Choose a published canonical category."}, status=status.HTTP_400_BAD_REQUEST)
        primary_language = str(data.get("primary_language") or "").strip().lower()
        if primary_language not in SUPPORTED_LANGUAGES:
            return Response({"code": "PRIMARY_LANGUAGE_REQUIRED", "detail": "Choose a supported primary language before creating your business."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            additional_categories = resolve_additional_categories(
                data.get("additional_category_ids", []),
                primary_id=category.id if category else None,
            )
        except ValidationError as exc:
            return Response({"code": "BUSINESS_VALIDATION_ERROR", "detail": exc.message_dict}, status=status.HTTP_400_BAD_REQUEST)
        country = get_object_or_404(Country, pk=data["country_id"])
        city = get_object_or_404(City, pk=data["city_id"]) if data.get("city_id") else _resolve_or_create_city(country=country, name=city_name)
        if city and city.country_id != country.id:
            return Response({"code": "CITY_INVALID", "detail": "Choose a city from the selected country."}, status=status.HTTP_400_BAD_REQUEST)
        if city:
            city_name = city.name

        submitted_name = _normalized_business_name(data["name"])
        submitted_domain = _website_domain(data.get("website"))
        candidates = Business.objects.filter(city=city, country=country).select_related("city", "country") if city else Business.objects.none()
        duplicates = [
            item for item in candidates
            if _normalized_business_name(item.name) == submitted_name
            or (submitted_domain and _website_domain(item.website) == submitted_domain)
        ]
        if duplicates:
            return Response({"code": "BUSINESS_DUPLICATE", "detail": "A likely matching business already exists.", "duplicates": [{"id": item.id, "name": item.name, "slug": item.slug, "canonical_path": f"/en/claim?business={item.id}&slug={item.slug}", "listing_path": item.get_canonical_path("en")} for item in duplicates[:5]]}, status=status.HTTP_409_CONFLICT)

        submitted_account_email = str(data.get("email") or "").strip().lower()
        if request.user.is_authenticated:
            canonical_session_email = str(request.user.email or "").strip().lower()
            if submitted_account_email and submitted_account_email != canonical_session_email:
                return Response({"code": "ACCOUNT_EMAIL_MISMATCH", "detail": "This listing form is associated with a different signed-in account. Sign out and use the intended account email, or continue with the signed-in email."}, status=status.HTTP_409_CONFLICT)
            owner_email = canonical_session_email
        else:
            owner_email = (submitted_account_email or str(data.get("contact_email") or "").strip().lower())
        if not owner_email:
            return Response({"detail": "An email address is required so you can manage the listing."}, status=status.HTTP_400_BAD_REQUEST)
        publication_settings = BusinessPublicationSettings.objects.filter(pk=1).first()
        requires_manual_approval = bool(
            publication_settings and publication_settings.manual_approval_required
        )
        existing_user = None if request.user.is_authenticated else get_user_model().objects.select_for_update().filter(email__iexact=owner_email).first()
        if existing_user:
            limit = business_limit_status(existing_user)
            if not limit["allowed"]:
                if not request.user.is_authenticated:
                    return Response({"account_state": "verification_pending", "email": owner_email}, status=status.HTTP_202_ACCEPTED)
                return Response({"code": "BUSINESS_LIMIT_REACHED", "detail": BUSINESS_LIMIT_ERROR}, status=status.HTTP_409_CONFLICT)
        if existing_user and _verified_account(existing_user) and not settings.DEBUG:
            return Response({"account_state": "verification_pending", "email": owner_email}, status=status.HTTP_202_ACCEPTED)
        description = str(data.get("description") or "")
        if len(description) > Business.DESCRIPTION_MAX_LENGTH:
            return Response({"detail": f"Description must be {Business.DESCRIPTION_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
        website = _normalize_website(data.get("website"))
        if website is None:
            return Response({"code": "WEBSITE_INVALID", "detail": "Enter a valid website domain or an http(s) URL."}, status=status.HTTP_400_BAD_REQUEST)
        if len(website) > Business.WEBSITE_MAX_LENGTH:
            return Response({"detail": f"Website URLs must be {Business.WEBSITE_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
        products = [str(item).strip() for item in data.get("products", []) if str(item).strip()][:20] if isinstance(data.get("products"), list) else []
        legacy_products_services = list(products)
        # Older registration clients used one `products` array for both
        # products and services. Preserve that legacy content once as
        # services; never copy it into both MicroSite sections.
        if services_supplied and isinstance(data.get("services"), list):
            services = [str(item).strip() for item in data["services"] if str(item).strip()][:20]
        else:
            services, products = products, []
        why_suggestions = [str(item).strip() for item in data.get("why_suggestions", []) if str(item).strip()][:12] if isinstance(data.get("why_suggestions"), list) else []
        why_custom_reasons = [str(item).strip() for item in data.get("why_custom_reasons", []) if str(item).strip()][:12] if isinstance(data.get("why_custom_reasons"), list) else []
        offer_notes = str(data.get("offer_notes") or "").strip()
        why_text = str(data.get("why_text") or "").strip()
        source_data = {
            "about": description.strip(),
            "products_services": legacy_products_services,
            "services": services,
            "products": products,
            "primary_language": primary_language,
            "offer_notes": offer_notes,
            "why_text": why_text,
            "why_suggestions": why_suggestions,
            "why_custom_reasons": why_custom_reasons,
            "city_name": city_name,
            "category_suggestion": category_suggestion,
        }
        if isinstance(data["onboarding_screens"], dict):
            source_data["screens"] = data["onboarding_screens"]
        if isinstance(data["gallery_state"], dict):
            source_data["gallery"] = data["gallery_state"]
        if isinstance(data["contact_state"], dict):
            source_data["contact"] = data["contact_state"]
        services_text = "\n".join(services) or offer_notes
        why_content = "\n".join(item for item in [why_text, *why_suggestions, *why_custom_reasons] if item)
        logo_upload = request.FILES.get("logo")
        background_upload = request.FILES.get("background")
        gallery_uploads = request.FILES.getlist("gallery")[:4]
        uploads = [(logo_upload, "Logo", 5 * 1024 * 1024), (background_upload, "Background", 10 * 1024 * 1024)]
        uploads.extend((upload, "Gallery", 8 * 1024 * 1024) for upload in gallery_uploads)
        if any(upload for upload, *_ in uploads) and not account_verified:
            return Response({"detail": "Verify your account before uploading listing images. Submit the listing first, then upload images from your dashboard."}, status=status.HTTP_400_BAD_REQUEST)
        for upload, label, max_bytes in uploads:
            if upload and upload.size > max_bytes:
                return Response({"detail": f"{label} files must be {max_bytes // (1024 * 1024)} MB or smaller."}, status=status.HTTP_400_BAD_REQUEST)
            if upload:
                error = _validate_claim_image(upload, max_bytes=max_bytes)
                if error:
                    return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        business = Business.objects.create(
            name=str(data["name"]).strip(), category=category, city=city, country=country,
            tier="claimed" if request.user.is_authenticated else "free", source="owner_created", is_micro=True,
            # The approval requirement is snapshotted on the review record so
            # changing Operations settings cannot publish older submissions.
            # New submissions are published only after the shared eligibility
            # gate below has checked ownership, moderation and categories.
            is_published=False,
            description=description.strip(),
            description_2=services_text[:Business.SECTION_CONTENT_MAX_LENGTH],
            section_2_title="What We Do" if services_text else "",
            description_3=why_content[:Business.SECTION_CONTENT_MAX_LENGTH],
            section_3_title="Why Choose Us" if why_content else "",
            phone=str(data.get("phone", "")).strip(), whatsapp_number=str(data.get("whatsapp_number", "")).strip(), business_contact_email=str(data.get("contact_email") or "").strip().lower(), website=website,
            logo_url="" if logo_upload else str(data.get("logo_url", "")).strip(), address=str(data.get("address", "")).strip(), address_line1=str(data.get("address", "")).strip(),
            postal_code=str(data.get("postal_code", "")).strip(),
            spoken_languages=[primary_language, *[language for language in data.get("languages", []) if str(language).strip().lower() != primary_language]] if isinstance(data.get("languages"), list) else [primary_language],
            onboarding_source_data=source_data,
        )
        business.additional_categories.set(additional_categories)
        draft_data = data.copy()
        draft_data["services"] = [{"name": item, "description": ""} for item in services]
        draft_data["products"] = [{"name": item, "description": ""} for item in products]
        dashboard = {"region": str(data.get("region", "")).strip(), "city_name": city_name, "business_type": str(data.get("business_type", "")).strip(), "owner_name": str(data.get("owner_name", "")).strip(), "email": owner_email, "visibility": {"phone": True, "email": False, "website": True, "city": True, "region": True}}
        business.premium_sidebar = {"_dashboard": dashboard}
        business.save(update_fields=["premium_sidebar"])
        save_claimed_draft(business, normalize_claimed_draft(business, draft_data))
        claim = BusinessClaimRequest.objects.create(
            listing=business, name=str(data.get("owner_name") or (request.user.username if request.user.is_authenticated else owner_email)), email=owner_email,
            business_name=business.name, business_address=business.address_line1, business_post_code=str(data.get("postal_code", "")).strip(),
            owner=request.user if request.user.is_authenticated else None,
            status="verified" if account_verified else "pending", verified_at=timezone.now() if account_verified else None,
        )
        review = BusinessSubmissionReview.objects.create(
            claim=claim,
            requires_approval=requires_manual_approval,
            status="pending" if requires_manual_approval else "not_required",
        )
        BusinessApprovalAudit.objects.create(
            claim=claim,
            actor=request.user if request.user.is_authenticated else None,
            action="submission_received",
            details={
                "business_id": business.pk,
                "requires_approval": review.requires_approval,
                "email_verified_at_submission": account_verified,
            },
        )
        if account_verified and not requires_manual_approval and not category_suggestion:
            _publish_verified_owner_created_claim(claim)
        queue_operations_notification(
            "business_submission",
            f"business-submission:claim:{claim.pk}",
            claim=claim,
        )
        if category_suggestion:
            queue_operations_notification(
                "suspicious_registration",
                f"suspicious-registration:claim:{claim.pk}:category-review",
                claim=claim,
                reason="Unrecognized category suggestion requires staff review.",
            )
        account_created = False
        account_state = "authenticated" if request.user.is_authenticated else "verification_sent"
        verification_token = None
        live_notification_queued = False
        if request.user.is_authenticated:
            user = request.user
            if business.is_published:
                notify_after_commit(send_claim_received_notification, claim)
                live_notification_queued = True
        else:
            user = existing_user
            if user is None:
                user = get_user_model().objects.create_user(username=owner_email, email=owner_email, password=None, is_active=True)
                account_created = True
                queue_operations_notification(
                    "account_registration",
                    f"account-registration:user:{user.pk}",
                    user=user,
                )
                request.session["verification_recovery_user"] = user.pk
            claim.owner = user
            claim.save(update_fields=["owner"])
            if _authenticate_local_debug_onboarding(request, user, claim):
                account_state = "debug_authenticated"
                live_notification_queued = True
            elif account_created:
                verification_token = self._send_listing_verification(user, claim)
            elif not _verified_account(user):
                verification_token = self._send_listing_verification(user, claim)
                account_state = "verification_resent"
        if request.user.is_authenticated and not account_verified:
            verification_token = self._send_listing_verification(user, claim)

        if category_suggestion and account_verified:
            transaction.on_commit(lambda: ensure_category_suggestion(proposed_name=category_suggestion, listing=business, user=request.user, email=owner_email))

        def save_media():
            # Preserve the committed draft if optional upload processing fails.
            # Reload it so a fast verification cannot be overwritten here.
            if not (logo_upload or background_upload or gallery_uploads):
                return
            try:
                with transaction.atomic():
                    current = Business.objects.select_for_update().get(pk=business.pk)
                    media_draft = dict(claim.private_draft or {}) if claim.status == "pending" else dict(claimed_listing_container(current).get("draft") or {})
                    fields = []
                    if logo_upload:
                        current.logo_file = logo_upload
                        fields.append("logo_file")
                    if background_upload:
                        current.claimed_background_file = background_upload
                        fields.append("claimed_background_file")
                    if fields:
                        current.save(update_fields=fields)
                    if logo_upload:
                        media_draft["logo_url"] = browser_media_url(current.logo_file.url)
                    if background_upload:
                        media_draft["background_image"] = browser_media_url(current.claimed_background_file.url)
                    if gallery_uploads:
                        media_draft["gallery_images"] = [browser_media_url(default_storage.url(default_storage.save(f"claimed_listing_gallery/{business.pk}/{uuid.uuid4().hex}_{upload.name}", upload))) for upload in gallery_uploads]
                    if claim.status == "pending":
                        claim.private_draft = media_draft
                        claim.save(update_fields=["private_draft"])
                    else:
                        save_claimed_draft(current, media_draft)
            except Exception as exc:
                event("media_failed", business_id=business.pk, error_type=type(exc).__name__)
        transaction.on_commit(save_media)
        # Publication is already committed as part of this transaction, so
        # the confirmation email can truthfully say that the listing is live.
        if business.is_published and not live_notification_queued:
            notify_after_commit(send_claim_received_notification, claim)
        if claim.status != "verified" and not request.user.is_authenticated:
            return Response({"account_state": "verification_pending", "email": owner_email}, status=status.HTTP_202_ACCEPTED)
        return Response({"id": business.id, "name": business.name, "slug": business.slug, "canonical_path": business.get_canonical_path("en"), "claim_status": claim.status, "pending_token": str(claim.verification_token), "verification_token": str(verification_token.token) if verification_token and settings.DEBUG else "", "account_created": account_created, "account_state": account_state, "city_name": city_name, "email": owner_email, "tier": business.tier}, status=status.HTTP_201_CREATED)


def owned_businesses(user):
    owner_id = getattr(user, "pk", None)
    owner_query = Q(businessclaimrequest__owner_id=owner_id) if owner_id else Q(pk__in=[])
    return Business.objects.filter(
        businessclaimrequest__status__in=["pending", "verified"],
    ).filter(owner_query | Q(businessclaimrequest__owner__isnull=True, businessclaimrequest__email__iexact=user.email)).select_related("country", "city", "town", "category").distinct()


def verified_owned_businesses(user):
    owner_id = getattr(user, "pk", None)
    owner_query = Q(businessclaimrequest__owner_id=owner_id, businessclaimrequest__status="verified") if owner_id else Q(pk__in=[])
    email_query = Q(
        businessclaimrequest__owner__isnull=True,
        businessclaimrequest__email__iexact=user.email,
        businessclaimrequest__status="verified",
    )
    return Business.objects.filter(owner_query | email_query).select_related("country", "city", "town", "category").distinct()


def _location_payload(item):
    return {
        "id": item.id,
        "country_id": item.country_id,
        "city_id": item.city_id,
        "country": {"id": item.country_id, "name": item.country.name},
        "city": {"id": item.city_id, "name": item.city.name},
        "label": item.label,
        "address": item.address,
        "postal_code": item.postal_code,
        "phone": item.phone,
    }


def _service_area_payload(item):
    return {
        "id": item.id,
        "country_id": item.country_id,
        "city_id": item.city_id,
        "country": {"id": item.country_id, "name": item.country.name} if item.country else None,
        "city": {"id": item.city_id, "name": item.city.name} if item.city else None,
        "label": item.label,
    }


def _owned_location_business(request, business_id):
    return get_object_or_404(verified_owned_businesses(request.user), pk=business_id)


def _canonical_location(data, *, require_city=False, require_country=False):
    try:
        country_id = int(data.get("country_id")) if data.get("country_id") not in (None, "") else None
        city_id = int(data.get("city_id")) if data.get("city_id") not in (None, "") else None
    except (TypeError, ValueError):
        raise ValidationError("Country and city must use canonical IDs.")
    if require_country and not country_id:
        raise ValidationError("Country is required.")
    if require_city and not city_id:
        raise ValidationError("City is required.")
    country = Country.objects.filter(pk=country_id).first() if country_id else None
    city = City.objects.select_related("country").filter(pk=city_id).first() if city_id else None
    if country_id and not country:
        raise ValidationError("Country not found.")
    if city_id and not city:
        raise ValidationError("City not found.")
    if city and country and city.country_id != country.id:
        raise ValidationError("City does not belong to the selected country.")
    return country, city


class DashboardBusinessPhysicalLocationsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        business = _owned_location_business(request, business_id)
        try:
            country, city = _canonical_location(request.data, require_city=True, require_country=True)
            if city.id == business.city_id:
                raise ValidationError("The main location is already recorded on the business.")
            item = BusinessPhysicalLocation.objects.create(
                business=business, country=country, city=city,
                label=str(request.data.get("label") or "Branch").strip()[:120],
                address=str(request.data.get("address") or "").strip()[:255],
                postal_code=str(request.data.get("postal_code") or "").strip()[:40],
                phone=str(request.data.get("phone") or "").strip()[:80],
            )
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except IntegrityError:
            return Response({"detail": "This physical location already exists."}, status=status.HTTP_409_CONFLICT)
        return Response(_location_payload(item), status=status.HTTP_201_CREATED)


class DashboardBusinessPhysicalLocationDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, business_id, location_id):
        business = _owned_location_business(request, business_id)
        item = get_object_or_404(BusinessPhysicalLocation.objects.select_related("country", "city"), pk=location_id, business=business)
        try:
            country, city = _canonical_location(request.data, require_city=True, require_country=True)
            if city.id == business.city_id:
                raise ValidationError("The main location is already recorded on the business.")
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        for field, max_length in (("label", 120), ("address", 255), ("postal_code", 40), ("phone", 80)):
            if field in request.data:
                setattr(item, field, str(request.data.get(field) or "").strip()[:max_length])
        item.country, item.city = country, city
        try:
            item.save()
        except IntegrityError:
            return Response({"detail": "This physical location already exists."}, status=status.HTTP_409_CONFLICT)
        return Response(_location_payload(item), status=status.HTTP_200_OK)

    def delete(self, request, business_id, location_id):
        business = _owned_location_business(request, business_id)
        item = get_object_or_404(BusinessPhysicalLocation, pk=location_id, business=business)
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DashboardBusinessServiceAreasView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        business = _owned_location_business(request, business_id)
        try:
            country, city = _canonical_location(request.data, require_country=True)
            if not city and not country:
                raise ValidationError("A service country or city is required.")
            if city:
                country = city.country
                duplicate = BusinessServiceArea.objects.filter(business=business, city=city).exists()
                if BusinessPhysicalLocation.objects.filter(business=business, city=city).exists():
                    return Response({"detail": "A physical location already covers this city."}, status=status.HTTP_409_CONFLICT)
            else:
                duplicate = BusinessServiceArea.objects.filter(business=business, country=country, city__isnull=True).exists()
            if duplicate:
                return Response({"detail": "This service area already exists."}, status=status.HTTP_409_CONFLICT)
            item = BusinessServiceArea.objects.create(
                business=business, country=country, city=city,
                label=str(request.data.get("label") or "").strip()[:120],
            )
        except ValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(_service_area_payload(item), status=status.HTTP_201_CREATED)


class DashboardBusinessServiceAreaDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, business_id, area_id):
        business = _owned_location_business(request, business_id)
        item = get_object_or_404(BusinessServiceArea, pk=area_id, business=business)
        item.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def dashboard_payload(business, request):
    claims = BusinessClaimRequest.objects.filter(listing=business).filter(
        Q(owner=request.user) | Q(owner__isnull=True, email__iexact=request.user.email)
    )
    # A verified ownership claim is authoritative. A later duplicate/pending
    # request must not make an already verified owner look unverified.
    claim = claims.filter(status="verified").order_by("-created_at").first()
    if claim is None:
        claim = claims.order_by("-created_at").first()
    data = BusinessSerializer(business, context={"request": request}).data
    if settings.DEBUG and getattr(settings, "GENERATED_ENGINE_DRAFTS_ENABLED", False) and claim and claim.status == "verified":
        data["generated_draft_editor_url"] = f"/local-generated-engine/businesses/{business.pk}/editor"
    claimed = claimed_listing_container(business)
    draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else None
    if draft:
        for field in ("name", "description", "about_rich", "why_choose_items", "microsite_videos", "microsite_featured_video_id", "youtube_channel_url", "videos_section_title", "section_1_title", "description_2", "section_2_title", "description_3", "section_3_title", "microsite_section_titles", "microsite_menu_labels", "why_choose_reasons", "source_content_language", "address", "address_line1", "postal_code", "phone", "contact_email", "whatsapp_number", "website", "logo_url", "image_url", "background_image", "gallery_images", "about_image", "about_image_disabled", "microsite_contact_map_enabled", "microsite_contact_qr_enabled", "microsite_backgrounds", "microsite_appearance", "overlay_color", "overlay_opacity", "accent_color", "card_background_color", "card_text_color", "card_secondary_text_color", "languages", "visibility", "additional_category_ids", "city_name", "services", "products", "microsite_services", "opening_hours", "microsite_timezone", "faq_items", "section_enabled", "microsite_page_order"):
            if field in draft:
                data[field] = draft[field]
        data["region"] = draft.get("region", "")
        data["business_type"] = draft.get("business_type", "")
        data["owner_name"] = draft.get("owner_name", "")
        data["email"] = draft.get("email", "")
        # Draft category selections are part of the owner's saved listing
        # state. Keep the dashboard response consistent while older drafts
        # are being persisted to the canonical Business relationships.
        if "category_id" in draft:
            data["category_id"] = draft.get("category_id")
        if "additional_category_ids" in draft:
            data["additional_category_ids"] = draft.get("additional_category_ids", [])
    data["claimed_listing_status"] = claimed.get("status", "draft") if claimed else "draft"
    data["claimed_listing_draft"] = draft or {}
    if data.get("about_rich"):
        from listings.microsite_rich_text import sanitize_about_rich
        data["about_rich"] = sanitize_about_rich(data["about_rich"])[0]
    data["onboarding_source_data"] = business.onboarding_source_data if isinstance(business.onboarding_source_data, dict) else {}
    data["physical_locations"] = [
        {"id": item.id, "country_id": item.country_id, "city_id": item.city_id,
         "country": {"id": item.country_id, "name": item.country.name},
         "city": {"id": item.city_id, "name": item.city.name}, "label": item.label,
         "address": item.address, "postal_code": item.postal_code}
        for item in business.physical_locations.select_related("country", "city").all()
    ]
    data["service_areas"] = [
        {"id": item.id, "country_id": item.country_id, "city_id": item.city_id,
         "country": {"id": item.country_id, "name": item.country.name} if item.country_id else None,
         "city": {"id": item.city_id, "name": item.city.name} if item.city_id else None,
         "label": item.label}
        for item in business.service_areas.select_related("country", "city").all()
    ]
    pending_suggestion = CategorySuggestion.objects.filter(listing=business, status="pending").order_by("-created_at").first()
    data["pending_category_suggestion"] = pending_suggestion.proposed_name if pending_suggestion else ""
    data["category_is_public"] = bool(business.category_id and business.category and business.category.is_public)
    # Dashboard users must see stored values even when those values are hidden publicly.
    dashboard = (business.premium_sidebar or {}).get("_dashboard", {})
    data.update({
        "category_id": business.category_id,
        "additional_category_ids": list(business.additional_categories.values_list("id", flat=True)),
        "city_id": business.city_id,
        "city_name": data.get("city_name", dashboard.get("city_name", data["onboarding_source_data"].get("city_name", ""))),
        "region": data.get("region", dashboard.get("region", "")),
        "business_type": data.get("business_type", dashboard.get("business_type", "")),
        "owner_name": dashboard.get("owner_name", ""),
        "email": dashboard.get("email", ""),
        "visibility": data.get("visibility", dashboard.get("visibility", {})),
        "claim_status": claim.status if claim else "pending",
        "password_setup_required": not request.user.has_usable_password(),
        "accent_color": business.accent_color or "#2563EB",
        "contact_email": data.get("contact_email", business.business_contact_email),
        "whatsapp_number": data.get("whatsapp_number", business.whatsapp_number),
        "languages": data.get("languages", business.spoken_languages or []),
        "section_1_title": data.get("section_1_title", business.section_1_title),
        "description_2": data.get("description_2", business.description_2),
        "section_2_title": data.get("section_2_title", business.section_2_title),
        "description_3": data.get("description_3", business.description_3),
        "section_3_title": data.get("section_3_title", business.section_3_title),
        "why_choose_reasons": data.get("why_choose_reasons", []),
        "background_image": data.get("background_image", ""),
        "gallery_images": data.get("gallery_images", []),
        "about_image": data.get("about_image", ""),
        "about_image_disabled": bool(data.get("about_image_disabled", False)),
        "overlay_color": data.get("overlay_color", "#0F172A"),
        "overlay_opacity": data.get("overlay_opacity", 0.72),
        "card_background_color": data.get("card_background_color", "#0F172A"),
        "card_text_color": data.get("card_text_color", "#FFFFFF"),
        "card_secondary_text_color": data.get("card_secondary_text_color", "#DBEAFE"),
        "services": data.get("services", dashboard.get("services", [])),
        "products": data.get("products", []),
        "microsite_services": data.get("microsite_services", []),
        "opening_hours": data.get("opening_hours", dashboard.get("opening_hours", [])),
        "faq_items": data.get("faq_items", []),
        "section_enabled": data.get("section_enabled", {}),
        "microsite_page_order": data.get("microsite_page_order"),
        "microsite_page_order": data.get("microsite_page_order"),
        "microsite_page_order_default": platform_page_order(),
    })
    website = (business.premium_sidebar or {}).get("_website")
    if isinstance(website, dict):
        # Hydrate older drafts so the private preview receives the current
        # structure without resetting any owner-authored website content.
        website = _website_draft(business)
    if isinstance(website, dict):
        website = {
            **website,
            "entitlement": {
                "attribution_visibility_unlocked": _website_attribution_eligible(business),
            },
        }
        trial = website.get("trial") if isinstance(website.get("trial"), dict) else {}
        data["generated_website"] = {
            "status": website.get("status", "draft"),
            "page_title": website.get("page_title") or business.name,
            "target_location": website.get("target_location", ""),
            "trial": trial,
            "website": website,
            "public_url": f"/en/generated/{website.get('website_slug')}" if website.get("status") == "published" and website.get("website_slug") else "",
        }
    visibility = dashboard.get("visibility", {})
    if visibility.get("phone", True) is False:
        data["phone"] = business.phone
    if visibility.get("website", True) is False:
        data["website"] = business.website
    if visibility.get("city", True) is False:
        data["city"] = CitySerializer(business.city).data if business.city else None
    return normalize_browser_media(data)


class DashboardBusinessesView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        businesses = verified_owned_businesses(request.user)
        return Response({"results": [dashboard_payload(item, request) for item in businesses], "business_limit": business_limit_status(request.user)})


class DashboardBusinessDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def get_owned(self, request, business_id):
        return get_object_or_404(verified_owned_businesses(request.user), pk=business_id)

    def get(self, request, business_id):
        return Response(dashboard_payload(self.get_owned(request, business_id), request))

    @transaction.atomic
    def patch(self, request, business_id):
        business = self.get_owned(request, business_id)
        # Only verified claims can persist changes; pending claims remain readable.
        if not BusinessClaimRequest.objects.filter(listing=business, email__iexact=request.user.email, status="verified").exists():
            return Response({"detail": "Ownership verification is required before saving changes."}, status=status.HTTP_403_FORBIDDEN)

        dashboard = dict((business.premium_sidebar or {}).get("_dashboard", {}))
        for field in EDITABLE_FIELDS:
            if field in request.data:
                if field in {"name", "phone", "description", "website", "logo_url", "image_url", "address", "address_line1", "postal_code"}:
                    value = request.data[field] or ""
                    if field == "website" and len(str(value)) > Business.WEBSITE_MAX_LENGTH:
                        return Response({"detail": f"Website URLs must be {Business.WEBSITE_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
                    if field == "description" and len(str(value)) > Business.DESCRIPTION_MAX_LENGTH:
                        return Response({"detail": f"Description must be {Business.DESCRIPTION_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
                    setattr(business, field, value)
                else:
                    dashboard[field] = request.data[field] or ""

        if "accent_color" in request.data:
            accent = _safe_accent(request.data.get("accent_color"))
            if accent is None:
                return Response({"detail": "Choose a supported listing color."}, status=status.HTTP_400_BAD_REQUEST)
            business.accent_color = accent

        if "category_id" in request.data:
            category = Category.objects.filter(pk=request.data["category_id"], is_public=True).exclude(slug="uncategorized").first()
            if category is None:
                return Response({"detail": "Choose a published canonical category."}, status=status.HTTP_400_BAD_REQUEST)
            business.category = category
        if "additional_category_ids" in request.data or "category_id" in request.data:
            try:
                set_additional_categories(
                    business,
                    request.data.get("additional_category_ids", list(business.additional_categories.values_list("id", flat=True))),
                    primary_id=request.data.get("category_id", business.category_id),
                )
            except ValidationError as exc:
                return Response({"detail": exc.message_dict}, status=status.HTTP_400_BAD_REQUEST)
        if "city_id" in request.data:
            business.city = City.objects.filter(pk=request.data["city_id"]).first()
        if "country_id" in request.data:
            business.country = Country.objects.filter(pk=request.data["country_id"]).first()

        visibility = request.data.get("visibility")
        if visibility is not None:
            if not isinstance(visibility, dict) or not set(visibility).issubset(VISIBILITY_FIELDS):
                return Response({"detail": "Invalid visibility settings."}, status=status.HTTP_400_BAD_REQUEST)
            dashboard["visibility"] = {
                key: bool(value) for key, value in visibility.items()
            }
        business.premium_sidebar = {**(business.premium_sidebar or {}), "_dashboard": dashboard}
        business.save()
        return Response(dashboard_payload(business, request))


class DashboardClaimedListingDraftView(APIView):
    permission_classes = [IsAuthenticated]

    def get_business(self, request, business_id):
        return get_object_or_404(verified_owned_businesses(request.user), pk=business_id)

    def get(self, request, business_id):
        business = _claimed_business_for_private_editing(request, business_id)
        return Response(dashboard_payload(business, request))

    @transaction.atomic
    def patch(self, request, business_id):
        """Reset one saved owner appearance override without touching other draft fields."""
        business = _claimed_business_for_private_editing(request, business_id)
        section = str(request.data.get("reset_appearance_section") or "")
        if section not in self.APPEARANCE_SECTIONS:
            return Response({"detail": "Choose a valid MicroSite section."}, status=status.HTTP_400_BAD_REQUEST)

        sidebar = deepcopy(business.premium_sidebar) if isinstance(business.premium_sidebar, dict) else {}
        claimed = sidebar.get("_claimed_listing") if isinstance(sidebar.get("_claimed_listing"), dict) else {}
        draft = deepcopy(claimed.get("draft")) if isinstance(claimed.get("draft"), dict) else {}
        appearances = draft.get("microsite_appearance") if isinstance(draft.get("microsite_appearance"), dict) else {}
        backgrounds = draft.get("microsite_backgrounds") if isinstance(draft.get("microsite_backgrounds"), dict) else {}
        appearances = dict(appearances)
        backgrounds = dict(backgrounds)
        appearances.pop(section, None)
        backgrounds.pop(section, None)
        draft["microsite_appearance"] = appearances
        draft["microsite_backgrounds"] = backgrounds
        claimed["draft"] = draft
        sidebar["_claimed_listing"] = claimed
        business.premium_sidebar = sidebar
        business.save(update_fields=["premium_sidebar"])
        return Response(dashboard_payload(business, request))

    @transaction.atomic
    def put(self, request, business_id):
        business = _claimed_business_for_private_editing(request, business_id)
        from listings.services.business_translation import saved_snapshot
        previous_translation_snapshot = saved_snapshot(business, "draft")
        try:
            draft = normalize_claimed_draft(business, request.data)
        except ValueError as error:
            return Response({"detail": str(error)}, status=400)
        # Seed the editor once with removable factual FAQs. Never replace an
        # owner-authored FAQ list, including an empty list saved after every
        # starter suggestion was removed.
        if not draft["faq_items"] and not draft.get("faq_suggestions_seeded"):
            draft["faq_items"] = _initial_microsite_faq_suggestions(business, draft)
            draft["faq_suggestions_seeded"] = True
            if draft["faq_items"] and draft["section_enabled"].get("faq") is not False:
                draft["section_enabled"] = {**draft["section_enabled"], "faq": True}
        if len(draft["website"]) > Business.WEBSITE_MAX_LENGTH:
            return Response({"detail": f"Website URLs must be {Business.WEBSITE_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
        for field in ("description", "description_2", "description_3"):
            if len(draft[field]) > Business.SECTION_CONTENT_MAX_LENGTH:
                # Older listings may already contain a longer general Business
                # description. Preserve it unchanged while the new MicroSite
                # editor caps newly edited section content at 350 characters.
                if field == "description" and draft[field] == str(business.description or "").strip():
                    continue
                return Response({"detail": f"{field} must be {Business.SECTION_CONTENT_MAX_LENGTH} characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
        country = Country.objects.filter(pk=draft.get("country_id")).first() if draft.get("country_id") else None
        city = City.objects.filter(pk=draft.get("city_id")).first() if draft.get("city_id") else None
        if not country:
            return Response({"detail": "Choose a valid country."}, status=status.HTTP_400_BAD_REQUEST)
        if city is None and draft.get("city_name"):
            if len(draft["city_name"]) > 120:
                return Response({"detail": "City names must be 120 characters or fewer."}, status=status.HTTP_400_BAD_REQUEST)
            city = _resolve_or_create_city(country=country, name=draft["city_name"])
        if city and city.country_id != country.id:
            return Response({"detail": "Choose a city within the selected country."}, status=status.HTTP_400_BAD_REQUEST)
        if city:
            draft["city_id"] = city.id
            draft["city_name"] = city.name
        selected_category = Category.objects.filter(
            pk=draft.get("category_id"), is_public=True,
        ).exclude(slug="uncategorized").first() if draft.get("category_id") else None
        try:
            additional_categories = resolve_additional_categories(
                draft.get("additional_category_ids", []),
                primary_id=selected_category.id if selected_category else None,
            )
        except ValidationError as exc:
            return Response({"detail": exc.message_dict}, status=status.HTTP_400_BAD_REQUEST)
        draft["additional_category_ids"] = [item.id for item in additional_categories]
        if selected_category and not draft.get("category_suggestion"):
            business.name = draft["name"]
            business.category = selected_category
            business.additional_categories.set(additional_categories)
            resolve_pending_category_suggestions(listing=business, category=selected_category)
            business.country = country
            business.city = city
            business.save(update_fields=["name", "category", "country", "city"])
        elif draft["name"] != business.name:
            # The claimed draft is also the normal owner edit path. Keep the
            # canonical Business identity in sync without transforming the
            # submitted Unicode string.
            business.name = draft["name"]
            business.country = country
            business.city = city
            business.save(update_fields=["name", "country", "city"])
        elif business.country_id != country.id or business.city_id != (city.id if city else None):
            business.country = country
            business.city = city
            business.save(update_fields=["country", "city"])
        claimed = save_claimed_draft(business, draft)
        try:
            from listings.services.business_translation import sync_micro_site_translations_after_save
            with transaction.atomic():
                translation_update = sync_micro_site_translations_after_save(
                    business,
                    previous_translation_snapshot,
                    saved_snapshot(business, "draft"),
                    registered_at=request.user.date_joined,
                )
        except Exception as error:
            # Translation work is best-effort; an unavailable queue must not
            # discard the owner's successfully saved source content.
            logger.warning(
                "microsite_translation_queue_unavailable business_id=%s error=%s",
                business.pk, type(error).__name__,
            )
            translation_update = {'queued': False, 'reason': 'temporarily_unavailable', 'field_keys': []}
        # Keep the owner-facing MicroSite save authoritative. Website sync is
        # best-effort and deliberately cannot turn a successfully saved
        # MicroSite draft into an error merely because its private website
        # representation needs attention.
        website_sync = _sync_generated_website_after_microsite_save(business)
        return Response({"business_id": business.id, "claimed_listing_status": claimed.get("status", "draft"), "claimed_listing_draft": draft, "translation_update": translation_update, "website_sync": website_sync, **dashboard_payload(business, request)})


class DashboardClaimedListingPublishView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        review = BusinessSubmissionReview.objects.filter(
            claim__listing=business,
            claim__status="verified",
        ).select_related("claim", "claim__owner").first()
        if review:
            from listings.business_approvals import submission_publication_block_reason

            reason = submission_publication_block_reason(review.claim)
            if reason:
                return Response({"detail": reason}, status=status.HTTP_409_CONFLICT)
        claimed = claimed_listing_container(business)
        draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else None
        if not draft:
            return Response({"detail": "Prepare your Claimed Listing before publishing."}, status=status.HTTP_400_BAD_REQUEST)
        if CategorySuggestion.objects.filter(listing=business, status="pending").exists():
            return Response({"detail": "Your suggested category is awaiting review."}, status=status.HTTP_400_BAD_REQUEST)
        category = Category.objects.filter(pk=draft.get("category_id"), is_public=True).exclude(slug="uncategorized").first()
        if not category:
            return Response({"detail": "Choose a published canonical category before publishing."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            additional_categories = resolve_additional_categories(
                draft.get("additional_category_ids", []),
                primary_id=category.id,
            )
        except ValidationError as exc:
            return Response({"detail": exc.message_dict}, status=status.HTTP_400_BAD_REQUEST)
        draft["additional_category_ids"] = [item.id for item in additional_categories]
        if not draft.get("name") or not draft.get("description"):
            return Response({"detail": "Add a business name and description before publishing."}, status=status.HTTP_400_BAD_REQUEST)
        published = dict(draft)
        if not str(published.get("logo_url") or "").strip():
            published["logo_url"] = _website_logo_from_business(business)
        claimed["published"] = published
        claimed["status"] = "published"
        sidebar = dict(business.premium_sidebar or {})
        sidebar["_claimed_listing"] = claimed
        business.premium_sidebar = sidebar
        business.tier = "claimed"
        business.is_published = True
        business.category = category
        business.additional_categories.set(additional_categories)
        business.save(update_fields=["premium_sidebar", "tier", "is_published", "category"])
        from listings.services.business_translation import enqueue as enqueue_business_translation
        # Promote only manual edits that match the exact newly published source.
        # queue_work=False keeps translation providers/workers fully idle.
        enqueue_business_translation(business, channel="published", promote_draft_owner_edits=True, queue_work=False)
        return Response(dashboard_payload(business, request))


class DashboardClaimedListingUnpublishView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        claimed = claimed_listing_container(business)
        if not claimed.get("published"):
            return Response({"detail": "This Claimed Listing is already unpublished."}, status=status.HTTP_400_BAD_REQUEST)
        # Keep the draft for the owner, but remove the public snapshot. The
        # tier remains claimed so the owner can republish without reclaiming;
        # is_published is cleared so explicit unpublish remains private.
        claimed["published"] = None
        claimed["status"] = "draft"
        sidebar = dict(business.premium_sidebar or {})
        sidebar["_claimed_listing"] = claimed
        business.premium_sidebar = sidebar
        business.is_published = False
        business.save(update_fields=["premium_sidebar", "is_published"])
        return Response(dashboard_payload(business, request))


class DashboardBusinessLogoView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    max_logo_bytes = 5 * 1024 * 1024

    def get_owned(self, request, business_id):
        return _verified_business(request, business_id)

    def post(self, request, business_id):
        business = self.get_owned(request, business_id)
        upload = request.FILES.get("logo")
        if not upload:
            return Response({"detail": "Choose a logo image to upload."}, status=status.HTTP_400_BAD_REQUEST)
        error = _validate_claim_image(upload, max_bytes=self.max_logo_bytes)
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        business.logo_file = upload
        business.save(update_fields=["logo_file"])
        logo_url = browser_media_url(business.logo_file.url)
        draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
        draft["logo_url"] = logo_url
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        payload = dashboard_payload(business, request)
        payload["logo_url"] = logo_url
        return Response(payload)

    def delete(self, request, business_id):
        business = self.get_owned(request, business_id)
        if business.logo_file:
            business.logo_file.delete(save=False)
        business.logo_file = None
        business.save(update_fields=["logo_file"])
        draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
        draft["logo_url"] = ""
        save_claimed_draft(business, draft)
        return Response(dashboard_payload(business, request))


class DashboardClaimedListingBackgroundView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    max_background_bytes = 10 * 1024 * 1024

    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        upload = request.FILES.get("background")
        section = str(request.data.get("section") or "business").strip()
        if not upload:
            return Response({"detail": "Choose a background image."}, status=status.HTTP_400_BAD_REQUEST)
        error = _validate_claim_image(upload, max_bytes=self.max_background_bytes)
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        valid_sections = {"business", "about", "what_we_do", "why_choose", "products", "services", "photos", "videos", "hours", "faq", "contact"}
        if section not in valid_sections:
            return Response({"detail": "Choose a valid MicroSite section."}, status=status.HTTP_400_BAD_REQUEST)
        if section != "business":
            stored = default_storage.save(f"claimed_listing_backgrounds/{business.id}/{section}_{uuid.uuid4().hex}_{upload.name}", upload)
            background_url = browser_media_url(default_storage.url(stored))
            draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
            backgrounds = dict(draft.get("microsite_backgrounds", {}))
            appearances = dict(draft.get("microsite_appearance", {}))
            backgrounds[section] = background_url
            appearances[section] = {**dict(appearances.get(section, {})), "background_image": background_url}
            draft["microsite_backgrounds"] = backgrounds
            draft["microsite_appearance"] = appearances
            save_claimed_draft(business, draft)
            _sync_generated_website_after_microsite_save(business)
            payload = dashboard_payload(business, request)
            payload["claimed_listing_draft"] = {**payload.get("claimed_listing_draft", {}), "microsite_backgrounds": backgrounds, "microsite_appearance": appearances}
            return Response(payload)
        business.claimed_background_file = upload
        business.save(update_fields=["claimed_background_file"])
        background_url = browser_media_url(business.claimed_background_file.url)
        draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
        draft["background_image"] = background_url
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        payload = dashboard_payload(business, request)
        payload["background_image"] = background_url
        payload["claimed_listing_draft"] = {**payload.get("claimed_listing_draft", {}), "background_image": background_url}
        return Response(payload)

    def delete(self, request, business_id):
        business = _verified_business(request, business_id)
        section = str(request.query_params.get("section") or "business").strip()
        valid_sections = {"business", "about", "what_we_do", "why_choose", "products", "services", "photos", "videos", "hours", "faq", "contact"}
        if section not in valid_sections:
            return Response({"detail": "Choose a valid MicroSite section."}, status=status.HTTP_400_BAD_REQUEST)
        if section != "business":
            draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
            backgrounds = dict(draft.get("microsite_backgrounds", {}))
            appearances = dict(draft.get("microsite_appearance", {}))
            backgrounds.pop(section, None)
            if section in appearances:
                appearance = dict(appearances[section])
                for key in (
                    "background_mode", "background_image", "background_color",
                    "gradient_color_1", "gradient_color_2", "gradient_direction",
                ):
                    appearance.pop(key, None)
                # Keep an empty section marker so older dashboard payloads can
                # distinguish an explicit reset from an unavailable section;
                # the resolver treats it as no business override.
                appearances[section] = appearance
            draft["microsite_backgrounds"] = backgrounds
            draft["microsite_appearance"] = appearances
            save_claimed_draft(business, draft)
            _sync_generated_website_after_microsite_save(business)
            payload = dashboard_payload(business, request)
            payload["claimed_listing_draft"] = {**payload.get("claimed_listing_draft", {}), "microsite_backgrounds": backgrounds, "microsite_appearance": appearances}
            return Response(payload)
        if business.claimed_background_file:
            business.claimed_background_file.delete(save=False)
        business.claimed_background_file = None
        business.save(update_fields=["claimed_background_file"])
        draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
        draft["background_image"] = business.image_url or ""
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        return Response(dashboard_payload(business, request))


class DashboardClaimedListingGalleryView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    max_image_bytes = 10 * 1024 * 1024

    def get_business(self, request, business_id):
        return _verified_business(request, business_id)

    @staticmethod
    def _slot(request):
        try:
            slot = int(request.data.get("slot", request.query_params.get("slot", -1)))
        except (TypeError, ValueError):
            slot = -1
        return slot if 0 <= slot < 4 else None

    @staticmethod
    def _delete_media_url(value):
        parsed = urlparse(str(value or ""))
        path = parsed.path or str(value or "")
        media_url = str(settings.MEDIA_URL or "/media/")
        if path.startswith(media_url):
            default_storage.delete(path[len(media_url):].lstrip("/"))

    def post(self, request, business_id):
        business = self.get_business(request, business_id)
        slot = self._slot(request)
        upload = request.FILES.get("image")
        if slot is None:
            return Response({"detail": "Choose a gallery position from 1 to 4."}, status=status.HTTP_400_BAD_REQUEST)
        if not upload:
            return Response({"detail": "Choose a business photo to upload."}, status=status.HTTP_400_BAD_REQUEST)
        error = _validate_claim_image(upload, max_bytes=self.max_image_bytes)
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        claimed = claimed_listing_container(business)
        draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else normalize_claimed_draft(business, {})
        gallery = list(draft.get("gallery_images", [])) if isinstance(draft.get("gallery_images"), list) else []
        gallery = (gallery + [""] * 4)[:4]
        self._delete_media_url(gallery[slot])
        stored = default_storage.save(f"claimed_listing_gallery/{business.id}/{uuid.uuid4().hex}_{upload.name}", upload)
        gallery[slot] = browser_media_url(default_storage.url(stored))
        draft["gallery_images"] = gallery
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        return Response(dashboard_payload(business, request))

    def delete(self, request, business_id):
        business = self.get_business(request, business_id)
        slot = self._slot(request)
        if slot is None:
            return Response({"detail": "Choose a gallery position from 1 to 4."}, status=status.HTTP_400_BAD_REQUEST)
        claimed = claimed_listing_container(business)
        draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else normalize_claimed_draft(business, {})
        gallery = list(draft.get("gallery_images", [])) if isinstance(draft.get("gallery_images"), list) else []
        gallery = (gallery + [""] * 4)[:4]
        self._delete_media_url(gallery[slot])
        gallery[slot] = ""
        draft["gallery_images"] = gallery
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        return Response(dashboard_payload(business, request))


class DashboardClaimedListingAboutImageView(APIView):
    """Store the optional About image alongside the existing claimed draft."""
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    max_image_bytes = 10 * 1024 * 1024

    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        upload = request.FILES.get("image")
        if not upload:
            return Response({"detail": "Choose an About image."}, status=status.HTTP_400_BAD_REQUEST)
        error = _validate_claim_image(upload, max_bytes=self.max_image_bytes)
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        stored = default_storage.save(f"claimed_listing_about/{business.id}/{uuid.uuid4().hex}_{upload.name}", upload)
        draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
        draft["about_image"] = browser_media_url(default_storage.url(stored))
        draft["about_image_disabled"] = False
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        return Response(dashboard_payload(business, request))

    def delete(self, request, business_id):
        business = _verified_business(request, business_id)
        draft = normalize_claimed_draft(business, claimed_listing_container(business).get("draft", {}))
        draft["about_image_disabled"] = True
        save_claimed_draft(business, draft)
        _sync_generated_website_after_microsite_save(business)
        return Response(dashboard_payload(business, request))


class DashboardWebsiteMediaView(APIView):
    """Upload Website media into the existing Website draft.

    The Website stores only browser-safe media references. Template renderers
    decide how those references are presented; this endpoint owns validation,
    storage, replacement and draft updates for every renderer.
    """
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]
    max_image_bytes = 10 * 1024 * 1024
    allowed_types = {"image/png", "image/jpeg", "image/webp"}
    allowed_sections = {"hero", "about", "services", "gallery", "why_choose", "opening_hours", "faq", "cta", "contact", "location"}

    def _business(self, request, business_id):
        return _verified_business(request, business_id)

    @staticmethod
    def _remove_old(value):
        parsed = urlparse(str(value or ""))
        path = parsed.path or str(value or "")
        media_url = str(settings.MEDIA_URL or "/media/")
        if path.startswith(media_url):
            relative = path[len(media_url):].lstrip("/")
            if relative.startswith("generated_website_media/"):
                default_storage.delete(relative)

    def _validate(self, upload):
        from listings.services.website_media import validate_website_image
        return validate_website_image(upload)

    def post(self, request, business_id):
        business = self._business(request, business_id)
        error = self._validate(request.FILES.get("image"))
        if error:
            return Response({"detail": error}, status=status.HTTP_400_BAD_REQUEST)
        upload = request.FILES["image"]
        kind = str(request.data.get("kind") or "").strip()
        section = str(request.data.get("section") or "").strip()
        page = str(request.data.get("page") or "homepage").strip()
        if kind not in {"logo", "hero", "gallery", "background"}:
            return Response({"detail": "Choose a valid Website media target."}, status=status.HTTP_400_BAD_REQUEST)
        if section and section not in self.allowed_sections:
            return Response({"detail": "Choose a valid Website section."}, status=status.HTTP_400_BAD_REQUEST)
        if kind == "background" and page not in {"homepage", "inner_page"}:
            return Response({"detail": "Choose a valid Website page scope."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            index = int(request.data.get("index", -1))
        except (TypeError, ValueError):
            index = -1
        draft = _website_draft(business)
        website = dict(draft)
        sections = dict(website.get("sections", {}))
        gallery = None
        items = None
        if kind == "background":
            if not section:
                return Response({"detail": "A section is required for a background image."}, status=status.HTTP_400_BAD_REQUEST)
            pass
        elif kind == "gallery":
            if index < 0:
                return Response({"detail": "Choose a valid gallery position."}, status=status.HTTP_400_BAD_REQUEST)
            gallery = dict(sections.get("gallery", {}))
            items = list(gallery.get("items", [])) if isinstance(gallery.get("items"), list) else []
            if index > len(items):
                return Response({"detail": "Choose an existing gallery position or add the image first."}, status=status.HTTP_400_BAD_REQUEST)
        stored = default_storage.save(f"generated_website_media/{business.id}/{uuid.uuid4().hex}_{upload.name}", upload)
        media_url = browser_media_url(default_storage.url(stored))
        if kind == "background":
            appearance = dict(website.get("appearance", {})); scoped = dict(appearance.get(page, {})); previous = dict(scoped.get(section, {})); self._remove_old(previous.get("image")); scoped[section] = {**previous, "image": media_url}; appearance[page] = scoped; website["appearance"] = appearance
        elif kind == "gallery":
            if index == len(items): items.append(media_url)
            else: self._remove_old(items[index]); items[index] = media_url
            gallery["items"] = items; gallery["enabled"] = True; sections["gallery"] = gallery; website["sections"] = sections
        elif kind == "logo":
            content = dict(website.get("content", {}))
            self._remove_old(content.get("logo"))
            content["logo"] = media_url
            website["content"] = content
        else:
            target = section or "hero"
            current = dict(sections.get(target, {}))
            self._remove_old(current.get("image"))
            current["image"] = media_url
            sections[target] = current
            website["sections"] = sections
        _save_website(business, website)
        response = _website_response(business)
        return Response({"media_url": media_url, "website": response["website"]}, status=status.HTTP_200_OK)

    def delete(self, request, business_id):
        business = self._business(request, business_id)
        kind = str(request.query_params.get("kind") or "").strip()
        section = str(request.query_params.get("section") or "").strip()
        page = str(request.query_params.get("page") or "homepage").strip()
        draft = _website_draft(business)
        website = dict(draft)
        sections = dict(website.get("sections", {}))
        if kind == "background" and section in self.allowed_sections and page in {"homepage", "inner_page"}:
            appearance = dict(website.get("appearance", {}))
            scoped = dict(appearance.get(page, {}))
            previous = dict(scoped.get(section, {}))
            self._remove_old(previous.get("image"))
            previous.pop("image", None)
            if previous: scoped[section] = previous
            else: scoped.pop(section, None)
            if scoped: appearance[page] = scoped
            else: appearance.pop(page, None)
            website["appearance"] = appearance
        elif kind == "gallery":
            try: index = int(request.query_params.get("index", -1))
            except (TypeError, ValueError): index = -1
            gallery = dict(sections.get("gallery", {}))
            items = list(gallery.get("items", [])) if isinstance(gallery.get("items"), list) else []
            if index < 0 or index >= len(items): return Response({"detail": "Choose a valid gallery position."}, status=status.HTTP_400_BAD_REQUEST)
            self._remove_old(items[index]); items.pop(index); gallery["items"] = items; sections["gallery"] = gallery; website["sections"] = sections
        elif kind == "logo":
            content = dict(website.get("content", {})); self._remove_old(content.get("logo")); content["logo"] = ""; website["content"] = content
        else:
            return Response({"detail": "Choose a valid Website media target."}, status=status.HTTP_400_BAD_REQUEST)
        _save_website(business, website)
        response = _website_response(business)
        return Response({"website": response["website"]}, status=status.HTTP_200_OK)

class DashboardPasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        current = request.data.get("current_password", "")
        new_password = request.data.get("new_password", "")
        confirm_password = request.data.get("confirm_password")
        if not request.user.has_usable_password() and not _verified_account(request.user):
            return Response({"detail": "Email verification is required before creating a password."}, status=status.HTTP_403_FORBIDDEN)
        if not str(new_password):
            return Response({"detail": "A new password is required."}, status=status.HTTP_400_BAD_REQUEST)
        if confirm_password is None or not str(confirm_password):
            return Response({"detail": "Password confirmation is required."}, status=status.HTTP_400_BAD_REQUEST)
        if new_password != confirm_password:
            return Response({"detail": "The passwords do not match."}, status=status.HTTP_400_BAD_REQUEST)
        if request.user.has_usable_password() and not request.user.check_password(current):
            return Response({"detail": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_password(new_password, request.user)
        except Exception as error:
            return Response({"detail": " ".join(error.messages)}, status=status.HTTP_400_BAD_REQUEST)
        request.user.set_password(new_password)
        request.user.save(update_fields=["password"])
        # Changing a password rotates Django's session auth hash. Keep the
        # verification-created session valid so a passwordless owner can move
        # directly into the dashboard without being logged out.
        update_session_auth_hash(request, request.user)
        return Response({"success": True})


class DashboardAccountEmailView(APIView):
    """Change the authenticated login email without touching listing contact data."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        current_password = str(request.data.get("current_password") or "")
        email = str(request.data.get("email") or "").strip().lower()
        if not request.user.has_usable_password():
            return Response({"detail": "Create a password before changing your account email."}, status=status.HTTP_403_FORBIDDEN)
        if not request.user.check_password(current_password):
            return Response({"detail": "Current password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            validate_email(email)
        except ValidationError:
            return Response({"detail": "Enter a valid account email."}, status=status.HTTP_400_BAD_REQUEST)
        if get_user_model().objects.filter(email__iexact=email).exclude(pk=request.user.pk).exists():
            return Response({"detail": "An account with this email already exists."}, status=status.HTTP_409_CONFLICT)
        old_email = request.user.email
        request.user.email = email
        update_fields = ["email"]
        # Existing accounts use email as username. Keep that normal login
        # convention in sync, without changing custom usernames.
        if request.user.username.casefold() == old_email.casefold():
            request.user.username = email
            update_fields.append("username")
        request.user.save(update_fields=update_fields)
        update_session_auth_hash(request, request.user)
        return Response({"success": True, "email": request.user.email})


class DashboardLogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return Response({"success": True})


class DashboardAccountDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def delete(self, request):
        # Account deletion is deliberately scoped to the authenticated Django
        # user. Business rows are not owned by User via a cascading relation,
        # so deleting this account must never remove directory listings.
        user = request.user
        if user.is_staff or user.is_superuser:
            return Response({"detail": "Staff accounts cannot be deleted here."}, status=status.HTTP_403_FORBIDDEN)
        linked_business_count = owned_businesses(user).count()
        AccountCancellationAudit.objects.create(linked_business_count=linked_business_count)
        logout(request)
        user.delete()
        return Response({"success": True})


class DashboardTrialView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        return Response(_website_response(business, created=not bool((business.premium_sidebar or {}).get("_website"))), status=status.HTTP_200_OK)


@method_decorator(ensure_csrf_cookie, name="dispatch")
class DashboardWebsiteView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, business_id):
        if not _generated_websites_enabled():
            return Response({"detail": "Generated Websites are coming soon."}, status=status.HTTP_404_NOT_FOUND)
        business = _verified_business(request, business_id)
        response = _website_response(business)
        from .website_editor import make_preview_token
        response["preview_url"] = f"/en/generated/{response['website']['website_slug']}?preview_token={make_preview_token(business)}"
        return Response(response)

    @transaction.atomic
    def post(self, request, business_id):
        if not _generated_websites_enabled():
            return Response({"detail": "Generated Websites are coming soon."}, status=status.HTTP_404_NOT_FOUND)
        business = _verified_business(request, business_id)
        exists = bool((business.premium_sidebar or {}).get("_website"))
        draft = _website_draft(business)
        if "template_id" in request.data:
            template_id = normalize_generated_website_template_id(request.data.get("template_id"))
            if template_id is None:
                return Response({"detail": "Unsupported Generated Website template."}, status=status.HTTP_400_BAD_REQUEST)
            draft["template_id"] = template_id
        if request.data.get("template_variant") in {"variant-1", "variant-2"}:
            draft["template_variant"] = request.data["template_variant"]
        if isinstance(request.data.get("section_designs"), dict):
            selected = draft.get("section_designs", {}) if isinstance(draft.get("section_designs"), dict) else {}
            draft["section_designs"] = {**selected, **{key: value for key, value in request.data["section_designs"].items() if key in {"hero", "about", "services"} and isinstance(value, str)}}
        if "appearance" in request.data:
            appearance = _sanitize_website_appearance(request.data.get("appearance"))
            if appearance:
                draft["appearance"] = appearance
            else:
                draft.pop("appearance", None)
        if request.data.get("selected_plan") in {"one_language", "four_languages"}:
            draft["selected_plan"] = request.data["selected_plan"]
        for key in ("page_title", "target_location", "target_city", "target_region", "target_country", "service_area"):
            if key in request.data:
                value = str(request.data.get(key) or "").strip()
                if key == "page_title" and not value:
                    return Response({"detail": "A page title is required."}, status=status.HTTP_400_BAD_REQUEST)
                draft[key] = value
        if not exists:
            draft["website_slug"] = ""
        draft = _ensure_website_slug(business, draft)
        hero = dict(draft.get("sections", {}).get("hero", {}))
        if draft.get("page_title"):
            hero["title"] = draft["page_title"]
            draft["sections"] = {**draft.get("sections", {}), "hero": hero}
        draft["content"] = _website_content_from_draft(business, draft)
        _save_website(business, draft)
        # A first Website draft should be immediately useful even when it was
        # opened before another MicroSite save occurs.
        if not exists:
            sync_generated_website_from_claimed_draft(business)
        response = _website_response(business, created=not exists)
        from .website_editor import make_preview_token
        response["preview_url"] = f"/en/generated/{response['website']['website_slug']}?preview_token={make_preview_token(business)}"
        return Response(response, status=status.HTTP_200_OK if exists else status.HTTP_201_CREATED)

    @transaction.atomic
    def patch(self, request, business_id):
        if not _generated_websites_enabled():
            return Response({"detail": "Generated Websites are coming soon."}, status=status.HTTP_404_NOT_FOUND)
        business = _verified_business(request, business_id)
        draft = _website_draft(business)
        original_review = deepcopy(draft.get("review", {}))
        original_content = deepcopy({key: draft.get(key) for key in ("page_title", "localized", "sections", "contact", "section_designs", "pages")})
        if "template_id" in request.data:
            template_id = normalize_generated_website_template_id(request.data.get("template_id"))
            if template_id is None:
                return Response({"detail": "Unsupported Generated Website template."}, status=status.HTTP_400_BAD_REQUEST)
            draft["template_id"] = template_id
        if request.data.get("template_variant") in {"variant-1", "variant-2"}:
            draft["template_variant"] = request.data["template_variant"]
        if isinstance(request.data.get("section_designs"), dict):
            selected = draft.get("section_designs", {}) if isinstance(draft.get("section_designs"), dict) else {}
            draft["section_designs"] = {**selected, **{key: value for key, value in request.data["section_designs"].items() if key in {"hero", "about", "services"} and isinstance(value, str)}}
        if "appearance" in request.data:
            appearance = _sanitize_website_appearance(request.data.get("appearance"))
            if appearance:
                draft["appearance"] = appearance
            else:
                draft.pop("appearance", None)
        if request.data.get("selected_plan") in {"one_language", "four_languages"}:
            draft["selected_plan"] = request.data["selected_plan"]
        for key in ("page_title", "target_location", "target_city", "target_region", "target_country", "service_area"):
            if key in request.data:
                value = str(request.data.get(key) or "").strip()
                if key == "page_title" and not value:
                    return Response({"detail": "A page title is required."}, status=status.HTTP_400_BAD_REQUEST)
                draft[key] = value
        if "layout_mode" in request.data and request.data["layout_mode"] in {"one_page", "multi_page"}:
            draft["layout_mode"] = request.data["layout_mode"]
        if isinstance(request.data.get("effects"), dict):
            effects = dict(draft.get("effects", {})) if isinstance(draft.get("effects"), dict) else {}
            for key in ("reveal", "background_parallax"):
                if key in request.data["effects"]:
                    effects[key] = bool(request.data["effects"][key])
            draft["effects"] = effects
        if isinstance(request.data.get("social_links"), dict):
            social = dict(draft.get("social_links", {})) if isinstance(draft.get("social_links"), dict) else {}
            for key in ("facebook", "instagram", "linkedin", "tiktok", "youtube", "x", "whatsapp"):
                if key in request.data["social_links"]:
                    value = str(request.data["social_links"].get(key) or "").strip()
                    if value and not (value.startswith("https://") or value.startswith("http://")):
                        value = ""
                    social[key] = value
            draft["social_links"] = social
        if isinstance(request.data.get("location"), dict):
            location = dict(draft.get("location", {})) if isinstance(draft.get("location"), dict) else {}
            incoming_location = request.data["location"]
            for key in ("address",):
                if key in incoming_location:
                    location[key] = str(incoming_location.get(key) or "").strip()[:500]
            for key in ("latitude", "longitude"):
                if key in incoming_location:
                    try:
                        location[key] = float(incoming_location[key]) if incoming_location[key] not in (None, "") else None
                    except (TypeError, ValueError):
                        pass
            for key in ("map_enabled", "directions_enabled"):
                if key in incoming_location:
                    location[key] = bool(incoming_location[key])
            draft["location"] = location
        if isinstance(request.data.get("contact_form"), dict):
            form_config = dict(draft.get("contact_form", {})) if isinstance(draft.get("contact_form"), dict) else {}
            incoming_form = request.data["contact_form"]
            if "enabled" in incoming_form:
                form_config["enabled"] = bool(incoming_form["enabled"])
            if "recipient_email" in incoming_form:
                recipient = str(incoming_form.get("recipient_email") or "").strip()[:254]
                if recipient:
                    try:
                        validate_email(recipient)
                    except ValidationError:
                        return Response({"detail": "Enter a valid contact form recipient email."}, status=status.HTTP_400_BAD_REQUEST)
                form_config["recipient_email"] = recipient
            draft["contact_form"] = form_config
        if isinstance(request.data.get("theme"), dict):
            theme = dict(draft.get("theme", {}))
            for key in ("primary", "dark"):
                value = request.data["theme"].get(key)
                if isinstance(value, str) and re.fullmatch(r"#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?", value):
                    theme[key] = value.lower()
            draft["theme"] = theme
        if isinstance(request.data.get("settings"), dict):
            website_settings = dict(draft.get("settings", {})) if isinstance(draft.get("settings"), dict) else {}
            if _website_attribution_eligible(business):
                if "attribution_visible" in request.data["settings"]:
                    website_settings["attribution_visible"] = bool(request.data["settings"]["attribution_visible"])
            else:
                # Never allow a client-provided value to hide attribution
                # before the server confirms the entitlement.
                website_settings["attribution_visible"] = True
            draft["settings"] = website_settings
        if isinstance(request.data.get("language_config"), dict):
            draft["language_config"] = request.data["language_config"]
        if isinstance(request.data.get("localized"), dict):
            draft["localized"] = request.data["localized"]
        if isinstance(request.data.get("sections"), dict):
            sections = dict(draft.get("sections", {}))
            for key in ("hero", "services", "about", "why_choose", "gallery", "opening_hours", "faq", "contact"):
                if isinstance(request.data["sections"].get(key), dict):
                    sections[key] = request.data["sections"][key]
            draft["sections"] = sections
        if isinstance(request.data.get("pages"), dict):
            pages = dict(draft.get("pages", {})) if isinstance(draft.get("pages"), dict) else {}
            for page_id in WEBSITE_GENERATED_PAGE_IDS:
                incoming = request.data["pages"].get(page_id)
                if not isinstance(incoming, dict):
                    continue
                current = dict(pages.get(page_id, {})) if isinstance(pages.get(page_id), dict) else {}
                current["enabled"] = bool(incoming.get("enabled", current.get("enabled", True)))
                for key in ("title", "intro"):
                    if key in incoming:
                        current[key] = str(incoming.get(key) or "").strip()[:4000]
                pages[page_id] = current
            draft["pages"] = pages
        if isinstance(request.data.get("contact"), dict):
            contact = dict(draft.get("contact", {})) if isinstance(draft.get("contact"), dict) else {}
            incoming_contact = request.data["contact"]
            for key in (*WEBSITE_CONTACT_FIELDS, "eyebrow", "title", "message"):
                if key in incoming_contact:
                    contact[key] = str(incoming_contact.get(key) or "")
            if isinstance(incoming_contact.get("visibility"), dict):
                visibility = dict(contact.get("visibility", {})) if isinstance(contact.get("visibility"), dict) else {}
                for key in WEBSITE_CONTACT_VISIBILITY_FIELDS:
                    if key in incoming_contact["visibility"]:
                        visibility[key] = bool(incoming_contact["visibility"][key])
                contact["visibility"] = visibility
            draft["contact"] = contact
        if isinstance(request.data.get("review"), dict):
            incoming_review = request.data["review"]
            review = dict(draft.get("review", {}))
            required = review.get("required_sections", list(WEBSITE_REVIEW_SECTIONS))
            confirmed = [section for section in incoming_review.get("confirmed_sections", []) if section in required]
            review["confirmed_sections"] = list(dict.fromkeys(confirmed))
            review["homepage_confirmed"] = bool(incoming_review.get("homepage_confirmed", False)) and set(required).issubset(confirmed)
            review["confirmed_languages"] = incoming_review.get("confirmed_languages", {}) if isinstance(incoming_review.get("confirmed_languages"), dict) else {}
            review["pages_started"] = bool(incoming_review.get("pages_started", review.get("pages_started", False))) and review["homepage_confirmed"]
            draft["review"] = review
        draft = _normalize_website_contact(draft)
        draft = _normalize_website_languages(draft)
        draft = _normalize_website_review(draft)
        current_content = {key: draft.get(key) for key in original_content}
        if current_content != original_content:
            changed_sections = []
            for section in ("hero", "about", "services", "why_choose", "contact"):
                if draft.get("sections", {}).get(section) != original_content.get("sections", {}).get(section):
                    changed_sections.append("contact" if section == "contact" else section)
            if draft.get("contact") != original_content.get("contact"):
                changed_sections.append("contact")
            if draft.get("page_title") != original_content.get("page_title") or draft.get("localized") != original_content.get("localized"):
                changed_sections.extend(WEBSITE_REVIEW_SECTIONS)
            if draft.get("pages") != original_content.get("pages"):
                changed_sections.extend(WEBSITE_REVIEW_SECTIONS)
            if draft.get("section_designs") != original_content.get("section_designs"):
                changed_sections.extend(key for key in (draft.get("section_designs") or {}) if key in WEBSITE_REVIEW_SECTIONS)
            draft["review"] = original_review
            _reset_website_review(draft, changed_sections)
        draft["content"] = _website_content_from_draft(business, draft)
        _save_website(business, draft)
        return Response(_website_response(business))


class DashboardWebsiteGeneratePagesView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, business_id):
        if not _generated_websites_enabled():
            return Response({"detail": "Generated Websites are coming soon."}, status=status.HTTP_404_NOT_FOUND)
        business = _verified_business(request, business_id)
        generate_website_pages_from_source(business)
        return Response(_website_response(business))


class DashboardWebsiteTrialView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        business = _verified_business(request, business_id)
        if not isinstance((business.premium_sidebar or {}).get("_website"), dict):
            return Response({"code": "WEBSITE_NOT_CREATED", "detail": "Create the private Generated Website preview first."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"code": "PAYMENT_REQUIRED", "detail": "Generated Websites do not include a free trial. An active paid entitlement is required before publishing."}, status=status.HTTP_402_PAYMENT_REQUIRED)


class DashboardWebsiteAISuggestionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, business_id):
        if not _generated_websites_enabled():
            return Response({"detail": "Generated Websites are coming soon."}, status=status.HTTP_404_NOT_FOUND)
        # AI suggestions are non-persistent previews. A pending claim is enough
        # to establish which listing the authenticated claimant manages; saving
        # and publishing still use _verified_business and require verification.
        business = get_object_or_404(owned_businesses(request.user), pk=business_id)
        field = str(request.data.get("field") or "").strip()
        current_value = str(request.data.get("current_value") or "")
        if len(current_value) > 4000:
            return Response({"detail": "This field is too long for an AI suggestion."}, status=status.HTTP_400_BAD_REQUEST)
        draft = _website_draft(business)
        try:
            context = build_suggestion_context(
                business=business,
                draft=draft,
                field=field,
                current_value=current_value,
                language=normalize_language(request.data.get("language", "en")),
                section_context=request.data.get("section_context"),
                direction=str(request.data.get("direction") or "").strip().lower() or None,
            )
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        limit = max(0, int(getattr(settings, "AI_PREVIEW_GENERATION_LIMIT", 5)))
        used = int(draft.get("preview_ai_generations", 0) or 0)
        if limit > 0 and used >= limit:
            return Response({"detail": "Your preview AI allowance has been used. Upgrade to continue generating suggestions."}, status=status.HTTP_429_TOO_MANY_REQUESTS)
        try:
            suggestion = generate_field_suggestion(context)
        except (RuntimeError, OSError, ValueError) as exc:
            return Response({"detail": str(exc) or "AI suggestions are temporarily unavailable."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        draft["preview_ai_generations"] = used + 1
        if hasattr(business, "premium_sidebar"):
            _save_website(business, draft)
        return Response({"field": field, "suggestion": suggestion, "language": context["language"]})


class DashboardAICapabilitiesView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"suggestions": suggestions_are_available()})


class DashboardDescriptionAssistView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        return Response({"detail": "AI description assistance is not configured yet."}, status=status.HTTP_501_NOT_IMPLEMENTED)
