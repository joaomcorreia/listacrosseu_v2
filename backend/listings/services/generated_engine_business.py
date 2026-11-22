"""Business-backed draft state. Business facts are resolved, not copied into drafts."""
from copy import deepcopy
import hashlib
import json
import re
import unicodedata

from listings.claim_flow import claimed_listing_container
from listings.media_urls import browser_media_url
from listings.models import GeneratedWebsiteDraft
from .generated_engine import validate_document, require
from .generated_engine_registry import LANGUAGES, language_labels

SECTION_ORDER = ("header", "hero", "about", "services", "gallery", "highlights", "opening_hours", "faq", "cta", "contact", "footer")
VARIANTS = {"hero": "photographic", "about": "split", "services": "menu", "gallery": "triptych", "highlights": "numbered", "contact": "split"}


def website_container(business):
    raw = (business.premium_sidebar or {}).get("_website", {})
    return raw if isinstance(raw, dict) else {}


def business_source(business):
    # Reuse the existing canonical business/MicroSite source resolver, not its
    # template-dependent website generator or account-email fields.
    from listings.api.dashboard import _claimed_website_source
    return {**_claimed_website_source(business, claimed_listing_container(business).get("draft", {})), '_business_id':business.pk}


def normalized_hours(rows):
    result = []
    weekdays = {name: i for i, name in enumerate(("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"))}
    def normalized_day(value):
        return ''.join(c for c in unicodedata.normalize('NFKD', value.casefold()) if not unicodedata.combining(c))
    for names in (
        ('maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag','zondag'),
        ('segunda-feira','terca-feira','quarta-feira','quinta-feira','sexta-feira','sabado','domingo'),
        ('lundi','mardi','mercredi','jeudi','vendredi','samedi','dimanche'),
        ('montag','dienstag','mittwoch','donnerstag','freitag','samstag','sonntag'),
    ):
        weekdays.update({name: i for i, name in enumerate(names)})
    for index, row in enumerate(rows[:14]):
        day = row.get("day")
        if type(day) is int and 0 <= day <= 6 and {"opens", "closes", "closed"} <= set(row):
            result.append({key: row[key] for key in ("day", "opens", "closes", "closed", "label", "note") if key in row})
            continue
        label = str(day or "").strip()
        if not label:
            continue
        known = weekdays.get(normalized_day(label))
        value = str(row.get("hours") or "").strip()
        closed = bool(row.get("closed")) or value.lower() in {"closed", "fechado", "gesloten", "fermé", "geschlossen", "cerrado", "chiuso", "zamknięte"}
        parts = re.fullmatch(r"([0-2]\d:[0-5]\d)\s*[-–]\s*([0-2]\d:[0-5]\d)", value)
        item = {"day": known if known is not None else index, "opens": parts[1] if parts else "", "closes": parts[2] if parts else "", "closed": closed}
        if known is None:
            item["label"] = label  # Preserve nonstandard/split schedule labels.
        if not parts and not closed:
            item["note"] = value
        result.append(item)
    return result


def source_media(source):
    media = {}
    candidates = {"business-logo": source["logo"], "business-hero": source["background"], "business-about": source["about_image"]}
    candidates.update({f"business-gallery-{i}": src for i, src in enumerate(source["gallery"][:20])})
    for key, src in candidates.items():
        normalized = browser_media_url(src)
        owner = re.match(r'^/media/generated_website_media/(\d+)/', normalized)
        if owner and source.get('_business_id') and int(owner[1]) != source['_business_id']:
            continue
        # This integration pass deliberately serves same-origin local business
        # media. Remote source images are retained on Business, never fetched.
        if normalized.startswith("/") and not normalized.startswith("//"):
            media[key] = {"src": normalized}
    return media


def shared_business_data(business, state, source=None):
    source = source or business_source(business)
    container = website_container(business)
    record = GeneratedWebsiteDraft.objects.filter(business=business).first()
    assets = {**source_media(source), **(record.media if record else {})}
    visibility = source.get("visibility", {})
    dashboard = (business.premium_sidebar or {}).get("_dashboard", {})
    social = dashboard.get("social_links", {}) if isinstance(dashboard, dict) else {}
    legacy_social = container.get("social_links", {})
    social = {**(legacy_social if isinstance(legacy_social, dict) else {}), **(social if isinstance(social, dict) else {})}
    if normalize_social_url(source.get('website', '')):
        social['website'] = source['website']
    logo_id = state.get("logoMediaId") or "business-logo"
    return {
        "name": source["name"], "logo": assets.get(logo_id, {}).get("src", ""),
        "address": '\n'.join(value for value in (source['address'], source.get('postal_code','')) if value) if visibility.get("address", True) else "",
        "city": source["city"] if visibility.get("city", True) else "",
        "country": source["country"] if visibility.get("country", True) else "",
        "phone": source["phone"] if visibility.get("phone", True) else "",
        "whatsapp": source["whatsapp"] if visibility.get("whatsapp", True) else "",
        "email": source['email'] if visibility.get("email", True) else "",
        "location": {"latitude": source["latitude"] if visibility.get("address", True) else None, "longitude": source["longitude"] if visibility.get("address", True) else None},
        "social": {k: normalized for k, v in social.items() if (normalized := normalize_social_url(v))},
        "hours": normalized_hours(source["opening_hours"]), "media": assets,
        "offers": deepcopy(state.get("shared", {}).get("offers", {})),
    }


