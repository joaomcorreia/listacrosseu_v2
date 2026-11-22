"""One declarative registry shared with the frontend, outside all templates."""
import json
from pathlib import Path

REGISTRY_PATH = Path(__file__).resolve().parents[3] / "shared" / "generated-website-languages.json"
LANGUAGE_REGISTRY = json.loads(REGISTRY_PATH.read_text(encoding="utf-8"))
LANGUAGES = frozenset(LANGUAGE_REGISTRY)


def normalize_language(value):
    """Canonical website language at request boundaries; storage uses base keys."""
    if not isinstance(value, str):
        return None
    parts = value.strip().replace('_', '-').lower().split('-')
    if not parts or parts[0] not in LANGUAGES or any(not part.isalnum() for part in parts):
        return None
    return parts[0]


def language_labels(code):
    return {**LANGUAGE_REGISTRY["en"]["labels"], **LANGUAGE_REGISTRY.get(code, {}).get("labels", {})}
