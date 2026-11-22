"""Stable persisted-template identifiers for the Generated Website MVP.

The Website is stored in ``Business.premium_sidebar['_website']`` rather than
in a dedicated model.  These helpers deliberately keep legacy values readable
without rewriting existing drafts or published snapshots.
"""

CANONICAL_GENERATED_WEBSITE_TEMPLATE_IDS = frozenset({
    "classic-business",
    "service-pro",
    "restaurant-editorial",
    "restaurant-modern",
    "restaurant-bistro",
    "restaurant-fine-dining",
    "astrology-cosmic",
})

# These identifiers already exist in local draft/snapshot JSON.  They are not
# new customer choices, but must keep rendering safely until deliberately
# migrated by a future, separately-reviewed operation.
LEGACY_GENERATED_WEBSITE_TEMPLATE_IDS = frozenset({"editorial-v1", "barber"})

KNOWN_GENERATED_WEBSITE_TEMPLATE_IDS = (
    CANONICAL_GENERATED_WEBSITE_TEMPLATE_IDS | LEGACY_GENERATED_WEBSITE_TEMPLATE_IDS
)

DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID = "classic-business"

# The compatibility family is presentation metadata, not a second persisted
# field.  Legacy values retain their stored value while resolving to a safe
# current renderer family.
GENERATED_WEBSITE_TEMPLATE_FAMILIES = {
    "classic-business": "classic-business",
    "service-pro": "service-pro",
    "restaurant-editorial": "restaurant-editorial",
    "restaurant-modern": "restaurant-modern",
    "restaurant-bistro": "restaurant-bistro",
    "restaurant-fine-dining": "restaurant-fine-dining",
    "astrology-cosmic": "astrology-cosmic",
    "editorial-v1": "classic-business",
    "barber": "classic-business",
}


def normalize_generated_website_template_id(value):
    """Return a known stored ID, or ``None`` for an unsupported input."""
    normalized = str(value or "").strip().lower()
    return normalized if normalized in KNOWN_GENERATED_WEBSITE_TEMPLATE_IDS else None


def generated_website_template_family(value):
    """Return the safe renderer/layout family for a stored template ID."""
    normalized = normalize_generated_website_template_id(value)
    return GENERATED_WEBSITE_TEMPLATE_FAMILIES.get(
        normalized,
        DEFAULT_GENERATED_WEBSITE_TEMPLATE_ID,
    )
