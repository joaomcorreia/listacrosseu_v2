import re

from django.core.cache import cache

from listings.models import CategoryCardDefaults


DEFAULT_CATEGORY_CARD_APPEARANCE = {
    "mode": "gradient",
    "background_color": "#f8fafc",
    "gradient_color": "#eef2ff",
    "overlay_color": "#0f172a",
    "overlay_opacity": 0,
    "text_color": "#0f172a",
    "border_color": "#cbd5e1",
    "border_width": 1,
}
DIRECTORY_CARD_TYPES = ("country_cities", "popular_business_types", "european_markets")
DEFAULT_DIRECTORY_CARD_LAYOUTS = {
    "country_cities": {"min_width": 250, "min_height": 150, "padding": 20, "gap": 20},
    "popular_business_types": {"min_width": 220, "min_height": 130, "padding": 20, "gap": 16},
    "european_markets": {"min_width": 280, "min_height": 300, "padding": 20, "gap": 20},
}
LAYOUT_LIMITS = {
    "min_width": (180, 360), "min_height": (100, 500), "padding": (8, 40), "gap": (8, 32),
}
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
ALLOWED_KEYS = set(DEFAULT_CATEGORY_CARD_APPEARANCE)


def normalize_category_card_appearance(value):
    if not isinstance(value, dict) or set(value) - ALLOWED_KEYS:
        raise ValueError("Appearance must contain only supported category card settings.")
    result = {}
    if "mode" in value:
        if value["mode"] not in {"solid", "gradient", "image"}:
            raise ValueError("Choose a solid, gradient, or image background.")
        result["mode"] = value["mode"]
    for key in ("background_color", "gradient_color", "overlay_color", "text_color", "border_color"):
        if key in value:
            if not isinstance(value[key], str) or not COLOR_RE.fullmatch(value[key]):
                raise ValueError(f"{key} must be a six-digit hex colour.")
            result[key] = value[key].lower()
    if "overlay_opacity" in value:
        try:
            opacity = float(value["overlay_opacity"])
        except (TypeError, ValueError):
            raise ValueError("overlay_opacity must be between 0 and 0.8.")
        if not 0 <= opacity <= 0.8:
            raise ValueError("overlay_opacity must be between 0 and 0.8.")
        result["overlay_opacity"] = opacity
    if "border_width" in value:
        width = value["border_width"]
        if type(width) is not int or not 0 <= width <= 8:
            raise ValueError("border_width must be an integer from 0 to 8.")
        result["border_width"] = width
    return result


def effective_category_card_appearance(category):
    defaults = cache.get("category-card-appearance-defaults")
    if defaults is None:
        row = CategoryCardDefaults.objects.filter(key="default").first()
        defaults = row.appearance if row and isinstance(row.appearance, dict) else {}
        cache.set("category-card-appearance-defaults", defaults, 300)
    overrides = category.card_appearance if isinstance(category.card_appearance, dict) else {}
    return {**DEFAULT_CATEGORY_CARD_APPEARANCE, **defaults, **overrides}


def normalize_directory_card_layouts(value):
    if not isinstance(value, dict) or set(value) - set(DIRECTORY_CARD_TYPES):
        raise ValueError("Layouts must contain only supported directory card types.")
    result = {}
    for card_type, layout in value.items():
        if not isinstance(layout, dict) or set(layout) - set(LAYOUT_LIMITS):
            raise ValueError(f"{card_type} contains unsupported layout settings.")
        normalized = {}
        for key, (minimum, maximum) in LAYOUT_LIMITS.items():
            if key not in layout:
                continue
            number = layout[key]
            if type(number) is not int or not minimum <= number <= maximum:
                raise ValueError(f"{card_type}.{key} must be an integer from {minimum} to {maximum}.")
            normalized[key] = number
        result[card_type] = normalized
    return result


def effective_directory_card_layouts():
    from listings.models import CategoryCardDefaults

    row = CategoryCardDefaults.objects.filter(key="directory-layouts").first()
    configured = row.appearance if row and isinstance(row.appearance, dict) else {}
    result = {key: dict(value) for key, value in DEFAULT_DIRECTORY_CARD_LAYOUTS.items()}
    for card_type, value in configured.items():
        if card_type in result and isinstance(value, dict):
            try:
                result[card_type].update(normalize_directory_card_layouts({card_type: value})[card_type])
            except ValueError:
                continue
    return result
