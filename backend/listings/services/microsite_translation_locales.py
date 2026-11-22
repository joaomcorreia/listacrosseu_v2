"""Canonical public microsite locales and their provider targets.

Routes and stored translation keys use the short application locale. Provider
instructions may be more specific without changing public URLs or saved keys.
"""
from .generated_engine_registry import normalize_language

TRANSLATION_LOCALES = {
    'en': ('English', 'English'),
    'nl': ('Dutch', 'Dutch (Netherlands)'),
    'pt': ('Portuguese', 'Portuguese (Portugal)'),
    'fr': ('French', 'French'),
    'es': ('Spanish', 'Spanish'),
    'de': ('German', 'German'),
}


def public_locale(value):
    code = normalize_language(value)
    return code if code in TRANSLATION_LOCALES else None


def translation_target(value):
    code = public_locale(value)
    if code is None:
        raise ValueError('Unsupported microsite translation language.')
    return {'language': code, 'target_name': TRANSLATION_LOCALES[code][1],
            'language_variant': 'pt-PT' if code == 'pt' else ''}
