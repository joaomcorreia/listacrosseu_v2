from transactional_emails.service import email_content
from copy import deepcopy
import re
from urllib.parse import urlsplit, urlunsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from listings.email_delivery import email_url, send_mail
from django.db import transaction
from django.utils import timezone
from listings.models import CategorySuggestion
from listings.microsite_defaults import normalize_page_order


DEFAULT_VISIBILITY = {
    "address": True, "phone": True, "whatsapp": True, "email": True,
    "website": True, "city": True, "region": True, "country": True, "languages": True, "description": True, "business_type": True,
}
OVERLAY_COLORS = {"#2563EB", "#16A34A", "#0F766E", "#7C3AED", "#EA580C", "#DC2626", "#0F172A", "#64748B"}
SOCIAL_NETWORK_HOSTS = {
    "facebook": ("facebook.com", "fb.com"),
    "instagram": ("instagram.com",),
    "linkedin": ("linkedin.com",),
    "youtube": ("youtube.com", "youtu.be"),
    "tiktok": ("tiktok.com",),
    "x": ("x.com", "twitter.com"),
    "pinterest": ("pinterest.com",),
}


def _validated_social_url(value, network):
    if not isinstance(value, str) or len(value) > 500 or any(char.isspace() or ord(char) < 32 for char in value) or "\\" in value:
        return ""
    raw = value.strip()
    if not raw:
        return ""
    if "://" not in raw:
        if raw.startswith(("/", ".")) or ":" in raw.split("/", 1)[0]:
            return ""
        raw = "https://" + raw
    try:
        parsed = urlsplit(raw)
        host = (parsed.hostname or "").lower().rstrip(".")
        if parsed.scheme not in {"http", "https"} or parsed.username or parsed.password or parsed.port:
            return ""
        if not any(host == domain or host.endswith("." + domain) for domain in SOCIAL_NETWORK_HOSTS[network]):
            return ""
        if len(host.split(".")) < 2 or host.endswith((".local", ".localhost", ".test", ".invalid")):
            return ""
        return urlunsplit((parsed.scheme, host, parsed.path, parsed.query, parsed.fragment))
    except (KeyError, ValueError):
        return ""


def public_social_links(value):
    if not isinstance(value, dict):
        return {}
    return {key: normalized for key, raw in value.items() if key in SOCIAL_NETWORK_HOSTS and (normalized := _validated_social_url(raw, key))}

WHY_CHOOSE_PRESET_COPY = {
    "fast_response": "Fast response when customers need help.",
    "personal_service": "Personal service tailored to each customer.",
    "flexible_appointments": "Flexible appointments to fit different schedules.",
    "in_person_appointments": "In-person appointments are available.",
    "delivery_available": "Delivery is available where offered.",
    "online_service": "Online service is available where offered.",
    "multilingual_support": "Multilingual support is available.",
    "custom_solutions": "Custom solutions based on each customer's needs.",
    "local_expertise": "Local expertise relevant to the customers we serve.",
    "transparent_pricing": "Transparent pricing before work begins.",
}


def _safe_opacity(value):
    try:
        return max(0, min(1, float(value)))
    except (TypeError, ValueError):
        return 0.72


def _safe_overlay(value):
    value = str(value or "").strip().upper()
    return value if value in OVERLAY_COLORS or (
        len(value) == 7
        and value[0] == "#"
        and all(char in "0123456789ABCDEF" for char in value[1:])
    ) else "#0F172A"


def _normalize_services(value):
    if not isinstance(value, list):
        return []
    services = []
    for item in value:
        if isinstance(item, str):
            name, description = item, ""
        elif isinstance(item, dict):
            name, description = item.get("name"), item.get("description")
        else:
            continue
        name = str(name or "").strip()
        if name:
            services.append({"name": name[:120], "description": str(description or "").strip()[:350]})
    # Preserve every owner-supplied service.  The public onboarding UI may
    # offer a compact starter list, but draft/publish normalization must not
    # silently discard services that arrive from an existing listing, claim,
    # or editor payload.
    return services


def _normalize_microsite_cards(value):
    """Normalize reusable business-level MicroSite catalog copy."""
    if not isinstance(value, list):
        return []
    from uuid import uuid4

    cards = []
    for item in value:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()
        if not name:
            continue
        cards.append({
            "id": str(item.get("id") or uuid4()),
            "name": name[:120],
            "description": str(item.get("description") or "").strip()[:350],
        })
    return cards


