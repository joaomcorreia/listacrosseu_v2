from django.core.exceptions import ValidationError
from django.conf import settings

from .models import Category


DEFAULT_MAX_BUSINESS_CATEGORIES = 6


def max_business_categories():
    """Configured total category limit, including the primary category."""
    try:
        value = int(getattr(settings, "CATEGORY_ASSIGNMENT_LIMIT", DEFAULT_MAX_BUSINESS_CATEGORIES))
    except (TypeError, ValueError):
        value = DEFAULT_MAX_BUSINESS_CATEGORIES
    return max(1, value)


def max_additional_categories(*, has_primary=True):
    return max(0, max_business_categories() - int(bool(has_primary)))


def canonical_category_queryset():
    return Category.objects.filter(is_public=True, visibility_mode__in=("normal", "search_only")).exclude(slug="uncategorized")


def parse_additional_category_ids(value, *, has_primary=True):
    if value in (None, ""):
        return []
    if not isinstance(value, (list, tuple)):
        raise ValidationError({"additional_category_ids": "Choose additional categories from the suggestions."})
    ids = []
    for item in value:
        if item in (None, ""):
            continue
        try:
            category_id = int(item)
        except (TypeError, ValueError) as exc:
            raise ValidationError({"additional_category_ids": "Choose additional categories from the suggestions."}) from exc
        if category_id in ids:
            raise ValidationError({"additional_category_ids": "Do not select the same additional category twice."})
        ids.append(category_id)
    limit = max_additional_categories(has_primary=has_primary)
    if len(ids) > limit:
        raise ValidationError({"additional_category_ids": f"Select no more than {limit} additional categories."})
    return ids


def resolve_additional_categories(value, *, primary_id=None):
    ids = parse_additional_category_ids(value, has_primary=primary_id not in (None, ""))
    if primary_id is not None and str(primary_id).strip():
        try:
            primary_id = int(primary_id)
        except (TypeError, ValueError) as exc:
            raise ValidationError({"category_id": "Choose a published canonical category."}) from exc
        if primary_id in ids:
            raise ValidationError({"additional_category_ids": "The primary category cannot also be additional."})
    categories = list(canonical_category_queryset().filter(id__in=ids))
    if len(categories) != len(ids):
        raise ValidationError({"additional_category_ids": "Choose published categories from the suggestions."})
    by_id = {category.id: category for category in categories}
    return [by_id[category_id] for category_id in ids]


def set_additional_categories(business, value, *, primary_id=None):
    categories = resolve_additional_categories(value, primary_id=primary_id)
    business.additional_categories.set(categories)
    return categories
