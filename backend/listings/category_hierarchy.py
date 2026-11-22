from django.db.models import Q

from .models import Category


def category_tree_ids(category):
    """Return a category and all descendants, without assuming one level only."""
    ids = {category.id}
    pending = [category.id]
    while pending:
        child_ids = list(Category.objects.filter(parent_id__in=pending).values_list("id", flat=True))
        child_ids = [item for item in child_ids if item not in ids]
        ids.update(child_ids)
        pending = child_ids
    return ids


def categories_for_page(category, child=None):
    """Resolve a valid parent/child pair and return the matching category IDs."""
    if child is not None:
        if child.parent_id != category.id:
            return set()
        return {child.id}
    return category_tree_ids(category)


def category_business_filter(category_ids):
    return Q(category_id__in=category_ids) | Q(additional_categories__id__in=category_ids)