def _safe_hex(value, fallback):
    value = str(value or "").strip().upper()
    return value if len(value) == 7 and value[0] == "#" and all(char in "0123456789ABCDEF" for char in value[1:]) else fallback


from listings.microsite_video_fields import _normalize_microsite_videos
from listings.microsite_rich_text import sanitize_about_rich, comparable_text

CLAIMED_LISTING_FIELDS = {
    "about_rich", "why_choose_items", "microsite_videos", "microsite_featured_video_id", "youtube_channel_url", "videos_section_title", "microsite_section_titles", "microsite_menu_labels",
    "name", "business_type", "description", "address", "address_line1", "postal_code",
    "phone", "email", "contact_email", "whatsapp_number", "website", "owner_name", "languages", "logo_url", "image_url",
    "background_image", "gallery_images", "about_image", "about_image_disabled", "microsite_contact_map_enabled", "microsite_contact_qr_enabled", "microsite_backgrounds", "microsite_appearance", "overlay_color", "overlay_opacity", "accent_color", "card_background_color", "card_text_color", "card_secondary_text_color", "region", "category_id", "additional_category_ids", "city_id", "city_name", "category_suggestion", "visibility", "services", "opening_hours", "microsite_timezone", "faq_items", "section_enabled",
    "section_1_title", "description_2", "section_2_title", "description_3", "section_3_title", "why_choose_reasons", "country_id",
    "products", "microsite_services",
    "source_content_language",
}

MICROSITE_TITLE_SECTION_IDS = frozenset({"business", "about", "what_we_do", "products", "services", "why_choose", "photos", "videos", "hours", "faq", "contact"})


def _normalize_microsite_labels(value, *, limit):
    if not isinstance(value, dict):
        return {}
    result = {}
    for section, raw_text in value.items():
        section = str(section)
        if section not in MICROSITE_TITLE_SECTION_IDS or not isinstance(raw_text, str):
            continue
        text = " ".join(raw_text.split())[:limit]
        if text:
            result[section] = text
    return result


def claimed_listing_container(business):
    sidebar = business.premium_sidebar if isinstance(business.premium_sidebar, dict) else {}
    value = sidebar.get("_claimed_listing")
    return value if isinstance(value, dict) else {}


def _safe_microsite_timezone(value):
    value = str(value or "").strip()
    if not value:
        return ""
    if len(value) > 64 or ".." in value or not re.fullmatch(r"[A-Za-z0-9._+-]+(?:/[A-Za-z0-9._+-]+)*", value):
        return ""
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        return ""
    return value


