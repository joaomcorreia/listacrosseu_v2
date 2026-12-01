from .models import MicrositePageOrderSettings, MicrositeSectionDefault
from django.db import connection
from functools import lru_cache

SECTION_KEYS = ("business", "about", "what_we_do", "why_choose", "products", "services", "photos", "videos", "hours", "faq", "contact")
SYSTEM_PAGE_ORDER = SECTION_KEYS
BUILT_IN_DEFAULTS = {
    "business": {"background_image": "/images/eu-map-default-background.png", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "about": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "what_we_do": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "why_choose": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "products": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "services": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "photos": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "videos": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "hours": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "faq": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "contact": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
}


@lru_cache(maxsize=1)
def microsite_default_columns():
    """Return columns currently present without assuming new migrations ran."""
    table = MicrositeSectionDefault._meta.db_table
    with connection.cursor() as cursor:
        if table not in connection.introspection.table_names(cursor):
            return set()
        return {column.name for column in connection.introspection.get_table_description(cursor, table)}


def platform_defaults():
    values = {key: {**value, "available_to_businesses": True} for key, value in BUILT_IN_DEFAULTS.items()}
    columns = microsite_default_columns()
    available_fields = ["section_key", "background_image", "background_color", "overlay_color", "overlay_opacity", "border_color", "available_to_businesses", "background_mode", "gradient_color_1", "gradient_color_2", "gradient_direction", "border_width", "text_color", "heading_color", "body_text_color", "link_color", "link_hover_color"]
    available_fields = [name for name in available_fields if MicrositeSectionDefault._meta.get_field(name).column in columns]
    for row in MicrositeSectionDefault.objects.only(*available_fields):
        if row.section_key in values:
            values[row.section_key].update({
                "background_image": row.background_image,
                "background_color": row.background_color,
                "overlay_color": row.overlay_color,
                "overlay_opacity": row.overlay_opacity,
                "border_color": row.border_color,
                "available_to_businesses": row.available_to_businesses,
                **{key: getattr(row, key) for key in (
                    "background_mode", "gradient_color_1", "gradient_color_2",
                    "gradient_direction", "border_width", "text_color",
                    "heading_color", "body_text_color", "link_color", "link_hover_color",
                ) if key in available_fields and getattr(row, key) is not None},
            })
    return values


def normalize_page_order(value):
    supplied = value if isinstance(value, list) else []
    result = ["business"]
    for key in supplied:
        if isinstance(key, str) and key != "business" and len(key) <= 64 and key.replace("_", "").replace("-", "").isalnum() and key not in result:
            result.append(key)
    result.extend(key for key in SYSTEM_PAGE_ORDER if key not in result)
    return result


def platform_page_order():
    """Read global order when the optional settings table is available."""
    table = MicrositePageOrderSettings._meta.db_table
    with connection.cursor() as cursor:
        if table not in connection.introspection.table_names(cursor):
            return list(SYSTEM_PAGE_ORDER)
    row = MicrositePageOrderSettings.objects.filter(pk=1).first()
    return normalize_page_order(row.page_order if row else SYSTEM_PAGE_ORDER)


def resolved_appearance(section, overrides=None):
    defaults = platform_defaults().get(section, BUILT_IN_DEFAULTS["contact"])
    selected = overrides if isinstance(overrides, dict) else {}
    result = dict(defaults)
    result.update({key: value for key, value in selected.items() if value not in (None, "")})
    if defaults.get("background_mode") and not selected.get("background_mode"):
        if selected.get("background_image"):
            result["background_mode"] = "image"
        elif selected.get("background_color"):
            result["background_mode"] = "color"
    return result
