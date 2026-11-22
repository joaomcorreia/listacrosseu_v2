from functools import lru_cache

from .models import MicrositeSectionDefault

SECTION_KEYS = ("business", "about", "what_we_do", "why_choose", "photos", "videos", "hours", "faq", "contact")
BUILT_IN_DEFAULTS = {
    "business": {"background_image": "/images/eu-map-default-background.png", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "about": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "what_we_do": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "why_choose": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "photos": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "videos": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "hours": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "faq": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
    "contact": {"background_image": "", "background_color": "#0F172A", "overlay_color": "#0F172A", "overlay_opacity": 0.72, "border_color": "#2563EB"},
}


@lru_cache(maxsize=1)
def platform_defaults():
    values = {key: dict(value) for key, value in BUILT_IN_DEFAULTS.items()}
    for row in MicrositeSectionDefault.objects.all():
        if row.section_key in values:
            values[row.section_key].update({
                "background_image": row.background_image,
                "background_color": row.background_color,
                "overlay_color": row.overlay_color,
                "overlay_opacity": row.overlay_opacity,
                "border_color": row.border_color,
            })
    return values


def clear_platform_defaults_cache():
    platform_defaults.cache_clear()


def resolved_appearance(section, overrides=None):
    defaults = platform_defaults().get(section, BUILT_IN_DEFAULTS["contact"])
    selected = overrides if isinstance(overrides, dict) else {}
    result = dict(defaults)
    result.update({key: value for key, value in selected.items() if value not in (None, "")})
    return result
