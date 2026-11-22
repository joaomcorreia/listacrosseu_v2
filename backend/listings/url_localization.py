STRUCTURAL_SEGMENTS = {
    "en": {"countries": "countries", "cities": "cities", "locations": "locations", "categories": "categories", "business": "business"},
    "pt": {"countries": "paises", "cities": "cidades", "locations": "localizacoes", "categories": "categorias", "business": "empresa"},
    "nl": {"countries": "landen", "cities": "steden", "locations": "locaties", "categories": "categorieen", "business": "bedrijf"},
    "fr": {"countries": "pays", "cities": "villes", "locations": "lieux", "categories": "categories", "business": "entreprise"},
    "de": {"countries": "laender", "cities": "staedte", "locations": "orte", "categories": "kategorien", "business": "unternehmen"},
    "es": {"countries": "paises", "cities": "ciudades", "locations": "localidades", "categories": "categorias", "business": "empresa"},
}


def normalize_location_term(value):
    """Normalize a country/city search term without depending on its language."""
    import re
    import unicodedata

    value = unicodedata.normalize("NFKD", str(value or ""))
    value = "".join(char for char in value if not unicodedata.combining(char))
    return re.sub(r"[^\w]+", " ", value.casefold(), flags=re.UNICODE).strip()


def public_business_slug(business):
    """Return a clean public slug without changing the stored business slug."""
    cached = getattr(business, "_public_business_slug_cache", None)
    if cached is not None:
        return cached
    from .models import Business
    from .public_identity import public_lookup_key_v1

    base = public_lookup_key_v1(business.name, business.slug, business.pk)
    if not business.pk or not business.city_id:
        return base

    # Preserve the existing collision contract, but seek normalized identity
    # through the derived index instead of generating candidate slugs in Python.
    collision = Business.objects.filter(
        country_id=business.country_id,
        city_id=business.city_id,
        public_lookup_key=base,
        slug__startswith=base,
    ).exclude(pk=business.pk).exists()
    return business.slug if collision and business.slug else base


def precompute_public_business_slugs(businesses):
    """Bulk-prime public slug collision results for a serialized page."""
    from django.db.models import Q
    from .public_identity import public_lookup_key_v1
    from .models import Business
    items=list(businesses); conditions=Q()
    bases={}
    for business in items:
        base=public_lookup_key_v1(business.name, business.slug, business.pk)
        bases[business.pk]=base
        if business.pk and business.city_id:
            conditions |= Q(country_id=business.country_id, city_id=business.city_id, public_lookup_key=base, slug__startswith=base)
    candidates=Business.objects.filter(conditions).only("id","name","slug","country_id","city_id","public_lookup_key") if conditions else Business.objects.none()
    grouped={}
    for row in candidates:
        grouped.setdefault((row.country_id,row.city_id),[]).append(row)
    for business in items:
        base=bases[business.pk]
        collision=any(row.id != business.pk and row.public_lookup_key == base for row in grouped.get((business.country_id,business.city_id),[]))
        setattr(business,"_public_business_slug_cache", business.slug if collision and business.slug else base)


def localized_value(values, language, fallback):
    return str(values.get(language) or fallback) if isinstance(values, dict) else fallback


def country_slug(country, language):
    return localized_value(country.localized_slugs, language, country.slug)


def category_slug(category, language):
    return localized_value(category.localized_slugs, language, category.slug)


def city_slug(city, language):
    from .city_slugs import generated_city_slug

    stored_slug = str(city.slug or "").strip()
    fallback = stored_slug or generated_city_slug(city.name, city.pk)
    return localized_value(city.localized_slugs, language, fallback).strip() or fallback


def localized_city_path(city, language):
    return f"/{language}/{country_slug(city.country, language)}/{city_slug(city, language)}"


def localized_country_path(country, language):
    return f"/{language}/{country_slug(country, language)}"


def localized_country_category_path(country, category, language, child=None):
    segments = STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS["en"])
    path = f"/{language}/{country_slug(country, language)}/{segments['categories']}/{category_slug(category, language)}"
    return f"{path}/{category_slug(child, language)}" if child else path


def localized_city_category_path(city, category, language, child=None):
    segments = STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS["en"])
    path = f"/{language}/{country_slug(city.country, language)}/{city_slug(city, language)}/{segments['categories']}/{category_slug(category, language)}"
    return f"{path}/{category_slug(child, language)}" if child else path


def localized_business_path(business, language):
    if not business.city_id or not business.country_id:
        segment = STRUCTURAL_SEGMENTS.get(language, STRUCTURAL_SEGMENTS["en"])["business"]
        return f"/{language}/{segment}/{business.slug}"
    return f"/{language}/{country_slug(business.country, language)}/{city_slug(business.city, language)}/{public_business_slug(business)}"


def resolve_country_param(value):
    from .models import Country

    text = normalize_location_term(value)
    if not text:
        return None
    for country in Country.objects.all():
        values = country.localized_slugs if isinstance(country.localized_slugs, dict) else {}
        if text in {
            normalize_location_term(country.slug),
            normalize_location_term(country.name),
            normalize_location_term(country.code),
            *(normalize_location_term(item) for item in values.values()),
        }:
            return country
    return None


def resolve_city_param(value, country=None):
    from .models import City

    text = normalize_location_term(value)
    if not text:
        return None
    queryset = City.objects.select_related("country").all()
    if country is not None:
        queryset = queryset.filter(country=country)
    for city in queryset:
        if text == normalize_location_term(f"city-{city.pk}"):
            return city
        values = city.localized_slugs if isinstance(city.localized_slugs, dict) else {}
        if text in {
            normalize_location_term(city.slug),
            normalize_location_term(city.name),
            *(normalize_location_term(item) for item in values.values()),
        }:
            return city
    return None
