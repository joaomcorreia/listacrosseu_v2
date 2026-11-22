"""Shared public category discovery queries."""

from collections import defaultdict

from listings.models import Category
from listings.public_querysets import public_businesses, public_categories


def public_category_counts(*, country=None, city=None, town=None):
    """Return deduplicated public-business counts for every public category.

    A business assigned as both a primary and additional category is counted
    once. Parent categories aggregate their public descendants.
    """
    categories = list(public_categories().select_related("parent"))
    category_ids = {category.id for category in categories}
    children = defaultdict(list)
    for category in categories:
        if category.parent_id in category_ids:
            children[category.parent_id].append(category.id)

    businesses = public_businesses()
    if country is not None:
        businesses = businesses.filter(country=country)
    if city is not None:
        businesses = businesses.filter(city=city)
    if town is not None:
        businesses = businesses.filter(town=town)

    assignments = defaultdict(set)
    for category_id, business_id in businesses.values_list("category_id", "id"):
        if category_id in category_ids:
            assignments[category_id].add(business_id)
    for category_id, business_id in businesses.filter(
        additional_categories__is_public=True,
    ).values_list("additional_categories__id", "id"):
        if category_id in category_ids:
            assignments[category_id].add(business_id)

    descendants = {}

    def collect(category_id):
        if category_id in descendants:
            return descendants[category_id]
        result = {category_id}
        for child_id in children[category_id]:
            result.update(collect(child_id))
        descendants[category_id] = result
        return result

    return {
        category.id: len({
            business_id
            for descendant_id in collect(category.id)
            for business_id in assignments[descendant_id]
        })
        for category in categories
    }


def public_categories_with_counts(*, country=None, city=None, town=None):
    counts = public_category_counts(country=country, city=city, town=town)
    categories = list(public_categories().select_related("parent").prefetch_related("aliases").order_by("name", "id"))
    for category in categories:
        category.business_count = counts.get(category.id, 0)
    return [category for category in categories if category.business_count > 0]
