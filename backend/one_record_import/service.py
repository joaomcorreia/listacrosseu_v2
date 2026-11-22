"""Review exactly one OSM element, then create one unpublished-by-default listing."""

import json
import re
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from django.core import signing
from django.db import IntegrityError, transaction
from django.utils.text import slugify

from listings.models import Business
from listings.services.osm_city_seeder import (
    OSM_ATTRIBUTION, RawOSMPlace, normalize_domain, normalize_text,
    rejection_reason_for_place,
)
from .models import ImportedSource


OSM_API = "https://api.openstreetmap.org/api/0.6"
SOURCE_RE = re.compile(r"(?:osm:)?(node|way|relation)/([1-9][0-9]{0,17})\Z")
TOKEN_SALT = "one-record-import-production-v1"
TOKEN_AGE = 15 * 60
MAX_SOURCE_BYTES = 256 * 1024


class ReviewError(ValueError):
    pass


def parse_source(value):
    raw = str(value or "").strip()
    if len(raw) > 500:
        raise ReviewError("Source URL is too long.")
    if raw.startswith("https://"):
        parts = urlsplit(raw)
        if parts.netloc.lower() not in {"openstreetmap.org", "www.openstreetmap.org"} or parts.query or parts.fragment:
            raise ReviewError("Enter a standard OpenStreetMap element URL or osm:type/id.")
        raw = parts.path.strip("/")
    match = SOURCE_RE.fullmatch(raw)
    if not match:
        raise ReviewError("Enter an OpenStreetMap node, way, or relation URL or osm:type/id.")
    kind, number = match.groups()
    return f"osm:{kind}/{number}", f"https://www.openstreetmap.org/{kind}/{number}", kind, number


def _website(value):
    value = str(value or "").strip()
    if not value:
        return ""
    parts = urlsplit(value)
    if parts.scheme not in {"http", "https"} or not parts.netloc or parts.username or parts.password:
        raise ReviewError("Enter a valid HTTP or HTTPS website URL.")
    return value


def fetch_source(value, *, opener=None):
    source_id, source_url, kind, number = parse_source(value)
    request = Request(
        f"{OSM_API}/{kind}/{number}.json",
        headers={"User-Agent": "ListAcrossEU staff one-record review/1.0 (https://listacross.eu)", "Accept": "application/json"},
    )
    try:
        with (opener or urlopen)(request, timeout=10) as response:
            raw = response.read(MAX_SOURCE_BYTES + 1)
    except Exception as exc:
        raise ReviewError("The OpenStreetMap record could not be loaded. No listing was created; retry the review.") from exc
    if len(raw) > MAX_SOURCE_BYTES:
        raise ReviewError("This source record exceeds the one-record review limit.")
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeError) as exc:
        raise ReviewError("The source returned invalid data; no listing was created.") from exc
    element = next((row for row in payload.get("elements", [])
                    if row.get("type") == kind and row.get("id") == int(number)), None)
    if not element or not element.get("visible", True):
        raise ReviewError("The requested source record is missing or deleted.")
    tags = element.get("tags") or {}
    if not isinstance(tags, dict) or len(tags) > 150 or any(
        not isinstance(k, str) or not isinstance(v, str) or len(k) > 100 or len(v) > 1000
        for k, v in tags.items()
    ):
        raise ReviewError("The source tags are not suitable for review.")
    lat = element.get("lat") if kind == "node" else None
    lon = element.get("lon") if kind == "node" else None
    if (lat is not None and not -90 <= lat <= 90) or (lon is not None and not -180 <= lon <= 180):
        raise ReviewError("The source coordinates are invalid.")
    rejection = rejection_reason_for_place(RawOSMPlace(source_id, kind, int(number), tags, lat, lon))
    if rejection:
        raise ReviewError(f"This source record is not a reviewable business ({rejection}).")
    address = " ".join(part for part in (tags.get("addr:street", "").strip(), tags.get("addr:housenumber", "").strip()) if part)
    website = tags.get("contact:website") or tags.get("website") or tags.get("url") or ""
    try:
        website = _website(website)
    except ReviewError:
        website = ""  # The owner/staff may enter a verified URL in the review form.
    return {
        "source_id": source_id, "source_url": source_url, "name": tags.get("name", "").strip(),
        "address": address, "postal_code": tags.get("addr:postcode", "").strip(),
        "city_name": tags.get("addr:city") or tags.get("addr:town") or tags.get("addr:village") or "",
        "country_code": tags.get("addr:country", "").upper(), "website": website,
        "phone": tags.get("contact:phone") or tags.get("phone") or "",
        "latitude": lat, "longitude": lon, "tags": tags, "attribution": OSM_ATTRIBUTION,
    }