def normalize_claimed_draft(business, payload, *, existing_draft=None):
    payload = payload if isinstance(payload, dict) else {}
    dashboard = (business.premium_sidebar or {}).get("_dashboard", {}) if isinstance(business.premium_sidebar, dict) else {}
    if existing_draft is None:
        existing_draft = claimed_listing_container(business).get("draft", {})
    existing_gallery = existing_draft.get("gallery_images", []) if isinstance(existing_draft, dict) else []
    def text_field(name, fallback=""):
        value = payload[name] if name in payload else existing_draft.get(name, getattr(business, name, fallback))
        return str(value or "").strip()

    raw_items = payload.get("why_choose_items", existing_draft.get("why_choose_items", []))
    benefits = {item["id"]: item for item in raw_items if isinstance(item, dict) and isinstance(item.get("id"), str)} if isinstance(raw_items, list) else {}
    raw_reasons = payload["why_choose_reasons"] if "why_choose_reasons" in payload else existing_draft.get("why_choose_reasons", [])
    why_choose_reasons = []
    if isinstance(raw_reasons, list):
        for item in raw_reasons:
            key = str(item).strip()
            custom = re.fullmatch(r"custom_[a-z0-9_-]{1,64}", key)
            custom_item = benefits.get(key)
            valid_custom = bool(custom and isinstance(custom_item, dict) and str(custom_item.get("title") or "").strip() and str(custom_item.get("description") or "").strip())
            if (key in WHY_CHOOSE_PRESET_COPY or valid_custom) and key not in why_choose_reasons:
                why_choose_reasons.append(key)
            if len(why_choose_reasons) == 3:
                break

    gallery_value = payload.get("gallery_images", existing_gallery)
    gallery_images = [str(item).strip() for item in gallery_value if str(item).strip()] if isinstance(gallery_value, list) else []
    existing_visibility = existing_draft.get("visibility", {}) if isinstance(existing_draft.get("visibility"), dict) else {}
    incoming_visibility = payload.get("visibility", {}) if isinstance(payload.get("visibility"), dict) else existing_visibility
    map_address_available = bool(
        str(payload.get("address_line1", existing_draft.get("address_line1", business.address_line1 or "")) or payload.get("address", existing_draft.get("address", business.address or ""))).strip()
        and (payload.get("city_name", existing_draft.get("city_name", dashboard.get("city_name", ""))) or getattr(business, "city_id", None))
        and incoming_visibility.get("address", True) is not False
        and incoming_visibility.get("city", True) is not False
    )
    map_enabled = bool(payload["microsite_contact_map_enabled"]) if "microsite_contact_map_enabled" in payload else bool(existing_draft.get("microsite_contact_map_enabled", map_address_available))
    qr_enabled = bool(payload["microsite_contact_qr_enabled"]) if "microsite_contact_qr_enabled" in payload else bool(existing_draft.get("microsite_contact_qr_enabled", True))
    background_values = payload.get("microsite_backgrounds", existing_draft.get("microsite_backgrounds", {}))
    microsite_backgrounds = {str(key): str(value).strip() for key, value in background_values.items() if str(key) in {"business", "about", "what_we_do", "why_choose", "products", "services", "photos", "videos", "hours", "faq", "contact"} and str(value).strip()} if isinstance(background_values, dict) else {}
    appearance_values = payload.get("microsite_appearance", existing_draft.get("microsite_appearance", {}))
    # Appearance is intentionally sparse: a business stores only explicit
    # overrides and inherits platform defaults at render time. Existing full
    # snapshots remain valid and are preserved as legacy explicit overrides.
    microsite_appearance = {}
    if isinstance(appearance_values, dict):
        for key, value in appearance_values.items():
            key = str(key)
            if key not in {"business", "about", "what_we_do", "why_choose", "products", "services", "photos", "videos", "hours", "faq", "contact"} or not isinstance(value, dict):
                continue
            override = {}
            if type(value.get("border_width")) is int and 0 <= value["border_width"] <= 16:
                override["border_width"] = value["border_width"]
            if value.get("text_color"):
                override["text_color"] = _safe_hex(value["text_color"], "#FFFFFF")
            for color_field in ("heading_color", "body_text_color", "link_color", "link_hover_color"):
                if value.get(color_field):
                    override[color_field] = _safe_hex(value[color_field], "#FFFFFF")
            if value.get("background_mode") in ("image", "color", "gradient"):
                override["background_mode"] = value["background_mode"]
            for field in ("gradient_color_1", "gradient_color_2"):
                if value.get(field):
                    override[field] = _safe_hex(value[field], "#0F172A")
            if value.get("gradient_direction") in ("to bottom", "to right", "to bottom right"):
                override["gradient_direction"] = value["gradient_direction"]
            if str(value.get("background_image") or "").strip(): override["background_image"] = str(value["background_image"]).strip()
            if str(value.get("background_color") or "").strip(): override["background_color"] = _safe_hex(value["background_color"], "#0F172A")
            if str(value.get("overlay_color") or "").strip(): override["overlay_color"] = _safe_overlay(value["overlay_color"])
            if "overlay_opacity" in value and value.get("overlay_opacity") is not None: override["overlay_opacity"] = _safe_opacity(value["overlay_opacity"])
            if str(value.get("border_color") or "").strip(): override["border_color"] = _safe_hex(value["border_color"], "#2563EB")
            # Keep an explicitly reset section as an empty marker for legacy
            # dashboard payload compatibility; it contains no business
            # appearance values and therefore still inherits all defaults.
            if override or key in appearance_values: microsite_appearance[key] = override
    section_titles = _normalize_microsite_labels(
        payload.get("microsite_section_titles", existing_draft.get("microsite_section_titles", {})),
        limit=120,
    )
    menu_labels = _normalize_microsite_labels(
        payload.get("microsite_menu_labels", existing_draft.get("microsite_menu_labels", {})),
        limit=80,
    )
    videos, featured, channel = _normalize_microsite_videos(payload, existing_draft)
    plain = text_field("description")
    rich, rich_plain = sanitize_about_rich(text_field("about_rich"))
    stored_background = business.claimed_background_file.url if business.claimed_background_file else ""
    why_description = text_field("description_3")
    if "why_choose_reasons" in payload and not why_description:
        why_description = " ".join(WHY_CHOOSE_PRESET_COPY[key] for key in why_choose_reasons if key in WHY_CHOOSE_PRESET_COPY)
    existing_social_links = existing_draft.get("social_links", dashboard.get("social_links", {}))
    existing_social_links = existing_social_links if isinstance(existing_social_links, dict) else {}
    incoming_social_links = payload.get("social_links") if isinstance(payload.get("social_links"), dict) else {}
    raw_social_links = {**existing_social_links, **incoming_social_links}
    social_links = {}
    if isinstance(raw_social_links, dict):
        for network, raw_value in raw_social_links.items():
            if network not in SOCIAL_NETWORK_HOSTS:
                social_links[str(network)[:40]] = str(raw_value or "")[:500]
        for network in SOCIAL_NETWORK_HOSTS:
            raw_value = raw_social_links.get(network, "")
            normalized = _validated_social_url(raw_value, network)
            if raw_value and not normalized and network in incoming_social_links:
                raise ValueError(f"Enter a valid {network.title()} profile URL.")
            if normalized:
                social_links[network] = normalized
            elif raw_value and network not in incoming_social_links:
                # Preserve a legacy draft value for owner review; public output
                # uses public_social_links() and never emits an unsafe URL.
                social_links[network] = str(raw_value)[:500]
    draft = {
        "source_content_language": str(payload.get("source_content_language", existing_draft.get("source_content_language", "auto")) or "auto").strip().lower(),
        "name": str(payload.get("name") or business.name).strip(),
        "business_type": str(payload.get("business_type") or dashboard.get("business_type") or "").strip(),
        "description": plain,
        "about_rich": rich if comparable_text(rich_plain) == comparable_text(plain) else "",
        "why_choose_items": [{"id": key, "title": str(benefits[key].get("title") or WHY_CHOOSE_PRESET_COPY.get(key, ""))[:80], "description": str(benefits[key].get("description") or "")[:180]} for key in why_choose_reasons if key in benefits],
        "microsite_videos": videos,
        "microsite_featured_video_id": featured,
        "youtube_channel_url": channel,
        "videos_section_title": text_field("videos_section_title")[:80],
        # Section 1 remains the legacy description field. New optional
        # sections are independent and are never inferred from old content.
        "section_1_title": text_field("section_1_title"),
        "description_2": text_field("description_2"),
        "section_2_title": text_field("section_2_title"),
        "description_3": why_description,
        "section_3_title": text_field("section_3_title"),
        "microsite_section_titles": section_titles,
        "microsite_menu_labels": menu_labels,
        "why_choose_reasons": why_choose_reasons,
        "address": str(payload.get("address") or business.address or "").strip(),
        "address_line1": str(payload.get("address_line1") or business.address_line1 or "").strip(),
        "postal_code": str(payload.get("postal_code") or business.postal_code or "").strip(),
        "phone": str(payload.get("phone") or business.phone or "").strip(),
        # Account/login identity is never part of a claimed-listing draft.
        # Older drafts could contain it under ``email`` or inherit it from
        # the legacy dashboard blob; keep the public contact email separate.
        "email": "",
        "contact_email": str(payload.get("contact_email") or business.business_contact_email or "").strip().lower(),
        "whatsapp_number": str(payload.get("whatsapp_number") or business.whatsapp_number or "").strip(),
        "website": str(payload.get("website") or business.website or "").strip(),
        "social_links": social_links,
        "owner_name": str(payload.get("owner_name") or dashboard.get("owner_name") or "").strip(),
        "languages": [str(item).strip() for item in payload.get("languages", business.spoken_languages) if str(item).strip()] if isinstance(payload.get("languages", business.spoken_languages), list) else [],
        "logo_url": str(payload.get("logo_url") or business.logo_url or "").strip(),
        "image_url": str(payload.get("image_url") or business.image_url or "").strip(),
        # A claimed-listing upload is more specific than the legacy business
        # image and must remain authoritative when an editor draft is saved.
        "background_image": str(stored_background or payload.get("background_image") or business.image_url or "").strip(),
        "gallery_images": gallery_images,
        "services": _normalize_services(payload.get("services", existing_draft.get("services", dashboard.get("services", [])))),
        "products": _normalize_microsite_cards(payload.get("products", existing_draft.get("products", []))),
        "microsite_services": _normalize_microsite_cards(payload.get("microsite_services", existing_draft.get("microsite_services", []))),
        "about_image": str(payload.get("about_image", existing_draft.get("about_image", "")) or "").strip(),
        "about_image_disabled": bool(payload.get("about_image_disabled", existing_draft.get("about_image_disabled", False))),
        "microsite_contact_map_enabled": map_enabled,
        "microsite_contact_qr_enabled": qr_enabled,
        "opening_hours": [{"day": str(item.get("day") or "").strip()[:30], "hours": str(item.get("hours") or "").strip()[:100]} for item in payload.get("opening_hours", existing_draft.get("opening_hours", dashboard.get("opening_hours", []))) if isinstance(item, dict) and str(item.get("day") or "").strip() and str(item.get("hours") or "").strip()][:7] if isinstance(payload.get("opening_hours", existing_draft.get("opening_hours", dashboard.get("opening_hours", []))), list) else [],
        "microsite_timezone": _safe_microsite_timezone(payload.get("microsite_timezone", existing_draft.get("microsite_timezone", ""))),
        "faq_items": [{"question": str(item.get("question") or "").strip()[:160], "answer": str(item.get("answer") or "").strip()[:350]} for item in payload.get("faq_items", existing_draft.get("faq_items", [])) if isinstance(item, dict) and str(item.get("question") or "").strip() and str(item.get("answer") or "").strip()] if isinstance(payload.get("faq_items", existing_draft.get("faq_items", [])), list) else [],
        # Internal marker: factual starter FAQs are offered once, but an owner
        # who removes every item must not have them reintroduced on the next
        # explicit save.
        "faq_suggestions_seeded": bool(existing_draft.get("faq_suggestions_seeded", False)),
        "section_enabled": {key: bool(value) for key, value in payload.get("section_enabled", existing_draft.get("section_enabled", {})).items() if key in {"about", "what_we_do", "why_choose", "products", "services", "photos", "videos", "hours", "faq", "contact"}} if isinstance(payload.get("section_enabled", existing_draft.get("section_enabled", {})), dict) else {},
        "microsite_backgrounds": microsite_backgrounds,
        "microsite_appearance": microsite_appearance,
        "overlay_color": _safe_overlay(payload.get("overlay_color")),
        "overlay_opacity": _safe_opacity(payload.get("overlay_opacity", 0.72)),
        "accent_color": str(payload.get("accent_color") or business.accent_color or "#2563EB").strip().upper(),
        "card_background_color": _safe_hex(payload.get("card_background_color") or existing_draft.get("card_background_color"), "#0F172A"),
        "card_text_color": _safe_hex(payload.get("card_text_color") or existing_draft.get("card_text_color"), "#FFFFFF"),
        "card_secondary_text_color": _safe_hex(payload.get("card_secondary_text_color") or existing_draft.get("card_secondary_text_color"), "#DBEAFE"),
        "region": str(payload.get("region") or dashboard.get("region") or "").strip(),
        "category_id": payload["category_id"] if "category_id" in payload else business.category_id,
        "additional_category_ids": [int(item) for item in payload.get("additional_category_ids", list(business.additional_categories.values_list("id", flat=True))) if str(item).isdigit()],
        "city_name": text_field("city_name", business.city.name if business.city_id else dashboard.get("city_name", ""))[:120],
        "city_id": payload["city_id"] if "city_id" in payload else business.city_id,
        "country_id": payload["country_id"] if "country_id" in payload else business.country_id,
        "category_suggestion": str(payload.get("category_suggestion") or "").strip(),
        "visibility": {
            key: bool(payload.get("visibility", {}).get(key, default))
            for key, default in DEFAULT_VISIBILITY.items()
        } if isinstance(payload.get("visibility"), dict) else dict(DEFAULT_VISIBILITY),
    }
    if "microsite_page_order" in payload:
        if isinstance(payload.get("microsite_page_order"), list):
            draft["microsite_page_order"] = normalize_page_order(payload["microsite_page_order"])
    elif isinstance(existing_draft, dict) and isinstance(existing_draft.get("microsite_page_order"), list):
        draft["microsite_page_order"] = normalize_page_order(existing_draft["microsite_page_order"])
    return draft


