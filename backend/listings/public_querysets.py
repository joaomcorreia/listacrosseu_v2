"""Shared query filters and ordering for public directory surfaces."""

from django.db.models import Case, Exists, IntegerField, OuterRef, Q, Value, When

from listings.models import Business, Category


def normal_primary_category_q(prefix="category"):
    """Keep published legacy holding-category rows in general discovery.

    Category-specific surfaces still require a real category assignment and
    public_categories() never exposes the holding category itself.
    """
    return (Q(**{f"{prefix}__isnull": True}) |
            Q(**{f"{prefix}__slug": "uncategorized"}) |
            Q(**{f"{prefix}__visibility_mode": "normal"}))


def normal_business_moderation_q(prefix="moderation_visibility"):
    return Q(**{f"{prefix}__in": ("inherit", "normal")})


def _without_restricted_additional_categories(queryset, *, allow_search_only=False):
    """Apply additional-category visibility in SQL, without per-row queries.

    Search-only additional categories are withheld from passive discovery but
    may be admitted later by a relevant explicit-search branch. Prohibited and
    non-public additional categories are always withheld from public search.
    """
    blocked_modes = ("prohibited",) if allow_search_only else ("search_only", "prohibited")
    restricted = Category.objects.filter(
        additional_businesses=OuterRef("pk"),
    ).filter(
        Q(visibility_mode__in=blocked_modes) | Q(is_public=False)
    )
    return queryset.filter(~Exists(restricted))


def public_businesses(queryset=None, *, include_search_only=False, include_uncategorized=True):
    """Return listings eligible for a public surface.

    Passive directory surfaces expose only normal primary and additional
    categories. Search callers that have already proved explicit relevance can
    opt into search-only additional categories and apply
    ``public_businesses_for_search``.
    """
    result = (Business.objects if queryset is None else queryset).filter(is_published=True)
    if not include_search_only:
        result = result.filter(normal_primary_category_q(), normal_business_moderation_q())
        result = _without_restricted_additional_categories(result)
    else:
        result = result.exclude(moderation_visibility="prohibited")
    if not include_uncategorized:
        result = result.exclude(category__slug="uncategorized")
    return result


def public_business_relation_q():
    """Match related businesses through the shared passive visibility policy."""
    return Q(businesses__in=public_businesses())


def _category_search_matches(query):
    from .category_suggestions import normalize_category_term

    normalized_query = normalize_category_term(query)
    query_terms = set(normalized_query.split())
    if not normalized_query:
        return set()
    matches = set()
    for category in Category.objects.filter(visibility_mode="search_only"):
        values = [category.name, category.slug]
        values.extend((category.localized_names or {}).values() if isinstance(category.localized_names, dict) else [])
        values.extend((category.localized_slugs or {}).values() if isinstance(category.localized_slugs, dict) else [])
        values.extend(category.aliases.values_list("term", flat=True))
        known = {normalize_category_term(value) for value in values if value}
        if any(term in known_value or known_value in term for term in query_terms for known_value in known):
            matches.add(category.pk)
    return matches


def public_businesses_for_search(queryset, query):
    """Allow search-only visibility only when an explicit query is relevant."""
    text = " ".join(str(query or "").split()).strip()
    if not text:
        return _without_restricted_additional_categories(queryset).filter(
            normal_primary_category_q(), normal_business_moderation_q()
        )

    category_ids = _category_search_matches(text)
    public_search = _without_restricted_additional_categories(queryset, allow_search_only=True)
    passive_categories = _without_restricted_additional_categories(queryset)

    normal = passive_categories.filter(
        normal_primary_category_q(), normal_business_moderation_q()
    )
    search_only_primary = public_search.filter(
        Q(category__visibility_mode="search_only")
        & ~Q(moderation_visibility="prohibited")
        & (Q(category_id__in=category_ids) | Q(name__icontains=text))
    )
    search_only_business = public_search.filter(
        Q(moderation_visibility="search_only")
        & normal_primary_category_q()
        & (Q(name__icontains=text) | Q(description__icontains=text))
    )
    search_only_additional = public_search.filter(
        normal_primary_category_q(),
        additional_categories__visibility_mode="search_only",
        additional_categories__is_public=True,
    ).filter(
        Q(additional_categories__id__in=category_ids) | Q(name__icontains=text)
    ).exclude(moderation_visibility="prohibited")

    return (normal | search_only_primary | search_only_business | search_only_additional).distinct()


def distinct_business_count(queryset=None):
    """Count Business records, never rows introduced by joined relations."""
    return (Business.objects if queryset is None else queryset).values("pk").distinct().count()


def public_business_count(queryset=None):
    """Count distinct published Business records for public metrics."""
    return distinct_business_count(public_businesses(queryset))


def public_claimed_businesses(queryset=None):
    """Return claimed listings eligible for public claimed placement.

    A claimed presentation is optional.  When one is absent, the public
    serializer falls back to the persisted Business fields.
    """
    return public_businesses(queryset).filter(tier="claimed")


def public_categories(queryset=None):
    """Return categories explicitly published for public directory use."""
    return (queryset or Category.objects).filter(is_public=True, visibility_mode="normal").exclude(slug="uncategorized")


def public_presentation_priority():
    """Order premium, public claimed, then all other public businesses."""
    return Case(
        When(tier="premium", then=Value(0)),
        When(
            tier="claimed",
            is_published=True,
            then=Value(1),
        ),
        default=Value(2),
        output_field=IntegerField(),
    )
