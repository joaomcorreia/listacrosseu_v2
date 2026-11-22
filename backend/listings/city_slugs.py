"""Stable, non-empty ASCII slugs for city names in any writing system."""

from django.utils.text import slugify


_CYRILLIC = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e",
    "ё": "yo", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k",
    "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r",
    "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "",
    "э": "e", "ю": "yu", "я": "ya", "і": "i", "ї": "yi", "є": "ye",
    "ґ": "g",
}


def generated_city_slug(name, city_id=None):
    """Transliterate common Cyrillic names and safely encode other scripts."""
    value = str(name or "").strip()
    slug = slugify(value)
    if not slug:
        transliterated = "".join(_CYRILLIC.get(char, char) for char in value.casefold())
        slug = slugify(transliterated)
    if not slug:
        # Preserve a deterministic, URL-safe identity for scripts that Django
        # cannot transliterate instead of persisting an empty slug.
        tokens = [f"u{ord(char):x}" for char in value if char.isalnum()]
        slug = "-".join(tokens)
    slug = slug[:140].strip("-")
    return slug or (f"city-{city_id}" if city_id else "city")