def _without_account_identity(draft):
    cleaned = deepcopy(draft) if isinstance(draft, dict) else {}
    cleaned.pop("email", None)
    cleaned.pop("account_email", None)
    return cleaned


def save_claimed_draft(business, draft):
    # Do not carry account identity forward when saving a legacy draft. The
    # account belongs to the claim/user relation, not the public microsite.
    draft = _without_account_identity(draft)
    sidebar = dict(business.premium_sidebar or {})
    claimed = dict(claimed_listing_container(business))
    claimed["draft"] = deepcopy(draft)
    claimed.setdefault("published", None)
    claimed["status"] = "published" if claimed.get("published") else "draft"
    sidebar["_claimed_listing"] = claimed
    business.premium_sidebar = sidebar
    # Legacy public listings without a publication snapshot still render model
    # fields. Editing the private JSON must not change that fallback.
    business.save(update_fields=["premium_sidebar"])
    return claimed


def promote_verified_claim_draft(claim):
    """Move a per-claim draft onto the business only after verification."""
    if claim.status != "verified" or not isinstance(claim.private_draft, dict) or not claim.private_draft:
        return False
    business = claim.listing
    draft = deepcopy(claim.private_draft)
    suggestion = str(draft.get("category_suggestion") or "").strip()
    if suggestion:
        from listings.category_suggestions import ensure_category_suggestion, resolve_category_term

        category = resolve_category_term(suggestion)
        if category and category.is_public:
            draft["category_id"] = category.pk
            draft["category_suggestion"] = ""
        else:
            ensure_category_suggestion(
                proposed_name=suggestion,
                listing=business,
                user=claim.owner,
                email=claim.email,
            )
    save_claimed_draft(business, draft)
    return True