def initial_state(business):
    source = business_source(business)
    lang = source["source_language"] if source["source_language"] in LANGUAGES else "en"
    labels = language_labels(lang)
    media = source_media(source)
    gallery = [key for key in media if key.startswith("business-gallery-")]
    selections = {"hero": ["business-hero"] if "business-hero" in media else gallery[:1], "about": ["business-about"] if "business-about" in media else gallery[:1], "gallery": gallery, "cta": ["business-hero"] if "business-hero" in media else gallery[:1]}
    sections = [{"id": kind, "type": kind, "enabled": True, "variant": VARIANTS.get(kind, "editorial"), "media": selections.get(kind, []), "itemIds": [], "appearance": {}} for kind in SECTION_ORDER]
    text = {kind: {"eyebrow": "", "title": "", "body": "", "action": ""} for kind in SECTION_ORDER}
    text["hero"].update(title=source["name"], body=source["about"][:350], action=labels["contact"])
    text["about"].update(title=source["about_title"], body=source["about"])
    text["services"].update(title=source["services_title"], body=source["services_text"])
    text["highlights"].update(title=source["why_title"], body=source["why"])
    text["gallery"]["title"] = labels["gallery"]
    text["opening_hours"]["title"] = labels["hours"]
    text["contact"].update(title=labels["contact"], action=labels["directions"])
    text["cta"].update(title=labels["contact"], action=labels["phone"])
    offers = {}
    for kind, rows in (("services", source["services"][:40]), ("faq", source["faq_items"][:40])):
        target = next(section for section in sections if section["type"] == kind)
        text[kind]["items"] = {}
        for index, item in enumerate(rows):
            item_id = f"{kind}-{index}"
            target["itemIds"].append(item_id)
            text[kind]["items"][item_id] = {"title": str(item.get("name" if kind == "services" else "question") or item.get("title") or ""), "body": str(item.get("description" if kind == "services" else "answer") or item.get("body") or "")}
            if kind == "services":
                offers[item_id] = {"price": None, "currency": "EUR"}
        if not rows and not (kind == "services" and source["services_text"]):
            target["enabled"] = False
    for section in sections:
        if section["type"] == "gallery" and not gallery or section["type"] == "opening_hours" and not source["opening_hours"]:
            section["enabled"] = False
    return {"schemaVersion": 2, "id": f"business-{business.pk}", "preset": "restaurant-editorial-v2", "languages": {"primary": lang, "enabled": [lang]}, "sections": sections, "localized": {lang: text}, "shared": {"offers": offers}}


def resolved_document(business):
    record = GeneratedWebsiteDraft.objects.filter(business=business).first()
    state = record.document if record and record.document else None
    state = deepcopy(state) if isinstance(state, dict) else initial_state(business)
    return {**state, "shared": shared_business_data(business, state)}


def document_revision(document):
    return hashlib.sha256(json.dumps(document, sort_keys=True, ensure_ascii=True).encode()).hexdigest()


def persistable_state(business, document):
    document = validate_document(document)
    require(document["id"] == f"business-{business.pk}", "Draft belongs to a different business.")
    canonical = shared_business_data(business, document)
    require({k: v for k, v in document["shared"].items() if k != "offers"} == {k: v for k, v in canonical.items() if k != "offers"}, "Business details or media changed. Reload; edit business details in the business dashboard.")
    allowed_urls = {asset["src"] for asset in canonical["media"].values()}
    for section in document["sections"]:
        image = section["appearance"].get("image")
        require(not image or image in allowed_urls, "Choose media owned by this business.")
    # No duplicate identity/contact/hours/gallery facts in persistent website state.
    return {**document, "shared": {"offers": document["shared"]["offers"]}}


def normalize_social_url(value):
    """Accept supplied URLs, including bare domains, without guessing handles."""
    from urllib.parse import urlsplit
    if not isinstance(value, str) or not value.strip():
        return ''
    value = value.strip()
    if any(c.isspace() for c in value) or '\\' in value:
        return ''
    if '://' not in value:
        if '.' not in value.split('/')[0] or ':' in value or value.startswith('/'):
            return ''
        value = 'https://' + value
    try:
        parsed = urlsplit(value)
        return value if parsed.scheme in ('http', 'https') and parsed.hostname and not parsed.username and not parsed.password else ''
    except ValueError:
        return ''
