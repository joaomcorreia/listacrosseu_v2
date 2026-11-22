"""Deterministic, reviewable category resolution for imports and operations."""
from dataclasses import dataclass

from listings.category_suggestions import normalize_category_term, resolve_category_term
from listings.models import Category

# One authoritative place for reviewed external labels. Keep this deliberately
# small and extend it only through review; unknown labels remain unresolved.
APPROVED_CATEGORY_MAPPINGS = {
    "moving company": "moving-company",
    "moving companies": "moving-company",
    "relocation moving services": "moving-company",
    "hypotheekadvies": "mortgage-adviser",
}


@dataclass(frozen=True)
class CategoryClassification:
    category: Category | None
    confidence: str
    reason: str
    additional_category: Category | None = None


def classify_category(value: str | None, *, public_only: bool = False) -> CategoryClassification:
    term = str(value or "").strip()
    if not term:
        return CategoryClassification(None, "needs_review", "No imported category text was supplied.")
    category = resolve_category_term(term, public_only=public_only)
    if category:
        return CategoryClassification(category, "high", "Matched canonical name, slug, alias, or unambiguous singular/plural form.")
    mapped_slug = APPROVED_CATEGORY_MAPPINGS.get(normalize_category_term(term))
    if mapped_slug:
        category = Category.objects.filter(slug=mapped_slug).first()
        if category:
            return CategoryClassification(category, "high", f"Matched approved mapping for '{term}'.")
    return CategoryClassification(None, "needs_review", f"No canonical category or approved mapping matched '{term}'.")