def public_claimed_presentation(business):
    published = claimed_listing_container(business).get("published")
    return published if isinstance(published, dict) else None


@transaction.atomic
def refresh_published_claim_snapshot(business):
    """Republish the current claimed draft without changing Business data.

    This is the shared snapshot refresh path for legacy claimed listings.  It
    deliberately takes the owner's current draft as the source of truth and
    only updates the claimed publication container plus the public eligibility
    flags already used by the normal publication lifecycle.
    """
    claimed = dict(claimed_listing_container(business))
    draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else None
    if not draft:
        draft = normalize_claimed_draft(business, {})
    draft = _without_account_identity(draft)
    published = deepcopy(draft)
    if not str(published.get("logo_url") or "").strip() and business.logo_file:
        published["logo_url"] = business.logo_file.url
    claimed["draft"] = deepcopy(draft)
    claimed["published"] = published
    claimed["status"] = "published"
    sidebar = dict(business.premium_sidebar or {})
    sidebar["_claimed_listing"] = claimed
    business.premium_sidebar = sidebar
    business.tier = "claimed"
    business.is_published = True
    business.save(update_fields=["premium_sidebar", "tier", "is_published"])
    from listings.services.business_translation import enqueue as enqueue_business_translation
    enqueue_business_translation(business, channel="published", promote_draft_owner_edits=True, queue_work=False)
    return business


