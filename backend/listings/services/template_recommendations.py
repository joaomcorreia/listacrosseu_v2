"""Category-to-template starting recommendations.

Recommendations are deliberately separate from template availability. Only
families in CERTIFIED_TEMPLATE_FAMILIES may be selected automatically.
"""

# Only families with a customer-ready renderer may be selected automatically.
# Barber remains reserved for a later launch once its renderer is available.
CERTIFIED_TEMPLATE_FAMILIES = {"classic-business", "service-pro", "restaurant-editorial", "restaurant-modern", "restaurant-bistro"}

CATEGORY_TEMPLATE_RECOMMENDATIONS = {
    "classic-business": {
        "accounting-firms", "bookkeeper", "business-consultants", "creative-services",
        "digital-marketing", "financial-adviser", "graphic-designer", "insurance-agencies",
        "insurance-broker", "it-services", "legal-services", "photographer", "property-management",
        "real-estate-agencies", "tax-adviser", "technology", "web-development", "website-design",
    },
    "service-pro": {
        "auto-repair", "builder", "car-dealers", "carpenter", "cleaning-service", "driving-school",
        "electrician", "handyman", "hvac-heating-services", "locksmith", "moving-company",
        "musical-instruments-repair", "painter", "plumber", "roofer", "tyre-shop",
    },
    "restaurant-editorial": {
        "restaurant", "african-restaurant", "asian-restaurants", "brazilian-restaurant", "chinese-restaurant",
        "french-restaurants", "greek-restaurant", "italian-restaurants", "japanese-restaurant", "korean-restaurant",
        "lebanese-restaurant", "mediterranean-restaurant", "mexican-restaurant", "moroccan-restaurant", "pizza-restaurants",
        "portuguese-restaurant", "spanish-restaurant", "thai-restaurant", "turkish-restaurant", "vietnamese-restaurant",
        "cafe", "caf", "caf-s-coffee", "bakery", "pastry-shops", "bars-pubs", "catering-service",
    },
    "barber": {"barber", "beauty-salon", "hair-salon"},
}


def recommendation_for_category_slug(slug: str) -> str:
    """Return a certified starting family, or blank when none is suitable."""
    normalized = str(slug or "").strip().lower()
    for family, slugs in CATEGORY_TEMPLATE_RECOMMENDATIONS.items():
        if normalized in slugs and family in CERTIFIED_TEMPLATE_FAMILIES:
            return family
    return ""


def recommended_template_family(category) -> str:
    """Read a stored recommendation defensively before automatic selection."""
    family = str(getattr(category, "recommended_template_family", "") or "").strip().lower()
    if family in CERTIFIED_TEMPLATE_FAMILIES:
        return family
    return recommendation_for_category_slug(getattr(category, "slug", ""))