def source_token(source, match_ids):
    return signing.dumps({"source": source, "match_ids": sorted(match_ids)}, salt=TOKEN_SALT, compress=True)


def verified_source(token):
    try:
        data = signing.loads(token, salt=TOKEN_SALT, max_age=TOKEN_AGE)
    except signing.BadSignature as exc:
        raise ReviewError("This review expired or was changed. Reload the source record; nothing was imported.") from exc
    if not isinstance(data, dict) or not isinstance(data.get("source"), dict):
        raise ReviewError("Invalid review; reload the source record.")
    source = data["source"]
    if parse_source(source.get("source_id"))[0] != source.get("source_id"):
        raise ReviewError("Invalid source identity.")
    return source, set(data.get("match_ids") or [])


def _normalize_address(value):
    return normalize_text(value)


def possible_matches(source, *, name=None, address=None, website=None, country=None, city=None):
    exact = list(Business.objects.filter(source="openstreetmap", external_id=source["source_id"]).only(
        "id", "name", "slug", "tier", "is_published", "address", "website", "country_id", "city_id"))
    evidence = ImportedSource.objects.filter(source_id=source["source_id"]).select_related("business").first()
    if evidence and all(item.pk != evidence.business_id for item in exact):
        exact.append(evidence.business)
    found = {item.pk: (item, "same source ID") for item in exact}
    if country:
        clean_name = normalize_text(name if name is not None else source["name"])
        clean_address = _normalize_address(address if address is not None else source["address"])
        clean_domain = normalize_domain(website if website is not None else source["website"])
        queryset = Business.objects.filter(country=country).only(
            "id", "name", "slug", "tier", "is_published", "address", "website", "city_id")
        for item in queryset.iterator(chunk_size=500):
            same_name = clean_name and normalize_text(item.name) == clean_name
            same_address = clean_address and _normalize_address(item.address) == clean_address
            same_domain = clean_domain and normalize_domain(item.website) == clean_domain
            if (same_name and ((city and item.city_id == city.pk) or same_address)) or same_domain:
                found.setdefault(item.pk, (item, "same name/location or address" if same_name else "same website domain"))
    return [{"id": pk, "name": item.name, "slug": item.slug, "tier": item.tier,
             "published": item.is_published, "reason": reason}
            for pk, (item, reason) in sorted(found.items())]


@transaction.atomic
def create_one(source, reviewed_match_ids, *, staff, name, address, postal_code, country, city,
               category, website, publish=False, acknowledge_matches=False):
    if city.country_id != country.pk or not category.is_public or category.visibility_mode == "prohibited":
        raise ReviewError("Country, city, or category changed. Review again.")
    if not name.strip() or len(name) > 255 or len(address) > 255 or len(postal_code) > 40 or len(website) > 1000:
        raise ReviewError("A corrected field is missing or exceeds the listing limit.")
    website = _website(website)
    matches = possible_matches(source, name=name, address=address, website=website, country=country, city=city)
    if any(item["reason"] == "same source ID" for item in matches):
        raise ReviewError("This source ID is already imported. Open its existing listing instead.")
    if {item["id"] for item in matches} != set(reviewed_match_ids):
        raise ReviewError("Possible matches changed after review. Reload and review them before creating anything.")
    if matches and not acknowledge_matches:
        raise ReviewError("Review the possible matches and explicitly acknowledge them before creating a separate listing.")
    base = (slugify(f"{name}-{city.slug}-{country.slug}") or "business")[:230]
    slug, suffix = base, 2
    while Business.objects.filter(slug=slug).exists():
        slug = f"{base}-{suffix}"
        suffix += 1
    try:
        with transaction.atomic():
            business = Business.objects.create(
                name=name.strip(), slug=slug, country=country, city=city, category=category,
                address=address.strip(), address_line1=address.strip(), postal_code=postal_code.strip(),
                latitude=source.get("latitude"), longitude=source.get("longitude"), phone=source.get("phone", ""),
                website=website, source="openstreetmap", external_id=source["source_id"],
                source_url=source["source_url"], tier="free", is_published=bool(publish),
            )
            ImportedSource.objects.create(
                business=business, source_id=source["source_id"], source_url=source["source_url"],
                imported_by=staff, raw_tags=source["tags"],
            )
    except IntegrityError as exc:
        raise ReviewError("The source ID or slug was created concurrently. Review again; nothing was imported.") from exc
    return business