def is_public_claimed_listing(business):
    """Return whether the current business state qualifies for claimed placement.

    The specialized claimed JSON presentation is optional.  Public claimed
    listings without one use the normal Business fields in the serializer.
    """
    return bool(business.is_published and business.tier == "claimed")


@transaction.atomic
def approve_claim_for_publication(claim):
    """Promote an authorized claim and its saved draft to public claimed state.

    Approval is intentionally idempotent so every administrative verification
    path can use the same lifecycle.  Older claims may not have a saved
    claimed-listing draft yet; in that case initialize it from the persisted
    Business fields rather than leaving a verified claim in an unclaimed
    public state.
    """
    business = claim.listing
    if business is None:
        raise ValueError("This claim is not linked to a business.")
    from listings.business_approvals import submission_publication_block_reason
    from listings.models import Business, BusinessSubmissionReview

    review = BusinessSubmissionReview.objects.select_for_update().filter(claim_id=claim.pk).first()
    if review:
        business = Business.objects.select_for_update().get(pk=business.pk)
        claim.listing = business
        reason = submission_publication_block_reason(claim)
        if reason:
            raise ValueError(reason)
    claim.status = "verified"
    claim.verified_at = claim.verified_at or timezone.now()
    claim.save(update_fields=["status", "verified_at"])
    promote_verified_claim_draft(claim)
    claimed = dict(claimed_listing_container(business))
    draft = claimed.get("draft") if isinstance(claimed.get("draft"), dict) else None
    if not draft:
        draft = normalize_claimed_draft(business, {})
    else:
        draft = _without_account_identity(draft)
    if str(draft.get("category_suggestion") or "").strip() and CategorySuggestion.objects.filter(
        listing=business, status="pending", proposed_name__iexact=str(draft["category_suggestion"]).strip(),
    ).exists():
        raise ValueError("The requested category must be approved before publishing this claim.")
    draft["name"] = str(draft.get("name") or business.name or "").strip()
    draft["description"] = str(draft.get("description") or business.description or "").strip()
    if not draft["name"]:
        raise ValueError("The claimed listing needs a business name before approval.")
    claimed["draft"] = deepcopy(draft)
    published = deepcopy(draft)
    if not str(published.get("logo_url") or "").strip() and business.logo_file:
        published["logo_url"] = business.logo_file.url
    claimed["published"] = published
    claimed["status"] = "published"
    sidebar = dict(business.premium_sidebar or {})
    sidebar["_claimed_listing"] = claimed
    business.premium_sidebar = sidebar
    business.tier = "claimed"
    business.is_published = True
    business.save(update_fields=["premium_sidebar", "tier", "is_published"])
    return business


