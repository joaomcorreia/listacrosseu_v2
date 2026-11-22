from django.core.exceptions import ValidationError

from .models import Category


MAX_ADDITIONAL_CATEGORIES = 2


def canonical_category_queryset():
    return Category.objects.filter(is_public=True, visibility_mode__in=("normal", "search_only")).exclude(slug="uncategorized")


def parse_additional_category_ids(value):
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
    if len(ids) > MAX_ADDITIONAL_CATEGORIES:
        raise ValidationError({"additional_category_ids": "Select no more than two additional categories."})
    return ids


def resolve_additional_categories(value, *, primary_id=None):
    ids = parse_additional_category_ids(value)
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
