"""Versioned generated-site document contract. No billing or publication side effects."""
from copy import deepcopy
import math
import re
from urllib.parse import urlsplit

from .generated_engine_registry import LANGUAGES
SECTIONS = {"header", "hero", "about", "services", "gallery", "highlights", "opening_hours", "faq", "cta", "contact", "footer"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe_media(value):
    return isinstance(value, str) and (not value or bool(re.match(r"^/(?!/)|^data:image/(png|jpeg|webp);base64,", value)))


def safe_action(value):
    if not isinstance(value, str) or len(value) > 2000 or re.search(r'[\s\\]', value):
        return False
    if not value or re.fullmatch(r'#[a-zA-Z][\w-]*', value) or re.match(r'^/(?!/)', value):
        return True
    if re.fullmatch(r'(mailto:[^@]+@[^@]+|tel:\+?[\d()-]+)', value):
        return True
    try:
        parsed = urlsplit(value)
        return parsed.scheme in ('http', 'https') and bool(parsed.hostname) and not parsed.username and not parsed.password
    except ValueError:
        return False


def validate_document(value):
    require(isinstance(value, dict), "Website must be an object.")
    required = {"schemaVersion", "id", "preset", "languages", "shared", "sections", "localized"}
    require(required <= set(value) <= required | {"logoMediaId", "translationMeta", "seo"}, "Unexpected or missing website fields.")
    require(value["schemaVersion"] == 2, "Unsupported schema version.")
    require(isinstance(value["id"], str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,63}", value["id"]), "Invalid website ID.")
    require(value["preset"] in {"restaurant-editorial-v2", "studio-business-v2", "professional-focus-v2", "atelier-boutique-v2", "garage-works-v2", "home-services-v2", "contractor-construction-v2", "premium-home-service-v2", "beauty-wellness-v2", "cafe-bakery-v2", "modern-restaurant-v2", "takeaway-street-food-v2", "legal-consulting-v2", "creative-studio-v2", "modern-retail-v2", "hotel-guesthouse-v2", "fitness-training-v2", "barber-grooming-v2", "local-business-classic-v2", "modern-local-business-v2"}, "Unknown template preset.")
    config = value["languages"]
    require(isinstance(config, dict) and set(config) == {"primary", "enabled"}, "Invalid language configuration.")
    enabled = config["enabled"]
    require(isinstance(enabled, list) and all(isinstance(lang, str) for lang in enabled), "Invalid language list.")
    require(1 <= len(enabled) <= 4 and len(set(enabled)) == len(enabled), "Enable one to four unique languages.")
    require(set(enabled) <= LANGUAGES and config["primary"] in enabled, "Primary language must be enabled.")
    shared = value["shared"]
    require(isinstance(shared, dict) and set(shared) == {"name", "logo", "address", "city", "country", "phone", "whatsapp", "email", "location", "social", "media", "offers", "hours"}, "Invalid shared business data.")
    for key in ("name", "logo", "address", "city", "country", "phone", "whatsapp", "email"):
        require(isinstance(shared[key], str) and len(shared[key]) <= (3_000_000 if key == "logo" else 1000), f"Invalid shared {key}.")
    require(safe_media(shared["logo"]), "Use local media.")
    location = shared["location"]
    require(isinstance(location, dict) and set(location) == {"latitude", "longitude"}, "Invalid location.")
    for key, limit in (("latitude", 90), ("longitude", 180)):
        coordinate = location[key]
        require(coordinate is None or (type(coordinate) in (int, float) and math.isfinite(coordinate) and abs(coordinate) <= limit), "Invalid coordinates.")
    require(isinstance(shared["social"], dict) and all(isinstance(k, str) and isinstance(v, str) and v.startswith(("https://", "http://")) and safe_action(v) for k, v in shared["social"].items()), "Invalid social links.")
    require(isinstance(shared["media"], dict) and len(shared["media"]) <= 40, "Invalid media library.")
    for media in shared["media"].values():
        require(isinstance(media, dict) and set(media) == {"src"} and safe_media(media["src"]), "Invalid media source.")
    require(isinstance(shared["offers"], dict) and len(shared["offers"]) <= 40, "Invalid offers.")
    for offer in shared["offers"].values():
        require(isinstance(offer, dict) and {"price", "currency"} <= set(offer) <= {"price", "currency", "mediaId"}, "Invalid offer.")
        require("mediaId" not in offer or offer["mediaId"] in shared["media"], "Unknown offer media.")
        require((offer["price"] is None or (type(offer["price"]) in (int, float) and math.isfinite(offer["price"]) and 0 <= offer["price"] <= 1_000_000)) and offer["currency"] == "EUR", "Invalid price.")
    hours = shared["hours"]
    require(isinstance(hours, list) and len(hours) <= 14, "Invalid opening-hour rows.")
    for index, hour in enumerate(hours):
        require(isinstance(hour, dict) and {"day", "opens", "closes", "closed"} <= set(hour) <= {"day", "opens", "closes", "closed", "label", "note"} and type(hour["day"]) is int and 0 <= hour["day"] <= 13 and type(hour["closed"]) is bool, "Invalid opening hours.")
        require(all(isinstance(hour[key], str) and (not hour[key] or re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", hour[key])) for key in ("opens", "closes")), "Invalid opening time.")
        require(all(isinstance(hour.get(key, ""), str) and len(hour.get(key, "")) <= 300 for key in ("label", "note")), "Invalid hours label.")
    sections = value["sections"]
    require(isinstance(sections, list) and len(sections) == len(SECTIONS), "Expected the eleven proof section types.")
    ids, types = set(), set()
    for section in sections:
        required_section={"id", "type", "enabled", "variant", "media", "itemIds", "appearance"}
        require(isinstance(section, dict) and required_section <= set(section) <= required_section | {"motion", "slides"}, "Invalid section fields.")
        if 'motion' in section:
            from .generated_engine_motion import validate_motion
            validate_motion(section['motion'])
        require(isinstance(section["id"], str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,63}", section["id"]) and section["id"] not in ids, "Section IDs must be unique.")
        ids.add(section["id"])
        require(section["type"] in SECTIONS and section["type"] not in types, "Unknown or duplicate section type.")
        types.add(section["type"])
        require(type(section["enabled"]) is bool and isinstance(section["variant"], str), "Invalid section configuration.")
        for field in ("media", "itemIds"):
            require(isinstance(section[field], list) and len(section[field]) <= 40 and all(isinstance(item, str) for item in section[field]) and len(set(section[field])) == len(section[field]), "Invalid section item IDs.")
        require(set(section["media"]) <= set(shared["media"]), "Unknown media ID.")
        if section["type"] == "services":
            require(set(section["itemIds"]) <= set(shared["offers"]), "Unknown offer ID.")
        if "slides" in section:
            slides = section["slides"]
            require(section["type"] == "hero" and isinstance(slides, list) and 1 <= len(slides) <= 4, "Hero supports one to four slides.")
            slide_ids = set()
            for index, slide in enumerate(slides):
                require(isinstance(slide, dict) and {"id"} <= set(slide) <= {"id", "mediaId", "target"}, "Invalid slide fields.")
                sid = slide["id"]
                require(isinstance(sid, str) and re.fullmatch(r"[a-z][a-z0-9_-]{0,63}", sid) and sid not in slide_ids, "Invalid or duplicate slide ID.")
                require((index == 0) == (sid == "primary"), "Keep the original hero as the first slide.")
                slide_ids.add(sid)
                require("mediaId" not in slide or isinstance(slide["mediaId"], str) and (not slide["mediaId"] or slide["mediaId"] in shared["media"]), "Unknown slide image.")
                require("target" not in slide or safe_action(slide["target"]), "Invalid slide CTA target.")
        appearance = section["appearance"]
        require(isinstance(appearance, dict) and set(appearance) <= {"background", "foreground", "image", "overlay", "align", "spacing"}, "Invalid appearance fields.")
        require('align' not in appearance or appearance['align'] in ['left','center','right'], 'Invalid text alignment.')
        require('spacing' not in appearance or appearance['spacing'] in ['compact','comfortable','generous'], 'Invalid section spacing.')
        for key in ("background", "foreground"):
            require(key not in appearance or (isinstance(appearance[key], str) and re.fullmatch(r"#[0-9a-fA-F]{6}", appearance[key])), "Use a six-digit hex colour.")
        require("image" not in appearance or safe_media(appearance["image"]), "Invalid background image.")
        require("overlay" not in appearance or (type(appearance["overlay"]) in (int, float) and 0 <= appearance["overlay"] <= 1), "Overlay must be between zero and one.")
    require(sections[0]["type"] == "header" and sections[-1]["type"] == "footer", "Header and footer must stay at the edges.")
    require(isinstance(value.get("logoMediaId", ""), str) and (not value.get("logoMediaId") or value["logoMediaId"] in shared["media"]), "Unknown logo media.")
    localized = value["localized"]
    require(isinstance(localized, dict) and set(localized) <= LANGUAGES and config["primary"] in localized, "Invalid translations.")
    for language in localized.values():
        require(isinstance(language, dict) and set(language) <= ids, "Unknown translated section.")
        for text in language.values():
            require(isinstance(text, dict) and set(text) <= {"eyebrow", "title", "body", "action", "items"}, "Only text belongs in translations.")
            for key, field in text.items():
                if key == "items":
                    require(isinstance(field, dict) and len(field) <= 40, "Invalid translated items.")
                    for item in field.values():
                        require(isinstance(item, dict) and set(item) <= {"title", "body", "eyebrow", "action"} and all(isinstance(v, str) and len(v) <= 5000 for v in item.values()), "Invalid item text.")
                else:
                    require(isinstance(field, str) and len(field) <= 5000, "Text is too long.")
    for key in ('translationMeta', 'seo'):
        extra = value.get(key, {})
        require(isinstance(extra, dict) and set(extra) <= LANGUAGES, 'Invalid localized metadata.')
        for fields in extra.values():
            require(isinstance(fields, dict) and len(fields) <= 2000, 'Invalid localized metadata fields.')
            if key == 'seo':
                require(set(fields) <= {'title', 'description'} and all(isinstance(v, str) and len(v) <= 5000 for v in fields.values()), 'Invalid SEO text.')
            else:
                require(all(isinstance(k, str) and len(k) <= 200 and v in ('generated', 'owner-edited') for k, v in fields.items()), 'Invalid translation provenance.')
    return deepcopy(value)


def attach_to_existing_draft(draft, document):
    """Historical isolated-fixture helper, retained for prototype regression tests.

    Business-backed drafts use GeneratedWebsiteDraft instead. Do not call this
    helper from dashboard/public routes: sidebar JSON is directory data.
    """
    return {**deepcopy(draft), "engine_v2": validate_document(document)}