def revoke_claim_publication(claim):
    """Remove public claimed presentation while retaining the claim and draft history."""
    business = claim.listing
    if business is None:
        raise ValueError("This claim is not linked to a business.")
    claimed = dict(claimed_listing_container(business))
    claimed["published"] = None
    claimed["status"] = "draft"
    sidebar = dict(business.premium_sidebar or {})
    sidebar["_claimed_listing"] = claimed
    business.premium_sidebar = sidebar
    # Explicit unpublish must remain excluded by the shared public eligibility
    # rule even though the claimed entitlement and draft are retained.
    business.is_published = False
    business.save(update_fields=["premium_sidebar", "is_published"])
    claim.status = "expired"
    claim.save(update_fields=["status"])
    return business


def send_claim_approval_notification(claim):
    if not claim.email:
        return
    listing_url = email_url(claim.listing.get_canonical_path('en')) if claim.listing and claim.listing.is_published else ''
    subject, body = email_content('listing_approval', {
        'business_name': claim.business_name, 'listing_url': listing_url,
        'listing_link': f"\n\nView your listing: {listing_url}" if listing_url else '',
    })
    send_mail(subject, body, settings.LISTING_FROM_EMAIL, [claim.email], fail_silently=False)


def send_category_approval_notification(suggestion):
    if not suggestion.submitter_email:
        return
    listing_url = email_url(suggestion.listing.get_canonical_path('en')) if suggestion.listing and suggestion.listing.is_published else ''
    subject, body = email_content('category_approval', {
        'category_name': suggestion.proposed_name, 'listing_url': listing_url,
        'listing_link': f"\n\nView your listing: {listing_url}" if listing_url else '',
        'category_applied_text': ' It has been applied to your listing.' if suggestion.listing and suggestion.category_id == suggestion.listing.category_id else '',
    })
    send_mail(subject, body, settings.LISTING_FROM_EMAIL, [suggestion.submitter_email], fail_silently=False)


def send_claim_received_notification(claim):
    from listings.models import BusinessClaimRequest, ClaimWelcomeDelivery
    from listings.verification_funnel import event
    claim = BusinessClaimRequest.objects.select_related("listing").get(pk=claim.pk)
    if not claim.email or claim.status != "verified" or not claim.listing or not claim.listing.is_published:
        return
    delivery, created = ClaimWelcomeDelivery.objects.get_or_create(claim=claim)
    if not created:
        return
    subject, body = email_content('listing_submission', {'business_name': claim.business_name})
    try:
        send_mail(subject, body, settings.LISTING_FROM_EMAIL, [claim.email], fail_silently=False)
        delivery.accepted_at = timezone.now()
        delivery.save(update_fields=["accepted_at"])
        event("welcome_accepted", claim_id=claim.pk, delivery_id=delivery.pk)
    except Exception as exc:
        delivery.error_type = type(exc).__name__
        delivery.save(update_fields=["error_type"])
        event("welcome_failed", claim_id=claim.pk, delivery_id=delivery.pk, error_type=type(exc).__name__)
        raise
